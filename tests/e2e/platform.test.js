import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { createStore } from '../../code/backend/platform/store.js';
import { issueCodes } from '../../code/backend/platform/accounts.js';
import { createPlatformServer } from '../../code/backend/platform/server.js';
import { checkPage } from './browser.js';
import { credentials, publish, press, startStudent, intervention, finishLesson, teacherReport, choose, settle } from './platform-driver.js';

async function launch(t) {
  const store = createStore();
  const server = createPlatformServer({ store, base: '/promaic' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const failures = [];
  t.after(async () => {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
    store.close();
    assert.deepEqual(failures, []);
  });
  async function page(width = 1440) {
    const p = await browser.newPage({ viewport: { width, height: 920 }, locale: 'zh-CN' });
    p.on('pageerror', error => failures.push(error.message));
    p.setDefaultTimeout(10000);
    await p.goto('http://127.0.0.1:' + server.address().port + '/promaic');
    await p.locator('.signin').waitFor();
    return p;
  }
  return { page, code: issueCodes(store, 1)[0], password: randomUUID() };
}

const check = (page, name) => checkPage(page, 'platform-' + name);

test('E2E-13 注册开班、跨设备接续邀请、执行与换工具、独立作答、教师回看和留言', async t => {
  const { page, password, code } = await launch(t);
  const teacher = await page();
  await check(teacher, 'welcome');
  await credentials(teacher, '教师', 'teacher_a', password, code);
  const invite = await publish(teacher);
  const student = await page();
  await credentials(student, '学生', 'learner_a', password, invite);
  await startStudent(student, check);
  const phone = await page(375);
  await credentials(phone, '学生', 'learner_a', password);
  await phone.locator('.hero button').click();
  await phone.locator('.invitation').waitFor();
  await check(phone, 'resumed');
  await intervention(phone, check);
  await student.reload();
  await student.locator('.reply:visible').first().waitFor();
  await finishLesson(student, check);
  await teacherReport(teacher, check);
  await phone.reload();
  await phone.locator('.outcome').waitFor();
  await press(phone, '返回我的课程');
  assert.match(await phone.innerText('.comments'), /上课时/);
  const download = teacher.waitForEvent('download');
  await press(teacher, '导出 CSV');
  assert.match((await download).suggestedFilename(), /limits.*csv/);
});

test('E2E-14 自学、选对但理由冲突、可跳过检查、设置与复习在窄屏生效', async t => {
  const { page, password } = await launch(t);
  const student = await page(360);
  await credentials(student, '学生', 'learner_b', password, '');
  await student.locator('.hero button').click();
  await settle(student);
  await choose(student, 1);
  await student.fill('[name=rationale]', '我觉得极限就是点值');
  await choose(student, 1);
  await check(student, 'conflict');
  assert.match(await student.innerText('.invitation'), /选项是对的/);
  await press(student, '继续下一题 →');
  await choose(student, 0);
  await choose(student, 0);
  await press(student, '换题复习');
  await choose(student, 1);
  await check(student, 'memory');
  assert.match(await student.innerText('.invitation'), /上轮独立题/);
  await press(student, '学伴设置');
  await student.selectOption('[name=mode]', 'off');
  await press(student, '保存设置');
  assert.equal(await student.locator('.invitation').count(), 0);
  await press(student, '退出');
  await student.locator('.signin').waitFor();
});
