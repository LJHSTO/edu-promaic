import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { labFixture, oneStep, twoSteps, distinguished } from '../tests/fixtures/lab.js';

// Reconstruct an actual historical engine from the user's local git history.
// Network access, model credentials and student data are not required.
const commit = '99ea6694882bb06686b66d9083eef8277f0a04d1';
const traces = [
  ['x 两次调整', oneStep, 1],
  ['x 回到原点', twoSteps, 1],
  ['k 两次调整', distinguished, 0]
];

async function replay(engine, inputs, index, mode) {
  const lab = labFixture('chain', { mode }, engine);
  await lab.act('page');
  if (!engine) return runCurrent(lab, inputs);
    const control = ['inner_slope_k-slider', 'x_pos-slider'][index];
    for (const pair of inputs) await lab.act('parameter', { control, scenario: 0, value: pair[index], index });
    const { coach } = lab.run;
    return { status: coach?.status ?? 'wait', prompt: coach?.prompt ?? null };
}

async function runCurrent(lab, inputs) {
  for (const pair of inputs) await lab.sample(pair);
  const { reason, rules, card, plan } = await lab.review();
  return { status: card?.stage ?? 'wait', reason, rules, steps: card?.size ?? 0, checked: plan?.checked };
}

async function compare(engine) {
  const rows = [];
  for (const mode of ['ask', 'auto', 'manual', 'off']) {
    for (const [name, inputs, index] of traces) {
      const before = await replay(engine, inputs, index, mode);
      const after = await replay(undefined, inputs, index, mode);
      const expected = { ask: 'invite', auto: 'predict' }[mode];
      assert.equal(after.status, index && expected ? expected : 'wait');
      rows.push({ name, mode, inputs, before, after });
    }
  }
  return rows;
}

mkdirSync('output', { recursive: true });
const dir = mkdtempSync('output/compare-base-');
try {
  const input = execFileSync('git', ['archive', commit, 'code/core_engine', 'package.json'], { maxBuffer: 16000000 });
  execFileSync('tar', ['xf', '-', '-C', dir], { input });
  const old = await import(pathToFileURL(resolve(dir, 'code/core_engine/tutor/session.js')));
  const rows = await compare(old);
  console.log(JSON.stringify({ commit, protocol: '同一初值 (1,1)，同一滑块两次提交。历史版输入控件变化，新版同时读出未改的另一个量。两端都关闭模型，逐条调用课堂状态转移。新状态只在停下后评估一次。', rows }, null, 2));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
