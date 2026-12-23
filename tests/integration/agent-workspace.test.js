import { once } from 'node:events';
import { randomUUID, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../../code/backend/platform/service.js';
import { issueCodes, day } from '../../code/backend/platform/accounts.js';
import { createStore } from '../../code/backend/platform/store.js';
import { createPlatformServer } from '../../code/backend/platform/server.js';
import { createInference } from '../../code/backend/platform/inference.js';
import { consumePlan } from '../../code/frontend/platform/agent-stream.js';
import { fixture, reply } from '../fixtures/agent-tools.js';

const generate = '/teacher/plan/generate';
const review = '/teacher/plan/review';
const overview = '/teacher/planning';
const operations = '/teacher/operations';
const design = '/teacher/design';
const denied = (promise, status) => assert.rejects(promise, { status });
const dataOf = (task, goal = 'experiment') => ({ ...task, goal, job: randomUUID() });
const decision = ({ room, lesson, job }, action = 'approve') => ({ room, lesson, job, action });
const draftOf = (task, version, question = '手工草稿') => ({
  ...task, version, revision: 0, action: 'save', question, firstPage: 0, compare: false
});

function tmp(t, release = () => {}) {
  const path = mkdtempSync(join(tmpdir(), 'class-agent-'));
  t.after(() => {
    release();
    rmSync(path, { force: true, recursive: true, maxRetries: 3 });
  });
  return path;
}

function restartable(t) {
  let current;
  const file = join(tmp(t, () => current?.close()), 'store.sqlite');
  const key = randomBytes(32);
  return () => {
    current?.close();
    current = null;
    current = createStore(file, key);
    return current;
  };
}

async function classroom(t, options = {}) {
  let now = Date.now();
  const clock = () => now;
  const store = options.store ?? createStore();
  if (!options.store) t.after(() => store.close());
  const invoke = createService({ ...options, clock, store });
  const password = randomUUID();
  async function register(handle, studentCode) {
    const role = studentCode ? 'student' : 'teacher';
    const code = studentCode ?? (await issueCodes(store, 1, clock()))[0];
    const { token } = await invoke('/register', { handle, role, password, code, allowInference: true });
    const api = (path, input = {}) => invoke(path, input, token);
    return Object.assign(api, { token });
  }
  const teacher = await register('instructor_test');
  const { room } = await teacher('/rooms/create', { name: '蓝色试验班' });
  const { code } = (await teacher('/state')).rooms[0];
  const task = { room, lesson: 'values' };
  await teacher('/rooms/assign', { ...task, action: 'publish' });
  const student = await register('only_me', code);
  const login = async () => (await invoke('/login', { handle: 'instructor_test', password })).token;
  return { task, code, teacher, student, register, login, store, invoke, advance: ms => { now += ms; } };
}

async function study(student, task) {
  let current = await student('/study/start', task);
  const run = current.summary.id;
  const act = async (action, fields = {}, eventId = randomUUID()) => {
    current = await student('/study/submit', { run, revision: current.summary.revision, eventId, event: { action, ...fields } });
    return current;
  };
  const choose = choice => act('answer', { choice });
  return { run, act, choose };
}

test('IT-A01 三轮原生工具调用逐次读取上轮结果，提案不发给学生，审核重放只写一次草稿', async t => {
  const infer = fixture();
  const { teacher, student, register, code, task, store } = await classroom(t, { infer });
  const input = dataOf(task);
  const { run, act } = await study(student, task);
  await act('note', { text: '我的私密笔记' });
  const { latest, draft, published } = await teacher(generate, input);
  assert.equal(infer.seen.length, 3);
  assert.equal(latest.status, 'pending');
  assert.equal(latest.plan.model, 'fixture');
  assert.ok(latest.plan.source.audio);
  assert.equal(latest.plan.compare, true);
  assert.equal(latest.plan.firstPage, 2);
  assert.equal(draft, null);
  assert.equal(published.revision, 0);
  const last = infer.seen.at(-1);
  assert.deepEqual(last.messages.filter(row => row.role === 'tool').length, 2);
  for (const item of last.messages.filter(row => row.role === 'tool')) {
    assert.ok(last.messages.some(row => row.tool_calls?.[0].id === item.tool_call_id));
  }
  assert.ok(JSON.stringify(last).includes(latest.plan.source.id));
  assert.ok(JSON.stringify(last).includes('1.99'));
  for (const secret of [code, task.room, run, '我的私密笔记', 'only_me', 'instructor_test', '蓝色试验班']) {
    assert.equal(JSON.stringify(infer.seen).includes(secret), false);
  }
  assert.equal((await teacher(generate, input)).latest.job, latest.job);
  assert.equal(infer.seen.length, 3);
  await denied(teacher(generate, { ...input, goal: 'transfer' }), 409);
  const approved = await teacher(review, decision(input));
  assert.equal(approved.draft.question, latest.plan.question);
  assert.equal(approved.published.revision, 0);
  assert.equal((await teacher(review, decision(input))).latest.status, 'approved');
  assert.equal((await store.get("SELECT COUNT(*) n FROM audit WHERE action='lesson-save'")).n, 1);
  await denied(teacher(review, decision(input, 'discard')), 409);
  await denied(teacher(review, decision(input, 'publish')), 400);
  const { version } = await teacher('/teacher/editor', task);
  const { question, firstPage, compare } = approved.draft;
  await teacher(design, { ...task, question, firstPage, compare, version, revision: 0, action: 'publish' });
  assert.equal((await student('/study/read', { run })).edition.revision, 0);
  const next = await register('new_student', code);
  assert.equal((await next('/study/start', task)).edition.question, question);
  assert.ok(await store.verify());
});

test('IT-A02 只允许本班教师备课、看记录和决定，过期提案与跨窗口改动不能覆盖手工草稿', async t => {
  const { teacher, student, register, task, login, invoke } = await classroom(t);
  const other = await register('teacher_second');
  const input = dataOf(task);
  const { version } = await teacher('/teacher/editor', task);
  const second = await login();
  const state = await teacher(generate, input);
  assert.equal(state.latest.fallback, 'local');
  for (const [path, data] of [[overview, task], [operations, task], [generate, input], [review, decision(input)]]) {
    await denied(student(path, data), 403);
    await denied(other(path, data), 404);
    await denied(invoke(path, data), 401);
  }
  const saved = await teacher(design, draftOf(task, version));
  assert.notEqual(saved.version, version);
  await denied(invoke(design, draftOf(task, version, '过期编辑'), second), 409);
  await denied(teacher(design, draftOf(task, undefined, '不带版本')), 409);
  await denied(teacher(review, decision(input)), 409);
  const result = await teacher(overview, task);
  assert.equal(result.latest.stale, true);
  assert.equal(result.draft.question, '手工草稿');
  const newer = dataOf(task, 'transfer');
  assert.equal((await teacher(generate, newer)).latest.plan.focus, 'transfer');
  await denied(teacher(review, decision(input, 'discard')), 409);
  const discarded = await teacher(review, decision(newer, 'discard'));
  assert.equal(discarded.draft.question, '手工草稿');
  assert.equal(discarded.latest.status, 'discarded');
});

test('IT-A03 同一次帮助可依次核对邀请、接受、换工具和退出，独立题没有推理，重复事件不重复计数', async t => {
  const infer = fixture();
  const { task, teacher, student } = await classroom(t, { infer });
  const { act, choose } = await study(student, task);
  await act('explore');
  await choose(0);
  await choose(1);
  const id = randomUUID();
  await act('accept', {}, id);
  await act('accept', {}, id);
  await act('probe', { response: 0 });
  await act('probe', { response: 0 });
  await choose(0);
  await choose(0);
  await choose(1);
  const { summary, rows } = await teacher(operations, task);
  assert.equal(infer.seen.length, 1);
  assert.equal(summary.interventions, 1);
  assert.equal(summary.metered, 1);
  assert.equal(summary.tokens, 119);
  assert.equal(rows.length, 5);
  const policy = rows.find(row => row.status === 'invite');
  assert.deepEqual(policy.timing.variants.map(v => v.status), ['invite', 'invite', 'wait']);
  assert.deepEqual(policy.timing.signals, [{ signal: 'prediction', status: 'wait', reason: 'SINGLE_ATTEMPT', changesAction: true }]);
  const episode = rows.filter(row => row.episode === policy.episode).sort((a, b) => a.order - b.order);
  assert.deepEqual(episode.map(row => row.status), ['invite', 'deliver', 'switch', 'withdraw']);
  assert.deepEqual(episode[1].spans.map(row => row.name), ['understand', 'observe', 'retrieve', 'plan', 'execute']);
  assert.equal(episode[1].fn, 'check_point');
  assert.equal(episode[1].calls[0].protocol, 'tools');
  const check = rows.find(row => row.route === 'protected');
  assert.deepEqual(check.calls, []);
  assert.deepEqual(check.spans, []);
  assert.doesNotMatch(JSON.stringify(rows), /only_me|instructor_test|学生|rationale|password|token|handle|prompt/);
  assert.deepEqual((await teacher(operations, { ...task, lesson: 'sides' })).rows, []);
});
test('IT-A04 备课中班情变化会提示重新生成，撤销使用许可后不继续调用模型', async t => {
  let unblock, announce;
  const entered = new Promise(resolve => { announce = resolve; });
  const infer = fixture(async request => {
    if (request.tools[0].function.name === 'search_openmaic') {
      await new Promise(resolve => { unblock = resolve; announce(); });
    }
    return reply(request);
  });
  const { teacher, student, task } = await classroom(t, { infer });
  const input = dataOf(task);
  const pending = teacher(generate, input);
  await entered;
  await denied(teacher(generate, dataOf(task)), 409);
  await study(student, task);
  unblock();
  const result = await pending;
  assert.equal(result.latest.stale, true);
  await denied(teacher(review, decision(input)), 409);
  const secondStart = new Promise(resolve => { announce = resolve; });
  const second = teacher(generate, dataOf(task));
  await secondStart;
  await teacher('/settings', { mode: 'ask', allowInference: false, memory: false, pace: 'normal', goal: 'course' });
  unblock();
  await denied(second, 409);
  assert.equal(infer.seen.length, 4);
  assert.equal((await teacher(overview, task)).latest.job, input.job);
});

test('IT-A05 加密提案跨进程恢复，审批后不从运行记录返回模型正文，超过保留期不再展示运行数据', async t => {
  const open = restartable(t);
  const store = open();
  const { teacher, task, login } = await classroom(t, { store });
  const input = dataOf(task);
  const { latest } = await teacher(generate, input);
  const payload = (await store.get('SELECT payload FROM lesson_plans')).payload;
  assert.ok(!payload.includes(latest.plan.question));
  const token = await login();
  const reopened = open();
  const api = createService({ store: reopened });
  assert.equal((await api(overview, task, token)).latest.job, input.job);
  await api(review, decision(input), token);
  const result = await api(operations, task, token);
  assert.equal(result.rows[0].status, 'approved');
  assert.equal(JSON.stringify(result).includes(latest.plan.question), false);
  await reopened.run('UPDATE lesson_plans SET created=?', Date.now() - 31 * day);
  assert.equal((await api(operations, task, token)).summary.total, 0);
});

test('IT-A06 服务商短时中断触发熔断，课程活动可用，恢复窗口后重新探测，个人自学不进入班级追踪', async t => {
  let online = false;
  const infer = fixture(request => {
    if (!online) throw new Error('provider');
    return reply(request);
  });
  const { teacher, student, task, advance, store } = await classroom(t, { infer });
  for (let i = 0; i < 4; i++) {
    const { latest } = await teacher(generate, dataOf(task));
    assert.equal(latest.fallback, i < 3 ? 'provider' : 'circuit');
    assert.ok(latest.plan.source.text && latest.plan.question && latest.plan.activity);
  }
  assert.equal(infer.seen.length, 3);
  const { act } = await study(student, { room: null, lesson: task.lesson });
  const turn = await act('ask', { text: '帮我列张数表' });
  assert.equal(turn.messages.at(-1).fallback, 'circuit');
  assert.equal((await store.get('SELECT count(*) n FROM agent_traces')).n, 0);
  online = true;
  advance(31_000);
  assert.equal((await teacher(generate, dataOf(task))).latest.plan.model, 'fixture');
  const stats = (await teacher(operations, task)).summary;
  assert.equal(stats.fallback, 4);
  assert.equal(stats.calls, 6);
  const limited = await teacher(generate, dataOf(task));
  assert.equal(limited.latest.fallback, 'quota');
  assert.equal(infer.seen.length, 6);
});

test('IT-A07 SSE 在首轮推理结束前传出节点事件，只有本人的同一任务可以取消，取消后不写提案', async t => {
  const infer = fixture((_, signal) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  const { store, task, teacher, student } = await classroom(t, { infer });
  const server = createPlatformServer({ store, infer });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  t.after(() => { server.closeAllConnections(); server.close(); });
  async function post(path, data, token = teacher.token) {
    return fetch(base + '/api' + path, {
      method: 'POST', body: JSON.stringify(data), signal: AbortSignal.timeout(6000),
      headers: { origin: base, cookie: 'edu-session-local=' + token, 'Content-Type': 'application/json', Accept: 'text/event-stream' }
    });
  }
  const { room, lesson, job, goal } = dataOf(task);
  const cancel = '/teacher/plan/cancel';
  const input = { room, lesson, job };
  const stream = await post(generate, { ...input, goal });
  assert.match(stream.headers.get('content-type'), /event-stream/);
  const events = [];
  let ready;
  const first = new Promise(resolve => { ready = resolve; });
  const reading = consumePlan(stream.body, row => {
    events.push(row);
    if (row.name === 'choose_tool' && row.status === 'running') ready();
  });
  await first;
  assert.equal((await post(cancel, input, student.token)).status, 403);
  assert.equal((await (await post(cancel, { ...input, job: randomUUID() })).json()).cancelled, false);
  const stopped = await post(cancel, input);
  await denied(reading, 409);
  assert.equal((await stopped.json()).cancelled, true);
  assert.equal(events[0].name, 'read_class');
  assert.equal((await teacher(overview, task)).latest, null);
  assert.equal((await store.get("SELECT count(*) n FROM audit WHERE action='plan-proposed'")).n, 0);
});

test('IT-A08 原生工具 HTTP 契约固定可用操作，校验调用编号与参数，未授权的工具、并发多调均被拒绝', async t => {
  const file = join(tmp(t), 'model.json');
  writeFileSync(file, JSON.stringify({ apiKey: randomUUID(), model: 'example', baseUrl: 'https://api.deepseek.com' }));
  const request = { mode: 'functions', tools: [{ type: 'function', function: { name: 'lookup' } }], messages: [] };
  const call = { id: 'call_123', type: 'function', function: { name: 'lookup', arguments: '{"focus":"point"}' } };
  const result = calls => Response.json({
    choices: [{ finish_reason: 'tool_calls', message: { tool_calls: calls } }],
    usage: { prompt_tokens: 100, completion_tokens: 20, extra: 'ignored' }
  });
  const fetcher = (url, init) => {
    const data = JSON.parse(init.body);
    assert.equal(data.tool_choice.function.name, 'lookup');
    assert.equal(data.thinking.type, 'disabled');
    assert.equal(data.response_format, undefined);
    return result([call]);
  };
  let receipt;
  const out = await createInference(file, { fetcher })(request, undefined, r => { receipt = r; });
  assert.equal(out.args.focus, 'point');
  assert.deepEqual(receipt.usage, { input: 100, output: 20 });
  for (const response of [result([]), result([call, call]), result([{ ...call, function: { name: 'publish', arguments: '{}' } }])]) {
    await assert.rejects(createInference(file, { fetcher: () => response })(request), /scope|unfinished/);
  }
  const offline = createInference(file, { fetcher: () => { throw new TypeError('disconnected'); } });
  await assert.rejects(offline(request), /transport/);
  const invalid = createInference(file, { fetcher: () => new Response('bad request', { status: 400 }) });
  await assert.rejects(invalid(request), /request-rejected/);
});
const watch = '/teacher/watch';
const watchState = watch + '/status';
const arm = (task, threshold = 1, online = false) => ({ ...task, action: 'arm', threshold, online });
const stop = (task, id) => ({ ...task, action: 'stop', watch: id });

async function firstError(student, task, choice = 1) {
  const learner = await study(student, task);
  await learner.act('explore');
  await learner.choose(0);
  await learner.choose(choice);
  return learner;
}

test('IT-A09 观察按人去重，只统计启用后的本课首轮误选，重启后两个消费者只能提交一份教案', async t => {
  const open = restartable(t);
  const store = open();
  const { teacher, task, student, code, register } = await classroom(t, { store });
  const second = await register('second_voice', code);
  const existing = await firstError(student, task);
  const armed = await teacher(watch, arm(task, 2));
  assert.equal(armed.watch.count, 0);
  await denied(teacher(watch, arm(task, 2)), 409);
  await denied(teacher(generate, dataOf(task)), 409);
  await denied(student(watch, stop(task, armed.watch.id)), 403);
  await existing.choose(1);
  await existing.choose(1);
  assert.equal((await teacher(watchState, task)).watch.count, 1);
  assert.equal((await store.get('SELECT count(*) n FROM plan_outbox')).n, 0);
  await firstError(second, task);
  assert.equal((await teacher(watchState, task)).watch.status, 'queued');
  await teacher('/logout', { all: true });
  const reopened = open();
  const infer = fixture();
  const a = createService({ store: reopened, infer });
  const b = createService({ store: reopened, infer });
  assert.deepEqual(await Promise.all([a.drain(), b.drain()]), [true, false]);
  assert.equal(infer.seen.length, 0);
  assert.equal(await a.drain(), false);
  assert.equal((await reopened.get('SELECT count(*) n FROM lesson_plans')).n, 1);
  assert.equal((await reopened.get('SELECT count(*) n FROM watch_evidence')).n, 0);
  assert.equal((await reopened.get('SELECT count(*) n FROM lesson_watches')).n, 0);
  const record = await reopened.get('SELECT * FROM lesson_plans');
  const data = reopened.open('plan:' + record.id, record.payload);
  assert.equal(data.trigger.count, 2);
  assert.equal(data.trigger.focus, 'point');
  assert.equal(data.status, 'pending');
  assert.equal(data.plan.focus, 'point');
  assert.ok(await reopened.verify());
});

test('IT-A10 已领取的备课工作遇到撤销授权时停止，不消耗下一轮推理，也不保存过期结果', async t => {
  let release, started;
  const modelStarted = new Promise(resolve => { started = resolve; });
  const infer = fixture(async request => {
    await new Promise(resolve => { release = resolve; started(); });
    return reply(request);
  });
  const { teacher, student, task, invoke, store } = await classroom(t, { infer });
  const rule = await teacher(watch, arm(task, 1, true));
  await firstError(student, task);
  const running = invoke.drain();
  await modelStarted;
  await denied(teacher(watch, stop(task, randomUUID())), 409);
  assert.equal((await teacher(watchState, task)).watch.status, 'preparing');
  await teacher(watch, stop(task, rule.watch.id));
  release();
  await running;
  assert.equal(infer.seen.length, 1);
  assert.equal((await teacher(overview, task)).latest, null);
  assert.equal((await store.get('SELECT count(*) n FROM plan_outbox')).n, 0);
});

test('IT-A11 提交作答与通知同一事务，模拟队列写失败后重试；任务关闭、禁用在线服务和观察过期都会撤销授权', async t => {
  const { student, teacher, task, store, invoke, advance } = await classroom(t, { infer: fixture() });
  const { act, choose } = await study(student, task);
  await act('explore');
  await choose(0);
  await teacher(watch, arm(task, 1, true));
  store.db.exec("CREATE TRIGGER stop_queue BEFORE INSERT ON plan_outbox BEGIN SELECT RAISE(ABORT,'test-rollback'); END");
  await assert.rejects(choose(1), /test-rollback/);
  assert.equal((await store.get('SELECT count(*) n FROM watch_evidence')).n, 0);
  assert.equal((await store.get('SELECT count(*) n FROM agent_traces')).n, 0);
  store.db.exec('DROP TRIGGER stop_queue');
  await choose(1);
  await teacher('/settings', { mode: 'ask', allowInference: false, memory: false, pace: 'normal', goal: 'course' });
  assert.equal(await invoke.drain(), false);
  await denied(teacher(watch, arm(task, 1, true)), 403);
  await teacher(watch, arm(task));
  await choose(1);
  await teacher('/rooms/assign', { ...task, action: 'close' });
  assert.equal((await teacher(watchState, task)).watch, null);
  await denied(teacher(watch, arm(task)), 409);
  await teacher('/rooms/assign', { ...task, action: 'publish' });
  await teacher(watch, arm(task));
  await choose(1);
  advance(7 * day + 1);
  await invoke.drain();
  assert.equal((await store.get('SELECT count(*) n FROM lesson_watches')).n, 0);
  assert.equal((await store.get('SELECT count(*) n FROM lesson_plans')).n, 0);
});

test('IT-A12 租约到期可重领；观察只允许检索触发的疑点，模型不能改成另一个主题', async t => {
  const infer = fixture();
  const { teacher, student, task, store, invoke, advance } = await classroom(t, { infer });
  await teacher(watch, arm(task, 1, true));
  await firstError(student, task, 2);
  await store.run('UPDATE plan_outbox SET lease=?,available=?,attempts=1', randomUUID(), Date.now() + 44_000);
  assert.equal(await invoke.drain(), false);
  advance(46_000);
  assert.equal(await invoke.drain(), true);
  const record = (await teacher(overview, task)).latest;
  assert.equal(record.trigger.focus, 'gap');
  assert.equal(infer.seen.length, 1);
  assert.equal(record.fallback, 'invalid');
  assert.equal(record.plan.focus, 'gap');
  assert.equal(record.plan.model, null);
  await denied(teacher(watch, arm(task)), 409);
  assert.equal((await store.get('SELECT count(*) n FROM plan_outbox')).n, 0);
});
test('IT-A13 数据库不可用时就绪探针返回 503，存活检查和静态前端不依赖外部推理', async t => {
  const store = createStore();
  const server = createPlatformServer({ store, base: '/promaic' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); store.close(); });
  const get = route => fetch('http://127.0.0.1:' + server.address().port + '/promaic/' + route);
  assert.deepEqual(await (await get('api/ready')).json(), { ready: true });
  await store.run("DELETE FROM settings WHERE id='check'");
  const failed = await get('api/ready');
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { ready: false });
  assert.equal((await get('api/health')).status, 200);
  assert.equal((await get('agent-flow.js')).status, 200);
});
