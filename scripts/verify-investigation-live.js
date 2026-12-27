import { pathToFileURL } from 'node:url';
import { testCourse } from '../tests/fixtures/experiment-course.js';
import { oneStep, distinguished, twoSteps } from '../tests/fixtures/lab.js';
import { createInference } from '../code/backend/platform/inference.js';

const cases = [
  ['separate', distinguished],
  ['single', oneStep],
  ['bridge', twoSteps],
  ['new-rule', [[1, 0.5], [1.5, 0.25]], '把外层和内层的导数取平均，能当复合导数吗？']
];

function clean({ action, status, origin, route, reason, experiment, steps, calls, spans, ms }) {
  const metrics = calls.map(({ usage, result, model, ms, attempted }) => ({ usage, result, model, ms, attempted }));
  return { action, status, origin, route, reason, experiment, steps, calls: metrics, spans, ms };
}

async function compareCase(infer, [name, pairs, claim]) {
  const course = await testCourse({ infer });
  try {
    const { lab, set } = await course.begin();
    await lab('labOnline', { enabled: true });
    if (claim) {
      const { proposed } = await lab('labRule', { claim });
      if (proposed !== '外层导数 与 内层导数的平均值') return { name, proposed, reason: 'UNCONFIRMED' };
      await lab('labConfirm');
    }
    let state = await set(pairs);
    const remote = { rows: state.rows, rules: state.rules, reason: state.reason, plan: state.plan };
    if (state.card?.stage === 'invite') state = await lab('labOpen');
    while (state.card?.stage === 'predict') state = await lab('labPredict', { answer: 'unsure' });
    remote.reveals = state.card?.reveals;
    const logs = (await course.traces()).rows.reverse().map(clean);
    return { name, claim, remote, logs };
  } finally {
    await course.finish();
  }
}

// The public report contains only synthetic observations, validated actions and
// timings. Independent temporary classrooms avoid sharing state across cases.
export async function runOnline(infer) {
  if (!infer?.functions) throw new Error('A configured tool-calling model is required.');
  const comparisons = [];
  for (const record of cases) comparisons.push(await compareCase(infer, record));
  return { date: new Date().toISOString().slice(0, 10), method: '隔离测试班，课堂服务真实调用，不含研究样本。每种条件各一次。', comparisons };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] !== '--config' || !process.argv[3]) throw new Error('需显式传入 --config 及获准使用的推理配置文件路径，约 5 至 10 次调用。');
  const report = await runOnline(createInference(process.argv[3]));
  console.log(JSON.stringify(report, null, 2));
}
