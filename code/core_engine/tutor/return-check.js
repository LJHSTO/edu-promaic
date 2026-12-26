import { lessonById } from './curriculum.js';

// The parameters, permutation and marking key are saved in a private snapshot when the check starts.
// Students commit the result before seeing the competing explanations.
function item(text, answers, reasons, explanation) {
  return { text, answers: answers.map(String), reasons, explanation };
}

function functions(x, k, gap) {
  if (k === x) k++;
  const y = k * x + 3;
  const text = '送水车出发时装有 3 升水，每分钟又装入 ' + k + ' 升。' + x + ' 分钟后，' +
    (gap ? '图上直线的斜率是多少？' : '车上共有多少升水？');
  return item(text, [gap ? k : y, gap ? y : k, x],
    [gap ? '每分钟增加的水量决定直线的斜率。' : '初始水量加上每分钟的增量乘时间。',
      gap ? '读出这一时刻的总水量就得到斜率。' : '只读每分钟增加的水量。', '时间的数值就是要求的量。'],
    '若时间是 t，水量是 ' + k + 't + 3。斜率为 ' + k + '，此刻的高度是 ' + y + '。');
}

function values(x, k, gap) {
  const limit = 2 * x + k;
  const point = limit + 3;
  return item('在 t ≠ ' + x + ' 时，p(t) = 2t + ' + k + '。' +
    (gap ? '在 t = ' + x + ' 处没有定义。' : '另给 p(' + x + ') = ' + point + '。') +
    '当 t 趋近 ' + x + ' 时，p(t) 的极限是多少？',
  [limit, gap ? 0 : point, '不存在'], [
    '点外的直线决定两侧趋近的高度。',
    gap ? '没有取值的点应当按零处理。' : '单独规定的值决定附近的趋势。',
    '只要曲线在这一点断开，双侧极限就不存在。'
  ], '在 ' + x + ' 左右都用 2t + ' + k + '，两侧都趋向 ' + limit + '。' +
    (gap ? '中间可以留空。' : '单点值 ' + point + ' 不参与这一步。'));
}

function limits(x, k, gap) {
  const n = x + k + 2;
  return item('在 t ≠ ' + x + ' 时，q(t) = (t² − ' + x * x + ') / (t − ' + x + ')。' +
    (gap ? '该点没有定义。' : '另给 q(' + x + ') = ' + (2 * x + n) + '。') + '当 t 趋近 ' + x + ' 时，极限是多少？',
  [2 * x, gap ? x : 2 * x + n, '不存在'], [
    '在目标点以外可以约去同一非零因子，再考察剩下的式子。',
    gap ? '约去因子以后分子只剩 t。' : '以单独规定的函数值为准。',
    '原分母在目标点为零，所以极限不存在。'
  ], '当 t ≠ ' + x + ' 时，原式等于 t + ' + x + '，两侧都趋向 ' + 2 * x + '。约分没有赋予原分式在目标点的值。');
}

function sides(x, k, gap) {
  const left = x + k, right = left + 4, mid = left + 2;
  if (!gap && x % 2 === 0) return item('当 t < ' + x + ' 时取 t + ' + k + '，当 t > ' + x + ' 时取 ' + (2 * x + k) + ' − t。在 t = ' + x + ' 处另取 ' + mid + '，双侧极限是多少？',
    [left, mid, '不存在'], ['两条不同的表达式趋向同一个高度。', '分界点的值决定两侧的趋势。', '表达式不同就没有共同极限。'],
    '左边趋向 ' + left + '，右边也趋向 ' + left + '，所以存在共同极限。');
  const start = gap ? '分段函数从左侧趋向 ' + left + '，从右侧趋向 ' + right + '。' :
    '在 t < ' + x + ' 时取 t + ' + k + '，在 t ≥ ' + x + ' 时取 t + ' + (k + 4) + '。';
  return item(start + '在分界点 t = ' + x + '，双侧极限是多少？', ['不存在', left, mid],
    ['两个单侧极限不同，找不到共同的高度。', '左侧足以决定整个极限。', '把两侧的极限相加后取平均。'],
    '左侧趋向 ' + left + '，右侧趋向 ' + right + '。平均数 ' + mid + ' 不能代表任何一侧的趋势。');
}

function continuity(x, k, gap) {
  const y = x + k, z = y + 4;
  return item('在 t = ' + x + ' 处，左侧极限为 ' + y + '，右侧极限为 ' + (gap ? z : y) +
    '。原点值为 ' + (y + 2) + '，怎样只改这个点使函数连续？',
  [gap ? '只改这点做不到' : y, gap ? y : '只改这点做不到', '保留原值'],
  [gap ? '两边趋势不相同，单点调整改变不了它们。' : '点值应当和两侧共同趋近的值一致。',
    gap ? '补到左侧极限，就能把曲线接起来。' : '原来不连续的点无法通过赋值修补。', '点值已存在，所以这里已经连续。'],
  gap ? '两侧分别靠近 ' + y + ' 和 ' + z + '，没有共同的极限。' :
    '两侧的极限都是 ' + y + '。把点值补到 ' + y + '，三项条件就都满足了。');
}

function derivative(x, k, gap) {
  const at = x * x + k;
  return item('路程 s(t) = t² + ' + k + '。在 t = ' + x + ' 这一刻，瞬时速度是多少？',
    [2 * x, at, 2 * x + 1], ['在该时刻取差商的极限。', '把时间代入路程函数读取高度。',
      gap ? '用之后一秒内的平均速度作为瞬时速度。' : '只要取一个非零间隔，割线斜率就是导数。'],
    '差商为 ' + 2 * x + ' + h。h 趋近 0 时它趋向 ' + 2 * x + '。' + at + ' 是这一刻的路程。');
}

function tangent(x, k, gap) {
  const start = 2 * x + 3, shift = gap ? -0.5 : 0.5;
  return item('已知 f(' + x + ') = ' + start + '，切线斜率为 ' + k + '。请用切线估计 f(' + (x + shift) + ')。',
    [start + k * shift, k * shift, start + k * (x + shift)],
    ['把斜率乘相对位移，再加回切点的高度。', '斜率乘位移就是终点高度。', '将横坐标直接作为位移代入。'],
    '位移为 ' + shift + '，高度变化为 ' + k * shift + '，估计值为 ' + (start + k * shift) + '。');
}

function chain(x, k, gap) {
  const b = gap ? 3 : 1;
  const outer = 2 * (k * x + b);
  return item('令 u = ' + k + 't + ' + b + '，y = u²。在 t = ' + x + ' 时，dy/dt 是多少？',
    [outer * k, outer, outer + k],
    ['在当前 u 处求外层变化率，再乘内层变化率。', '只要对 u 求导，代入后就结束。', '两层变化率应相加。'],
    '外层变化率为 ' + outer + '，内层变化率为 ' + k + '，连乘得到 ' + outer * k + '。');
}

function integral(x, k, gap) {
  // A non-unit duration makes "add heights" distinct from the signed integral.
  const out = gap ? 2 : 1;
  return item('水箱先以每分钟 ' + k + ' 升进水 ' + x + ' 分钟，随后以每分钟 ' + out + ' 升排水 1 分钟。净增多少升？',
    [x * k - out, k - out, x * k + out],
    ['分别用流速乘以时间，进水加，排水减。', '用进水速度直接减去排水速度。', '把流入和流出的水量都加上。'],
    '进水 ' + x * k + ' 升，排水 ' + out + ' 升，净变化为 ' + (x * k - out) + ' 升。');
}

const builders = { functions, values, limits, sides, continuity, derivative, tangent, chain, integral };

function shuffle(items, n) {
  const first = n % 3;
  const delta = n % 2 ? 1 : 2;
  const order = [first, (first + delta) % 3, (first + 2 * delta) % 3];
  return { options: order.map(index => items[index]), key: order.indexOf(0) };
}

export function buildReturnCheck(lesson, focus, seed) {
  const x = 3 + seed % 7, k = 2 + Math.floor(seed / 7) % 6;
  const data = builders[lesson](x, k, focus === 'gap');
  return { version: 1, focus, text: data.text, explanation: data.explanation,
    answer: shuffle(data.answers, Math.floor(seed / 42)), why: shuffle(data.reasons, Math.floor(seed / 252)) };
}

function evidenceFor({ result, uncertain, help, wrong }) {
  if (!result.firstPass) return 'missed';
  if (uncertain || result.confidence === 'low') return 'unsure';
  return help || wrong ? 'assisted' : 'independent';
}

export function selectReturnFocus(row) {
  const { result, patterns } = row;
  const last = result.miss ?? row.lastPattern ?? patterns?.at(-1) ?? row.lastFocus;
  const focus = last === 'gap' ? 'gap' : 'point';
  const topic = lessonById(row.lesson).patterns[focus === 'gap' ? 1 : 0];
  const evidence = evidenceFor(row);
  return { focus, topic, evidence, due: result.reviewAt };
}

export function gradeReturnCheck(task, answer, why) {
  const correct = task.answer.key === answer, justified = task.why.key === why;
  const judgement = correct ? (justified ? 'both' : 'reason') : (justified ? 'calculation' : 'retry');
  return { correct, justified, judgement, focus: correct && justified ? null : task.focus };
}

// Version 1 stored shuffled labels. Recover their authored meaning from the original
// question, without exposing the answer key, persisting new fields or changing a mark.
const bank = new Map();

function authoredExample(lesson, focus, text) {
  const key = lesson + '/' + focus;
  if (!bank.has(key)) {
    const entries = new Map();
    for (let i = 0; i < 42; i++) {
      const x = 3 + i % 7;
      const example = builders[lesson](x, 2 + Math.floor(i / 7), focus === 'gap');
      // In the sides lesson, even x with point focus has matching one-sided limits.
      const shape = lesson === 'sides' && focus === 'point' ? x % 2 : null;
      entries.set(example.text, { example, shape });
    }
    bank.set(key, entries);
  }
  return bank.get(key).get(text);
}

export function returnContrast(lesson, record) {
  if (!record?.result || record.result.judgement === 'both' || record.task?.version !== 1) return;
  const { task, selected, why, result } = record;
  const template = authoredExample(lesson, task.focus, task.text);
  if (!template) return;
  const { example, shape } = template;
  const alternate = result.justified ? example.answers.indexOf(task.answer.options[selected])
    : example.reasons.indexOf(task.why.options[why]);
  if (alternate > 0) return { focus: task.focus, alternate, shape };
}

// Discussion uses fresh parameters outside the independent question bank (where x is 3–9).
const secondIdea = { sides: true, integral: true, tangent: true, chain: true, derivative: true, limits: true };

export function discussionProblem(lesson, focus, kind, sequence, contrast) {
  const raw = 10 + (sequence % 4), k = 2 + (sequence % 5);
  const x = contrast?.shape == null ? raw : raw - raw % 2 + contrast.shape;
  const data = builders[lesson](x, k, focus === 'gap');
  const numbers = kind === 'calculation';
  const options = numbers ? data.answers : data.reasons;
  const alternate = contrast?.alternate ?? (focus === 'gap' && secondIdea[lesson] ? 2 : 1);
  const key = (sequence + alternate) % 2;
  const pair = [String(options[0]), String(options[alternate])];
  return { text: data.text, options: key ? pair.reverse() : pair, key, answer: String(data.answers[0]), explanation: data.explanation };
}
