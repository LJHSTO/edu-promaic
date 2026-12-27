import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { experimentOn, labFixture, oneStep, twoSteps, distinguished, average } from '../fixtures/lab.js';
import { fixture } from '../fixtures/agent-tools.js';
import { experimentEdges, interpretConjecture, planExperiment } from '../../code/core_engine/tutor/experiment-agent.js';
import { experimentFor, readExperiment, assess, experiments } from '../../code/core_engine/tutor/experiment-space.js';
import { designExperiments } from '../../code/core_engine/tutor/experiment-search.js';

const tool = (name, args) => ({ name, args, id: randomUUID(), model: 'fixture' });
const preview = id => tool('preview_experiment', { id });
const offer = id => tool('suggest_experiment', { id, approach: 'contrast' });
const measured = input => readExperiment('chain', input, { kind: 'discover' });

test('UT-X01 两次操作的三条路线。控制量固定和证据重复分开处理', async () => {
  const a = await experimentOn(oneStep);
  const b = await experimentOn(twoSteps);
  const c = await experimentOn(distinguished);
  const { card, plan } = await a.review();
  assert.equal(card.stage, 'invite');
  assert.equal(card.size, 1);
  assert.deepEqual(plan.checked.map(x => [x.examined, x.useful]), [[49, 49], [120, 0]]);
  assert.deepEqual(card.next, { axis: 'k', input: [2, 2] });
  const result = await b.review();
  assert.equal(result.card.size, 2);
  assert.deepEqual(result.plan.checked.map(x => x.useful), [0, 0, 5880, 5880]);
  assert.equal(c.view().reason, 'DISTINGUISHED');
  assert.equal(c.view().pending, false);
  await a.act('labOpen');
  const controls = { ...a.run.parameters };
  await a.act('labPredict', { answer: 'different' });
  assert.deepEqual(a.view().card.reveals[0].readings, [16, 8]);
  assert.deepEqual(a.run.parameters, controls);
  await a.act('labDismiss');
  await a.sample([1, 1.5]);
  assert.equal(a.view().reason, 'REPEATED_SAMPLE');
  const before = a.view();
  await a.sample([1, 1.5]);
  assert.deepEqual(before, a.view());
});

test('UT-X02 学生两次改变条件，路线 1 → 2 → 0，已排除的算法在滚动窗口之后仍保持排除', async () => {
  const lab = await experimentOn(oneStep);
  await lab.review();
  await lab.act('labOpen');
  await lab.act('labChoose');
  assert.equal(lab.view().trial.state, 'choose');
  await lab.sample([1, 0]);
  const { trial, card } = lab.view();
  assert.deepEqual([trial.before, trial.after, card.size], [1, 2, 2]);
  await lab.act('labChoose');
  await lab.sample([3, 1]);
  assert.equal(lab.view().trial.state, 'found');
  assert.deepEqual(lab.view().trial.values, [18, 6]);
  assert.equal(lab.view().card, null);
  for (let i = 1; i < 17; ++i) await lab.sample([1, i / 20]);
  assert.equal(lab.view().reason, 'DISTINGUISHED');
  assert.equal(lab.view().rules.length, 1);
  assert.equal(lab.run.experiment.rows.length, 12);
  assert.equal(lab.view().rows.length, 4);
});

test('UT-X03 回答前不暴露试算结果，先预测再揭示，复现已示范的数另行标记', async () => {
  const lab = await experimentOn(twoSteps, { mode: 'auto', after: 'more' });
  const opened = await lab.review();
  assert.equal(opened.card.stage, 'predict');
  assert.doesNotMatch(JSON.stringify(opened), /"values"|"visits"|"current"|"readings"/);
  await lab.act('labPredict', { answer: 'same' });
  assert.equal(lab.view().card.stage, 'predict');
  assert.equal(lab.view().card.reveals[0].equal, true);
  assert.equal(lab.view().card.reveals.length, 1);
  const next = lab.view().card.next.input;
  await lab.act('labPredict', { answer: 'unsure' });
  assert.equal(lab.view().card.after, 'more');
  assert.equal(lab.view().card.reveals[1].equal, false);
  await lab.act('labHelp', { another: true });
  assert.notDeepEqual(lab.run.experiment.plan.chosen.preview.visits.at(-1).input, next);
  for (let i = 0; i < 2; ++i) await lab.act('labPredict', { answer: 'different' });
  const demonstrated = lab.view().card.reveals.at(-1).input;
  await lab.act('labChoose');
  await lab.sample(demonstrated);
  assert.equal(lab.view().trial.repeated, true);
});

test('UT-X04 先问、直接给、手动、关闭、少打扰、冷却、暂停与恢复均影响实际决策', async () => {
  for (const [profile, reason] of [
    [{ mode: 'off' }, undefined], [{ mode: 'manual' }, 'MANUAL_ONLY'], [{ evidence: 'repeat' }, 'COLLECTING'],
    [{ pace: 'more-time' }, 'COLLECTING'], [{ goal: 'independent' }, 'COLLECTING']
  ]) {
    const lab = await experimentOn(oneStep, profile);
    const view = await lab.review();
    assert.equal(view.reason, reason);
    assert.ok(!view.card && !view.pending);
  }
  const lab = await experimentOn([[1, 1]], { evidence: 'early', approach: 'steps' });
  assert.equal((await lab.review()).plan.approach, 'isolate');
  await lab.act('labMute');
  await lab.sample([1, 2]);
  assert.equal(lab.view().reason, 'LAB_MUTED');
  await lab.act('labResume');
  await lab.sample([1, 3]);
  assert.equal(lab.view().reason, 'COOLDOWN');
  lab.ctx.now += 60001;
  await lab.sample([1, -1]);
  assert.ok((await lab.review()).card);
  await lab.act('labDismiss');
  lab.ctx.now += 120000;
  await lab.sample([1, -2]);
  assert.equal(lab.view().reason, 'BUDGET_EXHAUSTED');
  await lab.act('labHelp');
  assert.equal(lab.view().card.manual, true);
});

test('UT-X05 只能改 x 时无解，解除限制重新选路。更改目标、证据过时与自由探索均撤销旧建议', async () => {
  const lab = await experimentOn(oneStep);
  lab.ctx.now += 15001;
  assert.equal((await lab.review()).reason, 'LAB_EXPIRED');
  await lab.act('labHelp', { only: 'x' });
  assert.equal(lab.view().reason, 'NO_SEPARATION');
  assert.equal(lab.view().plan.checked.length, 1);
  await lab.act('labHelp');
  assert.equal(lab.view().card.size, 1);
  await lab.act('labTarget', { goal: 'free' });
  await lab.sample([2, 2]);
  assert.equal(lab.view().reason, 'FREE_EXPLORATION');
  assert.equal(lab.view().plan, null);
  assert.equal(lab.view().total, 1);
  await lab.act('page', { scene: 0 });
  assert.equal(lab.view(), null);
});

test('UT-X06 k 均不等于 1 时还能识别乘积与和。学生自定的平均值采用同一搜索', async () => {
  const lab = await experimentOn([[2, 0.5], [1.5, 1]]);
  assert.deepEqual(lab.view().rules, ['外层导数 × 内层导数', '外层导数 + 内层导数']);
  assert.equal((await lab.review()).card.size, 1);
  await lab.act('labCompose', { formula: average });
  assert.match(lab.view().proposed, /平均值/);
  await lab.act('labConfirm');
  await lab.sample([1, 0.5]);
  await lab.sample([1.5, 0.25]);
  assert.deepEqual(lab.view().rows.map(row => row.value), [1, 1.13]);
  await lab.act('labHelp');
  assert.equal(lab.view().card.size, 1);
  await lab.act('labCompose', { formula: { ...average, operator: 'times' } });
  await lab.act('labConfirm');
  await lab.sample([1, 2]);
  await lab.act('labHelp');
  assert.equal(lab.view().reason, 'NO_SEPARATION');
});

test('UT-X07 割线目标随目标点改变，接近目标不干预，平移区间只改变位置', async () => {
  const rows = [[-1, 1], [-0.5, 0.5]];
  const a = await experimentOn(rows, {}, 'derivative');
  const result = await a.review();
  assert.equal(result.reason, 'DISPLACED');
  assert.deepEqual(result.card.next, { axis: 'center', input: [0.5, 1.5] });
  await a.act('labTarget', { goal: 'target', target: 0 });
  for (const point of rows) await a.sample(point);
  assert.equal(a.view().reason, 'ON_TARGET');
  await a.act('labTarget', { goal: 'target', target: 2 });
  await a.sample([-1, 0]);
  await a.sample([0, 1]);
  assert.equal(a.view().reason, 'MAKING_PROGRESS');
  await a.act('labTarget', { goal: 'rise' });
  await a.sample([0, 1]);
  await a.sample([1, 2]);
  await a.act('labHelp', { only: 'right' });
  assert.equal(a.view().card.next.axis, 'right');
  assert.equal(experimentFor('chain', 0), null);
  assert.ok(!experiments.derivative.valid([1, 1.1]));
  assert.ok(!experiments.chain.valid([1.1, -0.03]));
});

test('UT-X08 模型可选不同试算顺序，不能采用未算过的路线，看到的下一轮工具取决于试算结果', async () => {
  const requests = [preview('p2'), preview('p0'), offer('p2')];
  const infer = fixture(() => requests.shift());
  const lab = await experimentOn(twoSteps, { infer });
  const { plan, card } = await lab.review();
  assert.equal(plan.provider, 'fixture');
  assert.equal(card.next.axis, 'x');
  assert.equal(plan.history.length, 3);
  assert.deepEqual(infer.seen[0].tools.map(item => item.function.name), ['preview_experiment', 'keep_observing']);
  assert.ok(infer.seen[1].messages.some(item => item.role === 'tool' && item.content.includes('remaining')));
  assert.deepEqual(infer.seen[2].tools.map(item => item.function.name), ['suggest_experiment', 'keep_observing']);
  assert.ok(experimentEdges().some(([a, b]) => a === 'execute' && b === 'choose'));
  assert.equal(lab.run.experiment.offered, 1);
  const untried = await experimentOn(twoSteps, { infer: fixture(() => offer('p2')) });
  const answer = await untried.review();
  assert.equal(answer.plan.provider, 'local');
  assert.equal(answer.card.next.axis, 'k');
});

test('UT-X09 暂缓、配额与超时均有明确结果，明确请求不能被自动暂缓', async () => {
  const wait = fixture(() => tool('keep_observing', { basis: 'exploring' }));
  const lab = await experimentOn(oneStep, { infer: wait });
  assert.equal((await lab.review()).reason, 'LAB_OBSERVE');
  assert.equal(lab.run.experiment.offered, 0);
  await lab.act('labHelp');
  assert.ok(lab.view().card);
  for (const [cause, reason] of [[{ status: 429 }, 'quota'], [{ name: 'TimeoutError' }, 'timeout']]) {
    const infer = fixture(() => { throw Object.assign(new Error('fixture'), cause); });
    const result = await planExperiment({ lesson: 'chain', goal: { kind: 'discover' }, rows: oneStep.map(measured), infer });
    assert.equal(result.chosen.fallback, reason);
    assert.deepEqual(result.chosen.preview.visits.at(-1).values, [16, 8]);
  }
});

test('UT-X10 文字只解释为受限算式或请求澄清，停用和中断不泄漏输入', async () => {
  const phrase = '把两层导数取平均看看';
  assert.equal(await interpretConjecture(null, phrase), null);
  assert.equal(await interpretConjecture(fixture(() => tool('clarify', {})), phrase), null);
  assert.equal(await interpretConjecture(fixture(() => tool('form_rule', { ...average, other: 'raw' })), phrase), null);
  const lab = labFixture('chain', { infer: fixture(() => tool('form_rule', average)) });
  await lab.act('page');
  await lab.act('labRule', { claim: phrase });
  assert.ok(!JSON.stringify(lab.run).includes(phrase));
  assert.match(lab.view().proposed, /平均值/);
  await lab.act('labConfirm');
  assert.equal(lab.view().goal.kind, 'custom');
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(interpretConjecture(lab.ctx.infer, phrase, controller.signal), { name: 'AbortError' });
});

test('UT-X11 多种解释时先压缩最坏分组，再比较移动成本，存在有效一步不搜两步', () => {
  const rows = [[1, 0]].map(measured);
  const goal = { kind: 'discover' };
  const assessment = assess('chain', goal, rows);
  const design = designExperiments({ lesson: 'chain', goal, rows, assessment });
  assert.deepEqual(assessment.rules, ['product', 'outer', 'height']);
  assert.ok(design.options.every(row => row.worst === 2 && row.path.length === 1));
  assert.equal(design.checked.length, 2);
});
