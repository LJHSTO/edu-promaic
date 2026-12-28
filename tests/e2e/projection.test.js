import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { openProjection, pairedReadings, finishProjection, inputReading } from '../../scripts/present-experiment.js';
import { checkPage } from './browser.js';
import { press } from './platform-driver.js';
import { fixture } from '../fixtures/agent-tools.js';

async function project(t, options = {}) {
  const room = await openProjection(options);
  t.after(room.finish);
  return room;
}

test('UI-X07 两轮同位置输入，先静默再邀请，学生改数触发重算。投影隐藏个人内容，历史实录不发起新请求', async t => {
  const room = await project(t, { viewport: { width: 1280, height: 720 } });
  const { panel, page } = room;
  const actions = [];
  page.on('request', req => {
    if (req.method() === 'POST' && req.url().endsWith('/api/study/submit')) actions.push(req.postDataJSON().event.action);
  });
  const inspect = async name => {
    for (const selector of ['#header', '.studio-side', '.ask textarea']) {
      assert.equal(await page.locator(selector).first().isVisible(), false);
    }
    if (name === 'silent') assert.deepEqual(actions, ['labSample', 'labSample']);
    if (name === 'invite') assert.deepEqual(actions.slice(-3), ['labSample', 'labSample', 'labConsider']);
    if (name === 'revised') assert.ok((await panel.boundingBox()).height < 662);
    if (['invite', 'hypotheses', 'revised', 'finished'].includes(name)) await checkPage(page, 'project-' + name);
  };
  await pairedReadings(room, inspect);
  await finishProjection(room, inspect);
  assert.equal(actions.includes('labHelp'), false);
  const length = actions.length;
  await press(page, '往期在线实录');
  const modal = page.locator('#modal');
  assert.match(await modal.innerText(), /历史记录/);
  assert.equal(await modal.locator('.project-tools tbody tr').count(), 3);
  await press(page, '关闭', modal);
  assert.equal(actions.length, length);
  await press(page, '退出投影');
  assert.equal(await panel.count(), 0);
  assert.equal(await page.locator('.studio-side').isVisible(), true);
  await press(page, '实验投影');
  assert.equal(await panel.locator('.project-before').count(), 0);
  assert.deepEqual(await panel.locator('dd').allTextContents(), ['18.00', '6.00']);
});

test('UI-X08 按服务端的每轮工具清单展示在线选择，不提前显示计划的读数或把重算写成在线调用', async t => {
  const calls = [['preview_experiment', 'p1'], ['preview_experiment', 'p0'], ['suggest_experiment', 'p1']];
  const infer = fixture(() => {
    const [name, id] = calls.shift();
    return { name, args: name === 'suggest_experiment' ? { id, approach: 'predict' } : { id }, model: 'fixture', id: randomUUID() };
  });
  const room = await project(t, { infer });
  await pairedReadings(room);
  const { page, panel } = room;
  await finishProjection(room, async name => {
    if (name === 'invite') {
      assert.match(await panel.innerText(), /试算 P1 → 试算 P0 → 采用 P1/);
      assert.doesNotMatch(await panel.innerText(), /3\.24|3\.60/);
    }
    if (name === 'hypotheses') {
      const table = page.locator('#modal .project-tools tbody');
      assert.deepEqual(await table.locator('td:first-of-type').allTextContents(), ['试算、暂缓', '试算、采用、暂缓', '采用、暂缓']);
      assert.deepEqual(await table.locator('td:last-of-type').allTextContents(), ['试算 P1', '试算 P0', '采用 P1']);
      await checkPage(page, 'project-tools');
    }
    if (name === 'revised') assert.equal(await panel.locator('.project-route').count(), 0);
  });
  assert.equal(infer.seen.length, 3);
});

test('UI-X09 改变输入能得到不同结果。只改 x 时无解，退出后切换到自由探索不再显示投影按钮', async t => {
  const { page, panel } = await project(t);
  await inputReading(page, 1, -1);
  await inputReading(page, null, 1);
  await panel.locator('[data-stage=invite]').waitFor();
  await press(page, '指定能改的量', panel);
  await press(page, '只改 x', page.locator('#modal'));
  assert.match(await panel.innerText(), /当前限制下无解/);
  assert.match(await panel.innerText(), /0 \/ 120/);
  await press(page, '退出投影');
  await press(page, '设置实验');
  await page.selectOption('#modal select[name=goal]', 'free');
  await press(page, '开始新一组');
  assert.equal(await page.locator('#project-start').isVisible(), false);
});
