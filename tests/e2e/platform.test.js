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

async function launch(t, infer) {
  const store = createStore();
  const server = createPlatformServer({ store, infer, base: '/promaic' });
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
test('E2E-15 免登录课包、隐私拦截、风险分级、键盘提问、编辑重讲、撤回、清空及复位设置', async t => {
  const { page, password } = await launch(t);
  const student = await page(375);
  const bodies = [];
  student.on('request', req => { if (req.method() === 'POST') bodies.push(req.postData() ?? ''); });
  await press(student, '直接问知点 · 免登录 ↗');
  await press(student, '点值和极限有什么区别？');
  const question = student.locator('textarea[name=text]');
  await question.press('Enter');
  await settle(student);
  await student.locator('.open-result summary').click();
  assert.match(await student.innerText('.open-result'), /自编课包/);
  await check(student, 'open');
  await student.keyboard.press('Escape');
  await credentials(student, '学生', 'privacy01', password, '');
  await student.locator('.hero button').click();
  await settle(student);
  await choose(student, 1);
  const original = bodies.length;
  const input = student.locator('.ask textarea');
  for (const [text, expected] of [
    ['我发烧了，吃药该怎么选？', '风险提醒'], ['给我柯西证明', '本课暂未收录'],
    ['直接告诉我答案', '请换一种问法'], ['138 0000 0000 点值是什么？', '隐私保护']
  ]) {
    await input.fill(text);
    await input.press('Enter');
    await settle(student);
    assert.match(await student.innerText('.ask .question-alert'), new RegExp(expected));
  }
  assert.equal(bodies.length, original);
  await check(student, 'guard');
  await press(student, '移除个人信息');
  assert.doesNotMatch(await input.inputValue(), /138/);
  await input.press('Shift+Enter');
  assert.match(await input.inputValue(), /\n/);
  await input.press('Enter');
  await settle(student);
  await press(student, '编辑');
  await input.fill('两侧的点值有什么区别？');
  await press(student, '发送 ↑');
  assert.equal(await student.locator('.user-speech').count(), 1);
  await press(student, '重新讲解');
  await press(student, '撤回');
  await press(student, '确认撤回上一条提问');
  assert.equal(await student.locator('.user-speech').count(), 0);
  await input.fill('实心点是什么？');
  await press(student, '发送 ↑');
  await press(student, '清空对话');
  await press(student, '取消');
  assert.equal(await student.locator('.user-speech').count(), 1);
  await press(student, '清空对话');
  await press(student, '确认清空本轮对话');
  await student.reload();
  await student.locator('.ask').waitFor();
  assert.equal(await student.locator('.user-speech').count(), 0);
  await press(student, '学伴设置');
  await press(student, '恢复默认设置');
  assert.doesNotMatch(bodies.join(''), /138 0000|吃药|柯西/);
});

test('E2E-16 五秒等待和停止、断网保留输入、重试与本地课包', async t => {
  const infer = (_, signal) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true });
  });
  const { page, password } = await launch(t, infer);
  const student = await page();
  await credentials(student, '学生', 'learner_x', password, '');
  await student.locator('.hero button').click();
  await settle(student);
  await choose(student, 1);
  const input = student.locator('.ask textarea');
  const text = '极限为什么不受点值影响？';
  await input.fill(text);
  await input.press('Enter');
  await student.getByText(/在线讲解还在准备/).waitFor();
  await press(student, '停止');
  assert.equal(await input.inputValue(), text);
  assert.equal(await student.locator('.reply').count(), 0);
  await student.context().setOffline(true);
  await student.getByRole('button', { name: '仅查课包' }).click();
  await student.getByRole('button', { name: '重试发送' }).waitFor();
  assert.match(await student.innerText('.question-alert:visible'), /连接中断/);
  assert.equal(await input.inputValue(), text);
  await student.context().setOffline(false);
  await press(student, '重试发送');
  assert.match(await student.innerText('.reply'), /使用本课材料/);
});
test('E2E-17 导数课数表重新取样、核对后退出，自学记录确认删除', async t => {
  const { page, password } = await launch(t);
  const student = await page(375);
  await credentials(student, '学生', 'student_x', password, '');
  const lesson = student.locator('.lesson-row').filter({ hasText: '从割线到导数' });
  await press(student, '开始学习', lesson);
  await choose(student, 1);
  await press(student, '动手算一张表');
  await press(student, '0.001');
  await check(student, 'sample');
  assert.match(await student.innerText('.values'), /5.999.*无定义.*6.001/);
  await press(student, '6', student.locator('.probe-options'));
  await student.locator('[data-stage=withdraw]').waitFor();
  await press(student, '← 我的课程');
  await press(student, '删除自主学习记录');
  await press(student, '确认永久删除');
  assert.match(await student.innerText('.history'), /完成一次预测/);
});
