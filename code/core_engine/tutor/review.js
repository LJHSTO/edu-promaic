import { lessonById } from './curriculum.js';

// Each generator returns the correct result, then two distractors tied to the lesson's two patterns.
// The same saved seed must reconstruct exactly the same options after a refresh.
function varied(base, salt) {
  const values = [base.correct, base.primary, base.secondary];
  const correct = salt % 3;
  const primary = (correct + 1 + (salt % 2)) % 3;
  const options = [];
  options[correct] = String(values[0]);
  options[primary] = String(values[1]);
  options[3 - correct - primary] = String(values[2]);
  if (new Set(options).size !== 3) throw new Error('复习题选项重复。');
  return { text: base.text, explanation: base.explanation, correct, primary, options };
}

function limits(a, k) {
  const point = a + k + 4;
  return {
    text: '当 x ≠ ' + a + ' 时，f(x) = x + ' + k + '，另给 f(' + a + ') = ' + point + '。x 趋近 ' + a + ' 时的极限是多少？',
    correct: a + k, primary: point, secondary: '极限不存在',
    explanation: '附近的值沿着直线趋向 ' + (a + k) + '，单点的取值为 ' + point + '。'
  };
}

function sides(a, k) {
  const b = a + 2 * k;
  return {
    text: 'x < 0 时，g(x) = x + ' + a + '。x ≥ 0 时，g(x) = ' + b + ' − x。x 趋近 0 时的双侧极限是多少？',
    correct: '不存在', primary: a, secondary: a + k,
    explanation: '左右两侧分别趋向 ' + a + ' 和 ' + b + '，不能取平均。'
  };
}

function continuity(a, k) {
  const point = a + k + 1;
  return {
    text: '当 x ≠ ' + a + ' 时，p(x) = x + ' + k + '，p(' + a + ') = ' + point + '。要在这一点连续，应怎样做？',
    correct: '改成 ' + (a + k), primary: '保留 ' + point, secondary: '只改这点办不到',
    explanation: '两侧都趋向 ' + (a + k) + '，把点值调到相同高度即可。'
  };
}

function derivative(a, k) {
  return {
    text: 'v(t) = t² + ' + k + '。t = ' + a + ' 时，函数的瞬时变化率是多少？',
    correct: a * 2, primary: a * a + k, secondary: a * 2 + 1,
    explanation: '把差商化简为 ' + (a * 2) + ' + h，再让 h 趋近 0。'
  };
}

function tangent(a, k) {
  const y = a + k;
  return {
    text: '已知 f(' + a + ') = ' + y + '，f′(' + a + ') = ' + k + '。用切线估计 f(' + (a + 0.1) + ')。',
    correct: y + k / 10, primary: k / 10, secondary: y + k * a + k / 10,
    explanation: '位移为 0.1。把增量 ' + k / 10 + ' 加到原高度 ' + y + ' 上。'
  };
}

function chain(a, k) {
  const outer = 2 * (a + k);
  return {
    text: '设 y = (' + a + 'x + ' + k + ')²。它在 x = 1 处的导数是多少？',
    correct: outer * a, primary: outer, secondary: outer + a,
    explanation: '当前内层值为 ' + (a + k) + '。把外层变化率 ' + outer + ' 乘以内层变化率 ' + a + '。'
  };
}

function functions(a, k) {
  const slope = a === k ? k + 1 : k;
  return {
    text: '若 f(x) = ' + slope + 'x + 2，输入 ' + a + '，输出是多少？',
    correct: slope * a + 2, primary: a, secondary: slope,
    explanation: '把输入 ' + a + ' 代入函数，得到 ' + (slope * a + 2) + '。'
  };
}

function integral(a, k) {
  if (2 * a === k) k++;
  return {
    text: '第一段宽 3，高为 ' + a + '。第二段宽 1，高为 −' + k + '。整个区间的定积分是多少？',
    correct: 3 * a - k, primary: a, secondary: 3 * a + k,
    explanation: '分段相加，得到 ' + 3 * a + ' − ' + k + '。'
  };
}

const generators = { functions, values: limits, integral, limits, sides, continuity, derivative, tangent, chain };

export function courseFor(run) {
  const unit = lessonById(run.lesson);
  if (run.round < 2) return unit;
  const questions = [...unit.questions];
  for (const task of [4, 5]) {
    const n = run.seed + (task - 4) * 5;
    questions[task] = varied(generators[unit.id](3 + n % 11, 2 + Math.floor(n / 11) % 8), n);
  }
  return { ...unit, questions };
}

export function reviewAfter({ firstPass, wrong, help, uncertain, round }, now) {
  const hours = firstPass ? (wrong || help || uncertain ? 24 : Math.min(24 * 14, 72 * (round + 1))) : 0;
  return now + hours * 3_600_000;
}

export function followUpText(progress) {
  if (!progress.firstPass) return '独立题还有疑点，建议换一组数，先练一次再独立作答。';
  if (progress.uncertain) return '独立题答对了，你标记了没把握。隔一天再试一题，看看能否自己说清理由。';
  if (progress.help || progress.wrong) return '你已经独立答对了新题。明天换一组数再练，检查这个方法能否用起来。';
  return '你独立完成了这次任务。过几天再换题回顾，可以先继续下一课。';
}
