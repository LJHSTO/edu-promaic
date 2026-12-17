import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { courseVersion, lookupKnowledge } from './knowledge.js';

const pointValues = [0.99, 1, 1.01];
const sample = center => pointValues.map(x => x === 1 ? center : Number((x + 2).toFixed(2)));
const domainValues = [3.9, 4, 4.1];
const quotient = x => x === 4 ? '无定义' : Number(((x * x - 16) / (x - 4)).toFixed(2));

const tasks = {
  point: {
    title: '只移动一个点',
    setup: 'x ≠ 1 时，h(x) = x + 2。把实心点从 5 移到 2。',
    prompt: '只改 h(1)，从两侧靠近的高度会变吗？',
    choices: ['会跟着移动', '不会变'],
    answer: 1, next: 'point-table', source: 'limit-versus-value',
    tool: 'move_point', visual: 'graph'
  },
  'point-table': {
    title: '换成两行数值再看',
    setup: '两行只改变了 h(1)。把同一列的两个值放在一起比较。',
    prompt: '哪一列的函数值变了？',
    choices: ['只有 x = 1 这一列', '左右两列也变了'],
    answer: 0, source: 'nearby-table', tool: 'compare_nearby_values', visual: 'table',
    table: { header: ['x', ...pointValues], rows: [['移动前', ...sample(5)], ['移动后', ...sample(2)]] }
  },
  gap: {
    title: '把空缺和两侧分开',
    setup: '看另一个式子 u(t) = (t² − 16) / (t − 4)。它在 t = 4 处没有定义。',
    prompt: '只凭这一点，能断定两侧没有共同趋势吗？',
    choices: ['能，分母为零', '还要看 t ≠ 4 的两侧'],
    answer: 1, next: 'domain', source: 'two-sided-criterion', tool: 'inspect_domain', visual: 'hole'
  },
  domain: {
    title: '对照原式和约分后的式子',
    setup: 'u(t) = (t² − 16) / (t − 4)，v(t) = t + 4。程序分别计算两行，未定义的点单独标出。',
    prompt: '在表中哪些位置可以用 v 代替 u？',
    choices: ['只有 3.9 和 4.1', '三个位置都可以'],
    answer: 0, next: 'factor', source: 'nearby-domain-check', tool: 'compare_expressions', visual: 'table',
    table: { header: ['t', ...domainValues], rows: [['u(t)', ...domainValues.map(quotient)], ['v(t)', ...domainValues.map(x => x + 4)]] }
  },
  factor: {
    title: '检查约去的因子',
    setup: 't² − 16 = (t − 4)(t + 4)。约去 t − 4 相当于分子、分母同时除以它。',
    prompt: '约去这个因子前，必须确认什么？',
    choices: ['t = 4', 't ≠ 4'],
    answer: 1, source: 'factor-and-cancel', tool: 'check_factor', visual: 'factor'
  },
  contrast: {
    title: '先确定要观察的位置',
    setup: '把原题暂时放在一边。图像在某一点有空缺，而左右两侧都在靠近同一高度。',
    prompt: '要判断极限是否存在，先看哪里？',
    choices: ['看左右两侧的趋势', '只看空缺处有没有值'],
    answer: 0, next: 'point-table', source: 'two-sided-criterion', tool: 'compare_sides', visual: 'hole'
  }
};

function projectTask({ id }) {
  const task = tasks[id];
  const reference = lookupKnowledge({ id: courseVersion + '/' + task.source, courseVersion });
  if (!reference) throw new Error('缺少当前活动的课包依据。');
  const { title, setup, prompt, choices, visual, table } = task;
  return {
    id, title, setup, prompt, choices: [...choices], visual,
    table: table ? { header: [...table.header], rows: table.rows.map(row => [...row]) } : null,
    citation: reference.citation, excerpt: reference.text
  };
}

export const probeTool = tool(projectTask, {
  name: 'build_learning_probe',
  description: '按当前假设选用另一组数值，生成移点、比较两侧或约分检查活动。隐藏判分键。',
  schema: z.strictObject({ id: z.enum(Object.keys(tasks)) })
});

export async function buildProbe(id) {
  const task = await probeTool.invoke({ id });
  return { task, tool: tasks[id].tool };
}

export async function evaluateProbe(probe, choice, step) {
  const task = tasks[probe.id];
  const correct = choice === task.answer;
  if (correct) return { correct, status: 'withdraw', next: null };
  if (!task.next || step >= 2) return { correct, status: 'pause', next: null };
  return { correct, status: 'switch', next: await buildProbe(task.next) };
}
