import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { auditSummary, changeAccess, permit } from '../../code/backend/platform/administration.js';
import { day, issueCodes } from '../../code/backend/platform/accounts.js';
import { createService } from '../../code/backend/platform/service.js';
import { createStore } from '../../code/backend/platform/store.js';
import { credentials } from '../../code/backend/platform/identity.js';
import { codeAt, enroll } from '../fixtures/factor.js';

const reject = (promise, status) => assert.rejects(promise, { status });
const now = Date.UTC(2026, 11, 23);
const secret = () => randomUUID() + 'Z!';
const user = (send, token) => (name, data = {}) => send('/' + name, data, token);
const login = (handle, password, proof) => ({ handle, password, proof });

async function fixture(t, policy = 'classroom', role = 'student') {
  const store = createStore();
  t.after(() => store.close());
  let time = now;
  const clock = () => time;
  const send = createService({ store, policy, clock });
  const handle = 'sample_' + randomUUID().slice(0, 12);
  const password = secret();
  const code = role === 'teacher' ? (await issueCodes(store, 1, now))[0] : '';
  const { token, recovery } = await send('/register', { role, handle, password, code });
  const api = user(send, token);
  return { store, send, handle, password, recovery, api, token, step: ms => (time += ms), clock };
}

test('IT-S01 验证器绑定只限当前设备和有效期，需先验证口令与首个动态码', async t => {
  const { store, api, send, password, handle, step, clock } = await fixture(t);
  const other = user(send, (await send('/login', login(handle, password))).token);
  await reject(api('factor', { action: 'setup', current: 'bad' }), 403);
  const { seed, ticket, matrix } = await api('factor', { action: 'setup', current: password });
  assert.ok(matrix.length >= 21 && matrix.every(line => /^[01]+$/.test(line) && line.length === matrix.length));
  const valid = { action: 'enable', ticket, proof: codeAt(seed, now) };
  await reject(other('factor', valid), 403);
  step(300_001);
  await reject(api('factor', { ...valid, proof: codeAt(seed, clock()) }), 403);
  assert.equal((await api('state')).user.security.enabled, false);
  const active = await enroll(api, password, clock());
  assert.equal((await other('state')).user, null);
  assert.equal((await api('state')).user, null);
  const state = await user(send, active.token)('state');
  assert.equal(state.user.security.remaining, 8);
  const tables = await Promise.all(['audit', 'accounts', 'sessions'].map(name => store.all('SELECT * FROM ' + name)));
  const serialized = JSON.stringify({ state, tables });
  for (const privateValue of [active.seed, ...active.backups, password, handle + ':', ticket]) {
    assert.ok(!serialized.includes(privateValue));
  }
  assert.equal(await store.verify(), true);
});

test('IT-S02 两台设备同一动态码只能登录一次，恢复码不能跳过二次验证，启用后旧会话失效', async t => {
  const { store, api, send, password, handle, step, recovery } = await fixture(t);
  const { seed, token, backups } = await enroll(api, password, now);
  const attempt = proof => send('/login', login(handle, password, proof));
  assert.deepEqual(await attempt(), { challenge: 'factor' });
  await reject(attempt(codeAt(seed, now)), 403);
  const current = codeAt(seed, step(30_000));
  const race = await Promise.allSettled([attempt(current), attempt(current)]);
  assert.equal(race.filter(row => row.status === 'fulfilled').length, 1);
  assert.equal(race.find(row => row.status === 'rejected').reason.status, 403);
  const reset = { handle, password: secret(), recovery };
  assert.deepEqual(await send('/recover', reset), { challenge: 'factor' });
  const result = await send('/recover', { ...reset, proof: backups[0] });
  await reject(send('/recover', { ...reset, proof: backups[1] }), 401);
  assert.equal((await user(send, token)('state')).user, null);
  const reader = user(send, result.token);
  assert.equal((await reader('state')).user.security.remaining, 7);
  await reject(send('/login', login(handle, reset.password, backups[0])), 403);
  await reject(reader('factor', { action: 'disable', current: reset.password, proof: backups[0] }), 403);
  const off = await reader('factor', { action: 'disable', current: reset.password, proof: backups[1] });
  assert.equal((await user(send, off.token)('state')).user.security.enabled, false);
  const log = (await store.all('SELECT action FROM audit')).map(item => item.action);
  for (const item of ['factor-backup', 'access:factor:denied:403', 'access:login:denied:403', 'factor-disable']) assert.ok(log.includes(item));
  assert.equal(await store.verify(), true);
});

test('IT-S03 只强制教师或全员时，不能先用普通会话访问未授权的课堂功能，更新备用码后旧码失效', async t => {
  const baseline = await fixture(t, 'teachers');
  assert.equal((await baseline.api('state')).user.security.restricted, false);
  const { api, send, handle, password, step, store } = await fixture(t, 'teachers', 'teacher');
  const gate = await api('state');
  assert.equal(gate.user.security.restricted, true);
  assert.equal(gate.rooms, undefined);
  await reject(api('rooms/create', { name: '未开班' }), 403);
  const { seed, backups, token } = await enroll(api, password, now);
  const teacher = user(send, token);
  await teacher('rooms/create', { name: '独立复验' });
  await reject(teacher('factor', { action: 'disable', current: password, proof: backups[0] }), 403);
  const renewed = await teacher('factor', { action: 'renew', current: password, proof: codeAt(seed, step(30_000)) });
  await reject(send('/login', login(handle, password, backups[2])), 403);
  const access = await send('/login', login(handle, password, renewed.backups[1]));
  assert.equal((await user(send, access.token)('state')).user.security.remaining, 7);
  assert.equal(await store.verify(), true);
});

test('IT-S04 校园策略限制弱口令和近期口令，超期锁定课堂，长期不活跃账号暂停', async t => {
  const { api, password, handle, send, step } = await fixture(t, 'campus');
  await reject(send('/register', { handle: 'weak_1', password: 'abcdefghi123', code: '', role: 'student' }), 400);
  const { seed, token, backups } = await enroll(api, password, now);
  await reject(user(send, token)('password', { current: password, password, proof: backups[0] }), 400);
  const first = codeAt(seed, step(80 * day));
  await send('/login', login(handle, password, first));
  const access = await send('/login', login(handle, password, codeAt(seed, step(11 * day))));
  const client = user(send, access.token);
  assert.equal((await client('state')).user.security.reset, true);
  await reject(client('study/start', { room: null, lesson: 'values' }), 403);
  const next = secret();
  const changed = await client('password', { current: password, password: next, proof: backups[0] });
  const active = user(send, changed.token);
  assert.equal((await active('state')).user.security.restricted, false);
  await reject(active('password', { current: next, password, proof: backups[1] }), 400);
  step(91 * day);
  await reject(send('/login', login(handle, next, backups[2])), 401);
  assert.throws(() => createService({ policy: 'unknown' }), /策略配置/);
});

test('IT-S05 旧版口令登录后无损升级，保存偏好不会覆盖验证器，敏感查询的审计不出现账号和验证码', async t => {
  const { store, api, handle, password, send } = await fixture(t);
  const row = await store.get('SELECT * FROM accounts');
  const old = credentials(store, row).password;
  await store.run('UPDATE accounts SET hash=?', old);
  await send('/login', login(handle, password));
  assert.ok((await store.get('SELECT hash FROM accounts')).hash !== old);
  const { token, backups } = await enroll(api, password, now);
  const active = user(send, token);
  await active('settings', { mode: 'ask', pace: 'normal', goal: 'course', allowInference: false, memory: false });
  await active('study/notes');
  await reject(active('teacher/overview', { room: randomUUID(), lesson: 'values' }), 403);
  assert.equal((await active('state')).user.security.enabled, true);
  const audit = JSON.stringify(await store.all('SELECT * FROM audit'));
  assert.match(audit, /access:study-notes:ok/);
  assert.match(audit, /access:teacher-overview:denied:403/);
  for (const value of [handle, backups[0], password]) assert.ok(!audit.includes(value));
});

test('IT-S06 三类管理命令互斥，取消导出后只能看本班，停用立即撤销所有设备和后续观察', async t => {
  const roles = { system: 'ops', security: 'policy', audit: 'journal' };
  assert.throws(() => permit('verify', 'journal', { ...roles, security: 'ops' }), /独立/);
  for (const [action, role] of Object.entries({ suspend: 'system', 'allow-export': 'security', 'audit-summary': 'audit' })) {
    for (const [name, actor] of Object.entries(roles)) {
      if (name === role) assert.equal(permit(action, actor, roles), role);
      else assert.throws(() => permit(action, actor, roles), /无权/);
    }
  }
  const { store, api, send, password, handle } = await fixture(t, 'classroom', 'teacher');
  const room = (await api('rooms/create', { name: '导出权限测试' })).room;
  const data = { room, lesson: 'values' };
  await api('rooms/assign', { ...data, action: 'publish' });
  const access = operation => changeAccess(store, operation, handle,
    { role: operation.endsWith('export') ? 'security' : 'system', actor: 'test-console' }, now);
  const signIn = async () => user(send, (await send('/login', login(handle, password))).token);
  await api('teacher/export', data);
  await access('block-export');
  assert.equal((await api('state')).user, null);
  const viewer = await signIn();
  await viewer('teacher/overview', data);
  await reject(viewer('teacher/export', data), 403);
  await access('allow-export');
  const teacher = await signIn();
  await teacher('teacher/export', data);
  await teacher('teacher/watch', { ...data, action: 'arm', threshold: 1, online: false });
  await access('suspend');
  assert.equal((await teacher('state')).user, null);
  assert.equal((await store.get('SELECT count(*) n FROM lesson_watches')).n, 0);
  await reject(signIn(), 401);
  await access('resume');
  await (await signIn())('teacher/overview', data);
  const summary = await auditSummary(store);
  assert.equal(summary.counts['access:teacher-export:denied:403'], 1);
  assert.equal(summary.counts['access:teacher-export:ok'], 2);
  assert.equal(JSON.stringify(summary).includes(handle), false);
});
