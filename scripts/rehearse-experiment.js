// Start the actual study service on a loopback port with disposable synthetic
// accounts. No response fixtures, model credentials, scores or preset plans.
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createPlatformServer } from '../code/backend/platform/server.js';
import { createStore } from '../code/backend/platform/store.js';
import { credentials, press } from '../tests/e2e/platform-driver.js';

export async function openLab({ viewport, infer, headless = true, lesson = 'chain', browser: running, store = createStore() } = {}) {
  const server = createPlatformServer({ store, infer, base: '/promaic' });
  const errors = [];
  let browser;
  let page;
  async function finish() {
    if (running) await page?.context().close();
    else await browser?.close();
    server.closeAllConnections();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await store.close();
    assert.deepEqual(errors, []);
  }
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/promaic/';
    browser = running ?? await chromium.launch({ headless, channel: process.env.BROWSER_CHANNEL || 'chrome' });
    page = await browser.newPage({ viewport, locale: 'zh-CN' });
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15000);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await credentials(page, '学生', 'study_' + randomUUID().slice(0, 8), randomUUID(), '');
    await press(page, lesson === 'chain' ? '复合函数实验' : '割线实验');
    await page.locator('.maic [data-ready=yes]').waitFor();
    return { page, finish, browser };
  } catch (error) {
    await finish();
    throw error;
  }
}

export async function recordPair(page, pair) {
  const controls = page.locator('#lab-bar input[type=number]');
  for (const i of [0, 1]) await controls.nth(i).fill(String(pair[i]));
  await press(page, '记下读数');
}

export async function checkReplan(page, snapshot = async () => {}) {
  await recordPair(page, [1, 1.5]);
  await recordPair(page, [1, 2]);
  const stage = page.locator('.lab-card');
  await page.locator('.lab-card[data-stage=invite]').waitFor();
  await snapshot('invitation');
  await press(page, '一起试试', stage);
  assert.match(await stage.innerText(), /第 1 \/ 1 步/);
  await snapshot('one');
  await press(page, '我来选数', stage);
  await recordPair(page, [1, 0]);
  assert.match(await stage.innerText(), /原来 1 步，现在要 2 步/);
  await snapshot('two');
  await press(page, '查看试算记录');
  assert.match(await page.locator('#modal').innerText(), /5,880/);
  await snapshot('search');
  await press(page, '关闭', page.locator('#modal'));
  await press(page, '我来选数', stage);
  await recordPair(page, [3, 1]);
  const summary = await page.locator('.lab-finding').innerText();
  assert.match(summary, /能区分算法/);
  assert.match(summary, /18\.00/);
  assert.match(summary, /6\.00/);
  assert.equal(await stage.count(), 0);
  await snapshot('found');
}

export async function rehearseExperiment(check) {
  const opened = await openLab({ headless: check, viewport: check ? { width: 1366, height: 768 } : null });
  try {
    if (check) {
      await checkReplan(opened.page);
      console.log('实操通过。原计划一步，学生换数后重新计算为两步，学生自己选出有区分力的数后结束引导。');
      return;
    }
    console.log('一次性本地课堂已就绪。先记当前读数，再把 x 改为 2 并记下。关闭页面即结束。');
    await opened.page.waitForEvent('close', { timeout: 0 });
  } finally {
    await opened.finish();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await rehearseExperiment(process.argv.includes('--check'));
}
