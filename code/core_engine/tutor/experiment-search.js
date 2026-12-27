import { center, experiments, predictions } from './experiment-space.js';

const sameInput = (a, b) => a[0] === b[0] && a[1] === b[1];
const simple = x => Number.isInteger(x) ? 0 : Number.isInteger(2 * x) ? 1 : 2;
const travel = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);

function feasible(context, from, axis) {
  const { lesson, goal } = context;
  const spec = experiments[lesson];
  const choices = [];
  for (const value of spec.axes[axis]) {
    const input = spec.change(from, axis, value);
    if (!spec.valid(input) || sameInput(input, from)) continue;
    if (goal.kind === 'target' && Math.abs(center(input) - goal.target) >= Math.abs(center(from) - goal.target) - 1e-7) continue;
    choices.push(input);
  }
  return choices;
}

function largestGroup(outputs) {
  const counts = new Map();
  for (const reading of outputs) counts.set(reading, 1 + (counts.get(reading) ?? 0));
  return Math.max(...counts.values());
}

function compare(a, b) {
  for (let i = 0; i < a.length; i++) {
    const delta = a[i] - b[i];
    if (Math.abs(delta) > 1e-7) return delta;
  }
  return 0;
}

// A move is useful only if observing the reading can split the remaining rules.
// Minimize the worst surviving group before using ease of manipulation as a tie-breaker.
function score(context, path, size, style) {
  const { goal, origin } = context;
  const last = path.at(-1).input;
  const distance = goal.kind === 'target' ? Math.abs(center(last) - goal.target) : 0;
  const complexity = path.reduce((n, step) => n + simple(step.input[0]) + simple(step.input[1]), 0);
  const cost = travel(last, origin);
  return [size, path.length, distance, ...(style === 'near' ? [cost, complexity] : [complexity, cost])];
}

function testMove(context, bucket, path) {
  const { lesson, goal, rules } = context;
  const end = path.at(-1).input;
  if (context.exclude && sameInput(end, context.exclude)) return;
  const values = predictions(lesson, goal, end, rules);
  const worst = largestGroup(values);
  bucket.examined++;
  if (worst === rules.length) return;
  bucket.useful++;
  for (const style of ['simple', 'near']) {
    const rank = score(context, path, worst, style);
    if (!bucket[style] || compare(rank, bucket[style].rank) < 0) {
      bucket[style] = { path, worst, values, rank, style };
    }
  }
}

function examine(context, first, options, depth) {
  const bucket = { first, depth, examined: 0, useful: 0 };
  for (const input of options) {
    const start = { axis: first, input };
    if (depth === 1) testMove(context, bucket, [start]);
    else {
      const second = context.axes.find(axis => axis !== first);
      for (const end of feasible(context, input, second)) {
        testMove(context, bucket, [start, { axis: second, input: end }]);
      }
    }
  }
  return bucket;
}

function axesFor(lesson, goal) {
  if (goal.kind === 'target') return ['center'];
  return lesson === 'chain' ? ['k', 'x'] : ['left', 'right'];
}

function makeOptions(buckets) {
  const options = [];
  for (const entry of buckets) {
    if (!entry.useful) continue;
    options.push(entry.simple);
    if (!sameInput(entry.simple.path.at(-1).input, entry.near.path.at(-1).input)) options.push(entry.near);
  }
  if (!options.length) return [];
  const best = Math.min(...options.map(item => item.worst));
  return options.filter(o => o.worst === best).map(({ path, worst, values, style }, i) => ({
    id: 'p' + i, path, worst, values, style
  }));
}

export function designExperiments({ lesson, goal, rows, assessment, only, exclude }) {
  const { rules, reference } = assessment;
  const axes = axesFor(lesson, goal).filter(axis => !only || axis === only);
  const origin = rows.at(-1).input;
  const ctx = { lesson, origin, goal: { ...goal, reference }, rules, axes, exclude };
  const starts = axes.map(axis => feasible(ctx, origin, axis));
  const one = axes.map((axis, i) => examine(ctx, axis, starts[i], 1));
  // With no informative first move, the intermediate reading is equal under all
  // surviving hypotheses. The final observation alone then determines the split.
  const blocked = one.every(bucket => !bucket.useful);
  const two = blocked && axes.length === 2 ? axes.map((axis, i) => examine(ctx, axis, starts[i], 2)) : [];
  const checked = [...one, ...two].map(({ first, depth, examined, useful }) => ({ first, depth, examined, useful }));
  const options = makeOptions(two.length ? two : one);
  return { options, checked };
}

export function verifyPlan({ lesson, goal, assessment, rows }, plan) {
  const { rules, reference } = assessment;
  const model = { ...goal, reference };
  const from = rows.at(-1).input;
  const visits = plan.path.map(({ axis, input }) => ({
    axis, input, values: predictions(lesson, model, input, rules)
  }));
  return { origin: from, current: predictions(lesson, model, from, rules), visits,
    remaining: largestGroup(visits.at(-1).values) };
}
