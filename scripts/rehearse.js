// Run the real classroom with a disposable in-memory store, no model and no saved credentials.
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { issueCodes } from '../code/backend/platform/accounts.js';
import { createStore } from '../code/backend/platform/store.js';
import { createPlatformServer } from '../code/backend/platform/server.js';
import { choose, credentials, press, publish } from '../tests/e2e/platform-driver.js';

async function navigate(page, name) {
  const nav = page.locator('#workspace-nav');
  if (!await nav.isVisible()) await press(page, '展开导航');
  await press(page, name, nav);
}

async function enter(browser, url, viewport, errors) {
  const page = await browser.newPage({ viewport, locale: 'zh-CN' });
  page.on('pageerror', error => errors.push(error.name));
  page.setDefaultTimeout(15_000);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('.signin').waitFor();
  return page;
}

async function makePrediction(page, handle, invite, prediction) {
  await credentials(page, '学生', handle, randomUUID(), invite);
  await press(page, '进入学习');
  await page.locator('.maic-frame-holder[data-ready=yes]').waitFor();
  await press(page, '开始图形探索');
  await choose(page, prediction);
}

async function mistake(page) {
  const response = page.waitForResponse(r => r.url().endsWith('/api/study/submit') &&
    r.request().postDataJSON().event.action === 'answer');
  await choose(page, 1);
  const data = await (await response).json();
  assert.equal(data.summary.wrong, 1);
  return data.coach;
}

async function prepare(open, store, capture) {
  const teacher = await open();
  const key = randomUUID();
  await credentials(teacher, '教师', 'course_teacher', key, (await issueCodes(store, 1))[0]);
  const invite = await publish(teacher);
  await navigate(teacher, '智能备课');
  await teacher.selectOption('[name=threshold]', '2');
  await press(teacher, '开启一次观察');
  await teacher.getByText('观察中', { exact: true }).waitFor();
  await capture(teacher, 'watch');
  await navigate(teacher, '退出');
  await teacher.locator('.signin').waitFor();

  const first = await open();
  await makePrediction(first, 'student_one', invite, 1);
  assert.equal(await mistake(first), null);
  await capture(first, 'wait');
  await first.close();

  const student = await open();
  await makePrediction(student, 'student_two', invite, 0);
  const coach = await mistake(student);
  assert.equal(coach.reason, 'CROSS_TASK_MATCH');
  await student.locator('.invitation').waitFor();
  await capture(student, 'invite');

  await credentials(teacher, '教师', 'course_teacher', key);
  await navigate(teacher, '智能备课');
  await teacher.getByText(/已按这条线索自动备课/).waitFor();
  await teacher.locator('.proposed-question').waitFor();
  assert.ok(await teacher.getByRole('button', { name: '写入课程草稿' }).isVisible());
  await capture(teacher, 'plan');
  await student.bringToFront();
  return { student, teacher };
}

async function walk({ student, teacher }, capture) {
  await press(student, '好，试一下');
  await student.locator('.probe').waitFor();
  await capture(student, 'probe');
  await press(student, '会跟着移动');
  await student.locator('.probe .values').waitFor();
  await capture(student, 'table');
  await press(student, '只有 x = 1 这一列');
  await student.locator('[data-stage="withdraw"]').waitFor();
  await capture(student, 'return');
  await teacher.bringToFront();
  await navigate(teacher, '智能体运行');
  await press(teacher, '主动判断', teacher.locator('.runtime-filters'));
  await teacher.getByText('少一条线索，会怎样？').first().click();
  assert.match(await teacher.locator('.signal-test').innerText(), /去掉本轮预测[\s\S]+改为保持安静/);
  await capture(teacher, 'comparison');
  await press(teacher, '提供帮助', teacher.locator('.episode-steps'));
  await press(teacher, '查看执行路径');
  await teacher.locator('#modal .decision-graph svg').first().waitFor();
  await capture(teacher, 'graph');
  await teacher.keyboard.press('Escape');
  await navigate(teacher, '智能备课');
  const review = teacher.waitForResponse(r => r.url().endsWith('/api/teacher/plan/review'));
  await press(teacher, '写入课程草稿');
  const result = await (await review).json();
  assert.equal(result.latest.status, 'approved');
  assert.equal(result.draft.question, result.latest.plan.question);
  assert.equal(result.published.revision, 0);
  await teacher.getByText('已写入草稿', { exact: true }).first().waitFor();
  await capture(teacher, 'approved');
  await student.bringToFront();
  await choose(student, 0);
  await choose(student, 0);
  await student.locator('.independent').waitFor();
  assert.equal(await student.locator('.ask,.invitation,.invitation-cue').count(), 0);
  await capture(student, 'independent');
}

async function keepOpen(browser, pages) {
  console.log('彩排已就绪。学生停在邀请，教师停在待审建议。切换两个窗口即可练习。');
  console.log('本机临时班使用课包，未调用外部模型。关闭两个窗口或在终端按 Ctrl+C 结束。');
  const controller = new AbortController();
  try {
    const interrupt = once(process, 'SIGINT', { signal: controller.signal });
    await Promise.race([Promise.all(Object.values(pages).map(p => once(p, 'close'))), once(browser, 'disconnected'), interrupt]);
  } finally {
    controller.abort();
  }
}

function browserSettings(check) {
  return { headless: check, channel: process.env.BROWSER_CHANNEL || 'chrome' };
}

export async function rehearse({ check = false, capture = async () => {}, viewport = check ? { width: 1440, height: 900 } : null } = {}) {
  const store = createStore();
  const server = createPlatformServer({ store, base: '/promaic' });
  let browser;
  const errors = [];
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/promaic/';
    browser = await chromium.launch(browserSettings(check));
    const pages = await prepare(() => enter(browser, url, viewport, errors), store, capture);
    if (check) await walk(pages, capture);
    else await keepOpen(browser, pages);
    assert.deepEqual(errors, []);
    if (check) console.log('彩排通过。相同误选分别等待和邀请，数表核对后收起，双人触发备课，教师复算后仅写草稿，独立题禁助。');
  } finally {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await store.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await rehearse({ check: process.argv.includes('--check') });
}
