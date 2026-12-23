import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { catalog } from './curriculum.js';

const examples = {
  functions: {
    setup: '对 q(x) = 3x + 2，在 x = 1 附近分别取三个输入。',
    rows: { x: h => 1 + h, 'q(x)': h => 3 * (1 + h) + 2 },
    prompt: '图像在横坐标 1 处的纵坐标是多少？', choices: ['1', '5'], correct: 1
  },
  values: {
    setup: 'x ≠ 1 时 f(x) = x + 1。只把 f(1) 从 4 改成 5。',
    rows: { x: h => 1 + h, 移动前: h => h === 0 ? 4 : 2 + h, 移动后: h => h === 0 ? 5 : 2 + h },
    prompt: '缩小间隔后，对比两行，哪一处改变了？', choices: ['只有点上', '左右也变了'], correct: 0
  },
  integral: {
    setup: '固定每段的宽度。左段高 3，右段高 −2。两段之间有一个分界点。',
    rows: { 宽度: h => Math.abs(h), 贡献: h => h < 0 ? -3 * h : -2 * h },
    prompt: '两段的带符号面积相加，净贡献是什么符号？', choices: ['正', '负'], correct: 0
  },
  limits: {
    setup: 'x ≠ 0 时，q(x) = x + 8，单独规定 q(0) = 2。',
    rows: { x: x => x, 'q(x)': x => x === 0 ? 2 : x + 8 },
    prompt: '缩小间隔，两侧的高度越来越接近哪个数？', choices: ['2', '8'], correct: 1
  },
  sides: {
    setup: '当 x < 0 时，q(x) = x + 2。其他位置 q(x) = 6 − x。',
    rows: { x: x => x, 'q(x)': x => x < 0 ? x + 2 : 6 - x },
    prompt: '随着间隔缩小，两边走向同一个高度吗？', choices: ['不同', '相同'], correct: 0
  },
  continuity: {
    setup: '当 x ≠ 0 时，q(x) = x + 4，单独规定 q(0) = 1。',
    rows: { x: x => x, 'q(x)': x => x === 0 ? 1 : x + 4 },
    prompt: '单独改动哪一列就能让这个函数连续？', choices: ['左侧', '点上'], correct: 1
  },
  derivative: {
    setup: '对 q(x) = x²，在 x = 3 处比较差商 [q(3+h) − q(3)] / h。',
    rows: { h: h => h, 差商: h => h === 0 ? '无定义' : ((3 + h) ** 2 - 9) / h },
    prompt: '间隔逐渐缩小时，差商靠近哪一个数？', choices: ['6', '9'], correct: 0
  },
  tangent: {
    setup: '对 q(x) = x²，在 x = 2 处用 L(2+h) = 4 + 4h 做估计。',
    rows: { h: h => h, 切线: h => 4 + 4 * h, 曲线: h => (2 + h) ** 2, 误差: h => h * h },
    prompt: '比较两次取样。把间隔缩小到原来的十分之一，误差变为原来的多少？',
    choices: ['十分之一', '百分之一'], correct: 1
  },
  chain: {
    setup: '设 u = 3x，y = 2u。比较相同一段输入位移引起的变化。',
    rows: { 'Δx': h => h, 'Δu': h => 3 * h, 'Δy': h => 2 * (3 * h) },
    prompt: '输入位移非零时，Δy 是 Δx 的几倍？', choices: ['6 倍', '5 倍'], correct: 0
  }
};

export const distance = z.union([z.literal(1), z.literal(0.1), z.literal(0.01), z.literal(0.001)]);
export const experimentAnswer = (lesson, response) => examples[lesson].correct === response;

function format(value) {
  return typeof value === 'number' ? Number(value.toFixed(7)) : value;
}

export const sampleTool = tool(({ lesson, step }) => {
  const { setup, rows, prompt, choices } = examples[lesson];
  const values = Object.entries(rows).map(([label, fn]) =>
    [label, ...[-step, 0, step].map(n => format(fn(n)))]);
  return {
    id: 'sample', title: '缩小间隔，看两边的变化', setup, prompt, choices, step,
    table: { header: ['位置', '左侧', '点上', '右侧'], rows: values }
  };
}, {
  name: 'sample_neighborhood', description: '按当前课和指定间隔重新计算一组独立例子的数值。零分母单独处理。',
  schema: z.strictObject({ lesson: z.enum(catalog.map(row => row.id)), step: distance })
});

// Parse explicit requests against the same four distances as the instrument. A question about
// the definition at h = 0 is not an instruction to change the instrument.
const smaller = /(?:缩小|减小|调小)(?:十倍|10倍|一档|一级)|(?:变成|调到|缩到)(?:原来的)?(?:十分之一|1\/10)/u;
const bigger = /(?:扩大|放大|增大|调大)(?:十倍|10倍|一档|一级)/u;
const distances = [1, 0.1, 0.01, 0.001];
const command = /(?:步长|间隔|取样距离|[hH])(?:=|取|设为|改为|换成|调成|调到|改成|用|是|缩小到|扩大到|为)?([+\-−]?\d+(?:\.\d+)?(?:e[+\-]?\d+)?)|(?:用|按|换成|改成|调到|取|设为|缩小到|放大到)([+\-−]?\d+(?:\.\d+)?(?:e[+\-]?\d+)?)(?=的?(?:步长|间隔|取样|采样|重算|列[张个]?表))/iu;

function requested(text, current) {
  if (smaller.test(text)) return { step: distances[distances.indexOf(current) + 1], edge: '最小' };
  if (bigger.test(text)) return { step: distances[distances.indexOf(current) - 1], edge: '最大' };
  const match = command.exec(text);
  if (!match || !/(?:改|调|用|设|取|换|重算|算一|列|做|按|看|比较|观察|缩小|放大|采样)/u.test(text)) return null;
  const tail = text.slice(match.index + match[0].length);
  if (/^[\/×*^+%−-]|^[和与、到或][+\-−]?\d/u.test(tail)) return { warning: '每次只调整一个取样间隔。' };
  return { step: Number((match[1] ?? match[2]).replace('−', '-')) };
}

export function sampleRequest(input) {
  const { run, event } = input;
  if (event.action !== 'ask') return null;
  const before = run.coach?.activity;
  const active = before?.id === 'sample';
  const text = event.text.normalize('NFKC').replace(/\s/gu, '');
  if (!active && !/表格|数表|步长|间隔|取样|采样|差商|[hH]=/u.test(text)) return null;
  if (/为什么|能不能|什么是|不[要用]|别调|别改|无需/u.test(text)) return null;
  const result = requested(text, active ? before.step : 0.1);
  if (!result) return null;
  return validateDistance(result);
}

function validateDistance({ step, edge, warning }) {
  if (distance.safeParse(step).success) return { step };
  const explanation = edge ? '已经到' + edge + '一档了。' : (warning ?? '这个间隔不在当前数表的范围内。');
  return { warning: explanation + '可以选 1、0.1、0.01 或 0.001。试试说“用 0.01 的间隔列张表”。' };
}

export function compareSamples(previous, activity) {
  if (previous?.id !== 'sample' || previous.step === activity.step) return activity;
  const label = activity.table.rows.at(-1)[0];
  const read = source => {
    const values = source.table.rows.at(-1);
    return [source.step, values[1], values[3]];
  };
  return { ...activity, previous: { label, header: ['间隔', '左侧', '右侧'], rows: [read(previous), read(activity)] } };
}
