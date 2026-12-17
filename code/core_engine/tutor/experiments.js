import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { catalog } from './curriculum.js';

const examples = {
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
