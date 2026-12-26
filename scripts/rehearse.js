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

async function prepare(open, store, capture, lesson) {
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
  if (lesson) {
    await credentials(teacher, '教师', 'course_teacher', key);
    await teacher.locator('.teacher-return').waitFor();
    await student.bringToFront();
    await capture(student, 'before-answer');
    return { student, teacher };
  }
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

async function comparePoints(student, capture) {
  await press(student, '好，试一下');
  await student.locator('.probe').waitFor();
  await capture(student, 'probe');
  await press(student, '会跟着移动');
  await student.locator('.probe .values').waitFor();
  await capture(student, 'table');
  await press(student, '只有 x = 1 这一列');
  await student.locator('[data-stage="withdraw"]').waitFor();
  await capture(student, 'return');
}

async function walk({ student, teacher }, capture) {
  await comparePoints(student, capture);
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
  await independentQuestion(student, capture);
}

async function independentQuestion(student, capture) {
  await student.bringToFront();
  await choose(student, 0);
  await choose(student, 0);
  await student.locator('.independent').waitFor();
  assert.equal(await student.locator('.ask,.invitation,.invitation-cue').count(), 0);
  await capture(student, 'independent');
}

async function assignFollowUp(teacher, capture) {
  await teacher.bringToFront();
  await navigate(teacher, '学习概览');
  await teacher.selectOption('[name=audience]', 'assisted');
  await press(teacher, '预览回访');
  await teacher.locator('.return-sample').waitFor();
  await capture(teacher, 'preview');
  await press(teacher, '确认布置给 1 人');
}

async function submitConclusion(student, capture) {
  await student.bringToFront();
  await press(student, '返回我的课程');
  await press(student, '开始回访', student.locator('.return-strip'));
  const stem = await student.locator('.return-stem').innerText();
  const [, point, intercept] = stem.match(/t ≠ (\d+) 时，p\(t\) = 2t \+ (\d+)/u);
  const limit = String(2 * Number(point) + Number(intercept));
  await capture(student, 'follow-up');
  await student.locator('.return-option').filter({ has: student.getByText(limit, { exact: true }) }).click();
  await press(student, '保存结论，继续选理由');
  assert.equal(await student.locator('.solutions,.ask,.return-result').count(), 0);
  assert.equal(await student.locator('.return-choice strong').innerText(), limit);
  await capture(student, 'reason');
  return stem;
}

async function presentDiscussion(teacher, stem, capture) {
  await teacher.bringToFront();
  await press(teacher, '刷新');
  assert.match(await teacher.innerText('.teacher-return'), /已交 1 人中，有 1 人“结论对，理由还需核对”/);
  await capture(teacher, 'summary');
  await press(teacher, '课堂投屏');
  const board = teacher.locator('.project-screen');
  assert.notEqual(await board.locator('.board-stem').innerText(), stem);
  assert.doesNotMatch(await board.innerText(), /student_one|student_two|course_teacher|已交|周四/);
  assert.match(await board.innerText(), /只要曲线在这一点断开，双侧极限就不存在/);
  assert.doesNotMatch(await board.innerText(), /单独规定的值决定附近的趋势/);
  assert.equal(await board.locator('.board-key').count(), 0);
  await capture(teacher, 'board');
  await press(teacher, '揭晓并追问', board);
  assert.match(await board.locator('.board-key').innerText(), /28/);
  await capture(teacher, 'explain');
  await press(teacher, '结束投屏', board);
}

async function walkLesson({ student, teacher }, capture) {
  const coach = await mistake(student);
  assert.equal(coach.reason, 'CROSS_TASK_MATCH');
  await student.locator('.invitation').waitFor();
  await capture(student, 'invite');
  await comparePoints(student, capture);
  await navigate(teacher, '智能备课');
  await teacher.getByText(/已按这条线索自动备课/).waitFor();
  await teacher.getByRole('button', { name: '写入课程草稿' }).waitFor();
  await capture(teacher, 'plan');
  await independentQuestion(student, capture);
  await choose(student, 1);
  await student.locator('.return-card').waitFor();
  assert.match(await student.innerText('.outcome'), /独立答对/);
  await capture(student, 'first-pass');
  await assignFollowUp(teacher, capture);
  const stem = await submitConclusion(student, capture);
  await press(teacher, '刷新');
  assert.equal(await teacher.getByRole('button', { name: '课堂投屏' }).count(), 0);
  await capture(teacher, 'unpaired');
  // E2E-23 chooses the point-value explanation. Exercise the second misconception here.
  await student.locator('.return-option').filter({ hasText: '只要曲线在这一点断开' }).click();
  await press(student, '提交理由，查看解析');
  await student.locator('.return-result').waitFor();
  assert.match(await student.innerText('.return-result'), /结论选对了，理由还要核对/);
  assert.match(await student.innerText('.outcome'), /独立答对/);
  await capture(student, 'paired');
  await presentDiscussion(teacher, stem, capture);
  await navigate(teacher, '智能备课');
  await teacher.getByText(/这份建议所依据的课程或班情有更新/).waitFor();
  assert.equal(await teacher.getByRole('button', { name: '写入课程草稿' }).count(), 0);
  await capture(teacher, 'stale');
}

async function keepOpen(browser, pages, lesson) {
  console.log(lesson ? '彩排已就绪。学生已预测 5。练习选 4 后看邀请，课堂结束前用教师窗口投屏。'
    : '彩排已就绪。学生停在邀请，教师停在待审建议。切换两个窗口即可练习。');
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

async function runStage(browser, pages, { lesson, capture, check }) {
  if (!check) return keepOpen(browser, pages, lesson);
  if (lesson) return walkLesson(pages, capture);
  return walk(pages, capture);
}

function reportCheck(lesson) {
  console.log(lesson ? '课堂彩排通过。第一次误选触发邀请，独立题首答保留，回访交齐才可投屏，旧备课建议失效。'
    : '彩排通过。相同误选分别等待和邀请，数表核对后收起，双人触发备课，教师复算后仅写草稿，独立题禁助。');
}

export async function rehearse({ check = false, lesson = false, capture = async () => {}, viewport = check ? { width: 1440, height: 900 } : null } = {}) {
  const store = createStore();
  const server = createPlatformServer({ store, base: '/promaic' });
  let browser;
  const errors = [];
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/promaic/';
    browser = await chromium.launch(browserSettings(check));
    const pages = await prepare(() => enter(browser, url, viewport, errors), store, capture, lesson);
    await runStage(browser, pages, { lesson, capture, check });
    assert.deepEqual(errors, []);
    if (check) reportCheck(lesson);
  } finally {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await store.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await rehearse({ check: process.argv.includes('--check'), lesson: process.argv.includes('--lesson') });
}
