import assert from 'node:assert/strict';
import test from 'node:test';
import { createClassroom } from '../../code/backend/classroom.js';
import { previewStrategy } from '../../code/backend/strategy-preview.js';
import { ActiveDecisionEngine } from '../../code/core_engine/index.js';
import { adaptDecision, collectEvidence } from '../../code/core_engine/learning_agent/diagnosis.js';
import { buildProbe, evaluateProbe } from '../../code/core_engine/learning_agent/probes.js';

function lesson() {
  let clock = 1700000000000;
  const room = createClassroom({ now: () => clock });
  room.publish();
  let current = room.createSession();
  return {
    get session() { return current; },
    get teacher() { return room.teacherOverview(); },
    advance(seconds) { clock += seconds * 1000; },
    async act(action, params = {}) {
      const { id, revision } = current;
      current = await room.submit(id, { eventId: 'evt-' + revision, revision, action, ...params });
      return current;
    }
  };
}

test('UT-AG01 跨任务误选会改变时机，授权、冷却、次数和独立作答优先', () => {
  const engine = new ActiveDecisionEngine();
  const evidence = { latest: 'point', prior: 'point', previous: null, earlier: null };
  const first = adaptDecision(engine.evaluate({ consecutiveErrors: 1 }), evidence, 1);
  assert.equal(first.action, 'INTERVENE');
  assert.equal(first.diagnosis.code, 'CROSS_TASK_MATCH');
  assert.equal(first.diagnosis.baseline, 'SILENCE');
  for (const guard of [{ userOptedOut: true }, { inProtectedAssessment: true }, { isActivelyWorking: true },
    { interventionsUsed: 2 }, { secondsSinceLastIntervention: 59 }]) {
    const baseline = engine.evaluate({ ...guard, consecutiveErrors: 1 });
    const result = adaptDecision(baseline, evidence, 1);
    assert.equal(result.action, 'SILENCE');
    assert.equal(result.reasonCode, baseline.reasonCode);
  }
});

test('UT-AG02 单次误选须等待，两次相同和两次不同分流，来回切换时主动澄清', async () => {
  for (const [choices, action, focus] of [
    [['a'], 'silent', null], [['a', 'a'], 'grounded', 'point'], [['a', 'c'], 'silent', null],
    [['c', 'a', 'c'], 'grounded', 'contrast'], [['c', 'c'], 'grounded', 'gap']
  ]) {
    const { attempts } = await previewStrategy({ prediction: 'none', choices });
    const last = attempts.at(-1);
    assert.equal(last.outcome, action);
    assert.equal(last.diagnosis.focus, focus);
  }
});

test('UT-AG03 拒绝、已给线索、暂停和小检查后只对新尝试判断', () => {
  const earlier = [
    { phase: 'practice', action: 'predict', prediction: 'point' },
    { phase: 'practice', action: 'answer', pattern: 'point' }
  ];
  for (const boundary of [{ action: 'defer' }, { action: 'answer', hintLevel: 1 }, { action: 'consult' },
    { action: 'toggle-help' }, { action: 'probe' }, { action: 'dismiss-probe' }]) {
    const evidence = collectEvidence([...earlier, { ...boundary, phase: 'practice' }], { pattern: 'gap' });
    assert.deepEqual(evidence, { prior: null, latest: 'gap', previous: null, earlier: null, afterSupport: true });
  }
});

test('UT-AG04 同样选点值，图像证据改变检查内容，学生可以撤回系统的初判', async () => {
  const lessonA = lesson();
  await lessonA.act('predict', { prediction: 'point' });
  const proposed = await lessonA.act('answer', { choice: 'a' });
  assert.equal(proposed.invitation, true);
  assert.equal(proposed.result.usedHint, false);
  const [, before] = lessonA.teacher.sessions[0].timeline;
  assert.deepEqual(before.agent.tools, []);
  await assert.rejects(lessonA.act('redirect', { focus: 'point' }), { status: 409 });
  const revised = await lessonA.act('redirect', { focus: 'domain' });
  assert.equal(revised.coaching.task.id, 'domain');
  assert.equal(revised.coaching.diagnosis.code, 'LEARNER_CORRECTION');
  assert.equal(revised.hint.citations[0].id, 'function-limits-v1/question-the-hole');
  assert.equal(lessonA.teacher.outreach.started, 1);
  assert.equal(lessonA.teacher.outreach.accepted, 1);
  const lessonB = lesson();
  await lessonB.act('predict', { prediction: 'stable' });
  assert.equal((await lessonB.act('answer', { choice: 'a' })).coaching, null);
  assert.equal((await lessonB.act('answer', { choice: 'a' })).coaching.task.id, 'domain');
});

test('UT-AG05 小检查只允许两步。成功退场、错后换工具、未解暂停，输入结果不能篡改题目', async () => {
  const { task } = await buildProbe('point');
  for (const key of ['answer', 'next', 'tool']) assert.equal(key in task, false);
  const first = await evaluateProbe(task, 0, 1);
  assert.equal(first.status, 'switch');
  assert.equal(first.next.task.id, 'point-table');
  assert.deepEqual(first.next.task.table.rows[1], ['移动后', 2.99, 2, 3.01]);
  assert.equal((await evaluateProbe(first.next.task, 0, 2)).status, 'withdraw');
  assert.equal((await evaluateProbe(first.next.task, 1, 2)).status, 'pause');
  const domain = await buildProbe('domain');
  assert.deepEqual(domain.task.table.rows[0], ['u(t)', 7.9, '无定义', 8.1]);
  domain.task.table.rows[0][2] = '假数据';
  assert.equal((await buildProbe('domain')).task.table.rows[0][2], '无定义');
  assert.equal((await evaluateProbe(domain.task, 1, 2)).status, 'pause');
  await assert.rejects(buildProbe('outside-course'));
});

test('UT-AG06 小检查答对不等于原题正确，也不代表换题首次通过', async () => {
  const l = lesson();
  await l.act('predict', { prediction: 'point' });
  await l.act('answer', { choice: 'a' });
  await l.act('help');
  await l.act('probe', { response: 0 });
  const withdrawn = await l.act('probe', { response: 0 });
  assert.equal(withdrawn.result.practiceAttempts, 1);
  assert.equal(withdrawn.phase, 'practice');
  assert.equal(withdrawn.hint, null);
  const independent = await l.act('answer', { choice: 'b' });
  assert.equal(independent.coaching, null);
  for (const [action, params] of [['probe', { response: 1 }], ['help'], ['redirect', { focus: 'point' }]]) {
    await assert.rejects(l.act(action, params), { status: 409 });
  }
  await l.act('answer', { choice: 'a' });
  await l.act('answer', { choice: 'c' });
  assert.equal(l.session.result.firstPass, false);
  assert.deepEqual(l.teacher.outreach, {
    started: 1, invited: 1, accepted: 1, deferred: 0, switched: 1, withdrawn: 1, submitted: 1, verified: 0
  });
});

test('UT-AG07 显式暂缓后等待新证据，主动机会耗尽后仍允许学生自己求助', async () => {
  const l = lesson();
  await l.act('predict', { prediction: 'gap' });
  await l.act('answer', { choice: 'c' });
  await l.act('defer');
  l.advance(59);
  await l.act('answer', { choice: 'c' });
  assert.equal(l.session.hint, null);
  l.advance(1);
  await l.act('answer', { choice: 'c' });
  assert.equal(l.session.coaching.task.id, 'gap');
  await l.act('dismiss-probe');
  l.advance(65);
  await l.act('answer', { choice: 'c' });
  await l.act('answer', { choice: 'c' });
  assert.equal(l.session.coaching, null);
  assert.equal(l.teacher.sessions[0].timeline.at(-1).agent.reason, 'BUDGET_EXHAUSTED');
  assert.ok((await l.act('help')).hint);
});

test('UT-AG08 预测与复查只接受合法字段、正确阶段和未完成的活动', async () => {
  const l = lesson();
  for (const [action, payload] of [
    ['predict', { prediction: 'bad' }], ['probe', { response: '1' }], ['redirect', { focus: 'solution' }],
    ['help', { prediction: 'point' }], ['answer', { choice: 'a', response: 0 }]
  ]) await assert.rejects(l.act(action, payload), { status: 400 });
  await assert.rejects(l.act('probe', { response: 0 }), { status: 409 });
  await l.act('set-mode', { mode: 'manual' });
  await assert.rejects(l.act('predict', { prediction: 'gap' }), { status: 409 });
  for (let i = 0; i < 3; i++) await l.act('answer', { choice: 'a' });
  assert.equal(l.session.hint, null);
  assert.equal(l.teacher.outreach.started, 0);
});
