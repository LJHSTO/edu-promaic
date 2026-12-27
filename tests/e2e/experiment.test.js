import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { openLab, checkReplan, recordPair } from '../../scripts/rehearse-experiment.js';
import { checkPage } from './browser.js';
import { press, settle } from './platform-driver.js';
import { fixture } from '../fixtures/agent-tools.js';
import { average } from '../fixtures/lab.js';

const frame = page => page.frameLocator('.maic .maic-frame');
const text = (page, selector) => frame(page).locator(selector).textContent();
const count = (page, n) => page.locator('.lab-record tbody tr').nth(n - 1).waitFor();
const answer = (name, args) => ({ name, args, id: randomUUID(), model: 'fixture' });

async function learner(t, options = {}) {
  const { page, finish } = await openLab({ viewport: { width: 1366, height: 768 }, ...options });
  t.after(finish);
  return page;
}

test('UI-X01 投影答辩主线。真实课件按学生选择重算，支持键盘与刷新续做', async t => {
  const page = await learner(t);
  await checkReplan(page, async stage => {
    if (['invitation', 'two'].includes(stage)) await checkPage(page, 'experiment-' + stage);
  });
  assert.equal(await text(page, '#chain_multiplier-display'), '18.00');
  assert.equal(await text(page, '#outer_derivative_val-display'), '6.00');
  await page.reload();
  await page.locator('.maic [data-ready=yes]').waitFor();
  await frame(page).locator('#chain_multiplier-display').getByText('18.00').waitFor();
  assert.match(await page.locator('.lab-finding').innerText(), /能区分算法/);
  await press(page, '完成对照');
  assert.match(await page.locator('.lab-record tbody').innerText(), /18\.00/);
});

test('UI-X02 不点击求助或记数按钮。两次滑块操作触发邀请，预测后再打开副本，原图保持不变', async t => {
  const page = await learner(t, { viewport: { width: 1560, height: 940 } });
  const occupancy = scope => scope.locator('#controls-panel').evaluate(el => el.clientWidth / globalThis.innerWidth);
  assert.ok(await occupancy(frame(page)) > 0.97, '大屏下控制区应占满课件宽度');
  const slider = frame(page).locator('#x_pos-slider');
  await slider.press('ArrowRight');
  await count(page, 1);
  await slider.press('ArrowRight');
  await count(page, 2);
  const stage = page.locator('.lab-card');
  await press(page, '一起试试', stage);
  assert.equal(await page.locator('.lab-finding').count(), 0);
  const original = await text(page, '#chain_multiplier-display');
  assert.equal(original, '2.20');
  await press(page, '不同', stage);
  const displayed = await page.locator('.lab-finding dd').first().innerText();
  await press(page, '在课件副本中核对');
  const copy = page.frameLocator('#modal iframe');
  await copy.locator('#chain_multiplier-display').getByText(displayed).waitFor();
  assert.ok(await occupancy(copy) > 0.97, '课件副本也应占满整行');
  await press(page, '原图', page.locator('#modal'));
  await copy.locator('#chain_multiplier-display').getByText(original).waitFor();
  await press(page, '关闭', page.locator('#modal'));
  assert.equal(await text(page, '#chain_multiplier-display'), original);
  await press(page, '指定能改的量');
  await press(page, '只改 x');
  assert.match(await page.locator('.lab-detail').innerText(), /找不到/);
  await press(page, '改动限制 · x');
  await press(page, '解除限制再试');
  await page.locator('.lab-card[data-stage=predict]').waitFor();
  await press(page, '收起，自己试');
});

test('UI-X03 手机自选算法，禁止自动记数时粗调不锁定实验值，显式提交后试算', async t => {
  const page = await learner(t, { viewport: { width: 390, height: 844 } });
  await page.locator('#lab-bar input[type=checkbox]').uncheck();
  await frame(page).locator('#inner_slope_k-slider').press('ArrowRight');
  await page.locator('#lab-status').getByText('尚未记下').waitFor();
  assert.equal(await page.locator('.lab-record tbody tr').count(), 0);
  await press(page, '设置实验');
  await page.locator('#modal summary').getByText('提出自己的算法').click();
  await press(page, '核对算式');
  await press(page, '确认算式');
  for (const pair of [[1, 0.5], [1.5, 0.25]]) await recordPair(page, pair);
  await page.locator('#lab-near .lab-card[data-stage=invite]').waitFor();
  assert.match(await page.locator('#lab-near').innerText(), /平均值/);
  await checkPage(page, 'experiment-own');
  await press(page, '这次实验先别提醒');
  await page.locator('.lab-detail').getByText('这次实验已暂停提醒。').waitFor();
});

test('UI-X04 割线实验。能恢复不相交的区间，在另一目标下保留学生探索', async t => {
  const page = await learner(t, { lesson: 'derivative' });
  await recordPair(page, [-3, -2]);
  await recordPair(page, [2, 3]);
  assert.equal(await text(page, '#x1-display'), '2.00');
  assert.equal(await text(page, '#x2-display'), '3.00');
  await page.reload();
  await frame(page).locator('#x1-display').getByText('2.00').waitFor();
  await press(page, '设置实验');
  await press(page, '开始新一组');
  await recordPair(page, [-1, 1]);
  await recordPair(page, [-0.5, 0.5]);
  await press(page, '一起试试');
  assert.match(await page.locator('.lab-card').innerText(), /平移到 \[0.5, 1.5\]/);
  await press(page, '会变');
  assert.deepEqual(await page.locator('.lab-finding dd').allInnerTexts(), ['2.00', '0.00']);
  await press(page, '设置实验');
  await page.fill('[name=target]', '0');
  await press(page, '开始新一组');
  await recordPair(page, [-1, 1]);
  await recordPair(page, [-0.5, 0.5]);
  assert.match(await page.locator('.lab-detail').innerText(), /覆盖目标/);
  assert.equal(await page.locator('.lab-card').count(), 0);
});

test('UI-X05 文字猜想先确认，在线工具调用后出实验，问答框可按本轮数据追问', async t => {
  const infer = fixture(request => {
    const menu = request.tools.map(entry => entry.function.name);
    if (menu.includes('form_rule')) return answer('form_rule', average);
    if (menu.includes('suggest_experiment')) return answer('suggest_experiment', { id: 'p0', approach: 'contrast' });
    return answer('preview_experiment', { id: 'p0' });
  });
  const page = await learner(t, { infer });
  await press(page, '设置实验');
  await press(page, '本节启用在线选路');
  await press(page, '设置实验');
  await page.fill('#modal input[name=claim]', '两层导数取平均能行吗');
  await press(page, '请知点转成算式');
  await press(page, '确认算式');
  await recordPair(page, [1, 0.5]);
  await recordPair(page, [1.5, 0.25]);
  await page.locator('.lab-card[data-stage=invite]').waitFor();
  assert.equal(infer.seen.length, 3);
  const ask = page.locator('.ask textarea');
  await ask.fill('刚才两次读数差多少？');
  await ask.press('Enter');
  await settle(page);
  await page.locator('.messages').getByText(/相差 0.13/).first().waitFor();
  assert.equal(infer.seen.length, 3);
});
