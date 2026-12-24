import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';

test('I2 计时页离线运行、记录超时和提示、导出并确认清空', async t => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 810 } });
  const requests = [];
  p.on('request', request => { if (request.url().startsWith('http')) requests.push(request.url()); });
  await p.clock.install();
  await p.goto(new URL('../首次使用计时.html', import.meta.url).href);
  await p.context().setOffline(true);
  assert.equal(await p.locator('#progress').innerText(), '已记录 0 / 4');
  const clock = p.locator('#toggle');
  for (const ms of [2300, 11500, 3000, 900]) {
    await clock.click();
    assert.equal(await p.locator('#export').isDisabled(), true);
    await p.clock.fastForward(ms);
    await clock.click();
  }
  const rows = p.locator('#log article');
  await rows.first().getByRole('checkbox').check();
  assert.match(await rows.first().innerText(), /有提示/);
  assert.match(await rows.nth(1).innerText(), /超十秒/);
  await rows.first().getByRole('textbox').fill('误点 | 一次');
  const [download] = await Promise.all([p.waitForEvent('download'), p.locator('#export').click()]);
  const text = await readFile(await download.path(), 'utf8');
  assert.match(text, /误点 一次/);
  assert.match(text, /核对超时或提示/);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 375);
  p.once('dialog', d => d.dismiss());
  await p.locator('#clear').click();
  assert.equal(await p.locator('#progress').innerText(), '已记录 4 / 4');
  p.once('dialog', d => d.accept());
  await p.locator('#clear').click();
  assert.equal(await p.locator('#progress').innerText(), '已记录 0 / 4');
  assert.deepEqual(requests, []);
});
