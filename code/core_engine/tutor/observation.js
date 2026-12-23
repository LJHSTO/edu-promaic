import { comparesReadings, pointChallenge, readingOrdinal } from '../learning_agent/guardrails.js';
import { comparePage, sideRule } from './course-probe.js';
import { compare } from './studio.js';

// Numerical explanations use the same authored rules as the player and checks.
// They only read this run, never a learner's chat from a different task.
const first = /第一次|第一行|第一组|上一次|前一次|之前|原来|移动前|调整前/u;
const both = /两次|对比|比较|前后|什么变|哪些变|有什么变化|有什么区别/u;
const observation = /分界点|刚才.{0,12}(?:拖|移|调|两侧|两边|变|读数|滑块)|两次(?:的)?(?:操作|取样|调整|读数)|移动[前后]|调整[前后]|滑块|上一次/u;
const delta = (a, b) => Number(Math.abs(b - a).toPrecision(6));
const asValue = (label, value) => label + '为 ' + value;

function sides(lab, table, index) {
  const [a, left, right] = table.rows[index];
  const prefix = '第 ' + (index + 1) + ' 次，分界点 a = ' + a + '。';
  if (!Number.isFinite(left) || !Number.isFinite(right)) {
    return prefix + '左侧趋向 ' + left + '，右侧趋向 ' + right + '。两侧没有有限极限，不能把无穷当成两个数相减。';
  }
  return prefix + sideRule(lab.scenario) + '。左侧趋向 ' + left + '，右侧趋向 ' + right +
    '，相差 ' + delta(left, right) + '。' + (left === right ? '两侧有共同的极限。' : '所以双侧极限不存在。');
}

function readLab(lab, text, index) {
  const result = comparePage(lab);
  const { table, setup } = result;
  if (lab.control === 'breakpoint-slider') {
    const requested = text.match(/(?:分界点a?|a)(?:从|是|移到|调到|=|为|取)(-?\d+(?:\.\d+)?)/i);
    if (requested) {
      index = lab.pair.indexOf(Number(requested[1]));
      if (index === -1) return { text: '这两次记录里没有这个分界点。请按表里的数提问，或在实验里调整到你想看的位置。', table };
    }
    const rows = both.test(text) ? [0, 1] : [index];
    return { text: setup + ' ' + rows.map(i => sides(lab, table, i)).join(' '), table };
  }
  if (table) {
    const [x, distance, value] = table.rows[index];
    return { text: setup + ' 第 ' + (index + 1) + ' 次，x = ' + x + '，距目标 ' + distance +
      '，此时函数值' + (Number.isFinite(value) ? '为 ' : '') + value + '。', table };
  }
  return { text: setup + ' 这是最近两次确认的参数。试着解释一下，' + result.prompt };
}

function readInstrument(unit, pair, index) {
  const table = compare(unit, ...pair);
  const row = table.rows[index];
  const readings = table.header.slice(1).map((label, i) => asValue(label, row[i + 1]));
  const changed = table.header.slice(1).filter((_, i) => table.rows[0][i + 1] !== table.rows[1][i + 1]);
  const conclusion = changed.length ? '前后发生变化的是' + changed.join('、') + '。' : '两次读数相同。';
  return { text: '第 ' + (index + 1) + ' 次，' + readings.join('，') + '。' + conclusion, table };
}

function currentLab(run) {
  const lab = run.labObservation;
  if (!lab || run.coursePage === 'explore' || lab.scene !== (run.scene ?? 0)) return null;
  return lab.scenario === run.scenarios?.[lab.scene] ? lab : null;
}

function readingInquiry(run, text, lab) {
  if (readingOrdinal.test(text)) {
    const last = run.messages.findLast(item => item.task === run.task && item.role === 'tutor');
    return last?.calculation === '本轮操作对照';
  }
  return observation.test(text) || (lab && /差多少|两侧的差|相差|刚才|第二次/u.test(text));
}

function currentReading(run, unit, text) {
  const lab = currentLab(run);
  if (!readingInquiry(run, text, lab)) return null;
  const index = first.test(text) ? 0 : 1;
  if (run.coursePage === 'explore' && run.exploration?.length >= 2) return readInstrument(unit, run.exploration.slice(-2), index);
  if (lab) return { ...readLab(lab, text, index), lab };
  if (readingOrdinal.test(text) || /刚才.{0,8}(?:调整|移到|拖动)|两次(?:操作|调整)|上一次|分界点.*(?:多少|移到)/u.test(text)) {
    return { missing: true, text: '当前情形还没有两次可比较的读数。请在同一页、同一情形里连续调整同一个参数两次，我会按课件规则重算。' };
  }
  return null;
}

export function explainObservation({ run, event, unit }) {
  if (event.action !== 'ask' || event.step || !event.text) return;
  const text = event.text.normalize('NFKC').replace(/\s/gu, '');
  if (run.phase === 'predict') {
    const answer = currentReading(run, unit, text);
    if (answer) return { ...answer, index: unit.id === 'values' ? 2 : null, calculation: '本轮操作对照' };
  }
  if (unit.id === 'values' && run.kind !== 'review') return pointReading(run, text);
}

function visiblePoint(run) {
  if (run.phase === 'predict' && run.coursePage === 'explore') return run.exploration?.at(-1) ?? 4;
  return run.task === 2 ? 5 : 4;
}

function pointReading(run, text) {
  const number = pointChallenge(text);
  if (number !== null) {
    const point = visiblePoint(run);
    const prompt = number === point ? number + ' 是图里实心点的高度，也就是 f(1)。' : '先把你提到的 ' + number + ' 和图上两侧的读数比较。';
    return { index: 0, calculation: '本题条件核对', text: prompt +
      '当 x 还没到 1，蓝线按 x + 1 计算。取 0.99 和 1.01，读到 1.99 和 2.01。把间隔再缩小十倍，它们在靠近哪个高度？' };
  }
  if (comparesReadings(text) && /读数|两列|右侧比左侧|右边比左边|样本/u.test(text)
    && !/分界点|跳跃|不同的函数|左极限|右极限|不连续/u.test(text) && !run.labObservation) {
    return { index: 0, calculation: '两次取样', text: '读数有差距，极限仍可能相同。按 x + 1 取样，间隔从 0.01 缩小到 0.001，左右的差从 0.02 缩小到 0.002。继续缩小间隔，差也会跟着缩小。',
      table: { header: ['间隔', '左边读数', '右边读数'], rows: [[0.01, 1.99, 2.01], [0.001, 1.999, 2.001]] } };
  }
}

// A follow-up about unequal one-sided limits needs another comparison of sides,
// not the default demonstration of moving a single point.
export function compareSides(step = 1) {
  const firstTry = step === 1;
  return { id: firstTry ? 'opposite-sides' : 'shared-limit',
    title: firstTry ? '把两个方向分开看' : '换成两侧相同的情形',
    setup: firstTry ? '换一条分段曲线，左侧趋向 6，右侧趋向 8，单点的函数值是 7。' : '现在两侧都趋向 6，单点的函数值仍是 7。',
    table: { header: ['方向', '左侧趋向', '右侧趋向'], rows: [['高度', 6, firstTry ? 8 : 6]] },
    prompt: '这条曲线在分界点有双侧极限吗？', choices: ['有', '没有'] };
}
