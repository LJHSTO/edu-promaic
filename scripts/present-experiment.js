// Local classroom for projection. A normal launch creates an empty table.
// --check is the automated rehearsal. Online inference requires an explicit config.
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import assert from 'node:assert/strict';
import { openLab } from './rehearse-experiment.js';
import { press, settle } from '../tests/e2e/platform-driver.js';
import { createInference } from '../code/backend/platform/inference.js';

export async function openProjection({ infer, headless = true, viewport = { width: 1366, height: 768 } } = {}) {
  const room = await openLab({ infer, headless, viewport });
  try {
    const { page } = room;
    if (infer) {
      await press(page, '设置实验');
      await press(page, '本节启用在线选路');
    }
    await press(page, '实验投影');
    const panel = page.locator('#project-panel');
    await panel.waitFor();
    assert.equal(await panel.locator('tbody tr').count(), 0);
    return { ...room, panel };
  } catch (error) {
    await room.finish();
    throw error;
  }
}

export async function inputReading(page, k, x) {
  const fields = page.locator('#lab-bar input[type=number]');
  if (k !== null) await fields.first().fill(String(k));
  const position = fields.nth(1);
  await position.fill(String(x));
  await position.press('Enter');
  await settle(page);
  const row = page.locator('#project-panel tbody tr').last();
  await row.waitFor();
  assert.deepEqual((await row.locator('td').allTextContents()).slice(0, 2).map(Number),
    [k ?? Number(await fields.first().inputValue()), x]);
}

export async function pairedReadings({ page, panel }, inspect = async () => {}) {
  await inputReading(page, 2, 1.5);
  await inputReading(page, null, 2);
  await panel.getByText('已有反例，保持安静').waitFor();
  assert.equal(await panel.locator('.lab-card').count(), 0);
  assert.equal(await panel.locator('td.split').count(), 2);
  await inspect('silent');
  await press(page, '留作对照，另起一组', panel);
  assert.equal(await panel.locator('tbody tr').count(), 0);
  await inputReading(page, 1, 1.5);
  await inputReading(page, null, 2);
  assert.match(await panel.locator('.project-before').innerText(), /12 ≠ 6.*16 ≠ 8/);
  assert.equal(await panel.locator('td.match').count(), 2);
}

export async function finishProjection({ page, panel }, inspect = async () => {}) {
  await panel.locator('.lab-card[data-stage=invite]').waitFor();
  await inspect('invite');
  await panel.locator('.project-basis').click();
  const dialog = page.locator('#modal');
  assert.equal(await dialog.getByRole('cell', { name: '保留' }).count(), 2);
  assert.equal(await dialog.getByRole('cell', { name: '排除' }).count(), 2);
  await inspect('hypotheses');
  await press(page, '关闭', dialog);
  await press(page, '一起试试', panel);
  assert.match(await panel.locator('.lab-card').innerText(), /第 1 \/ 1 步/);
  await inspect('first');
  await press(page, '我来选数', panel);
  await inputReading(page, null, 0);
  assert.match(await panel.innerText(), /1 步 → 2 步/);
  assert.match(await panel.locator('.project-counts').innerText(), /0 \/ 49.*0 \/ 120/);
  await inspect('revised');
  await press(page, '我来选数', panel);
  await inputReading(page, 3, 1);
  assert.deepEqual(await panel.locator('dd').allTextContents(), ['18.00', '6.00']);
  assert.equal(await panel.locator('.lab-card').count(), 0);
  await inspect('finished');
}

export async function present({ infer, check = false } = {}) {
  if (check && infer) throw new Error('自动彩排只使用课内计算。联机演示请单独启动。');
  const room = await openProjection({ infer, headless: check, viewport: check ? undefined : null });
  try {
    if (check) {
      await pairedReadings(room);
      await finishProjection(room);
      console.log('通过。两轮只改 k，分别保持安静和主动邀请。四种算法剩两种，改到原点后重算，学生自己找到 18 和 6。');
      return;
    }
    console.log(infer ? '本节已启用真实在线选路。' : '本节使用课内计算。');
    console.log('课堂已就绪。先令 k = 2，依次提交 x = 1.5、2。留作对照后，再令 k = 1 重做。关窗即清除临时记录。');
    await room.page.waitForEvent('close', { timeout: 0 });
  } finally { await room.finish(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { check: { type: 'boolean' }, config: { type: 'string' } } });
  let infer;
  if (values.config) {
    try { infer = createInference(values.config); }
    catch { throw new Error('无法加载推理配置。可不带 --config 启动课内计算。'); }
  }
  await present({ infer, check: values.check });
}
