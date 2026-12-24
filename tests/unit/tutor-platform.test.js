import test from 'node:test';
import assert from 'node:assert/strict';
import { lessons, patternFor, catalog } from '../../code/core_engine/tutor/curriculum.js';
import { initialRun, transition, summaryOf, present } from '../../code/core_engine/tutor/session.js';
import { courseFor, reviewAfter } from '../../code/core_engine/tutor/review.js';
import { historyFor, studyPlan } from '../../code/core_engine/tutor/path.js';
import { runTutor, teacherSuggestion } from '../../code/core_engine/tutor/coach.js';
import { literalFocus } from '../../code/core_engine/tutor/rationale.js';

const day = 86_400_000;
const now = Date.UTC(2026, 11, 17);
const student = { memory: true, goal: 'course', mode: 'auto' };

function fixture(overrides = {}) {
  const run = initialRun({ id: 'test', lesson: 'limits', room: null, round: 0, seed: 49, ...overrides }, now);
  const ctx = { run, now, mode: 'auto' };
  const act = (action, data) => transition(ctx, { action, ...data });
  const answer = (choice, data) => act('answer', { choice, ...data });
  return { ctx, run, act, answer };
}

test('UT-P01 九课和每种生成参数都有一个正确项和两种不同的误选观测，刷新不会换题', () => {
  assert.equal(catalog.length, 9);
  for (const unit of lessons) {
    for (let seed = 0; seed < 264; seed++) {
      const run = { lesson: unit.id, seed, round: 2 };
      const questions = courseFor(run).questions;
      assert.deepEqual(questions, courseFor(run).questions);
      for (const q of questions) {
        assert.equal(new Set(q.options).size, 3);
        assert.equal(new Set(q.options.map((_, i) => patternFor(q, i))).size, 3);
      }
      assert.notEqual(questions[4].text, questions[5].text);
    }
  }
});

test('UT-P02 逐课走完预测、同类误选、小检查失败、切换、停下、练习、独立题和回顾', async () => {
  for (const unit of lessons) {
    const { run, answer, act } = fixture({ lesson: unit.id });
    const q = unit.questions;
    await answer(q[0].primary);
    await answer(q[1].primary);
    assert.equal(run.coach.reason, 'CROSS_TASK_MATCH');
    await act('accept');
    assert.equal(run.coach.status, 'deliver');
    const ok = () => unit.id === 'limits' ? Number(run.coach.step === 1) : unit.activities[Number(run.coach.activity.id)].correct;
    await act('probe', { response: 1 - ok() });
    assert.equal(run.coach.status, 'switch');
    await act('probe', { response: 1 - ok() });
    assert.equal(run.coach.status, 'pause');
    await answer(q[1].correct);
    assert.equal(present(run, student).messages.length, 0);
    await answer(q[2].correct);
    assert.equal(run.phase, 'verification');
    await answer(q[3].correct);
    assert.equal(run.result.firstPass, true);
    assert.equal(run.result.reviewAt, now + day);
    assert.equal(present(run, student).review.length, 4);
    assert.equal(summaryOf(run).switched, true);
  }
});

test('UT-P03 正确选项与理由冲突只邀请，理由原文不留存，否定误解与不确定分流', async () => {
  const cases = [
    ['极限就是点值', 'high', 'RATIONALE_CONFLICT'],
    ['极限不是点值', 'high', null],
    ['我先看附近的值', 'low', 'LOW_CONFIDENCE'],
    ['两侧的趋势相同', 'high', null]
  ];
  for (const [rationale, confidence, reason] of cases) {
    const { run, answer, act } = fixture();
    await answer(1);
    const event = await answer(1, { rationale, confidence });
    assert.equal(event.correct, true);
    assert.equal(run.coach?.reason ?? null, reason);
    assert.equal(JSON.stringify(run).includes(rationale), false);
    if (reason) await act('continue');
    assert.equal(run.task, 2);
    assert.equal(summaryOf(run).wrong, 0);
  }
  assert.equal(literalFocus('limits', '分母为零所以极限不存在'), 'gap');
});

test('UT-P04 推理服务的分类必须引用学生原文和课内来源，停用及独立阶段均不请求推理', async () => {
  let calls = 0;
  const infer = async input => {
    calls++;
    return { source: input.sources[0].id, message: '坐标直接代表极限', tool: 'point', model: 'fixture' };
  };
  for (const [mode, rationale, expected] of [['auto', '这里纵坐标直接代表极限', true], ['auto', '我计算了两边的趋势', false],
    ['manual', '这里纵坐标直接代表极限', false], ['off', '这里纵坐标直接代表极限', false]]) {
    const { ctx, answer, run } = fixture();
    Object.assign(ctx, { mode, infer });
    await answer(1);
    await answer(1, { rationale });
    assert.equal(run.pendingNext, expected);
    if (expected) assert.equal(run.coach.diagnosis.evidence.model, 'fixture');
  }
  const { run } = fixture();
  run.phase = 'verification';
  const result = await runTutor({ run, event: { action: 'ask' }, mode: 'auto', infer });
  assert.equal(result.receipt.reason, 'PROTECTED_ASSESSMENT');
  assert.equal(calls, 2);
});

test('UT-P05 误选理由与本次选择相符时提前询问，学生改查约分、拒绝和反馈后尊重冷却', async () => {
  const { ctx, answer, run, act } = fixture();
  await answer(1);
  await answer(0, { rationale: '我只看点值' });
  assert.equal(run.coach.reason, 'RATIONALE_MATCH');
  await act('redirect', { focus: 'domain' });
  assert.equal(run.coach.activity.id, 'domain');
  await act('feedback', { value: 'early' });
  ctx.preference = 'more-time';
  ctx.now += 61_000;
  await answer(0);
  const early = await answer(0);
  assert.equal(early.receipt.reason, 'MORE_TIME');
  ctx.now += 60_000;
  await answer(0);
  assert.equal(run.coach.status, 'deliver');
  await act('dismiss');
  ctx.now += 60_000;
  assert.equal((await answer(0)).receipt.reason, 'BUDGET_EXHAUSTED');
  assert.equal(summaryOf(run).feedback, 'early');
});

test('UT-P06 约分、移点、单侧极限等检查在学生正确回应后退出，验证阶段不显示练习对话', async () => {
  for (const lesson of ['limits', 'sides', 'continuity', 'derivative', 'tangent', 'chain']) {
    const { run, answer, act } = fixture({ lesson });
    const unit = courseFor(run);
    await answer(unit.questions[0].correct);
    const wrong = unit.questions[1].primary;
    await answer(wrong);
    await answer(wrong);
    const expected = lesson === 'limits' ? 'domain' : 'point';
    assert.equal(run.coach.focus, expected);
    await act('probe', { response: lesson === 'limits' ? 0 : unit.activities[0].correct });
    assert.equal(run.coach.status, 'withdraw');
    await answer(unit.questions[1].correct);
    await answer(unit.questions[2].correct);
    assert.equal(present(run, student).coach, null);
    assert.deepEqual(present(run, student).messages, []);
  }
});

test('UT-P07 拒收模型越界来源、答案、未知工具和服务错误，保留课包和已记录的提问', async () => {
  const { run, answer, ctx, act } = fixture();
  await answer(0);
  for (const value of [
    { source: 'external' }, { message: '结果为4' }, { message: '4' }, { tool: 'other' }, null
  ]) {
    ctx.infer = async request => {
      if (!value) throw new Error('offline');
      return { tool: 'explain', model: 'fixture', message: '先检查左右两侧', source: request.sources[0].id, ...value };
    };
    const event = await act('ask', { text: '点值究竟表示什么？' });
    assert.equal(run.messages.at(-1).model, null);
    assert.ok(event.receipt.steps.includes('course-fallback'));
  }
});

test('UT-P08 检索当前课及直接先修课，模型只接收本题最近四条消息，教师建议受来源限制', async () => {
  const { ctx, act, run, answer } = fixture({ lesson: 'derivative' });
  const unit = courseFor(run);
  const requests = [];
  ctx.infer = async request => {
    requests.push(request);
    return { model: 'fixture', tool: request.choices[0], message: '从目标两侧的行为出发。', source: request.sources[0].id };
  };
  await answer(2);
  for (let i = 0; i < 4; i++) await act('ask', { text: '两侧的函数值和点值有什么关系？' });
  assert.equal(requests.at(-1).previous.length, 4);
  assert.ok(requests[0].sources.some(item => item.id.startsWith('limits-')));
  assert.equal(run.messages.at(-1).model, 'fixture');
  assert.equal((await teacherSuggestion(unit, {}, ctx.infer)).model, 'fixture');
  assert.equal((await teacherSuggestion(unit, {}, async () => ({}))).model, null);
  assert.equal((await teacherSuggestion(unit, {}, async () => { throw new Error('offline'); })).text, unit.discussion);
});

test('UT-P09 先修与复习计划尊重记忆开关，已截止的班级不会再次推荐', async () => {
  const { run, answer } = fixture();
  for (const index of [1, 1, 0, 0]) await answer(index);
  const row = summaryOf(run);
  assert.equal(row.result.reviewAt, now);
  const room = { id: 'r', assignments: [{ lesson: 'derivative', due: now + day * 2 }] };
  assert.equal(studyPlan([row], [room], student, now).recommendation.lesson, 'limits');
  const off = { ...student, memory: false };
  assert.equal(studyPlan([row], [room], off, now).recommendation.lesson, 'derivative');
  assert.equal(studyPlan([row], [room], off, now + day * 2).recommendation.room, null);
  assert.equal(historyFor(off, run, [row]), null);
  assert.equal(historyFor(student, { lesson: 'derivative' }, [row]).prerequisite.passed, false);
  assert.equal(reviewAfter({ firstPass: true, round: 0 }, now), now + 3 * day);
  assert.equal(reviewAfter({ firstPass: true, round: 5 }, now), now + 14 * day);
  const next = fixture({ id: 'other', round: 1 });
  next.ctx.history = historyFor(student, next.run, [row]);
  await next.answer(1);
  assert.equal(next.run.coach.reason, 'PRIOR_REVIEW');
  await next.act('defer');
  await next.answer(0);
  await next.answer(1);
  assert.equal(next.run.result.firstPass, true);
});
test('UT-P10 九节课的工具按四档间隔重算，差商不除以零，改间隔不会越过检查步骤', async () => {
  const expected = {
    functions: [4.997, 5, 5.003], values: [1.999, 5, 2.001], integral: [0.003, 0, -0.002],
    limits: [7.999, 2, 8.001], sides: [1.999, 6, 5.999], continuity: [3.999, 1, 4.001],
    derivative: [5.999, '无定义', 6.001], tangent: [0.000001, 0, 0.000001], chain: [-0.006, 0, 0.006]
  };
  for (const [lesson, last] of Object.entries(expected)) {
    const { run, act, answer } = fixture({ lesson });
    await answer(0);
    for (const step of [1, 0.1, 0.01, 0.001]) {
      const row = await act('sample', { step });
      assert.ok(row.receipt.steps.includes('sample_neighborhood'));
      assert.equal(run.coach.step, 1);
      assert.equal(run.coach.activity.step, step);
      assert.ok(!Object.hasOwn(run.coach.activity, 'correct'));
    }
    assert.deepEqual(run.coach.activity.table.rows.at(-1).slice(1), last);
    const wrong = ['limits', 'continuity', 'tangent', 'functions'].includes(lesson) ? 0 : 1;
    await act('probe', { response: wrong });
    assert.equal(run.coach.status, 'switch');
    await act('sample', { step: 0.1 });
    await act('probe', { response: 1 - wrong });
    assert.equal(run.coach.status, 'withdraw');
    assert.equal(summaryOf(run).proactive, 0);
  }
});

test('UT-P11 在线选工具或明确请求表格时执行计算，生成失败不会丢掉数表', async () => {
  const { ctx, run, act, answer } = fixture();
  await answer(1);
  ctx.infer = async request => {
    assert.ok(request.choices.includes('sample'));
    return { tool: 'sample', source: request.sources[0].id, model: 'example', message: '看两边的数值变化。' };
  };
  await act('next');
  assert.equal(run.coach.activity.id, 'sample');
  assert.equal(run.messages.at(-1).model, 'example');
  ctx.infer = async () => { throw new Error('scope'); };
  await act('ask', { text: '能用一张表格解释吗？', example: true });
  assert.equal(run.coach.activity.id, 'sample');
  assert.equal(run.messages.at(-1).fallback, 'check');
});

test('UT-P12 学习计划区分临近截止、未完成、复习目标和已完成的先修课', async () => {
  const { run, answer } = fixture();
  await answer(1);
  const row = { ...summaryOf(run), updated: now };
  const room = { id: 'r', assignments: [{ lesson: 'chain', due: now + 300_000 }] };
  const earlier = { ...row, lesson: 'derivative', result: { firstPass: false, reviewAt: now } };
  const user = { ...student, goal: 'review' };
  assert.equal(studyPlan([earlier], [room], user, now).recommendation.lesson, 'chain');
  assert.equal(studyPlan([earlier, row], [room], user, now).recommendation.lesson, 'limits');
  assert.equal(studyPlan([{ ...row, phase: 'verification' }], [], student, now).recommendation.run.id, row.id);
  assert.equal(studyPlan([earlier], [], user, now).recommendation.lesson, 'derivative');
  const neverDue = catalog.map(unit => ({ ...row, lesson: unit.id, result: { firstPass: true, reviewAt: now + day } }));
  assert.equal(studyPlan(neverDue, [], student, now).recommendation, null);
  assert.equal(studyPlan(neverDue, [], student, now + day).review, 9);
});
test('UT-PEER03 浏览过的自学课可以续看，单独提问不抢占即将到期的班级任务或已作答的练习', () => {
  const reading = { id: 'browse', room: null, lesson: 'values', questions: 1, attempted: false, updated: now };
  const practice = { id: 'work', room: null, lesson: 'sides', attempted: true, updated: now - 1000 };
  const room = { id: 'due', assignments: [{ lesson: 'derivative', due: now + 60_000 }] };
  const pick = (rows, rooms) => studyPlan(rows, rooms, student, now).recommendation;
  assert.equal(pick([reading], []).run.id, reading.id);
  assert.equal(pick([reading], [room]).room, room.id);
  assert.equal(pick([reading, practice], []).run.id, practice.id);
});
