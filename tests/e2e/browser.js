import { once } from 'node:events';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import axe from 'axe-core';
import { createServer } from '../../code/backend/server.js';

export async function browserClass(t, { width = 1366, ...options } = {}) {
  const server = createServer(options);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => {
    server.closeAllConnections();
    server.close(resolve);
  }));
  const url = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'zh-CN' });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(6000);
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => {
    await browser.close();
    assert.deepEqual(errors, []);
  });
  await page.goto(url);
  await page.locator('#quickStart').waitFor();
  return { page, url };
}

export const click = (page, id) => page.locator('#' + id).click();
export const textOf = (page, id) => page.locator('#' + id).innerText();
export const idle = page => page.locator('#loadingMessage').waitFor({ state: 'hidden' });

export async function prepare(page) {
  await click(page, 'quickStart');
  await click(page, 'startSession');
  await page.locator('#answerGroup').waitFor();
}

export async function answer(page, choice) {
  await page.locator(`input[name=choice][value=${choice}]`).check();
  await click(page, 'submitAnswer');
  await idle(page);
}

export async function checkPage(page, name) {
  await idle(page);
  const width = page.viewportSize().width;
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth
  }));
  assert.ok(scrollWidth <= clientWidth, name + ' 超出 ' + width + 'px 视口');
  if (process.env.SAVE_EVIDENCE === '1') {
    const folder = 'output/cross-test/screens';
    await mkdir(folder, { recursive: true });
    await page.screenshot({ fullPage: true, path: join(folder, name + '-' + width + '.png') });
  }
  await page.evaluate(axe.source);
  const issues = await page.evaluate(async () => {
    const report = await axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
    return report.violations.map(item => [item.id, item.nodes.map(node => [node.target, node.failureSummary])]);
  });
  assert.deepEqual(issues, [], name + ' 页面可访问性检查发现问题 ' + JSON.stringify(issues));
}

export async function selectFilter(page, value) {
  await page.selectOption('#resultFilter', value);
  await idle(page);
  assert.equal(await page.inputValue('#resultFilter'), value);
}
