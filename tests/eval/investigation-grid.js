import assert from 'node:assert/strict';
import { labFixture } from '../fixtures/lab.js';

// Independent forward oracle using the published widget ranges and equations.
// Do not import the planner, its feasibility test, scoring code or adapters.
const ks = Array.from({ length: 50 }, (_, i) => (i + 1) / 10);
const xs = Array.from({ length: 121 }, (_, i) => (i - 60) / 20);
const grid = ks.flatMap(k => xs.map(x => [k, x]));
const visible = value => Number(value.toFixed(2)) || 0;
const actual = ([k, x]) => visible(2 * (k * x) * k);
const quantities = ([k, x]) => ({ inner: k, middle: x * k, outer: 2 * (x * k), input: x, output: x * k * (x * k) });
const ops = { plus: (a, b) => a + b, times: (a, b) => a * b, average: (a, b) => (a + b) * 0.5, minus: (a, b) => a - b };
const outer = pair => visible(quantities(pair).outer);
const key = pair => pair.join(',');
const specialCase = pairs => pairs.every(([k, x]) => k === 1 || x === 0);
const changes = (a, b) => Number(a[0] !== b[0]) + Number(a[1] !== b[1]);

function predictions({ first, operator, second }) {
  return pair => {
    const fields = quantities(pair);
    return visible(ops[operator](fields[first], fields[second]));
  };
}

function groups() {
  const unique = new Map();
  const fields = Object.keys(quantities([1, 1]));
  for (const first of fields) for (const operator of Object.keys(ops)) for (const second of fields) {
    const formula = { first, operator, second };
    const guess = predictions(formula);
    const signature = grid.map(guess).join('|');
    if (!unique.has(signature)) unique.set(signature, { guess, formula, occurrences: 0 });
    unique.get(signature).occurrences++;
  }
  return Array.from(unique.values());
}

function sample(equal, others) {
  const result = [];
  const left = equal.find(([k, x]) => k !== 1 && x !== 0) ?? equal[0];
  if (equal.length >= 2) {
    const right = equal.find(([k, x]) => k !== left[0] && x !== left[1] && x !== 0) ?? equal.find(pair => pair !== left);
    result.push([left, right]);
  }
  if (others.length) result.push([left ?? others[0], others.at(-1)]);
  return result;
}

function counters() {
  return Object.fromEntries(['always', 'outerOnly', 'oneMove', 'agent'].map(name => [name, { tp: 0, fp: 0, fn: 0, tn: 0 }]));
}

function tallies(stats, values, expected) {
  for (const [name, found] of Object.entries(values)) {
    const label = found ? (expected ? 'tp' : 'fp') : (expected ? 'fn' : 'tn');
    stats[name][label]++;
  }
}

async function actualRun(formula, inputs, only) {
  const lab = labFixture();
  await lab.act('page');
  if (formula) {
    await lab.act('labCompose', { formula });
    await lab.act('labConfirm');
  } else await lab.act('labTarget', { goal: 'outer' });
  for (const row of inputs) await lab.sample(row);
  if (only) await lab.act('labHelp', { only });
  const view = only ? lab.view() : await lab.review();
  return { view, route: lab.run.experiment.plan?.chosen?.preview.visits ?? [] };
}

function validateMoves(route, origin, guess) {
  let previous = origin;
  for (const { input, values } of route) {
    assert.ok(ks.includes(input[0]) && xs.includes(input[1]));
    assert.equal(changes(input, previous), 1);
    assert.deepEqual(values, [actual(input), guess(input)]);
    previous = input;
  }
  if (route.length) assert.notEqual(actual(previous), guess(previous));
}

async function trial(spec, inputs, stats) {
  const { guess, formula, different } = spec;
  const equal = inputs.every(row => actual(row) === guess(row));
  const last = inputs[1];
  const expected = equal && different.size > 0;
  const quick = expected && grid.some(row => changes(last, row) === 1 && different.has(key(row)));
  const { view, route } = await actualRun(formula, inputs);
  const expectedSteps = expected ? (quick ? 1 : 2) : 0;
  const found = { always: true, outerOnly: specialCase(inputs), oneMove: quick, agent: Boolean(view.card) };
  tallies(stats, found, expected);
  assert.equal(route.length, expectedSteps, JSON.stringify({ inputs, formula }));
  assert.equal(Boolean(view.card), expected);
  validateMoves(route, last, guess);
  return { inputs, expectedSteps, reason: view.reason, route, found };
}

function setup(guess, formula) {
  const equal = [], others = [];
  for (const point of grid) (actual(point) === guess(point) ? equal : others).push(point);
  const different = new Set(others.map(key));
  return { guess, formula, equal, others, different };
}

export async function outerGrid() {
  const spec = setup(outer);
  const stats = counters(), depths = [0, 0, 0];
  const first = [1, 1];
  for (const pair of grid) {
    if (!changes(pair, first)) continue;
    const { expectedSteps } = await trial(spec, [first, pair], stats);
    depths[expectedSteps]++;
  }
  return { first, total: grid.length - 1, stats, depths };
}

export async function formulaGrid() {
  const unique = groups();
  const stats = counters(), rows = [], depths = [0, 0, 0];
  let combinations = 0;
  for (const { formula, guess, occurrences } of unique) {
    combinations += occurrences;
    const spec = setup(guess, formula);
    for (const inputs of sample(spec.equal, spec.others)) {
      const check = await trial(spec, inputs, stats);
      depths[check.expectedSteps]++;
      rows.push({ formula, aliases: occurrences, ...check });
    }
  }
  return { combinations, unique: unique.length, total: rows.length, depths, stats, rows };
}
// Independent fixtures for a second question: is one reusable counterexample enough?
// One candidate per display-equivalence class. No tagged real learner data.
export function adjustableExamples() {
  const specs = groups().map(g => setup(g.guess, g.formula)).filter(s => s.different.size);
  const separatesAll = input => specs.every(s => s.different.has(key(input)));
  const universal = grid.filter(separatesAll);
  const examples = [];
  for (const spec of specs) {
    assert.ok(spec.equal.length >= 2);
    for (const end of spec.equal) {
      const first = spec.equal.find(row => row !== end);
      const canSeparate = input => spec.different.has(key(input));
      async function run(only) {
        const { route, view } = await actualRun(spec.formula, [first, end], only);
        if (!route.length) assert.equal(view.reason, 'NO_SEPARATION');
        validateMoves(route, end, spec.guess);
        return route;
      }
      examples.push({ formula: spec.formula, first, end, canSeparate, run });
    }
  }
  return { ks, xs, examples, unique: specs.length, universal };
}
