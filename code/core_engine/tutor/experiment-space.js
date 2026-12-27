// Decisions are based on reproducible readings, not on attributes of the learner.
// Each adapter declares its controls, equations and valid positions.
const series = (n, start, step) => Array.from({ length: n }, (_, i) => Math.round((start + i * step) * 1000) / 1000);
const precision = n => Number(n.toFixed(2)) || 0;
const aligned = (x, step) => Math.abs(x / step - Math.round(x / step)) < 1e-7;
const inRange = (n, a, b) => Number.isFinite(n) && n >= a && n <= b;
const coordinates = series(121, -3, 0.05);
const labels = {
  product: '外层导数 × 内层导数', outer: '只看外层导数', sum: '外层导数 + 内层导数', height: '复合函数值',
  slope: '纵向变化 ÷ 横向变化', rise: '只看纵向变化', same: '同样宽，斜率就相同'
};
const variables = {
  outer: ['外层导数', (k, x) => 2 * (k * x)], inner: ['内层导数', k => k],
  input: ['输入 x', (_, x) => x], middle: ['内层输出', (k, x) => k * x],
  output: ['复合函数值', (k, x) => (k * x) ** 2]
};
const operators = {
  plus: [' + ', (a, b) => a + b], minus: [' − ', (a, b) => a - b],
  times: [' × ', (a, b) => a * b], average: [' 与 ', (a, b) => (a + b) / 2]
};
export const quantityNames = Object.keys(variables);
export const operationNames = Object.keys(operators);

export function formulaLabel({ first, operator, second }) {
  const label = variables[first][0] + operators[operator][0] + variables[second][0];
  return label + (operator === 'average' ? '的平均值' : '');
}

function customValue({ first, operator, second }, k, x) {
  return operators[operator][1](variables[first][1](k, x), variables[second][1](k, x));
}

function chainPredictions([k, x], { formula }) {
  const outer = 2 * (k * x);
  const values = { product: outer * k, outer, sum: outer + k, height: (k * x) ** 2 };
  if (formula) values.custom = customValue(formula, k, x);
  return values;
}

function secantPredictions([a, b], { reference }) {
  const rise = b * b - a * a;
  return { slope: rise / (b - a), rise, same: reference };
}

function validChain([k, x]) {
  return inRange(k, 0.1, 5) && inRange(x, -3, 3) && aligned(k, 0.1) && aligned(x, 0.05);
}

function validSecant([a, b]) {
  return inRange(a, -3, 3) && inRange(b, -3, 3) && b - a >= 0.149999 && aligned(a, 0.05) && aligned(b, 0.05);
}

function shift([a, b], axis, value) {
  // In the target-point exercise a translation is one controlled factor.
  // In the rise exercise the two physical endpoints are the controls.
  if (axis === 'center') return [precision(value), precision(value + b - a)];
  if (axis === 'left') return [value, b];
  return [a, value];
}

function changeChain([k, x], axis, value) {
  return axis === 'k' ? [value, x] : [k, value];
}

export const experiments = {
  chain: {
    scene: 1, resource: 'GH-04-K03', initial: [1, 1], initialGoal: 'discover', truth: 'product',
    goals: ['discover', 'outer', 'sum', 'height', 'custom', 'free'], fields: ['k', 'x'],
    axes: { k: series(50, 0.1, 0.1), x: coordinates }, change: changeChain, valid: validChain, read: chainPredictions
  },
  derivative: {
    scene: 1, resource: 'GH-03-K01', initial: [-1, 2], initialGoal: 'target', truth: 'slope',
    goals: ['target', 'rise', 'free'], fields: ['x₁', 'x₂'],
    axes: { center: coordinates, left: coordinates, right: coordinates }, change: shift, valid: validSecant, read: secantPredictions
  }
};

export const experimentFor = (lesson, scene) => {
  const experiment = experiments[lesson];
  return experiment?.scene === scene ? experiment : null;
};

export function initialGoal(lesson) {
  return lesson === 'chain' ? { kind: 'discover' } : { kind: 'target', target: 1 };
}

function members(lesson, goal) {
  if (goal.kind === 'free') return [experiments[lesson].truth];
  if (goal.kind === 'discover') return ['product', 'outer', 'sum', 'height'];
  if (goal.kind === 'target') return ['slope', 'same'];
  return [experiments[lesson].truth, goal.kind];
}

export function ruleName(key, objective) {
  return key === 'custom' ? formulaLabel(objective.formula) : labels[key];
}

export function readExperiment(lesson, coordinates, goal) {
  const spec = experiments[lesson];
  const readings = spec.read(coordinates, goal);
  return { input: coordinates, value: precision(readings[spec.truth]) };
}

export function predictions(lesson, goal, input, rules) {
  const readings = experiments[lesson].read(input, goal);
  return rules.map(key => precision(readings[key]));
}

export const center = ([a, b]) => (a + b) / 2;
export const width = ([a, b]) => b - a;

function targetEvidence(rows, goal) {
  const last = rows.at(-1);
  const near = Math.abs(center(last.input) - goal.target) < 0.025 - 1e-8;
  const covers = last.input[0] <= goal.target && goal.target <= last.input[1];
  if (near || covers) return 'ON_TARGET';
  const previous = rows.at(-2);
  if (!previous) return 'COLLECTING';
  const closer = Math.abs(center(previous.input) - goal.target) > Math.abs(center(last.input) - goal.target) + 1e-7;
  if (closer) return 'MAKING_PROGRESS';
  if (width(last.input) >= width(previous.input) - 1e-7) return 'COLLECTING';
  return previous.value === last.value ? 'DISPLACED' : 'COLLECTING';
}

// Only candidate explanations that make the same displayed predictions survive.
// A correct explanation can never be eliminated by rounding the visible readout.
export function assess(lesson, goal, rows) {
  const start = members(lesson, goal);
  if (goal.kind === 'free') return { reason: 'FREE_EXPLORATION', rules: start };
  if (goal.kind === 'target') {
    return { reason: targetEvidence(rows, goal), rules: start, reference: rows.at(-1).value };
  }
  let rules = start;
  for (const { input, value } of rows) {
    const output = predictions(lesson, goal, input, rules);
    rules = rules.filter((_, i) => output[i] === value);
  }
  return { rules, reason: rules.length > 1 ? 'UNRESOLVED' : 'DISTINGUISHED' };
}
