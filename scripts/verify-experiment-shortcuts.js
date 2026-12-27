// Standalone finite-grid comparison. No database, model API, or private records.
import assert from 'node:assert/strict';
import { adjustableExamples } from '../tests/eval/investigation-grid.js';

const { ks, xs, examples, unique, universal } = adjustableExamples();
const pairs = values => values.flatMap(a => values.filter(b => b > a).map(b => [a, b]));
const replace = (point, i, value) => point.map((v, j) => i === j ? value : v);
const conditions = [ks, xs].map((values, i) => ({
  values, name: i ? 'x' : 'k', allowed: [], solved: 0, blocked: 0, ticks: 0, max: 0
}));
const inputTicks = (axis, from, to) => Math.abs(axis.values.indexOf(from) - axis.values.indexOf(to));

function available(row, axis, i) {
  return axis.values.filter(n => row.canSeparate(replace(row.end, i, n)));
}

async function limited(row, i) {
  const axis = conditions[i];
  const from = row.end[i];
  const valid = available(row, axis, i);
  const route = await row.run(axis.name);
  if (!valid.length) {
    assert.equal(route.length, 0);
    axis.blocked++;
    return false;
  }
  assert.equal(route.length, 1);
  const [{ input, axis: selected }] = route;
  assert.equal(selected, axis.name);
  const choices = valid.filter(Number.isInteger);
  assert.ok(choices.includes(input[i]));
  const ticks = inputTicks(axis, from, input[i]);
  assert.equal(ticks, Math.min(...choices.map(n => inputTicks(axis, from, n))));
  axis.ticks += ticks;
  axis.max = Math.max(axis.max, ticks);
  axis.solved++;
  axis.allowed.push({ from, choices });
  return true;
}

// Give the shortcut the nearest valid value from the pair and tune on the full grid.
function scorePair(axis, values) {
  let ticks = 0, max = 0;
  for (const { from, choices } of axis.allowed) {
    const options = values.filter(v => choices.includes(v));
    if (!options.length) return null;
    const dist = Math.min(...options.map(v => inputTicks(axis, from, v)));
    ticks += dist;
    max = Math.max(max, dist);
  }
  return { values, ticks, max };
}

function summarize(axis) {
  const { values, solved, blocked, ticks, max } = axis;
  const candidates = pairs(values.filter(Number.isInteger));
  const matches = candidates.map(pair => scorePair(axis, pair)).filter(Boolean);
  matches.sort((a, b) => a.ticks - b.ticks);
  const best = matches[0];
  assert.deepEqual(best.values, [1, 2]);
  assert.ok(ticks <= best.ticks);
  assert.equal(solved + blocked, examples.length);
  return { solved, blocked, pairs: candidates.length, fullCoveragePairs: matches.length, best, planner: { ticks, max } };
}

function atMostTwo(row) {
  const [a, b] = row.end;
  for (const n of [1, 2]) {
    if (row.canSeparate([a, n]) || row.canSeparate([n, b])) return 1;
  }
  const corners = [[1, 1], [1, 2], [2, 1], [2, 2]];
  return corners.some(row.canSeparate) ? 2 : 0;
}

const twoSteps = [];
let single = 0;
for (const row of examples) {
  const k = await limited(row, 0);
  const x = await limited(row, 1);
  const length = k || x ? 1 : 2;
  const route = await row.run();
  assert.equal(route.length, length);
  assert.equal(atMostTwo(row), length);
  for (const visit of route) assert.ok(Number.isInteger(visit.input[visit.axis === 'k' ? 0 : 1]));
  if (length === 1) single++;
  else twoSteps.push({ formula: row.formula, first: row.first, end: row.end, route });
}

const fixed = [3, -1];
assert.ok(examples.every(c => c.canSeparate(fixed)));
const retainsOne = examples.filter(c => c.end[0] === fixed[0] || c.end[1] === fixed[1]).length;
console.log(JSON.stringify({
  task: '对存在反例的每类算式，枚举所有仍与课件吻合的末行位置。首行取另一相符位置。关闭在线服务，每种情况在真实课堂状态机中分别跑不限制、只改 k、只改 x。',
  coverage: '只检查可区分性和选数。两个固定整数在同一网格上全量选优，先满足所有有解的限制，再比较累计移动刻度。没有可区分位置时，受限路径须为空。',
  unit: 'k 的一格是 0.1，x 的一格是 0.05。ticks 为有解条件下移动格数之和，max 为单次最多格数。整数指新调的坐标，并不要求两个计算结果都是整数。格数衡量坐标变化，不是按键次数、时间或课堂学习效果。',
  distinguishable: unique, settings: examples.length, runs: 3 * examples.length,
  universalEndpoints: universal.length, fixed, retainsOne,
  twoIntegerChoices: { k: [1, 2], x: [1, 2], single, double: twoSteps.length, agreesOnMinimum: examples.length },
  onlyK: summarize(conditions[0]), onlyX: summarize(conditions[1]), twoSteps
}, null, 2));
