import assert from 'node:assert/strict';
import test from 'node:test';
import { lessons, lessonById } from '../../code/core_engine/tutor/curriculum.js';
import { buildReturnCheck, discussionProblem, gradeReturnCheck, returnContrast } from '../../code/core_engine/tutor/return-check.js';
import { planDiscussion } from '../../code/core_engine/tutor/discussion.js';
import { courseware } from '../../code/backend/platform/materials.js';
import { suggestMaterial } from '../../code/core_engine/tutor/route-material.js';
import { studyPlan } from '../../code/core_engine/tutor/path.js';

function member(judgement, focus = 'point') {
  return { handle: 'private_learner', latest: { id: 'private-run', check: { result: { judgement, focus } } } };
}

test('UT-B01 从每人的最近一轮选讨论方向，只统计已提交两步的回访，投屏内容不含个人信息', () => {
  const plan = rows => planDiscussion(lessonById('values'), rows);
  const pending = [{}, { first: member('both').latest }, { latest: { check: { stage: 'why' } } }];
  assert.equal(plan(pending).board, null);
  const rows = [...pending, member('reason', 'gap'), member('both'), member('both'), member('calculation')];
  const result = plan(rows);
  assert.deepEqual(result.totals, { reason: 1, calculation: 1, retry: 0, both: 2 });
  assert.match(result.basis, /已交 4 人中，有 1 人/);
  assert.match(result.board.title, /解释/);
  assert.match(result.board.exercise.text, /没有定义/);
  assert.doesNotMatch(JSON.stringify(result.board), /已交|私有|private|latest|选了|答错|人数/);
  assert.match(plan([...rows, member('calculation')]).board.title, /结果/);
  assert.match(plan([...rows, member('retry'), member('retry')]).board.title, /条件/);
  assert.match(plan([member('both')]).board.title, /换个条件/);
});

test('UT-B02 九课各两种复习重点、四种讨论路径和全部 20 组投屏参数，答案和两种解释可区分', () => {
  for (const { id } of lessons) for (const focus of ['point', 'gap']) {
    for (const mode of ['both', 'reason', 'calculation', 'retry']) {
      for (let i = 0; i < 20; i++) {
        const exercise = discussionProblem(id, focus, mode, i);
        assert.equal(new Set(exercise.options).size, 2);
        assert.ok(exercise.options[exercise.key]);
        assert.ok(exercise.text.length > 10 && exercise.explanation.length > 10);
        if (mode === 'calculation') assert.equal(exercise.answer, exercise.options[exercise.key]);
        else assert.notEqual(exercise.answer, exercise.options[exercise.key]);
      }
    }
  }
});

test('UT-B03 每节的两个疑点都能定位真实课件和有效讲解，独立作答及暂停帮助时不发建议', () => {
  for (const { id: lesson } of lessons) for (const focus of ['point', 'gap']) {
    const pages = courseware(lesson);
    const practice = { lesson, phase: 'practice', coach: { status: 'invite', focus } };
    const suggest = (run, check = null, mode = 'ask') => suggestMaterial(run, check, pages, { mode });
    const page = suggest(practice);
    assert.ok(page);
    assert.equal(pages[page.scene].kind, page.kind);
    if (page.kind !== 'simulation') assert.ok(page.track && pages[page.scene].tracks[page.track - 1]?.file);
    assert.equal(suggest({ ...practice, phase: 'verification' }), null);
    assert.equal(suggest(practice, null, 'off'), null);
    assert.equal(suggest(practice, null, 'manual'), null);
    const complete = { lesson, phase: 'complete', result: { firstPass: true } };
    assert.equal(suggest(complete, { result: { judgement: 'both' } }), null);
    const route = suggest(complete, { result: { judgement: 'reason', focus } });
    assert.equal(route.scene, page.scene);
    assert.equal(route.reason, 'return');
  }
});

test('UT-B04 学生推迟回访后，首页不会再催同一次复习，也不会通过先修课建议绕回该任务', () => {
  const row = { id: 'past', lesson: 'values', room: null, round: 0, result: { firstPass: false, reviewAt: 1 },
    check: { stage: 'ready', due: 100, revision: 1 } };
  const plan = now => studyPlan([row], [], { memory: true, mode: 'ask' }, now);
  assert.equal(plan(99).review, 0);
  assert.notEqual(plan(99).recommendation.lesson, row.lesson);
  assert.equal(plan(100).review, 1);
  assert.equal(plan(100).reviews[0].suggest, true);
});

function response(task, selected, why) {
  return { task, selected, why, result: gradeReturnCheck(task, selected, why) };
}

function checkReasons(id, task, count) {
  const { answer, why } = task;
  for (const [i, label] of why.options.entries()) {
    if (i === why.key) continue;
    const record = response(task, answer.key, i);
    const contrast = returnContrast(id, record);
    const discussion = discussionProblem(id, task.focus, 'reason', count, contrast);
    // The class gets fresh numbers. The competing explanations must keep their meaning.
    assert.notEqual(discussion.text, task.text);
    assert.equal(discussion.options[1 - discussion.key], label);
    assert.equal(discussion.options[discussion.key], why.options[why.key]);
  }
}

test('UT-B05 九课回访的每个错误理由都能对应到换参辨析题，改变选项顺序不改变含义', () => {
  for (const { id } of lessons) for (const focus of ['point', 'gap']) {
    for (let i = 0; i < 42 * 6 * 6; i++) checkReasons(id, buildReturnCheck(id, focus, i), i + 1);
  }
});

function contrastPlan(records) {
  const rows = records.map(({ result }, id) => ({ latest: { id, check: { result } } }));
  const contrasts = new Map(records.map((record, id) => [id, returnContrast('values', record)]));
  return planDiscussion(lessonById('values'), rows, contrasts);
}

test('UT-B06 同一结论配不同理由时按实际选择统计，平票提示教师，旧题不猜选项', () => {
  const task = buildReturnCheck('values', 'point', 7);
  const other = buildReturnCheck('values', 'point', 511);
  const point = response(task, task.answer.key, task.why.options.findIndex(x => x.startsWith('单独规定')));
  const gap = t => response(t, t.answer.key, t.why.options.findIndex(x => x.startsWith('只要曲线')));
  const before = gap(task);
  assert.notEqual(before.why, gap(other).why);
  const majority = contrastPlan([point, before, gap(other)]);
  assert.match(majority.basis, /其中 2 人/);
  assert.ok(majority.board.exercise.options.includes(task.why.options[before.why]));
  assert.ok(!majority.board.exercise.options.includes(task.why.options[point.why]));
  assert.match(contrastPlan([point, before]).basis, /并列/);
  assert.deepEqual(contrastPlan([point, before]), contrastPlan([before, point]));
  const old = { ...before, task: { ...task, text: '旧版题干' } };
  assert.equal(returnContrast('values', old), undefined);
  assert.doesNotMatch(contrastPlan([old]).basis, /单独规定|只要曲线/);
  assert.equal(returnContrast('values', { ...old, task: { version: 2 } }), undefined);
  assert.equal(returnContrast('values', { task, selected: 0 }), undefined);
  assert.equal(returnContrast('values', response(task, task.answer.key, task.why.key)), undefined);
});

test('UT-B07 错误结论与正确理由核对数字，结论和理由都错时先核对理由', () => {
  const task = buildReturnCheck('values', 'point', 7);
  const none = task.answer.options.indexOf('不存在');
  const error = task.why.options.findIndex(x => x.startsWith('只要曲线'));
  const alt = contrastPlan([response(task, none, task.why.key)]).board.exercise;
  assert.equal(alt.options[1 - alt.key], '不存在');
  const wrong = contrastPlan([response(task, none, error)]).board;
  assert.match(wrong.title, /条件/);
  assert.equal(wrong.exercise.options[1 - wrong.exercise.key], task.why.options[error]);
  assert.equal(returnContrast('values', { ...response(task, none, error), why: -1 }), undefined);
});
