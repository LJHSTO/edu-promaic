import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createStore, consume, readSnapshot } from '../../code/backend/platform/store.js';
import { migrateFile, portableBackup, rehearseBackup, transfer, verifyStore } from '../../code/backend/platform/transfer.js';
import { issueCodes } from '../../code/backend/platform/accounts.js';
import { createService } from '../../code/backend/platform/service.js';
import { enroll } from '../fixtures/factor.js';
import { isolatedPostgres } from '../fixtures/postgres.js';

const count = async (db, table) => (await db.get('SELECT count(*) n FROM ' + table)).n;
const key = () => randomBytes(32);
const name = () => 'alias_' + randomBytes(6).toString('hex');
const results = list => list.map(item => item.status === 'fulfilled' ? 200 : item.reason.status).sort();

async function clients(t, master = key()) {
  const pg = await isolatedPostgres(master);
  const other = await pg.open();
  t.after(async () => {
    await Promise.all([pg.store.close(), other.close()]);
    await pg.dispose();
  });
  return { db: pg.store, other, open: pg.open, left: createService({ store: pg.store }), right: createService({ store: other }) };
}

function temporary(t) {
  const directory = mkdtempSync(join(tmpdir(), 'promaic-pg-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function user(invoke, token) {
  return (route, data = {}) => invoke('/' + route, data, token);
}

async function register(invoke, code = '', role = 'student') {
  const input = { role, handle: name(), code, password: randomUUID() };
  const { token, recovery } = await invoke('/register', input);
  return { api: user(invoke, token), token, recovery, input };
}

async function classroom(db, invoke) {
  const [code] = await issueCodes(db, 1);
  const teacher = await register(invoke, code, 'teacher');
  const { room } = await teacher.api('rooms/create', { name: '并发测试班' });
  const data = { room, lesson: 'values' };
  await teacher.api('rooms/assign', { ...data, action: 'publish' });
  const { code: invite } = (await teacher.api('state')).rooms[0];
  return { data, teacher, invite };
}

const event = (run, revision, value) => ({ run, revision, eventId: randomUUID(), event: value });
const vote = choice => ({ action: 'answer', choice });

test('PG-01 旧库补建事件唯一键，保留会话、待办和一次性凭据，回迁后能按原账号操作', async t => {
  const dir = temporary(t);
  const master = key();
  const source = join(dir, 'before.sqlite');
  const target = join(dir, 'after.sqlite');
  const original = createStore(source, master);
  const invoke = createService({ store: original });
  const { data, teacher, invite } = await classroom(original, invoke);
  const learner = await register(invoke, invite);
  const lesson = await learner.api('study/start', data);
  const id = lesson.summary.id;
  await teacher.api('teacher/watch', { ...data, action: 'arm', threshold: 1, online: false });
  await learner.api('study/submit', event(id, 0, vote(0)));
  const second = event(id, 1, vote(1));
  await learner.api('study/submit', second);
  await original.run('DROP TABLE study_receipts');
  original.close();
  const { db, left, open } = await clients(t, master);
  const result = await migrateFile(db, source, master);
  assert.equal(result.tables, 20);
  assert.equal(await count(db, 'study_receipts'), 2);
  assert.equal(await count(db, 'plan_outbox'), 1);
  assert.equal((await user(left, learner.token)('study/submit', second)).summary.revision, 2);
  assert.equal(await left.drain(), true);
  assert.equal((await user(left, teacher.token)('teacher/planning', data)).latest.status, 'pending');
  await assert.rejects(() => migrateFile(db, source, master), /已有课堂记录/);
  await assert.rejects(() => open(key()), /密钥不匹配/);
  await portableBackup(db, target, master);
  assert.equal(statSync(target).mode & 0o777, 0o600);
  await assert.rejects(() => portableBackup(db, target, master), { code: 'EEXIST' });
  const restored = createStore(target, master);
  t.after(() => restored.close());
  const app = createService({ store: restored });
  const { handle, password } = teacher.input;
  assert.equal((await app('/login', { handle, password })).token.length, 43);
  assert.equal((await user(app, learner.token)('study/read', { run: id })).coach.status, 'invite');
  assert.equal((await user(app, teacher.token)('teacher/planning', data)).latest.status, 'pending');
  const reset = { handle: learner.input.handle, password: randomUUID(), recovery: learner.recovery };
  assert.ok((await app('/recover', reset)).token);
  await assert.rejects(() => app('/recover', reset), { status: 401 });
  assert.ok(await restored.verify());
});

test('PG-02 共用开班码和重复账号只能各注册一次，另一连接可立即看到结果', async t => {
  const { db, left, right, other } = await clients(t);
  const [code] = await issueCodes(db, 1);
  const pair = await Promise.allSettled([register(left, code, 'teacher'), register(right, code, 'teacher')]);
  assert.deepEqual(results(pair), [200, 403]);
  const same = { handle: name(), password: randomUUID(), code: '', role: 'student' };
  assert.deepEqual(results(await Promise.allSettled([left('/register', same), right('/register', same)])), [200, 409]);
  assert.equal(await count(other, 'accounts'), 2);
  assert.ok(await other.verify());
});

test('PG-03 两个连接提交同一事件，三次重传仍只有一份回执，变更内容拒绝', async t => {
  const { db, left, right } = await clients(t);
  const student = await register(left);
  const alt = user(right, student.token);
  const begin = { lesson: 'values', room: null };
  const starts = await Promise.all([student.api('study/start', begin), alt('study/start', begin)]);
  assert.equal(starts[0].summary.id, starts[1].summary.id);
  const data = event(starts[0].summary.id, 0, vote(0));
  const submit = api => api('study/submit', data);
  for (const response of await Promise.all([submit(student.api), submit(alt)])) assert.equal(response.summary.revision, 1);
  for (let i = 0; i < 3; i++) assert.equal((await submit(alt)).summary.revision, 1);
  await assert.rejects(() => alt('study/submit', { ...data, event: vote(1) }), { status: 409 });
  assert.equal(await count(db, 'study_receipts'), 1);
  assert.equal((await db.get("SELECT COUNT(*) n FROM audit WHERE action='study-predict-saved'")).n, 1);
  const exercise = event(data.run, 1, vote(1));
  for (const api of [alt, student.api, alt, student.api]) {
    assert.equal((await api('study/submit', exercise)).summary.revision, 2);
  }
  assert.equal(await count(db, 'study_receipts'), 2);
  assert.equal((await db.get("SELECT COUNT(*) n FROM audit WHERE action='study-answer-invite'")).n, 1);
  assert.ok(await db.verify());
});

test('PG-04 并发触发多人阈值，两个后台处理器只提交一份建议，审核重试只写一份草稿', async t => {
  const { db, left, right } = await clients(t);
  const { teacher, invite, data } = await classroom(db, left);
  const students = await Promise.all([register(left, invite), register(right, invite)]);
  const runs = await Promise.all(students.map(item => item.api('study/start', data)));
  const submit = (rev, choice) => Promise.all(students.map(({ api }, i) =>
    api('study/submit', event(runs[i].summary.id, rev, vote(choice)))));
  await teacher.api('teacher/watch', { ...data, action: 'arm', threshold: 2, online: false });
  await submit(0, 0);
  await submit(1, 1);
  assert.equal(await count(db, 'plan_outbox'), 1);
  const handled = await Promise.all([left.drain(), right.drain()]);
  assert.equal(handled.filter(Boolean).length, 1);
  assert.equal(await count(db, 'lesson_plans'), 1);
  const { latest } = await teacher.api('teacher/planning', data);
  assert.equal(latest.trigger.count, 2);
  const input = { ...data, action: 'approve', job: latest.job };
  const result = await Promise.all([left, right].map(fn => fn('/teacher/plan/review', input, teacher.token)));
  assert.equal(result[0].draft.question, result[1].draft.question);
  assert.equal((await db.get("SELECT COUNT(*) n FROM audit WHERE action='lesson-save'")).n, 1);
  assert.ok(await db.verify());
});

test('PG-05 两个窗口用相同版本保存不同草稿，后到者收到 409', async t => {
  const { db, left, right } = await clients(t);
  const { teacher, data } = await classroom(db, left);
  const { version } = await teacher.api('teacher/editor', data);
  const save = (fn, question) => fn('/teacher/design', { ...data, version, question, firstPage: 0, revision: 0, action: 'save', compare: false }, teacher.token);
  const edits = await Promise.allSettled([save(left, '左边怎样靠近？'), save(right, '右边怎样靠近？')]);
  assert.deepEqual(results(edits), [200, 409]);
  assert.equal((await teacher.api('teacher/editor', data)).draft.question, edits.find(x => x.status === 'fulfilled').value.draft.question);
});

test('PG-06 并行更新配额、追加审计，达到上限后拒绝，重启后保持原计数', async t => {
  const { db, other, open } = await clients(t);
  const tasks = Array.from({ length: 25 }, (_, i) => consume(i % 2 ? db : other, 'topic', 7, 10000, 100));
  const statuses = results(await Promise.allSettled(tasks));
  assert.equal(statuses.filter(n => n === 200).length, 7);
  assert.equal(statuses.filter(n => n === 429).length, 18);
  const connection = await open();
  try {
    await assert.rejects(() => consume(connection, 'topic', 7, 10000, 101), { status: 429 });
    await consume(connection, 'topic', 7, 10000, 10100);
  } finally {
    await connection.close();
  }
  await Promise.all(Array.from({ length: 50 }, (_, i) => (i % 2 ? db : other).audit('synthetic', String(i))));
  assert.equal(await count(db, 'audit'), 50);
  assert.ok(await other.verify());
});

test('PG-07 队列约束拒绝插入时，作答、版本、审计和观察计数全部回滚', async t => {
  const { db, left } = await clients(t);
  const { teacher, invite, data } = await classroom(db, left);
  const student = await register(left, invite);
  const { summary } = await student.api('study/start', data);
  await teacher.api('teacher/watch', { ...data, action: 'arm', threshold: 1, online: false });
  await student.api('study/submit', event(summary.id, 0, vote(0)));
  const before = await count(db, 'audit');
  const mistake = event(summary.id, 1, vote(1));
  await db.run('ALTER TABLE plan_outbox ADD CONSTRAINT synthetic_failure CHECK (attempts < 0)');
  await assert.rejects(() => student.api('study/submit', mistake), { code: '23514' });
  assert.equal((await student.api('study/read', { run: summary.id })).summary.revision, 1);
  for (const table of ['agent_traces', 'watch_evidence', 'plan_outbox']) assert.equal(await count(db, table), 0);
  assert.equal(await count(db, 'audit'), before);
  assert.equal(await count(db, 'study_receipts'), 1);
  await db.run('ALTER TABLE plan_outbox DROP CONSTRAINT synthetic_failure');
  assert.equal((await student.api('study/submit', mistake)).summary.revision, 2);
  assert.equal(await count(db, 'plan_outbox'), 1);
  assert.ok(await db.verify());
});

test('PG-08 坏审计或迁移中途失败不覆盖新库，使用原密钥可重新导入', async t => {
  const dir = temporary(t);
  const master = key();
  const original = createStore(':memory:', master);
  t.after(() => original.close());
  const [code] = await issueCodes(original, 1);
  await register(createService({ store: original }), code, 'teacher');
  const path = join(dir, 'before.sqlite');
  await portableBackup(original, path, master);
  const { db } = await clients(t, master);
  await original.run("UPDATE audit SET stamp='invalid' WHERE seq=1");
  await assert.rejects(() => transfer(original, db), /审计/);
  await db.run('ALTER TABLE codes ADD CONSTRAINT stop_import CHECK (expires<0)');
  await assert.rejects(() => migrateFile(db, path, master), { code: '23514' });
  assert.equal(await count(db, 'accounts'), 0);
  await db.run('ALTER TABLE codes DROP CONSTRAINT stop_import');
  await migrateFile(db, path, master);
  const bad = readSnapshot(path, key());
  try { await assert.rejects(() => verifyStore(bad), /密钥不匹配/); } finally { bad.close(); }
  assert.ok(await db.verify());
});

test('PG-09 两条独立连接争用同一枚备用码，只放行一次，迁移后仍保持消费记录', async t => {
  const master = key();
  const { left, right, db } = await clients(t, master);
  const { input, api } = await register(left);
  const { handle, password } = input;
  const { backups } = await enroll(api, password, Date.now());
  const request = { handle, password, proof: backups[0] };
  const race = await Promise.allSettled([left('/login', request), right('/login', request)]);
  assert.deepEqual(results(race), [200, 403]);
  assert.equal((await db.get("SELECT count(*) n FROM audit WHERE action='factor-backup'")).n, 1);
  const copy = join(temporary(t), 'identity.sqlite');
  await portableBackup(db, copy, master);
  assert.deepEqual(await rehearseBackup(copy, master), { restored: 20, audit: true, bindings: true });
  await assert.rejects(rehearseBackup(copy, key()));
  const restored = createStore(copy, master);
  t.after(() => restored.close());
  const app = createService({ store: restored });
  await assert.rejects(app('/login', request), { status: 403 });
  const { token } = await app('/login', { ...request, proof: backups[1] });
  assert.equal((await user(app, token)('state')).user.security.remaining, 6);
  assert.equal(await restored.verify(), true);
});
