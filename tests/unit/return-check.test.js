import assert from 'node:assert/strict';
import test from 'node:test';
import { lessons } from '../../code/core_engine/tutor/curriculum.js';
import { historyFor, studyPlan } from '../../code/core_engine/tutor/path.js';
import { buildReturnCheck, gradeReturnCheck, selectReturnFocus } from '../../code/core_engine/tutor/return-check.js';

const reference = {
  values: (x, k) => 2 * x + k,
  functions: (x, k, gap) => gap ? (k === x ? k + 1 : k) : (k === x ? k + 1 : k) * x + 3,
  limits: x => 2 * x,
  sides: (x, k, gap) => gap || x % 2 ? '不存在' : x + k,
  continuity: (x, k, gap) => gap ? '只改这点做不到' : x + k,
  derivative: x => 2 * x,
  tangent: (x, k, gap) => 2 * x + 3 + (gap ? -1 : 1) * k / 2,
  chain: (x, k, gap) => 2 * k * k * x + (gap ? 6 : 2) * k,
  integral: (x, k, gap) => k * x - (gap ? 2 : 1)
};

test('UT-R01 九节课各两种重点、42 组参数和两处三选一排列都唯一，参考计算与判分一致', () => {
  for (const { id } of lessons) {
    for (const focus of ['point', 'gap']) {
      const keys = new Set();
      for (let n = 0; n < 42 * 6 * 6; n++) {
        const task = buildReturnCheck(id, focus, n);
        assert.equal(new Set(task.answer.options).size, 3);
        assert.equal(new Set(task.why.options).size, 3);
        assert.equal(task.answer.options[task.answer.key], String(reference[id](3 + n % 7, 2 + Math.floor(n / 7) % 6, focus === 'gap')));
        keys.add([task.answer.key, task.why.key].join('/'));
      }
      assert.equal(keys.size, 9);
    }
  }
});

test('UT-R02 四种作答结果分开判定，结论正确、理由错误不能认定两步通过', () => {
  const task = buildReturnCheck('values', 'gap', 1596);
  const x = task.answer.key, y = task.why.key;
  const wrong = n => (n + 1) % 3;
  for (const [outcome, a, b] of [['both', x, y], ['reason', x, wrong(y)], ['calculation', wrong(x), y], ['retry', wrong(x), wrong(y)]]) {
    assert.equal(gradeReturnCheck(task, a, b).judgement, outcome);
  }
});

test('UT-R03 回访按独立题疑点、把握和实际帮助经历选择，关闭记忆或暂停帮助后不主动推送自学计划', () => {
  const row = { lesson: 'values', id: 'v', room: null, round: 0, patterns: ['gap'], result: { firstPass: true, reviewAt: 5 } };
  const reasons = [{}, { help: true }, { uncertain: true }, { result: { firstPass: false, miss: 'point' } }];
  const cases = reasons.map(patch => selectReturnFocus({ ...row, ...patch }));
  assert.deepEqual(cases.map(t => t.evidence), ['independent', 'assisted', 'unsure', 'missed']);
  assert.equal(cases.at(-1).focus, 'point');
  row.check = { ...cases[0], stage: 'ready', assigned: null, due: 5 };
  const plan = (mode, time, memory = true) => studyPlan([row], [], { memory, mode }, time).reviews;
  assert.equal(plan('ask', 4)[0].suggest, false);
  assert.equal(plan('ask', 5)[0].suggest, true);
  assert.equal(plan('manual', 5)[0].suggest, false);
  assert.equal(plan('off', 5)[0].suggest, false);
  assert.equal(plan('ask', 5, false).length, 0);
  row.check.stage = 'why';
  assert.equal(plan('ask', 5, false)[0].ongoing, true);
});

test('UT-R04 成功回访更新下一轮证据，独立首答仍保留，关闭记忆不读取证据', () => {
  const user = { memory: true, mode: 'ask' };
  const row = { id: 'original', room: null, lesson: 'values', result: { firstPass: false, miss: 'point', reviewAt: 1 },
    check: { stage: 'done', completed: 15, result: { judgement: 'both', focus: null } } };
  const next = { id: 'review', lesson: row.lesson };
  assert.equal(historyFor(user, next, [row]).lastMiss, null);
  assert.equal(studyPlan([row], [], user, 15).review, 0);
  assert.equal(studyPlan([row], [], user, 15 + 2 * 86400000).review, 1);
  assert.equal(historyFor({ memory: false }, next, [row]), null);
  assert.equal(row.result.firstPass, false);
  row.check.result = { judgement: 'reason', focus: 'gap' };
  assert.equal(historyFor(user, next, [row]).lastMiss, 'gap');
  assert.equal(studyPlan([row], [], user, 15).review, 1);
});
