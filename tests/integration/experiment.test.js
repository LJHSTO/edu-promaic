import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { lessonById } from '../../code/core_engine/tutor/curriculum.js';
import { average, oneStep, twoSteps, distinguished } from '../fixtures/lab.js';
import { fixture } from '../fixtures/agent-tools.js';
import { testCourse, profile, studySession } from '../fixtures/experiment-course.js';

const denied = (promise, status) => assert.rejects(promise, { status });
const runWith = async (t, options) => {
  const course = await testCourse(options);
  t.after(course.finish);
  return course;
};

function toolReply(request) {
  const names = request.tools.map(row => row.function.name);
  const tool = (name, args) => ({ name, args, model: 'fixture', id: randomUUID() });
  if (names.includes('form_rule')) return tool('form_rule', average);
  if (names.includes('suggest_experiment')) return tool('suggest_experiment', { id: 'p0', approach: 'predict' });
  return tool('preview_experiment', { id: 'p0' });
}

test('IT-X01 课件提交、学生自选条件、教师端轨迹与另一台设备读到同一结果', async t => {
  const infer = fixture(toolReply);
  const { begin, again, traces, register, code } = await runWith(t, { infer });
  const { set, lab, id } = await begin();
  const other = await register('another_student', 'student', code);
  await denied(other('study/read', { run: id }), 404);
  const initial = await set(oneStep);
  assert.equal(initial.plan.provider, 'local');
  assert.equal(infer.seen.length, 0);
  await lab('labOpen');
  await lab('labChoose');
  const revised = await lab('labSample', { input: [1, 0] });
  assert.deepEqual([revised.trial.before, revised.trial.after], [1, 2]);
  const secondDevice = await again();
  const resumed = await secondDevice('study/read', { run: id });
  assert.deepEqual(resumed.experiment, revised);
  assert.equal(resumed.parameters['1-1'], 0);
  await lab('labChoose');
  const found = await lab('labSample', { input: [3, 1] });
  assert.deepEqual(found.trial.values, [18, 6]);
  const operations = await traces();
  assert.equal(operations.summary.interventions, 1);
  assert.equal(operations.rows.find(row => row.reason === 'TRIAL_REVISED').experiment.previousLength, 1);
  assert.ok(operations.graphs.experiment.some(row => row.join('/') === 'execute/choose'));
  assert.doesNotMatch(JSON.stringify(operations), /test_member|another_student|"input":\[3,1\]/);
  assert.equal((await lab('labDismiss')).card, null);
});

test('IT-X02 客户端不能自报实验结论、越页提交、提前看结果或通过老事件绕过成组记录', async t => {
  const { begin } = await runWith(t);
  const { lab, send, set, current } = await begin();
  await denied(lab('labSample', { input: [9, 1] }), 400);
  await denied(lab('labSample', { input: [0.2, 0.03] }), 400);
  await denied(lab('labSample', { input: [2, 1], value: 9 }), 400);
  await denied(lab('labSample', { input: [2, 1], scene: 0 }), 409);
  await denied(lab('labTarget', { goal: 'rise' }), 400);
  await denied(lab('labCompose', { formula: { ...average, operator: 'other' } }), 400);
  await denied(lab('labConsider'), 409);
  await denied(lab('labOpen'), 409);
  await denied(lab('labPredict', { answer: 'same' }), 409);
  await denied(lab('parameter', { index: 1, value: 1 }), 409);
  await set(twoSteps, false);
  const { revision } = current().summary;
  const key = randomUUID();
  const event = { action: 'labConsider', scene: 1 };
  const saved = await send(event, key, revision);
  const replayed = await send(event, key, revision);
  assert.deepEqual(saved, replayed);
  assert.equal(saved.summary.proactive, 1);
  assert.doesNotMatch(JSON.stringify(saved.experiment), /"values"|"visits"/);
  await denied(send(event, randomUUID(), revision), 409);
  await denied(send({ action: 'labChoose', scene: 1 }, key, revision), 409);
  await denied(send({ action: 'labChoose', scene: 1 }, randomUUID(), revision + 1), 409);
});

test('IT-X03 文字需授权与二次确认。原文不写入课程详情、轨迹或后续选路请求', async t => {
  const infer = fixture(toolReply);
  const { begin, store, student, traces } = await runWith(t, { infer });
  const { lab, set, id } = await begin();
  const claim = '我猜可以把内层导数和外层导数取平均';
  await student('settings', { ...profile, allowInference: false });
  await denied(lab('labRule', { claim }), 403);
  await denied(lab('labOnline', { enabled: true }), 403);
  await student('settings', profile);
  await denied(lab('labRule', { claim: '我的手机号是13800138000' }), 400);
  assert.equal(infer.seen.length, 0);
  const proposed = await lab('labRule', { claim });
  assert.match(proposed.proposed, /平均/);
  assert.equal(proposed.goal.kind, 'discover');
  assert.equal((await lab('labConfirm')).goal.kind, 'custom');
  await denied(lab('labConfirm'), 409);
  await lab('labOnline', { enabled: true });
  const result = await set([[1, 0.5], [1.5, 0.25]]);
  assert.equal(result.plan.provider, 'fixture');
  assert.equal(infer.seen.length, 3);
  assert.ok(!JSON.stringify(infer.seen.slice(1)).includes(claim));
  const { detail } = await store.get('SELECT detail FROM runs WHERE id=?', id);
  assert.ok(!JSON.stringify(store.open('run:' + id, detail)).includes(claim));
  const logs = await traces();
  assert.ok(!JSON.stringify(logs).includes(claim));
  const execution = logs.rows.find(row => row.action === 'labConsider');
  assert.equal(execution.route, 'online');
  assert.deepEqual(execution.spans.map(span => span.name),
    ['design_experiments', 'choose_experiment', 'verify_experiment', 'choose_experiment', 'verify_experiment']);
});

test('IT-X04 撤销模型权限、关闭、手动和自由探索阻止自动推理。切换页面后原建议不能采用', async t => {
  const infer = fixture(toolReply);
  const { student, begin } = await runWith(t, { infer });
  const { lab, set, act } = await begin();
  await lab('labOnline', { enabled: true });
  await set(oneStep, false);
  await student('settings', { ...profile, mode: 'manual' });
  await denied(lab('labConsider'), 409);
  await student('settings', { ...profile, mode: 'off' });
  await denied(lab('labHelp'), 403);
  const silent = await lab('labSample', { input: [1, 0] });
  assert.deepEqual(silent.rules, []);
  assert.equal(silent.plan, null);
  await student('settings', { ...profile, allowInference: false });
  assert.equal((await lab('labHelp')).plan.provider, 'local');
  assert.equal(infer.seen.length, 0);
  await act('page', { scene: 0 });
  await denied(lab('labPredict', { answer: 'same' }), 409);
  assert.equal((await lab('page')).card, null);
  await lab('labTarget', { goal: 'free' });
  const changed = await set(oneStep);
  assert.equal(changed.reason, 'FREE_EXPLORATION');
  assert.equal(changed.pending, false);
  assert.equal(infer.seen.length, 0);
});

test('IT-X05 学生追问数值与提醒依据，文字静默明确生效，手动仍能请求', async t => {
  const { begin } = await runWith(t);
  const { lab, set, act } = await begin();
  await set(oneStep);
  const ask = async text => (await act('ask', { text })).messages.at(-1);
  assert.match((await ask('为什么提醒我？')).text, /不止一种算法/);
  const reading = await ask('刚才两次读数差多少？');
  assert.match(reading.text, /相差 1/);
  assert.deepEqual(reading.table.rows, [[1, 1.5, 3], [1, 2, 4]]);
  assert.match((await ask('第一组呢？')).text, /第 1 次/);
  assert.match((await ask('我想自己试')).text, /安静/);
  const muted = await lab('labSample', { input: [1, 0] });
  assert.equal(muted.reason, 'LAB_MUTED');
  assert.ok((await lab('labHelp')).card);
  await lab('labResume');
  assert.equal((await set(distinguished)).reason, 'DISTINGUISHED');
});

test('IT-X06 进入独立题后所有实验操作关闭，个人复习可重开实验，班级进度与首次成绩独立', async t => {
  const { begin, student, task } = await runWith(t);
  const { lab, act, id } = await begin(true);
  const answer = choice => act('answer', { choice });
  const { questions } = lessonById('chain');
  for (const i of [0, 1, 2]) await answer(questions[i].correct);
  await denied(lab('labSample', { input: [1, 0] }), 409);
  await denied(lab('labHelp'), 409);
  const first = await answer(questions[3].correct);
  assert.equal(first.summary.result.firstPass, true);
  await denied(student('study/start', { ...task, withExperiment: true, reviewOf: id }), 400);
  const review = await studySession(student, { ...task, room: null, reviewOf: id, withExperiment: true });
  assert.equal((await review.set(oneStep)).card.stage, 'invite');
  const next = await review.act('answer', { choice: questions[0].correct });
  assert.equal(next.summary.task, 4);
  assert.equal(next.summary.phase, 'practice');
  assert.equal((await student('study/read', { run: id })).summary.result.firstPass, true);
});

test('IT-X07 试算取消不写入引导，重试从最后提交的两组参数出发', async t => {
  const { promise, resolve } = Promise.withResolvers();
  const infer = fixture((_, signal) => new Promise((ok, reject) => {
    resolve();
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  const { student, begin } = await runWith(t, { infer });
  const { lab, send, set, id } = await begin();
  await lab('labOnline', { enabled: true });
  await set(oneStep, false);
  const eventId = randomUUID();
  const pending = send({ action: 'labConsider', scene: 1 }, eventId);
  await promise;
  assert.equal((await student('study/cancel', { run: id, eventId })).cancelled, true);
  await denied(pending, 409);
  await lab('labOnline', { enabled: false });
  const resumed = await lab('labHelp');
  assert.equal(resumed.card.size, 1);
  assert.equal(resumed.plan.provider, 'local');
});
