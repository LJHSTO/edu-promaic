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
  await press(phone, '继续学习', phone.locator('.featured'));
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
  assert.match((await download).suggestedFilename(), /values.*csv/);
});

test('E2E-14 自学、选对但理由冲突、可跳过检查、设置与复习在窄屏生效', async t => {
  const { page, password } = await launch(t);
  const student = await page(360);
  await credentials(student, '学生', 'learner_b', password, '');
  await press(student, '进入学习');
  await press(student, '开始图形探索');
  await choose(student, 1);
  await student.fill('[name=rationale]', '我觉得极限就是点值');
  await choose(student, 0);
  await check(student, 'conflict');
  assert.match(await student.innerText('.invitation'), /选项是对的/);
  await press(student, '继续下一题 →');
  await choose(student, 0);
  await choose(student, 2);
  await press(student, '换题复习');
  await choose(student, 1);
  await check(student, 'memory');
  assert.match(await student.innerText('.invitation'), /上轮独立题/);
  await press(student, '帮助偏好', student.locator('.studio-side'));
  await student.check('input[name=mode][value=off]');
  await press(student, '保存偏好');
  assert.equal(await student.locator('.invitation').count(), 0);
  await press(student, '展开导航');
  await press(student, '退出');
  await student.locator('.signin').waitFor();
});
test('E2E-15 鉴权入口、隐私拦截、风险分级、键盘提问、编辑重讲、撤回、清空及复位设置', async t => {
  const { page, password } = await launch(t);
  const student = await page(375);
  const bodies = [];
  student.on('request', req => { if (req.method() === 'POST') bodies.push(req.postData() ?? ''); });
  assert.equal(await student.locator('textarea').count(), 0);
  await credentials(student, '学生', 'privacy01', password, '');
  await press(student, '进入学习');
  await press(student, '开始图形探索');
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
  await press(student, '帮助偏好', student.locator('.studio-side'));
  await press(student, '恢复默认设置');
  await press(student, '保存偏好');
  assert.doesNotMatch(bodies.join(''), /138 0000|吃药|柯西/);
});

test('E2E-16 五秒等待和停止、断网保留输入、重试与本地课包', async t => {
  const infer = (_, signal) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true });
  });
  const { page, password } = await launch(t, infer);
  const student = await page();
  await credentials(student, '学生', 'learner_x', password, '');
  await press(student, '进入学习');
  await press(student, '开始图形探索');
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
  await press(student, '开始图形探索');
  await choose(student, 1);
  await press(student, '动手算一张表');
  await press(student, '0.001');
  await check(student, 'sample');
  assert.match(await student.innerText('.values'), /5.999.*无定义.*6.001/);
  await press(student, '6', student.locator('.probe-options'));
  await student.locator('[data-stage=withdraw]').waitFor();
  await press(student, '我的课程', student.locator('.course-top'));
  await press(student, '展开导航');
  await press(student, '学习记录');
  await press(student, '删除自主学习记录');
  await press(student, '确认永久删除');
  assert.match(await student.innerText('.history'), /完成一次预测/);
});
async function loadPage(student, name) {
  await press(student, name);
  await student.locator('.maic-frame-holder[data-ready=yes]').waitFor();
  return student.frameLocator('.maic iframe.maic-frame');
}

async function observeSubmit(page, action) {
  const saved = page.waitForResponse(r => r.url().endsWith('/api/study/submit'));
  await action();
  const response = await saved;
  assert.equal(response.status(), 200);
  return response.json();
}

test('E2E-18 课件分步讲解、音频、课堂邀请、问题引用、笔记及续学不丢进度', async t => {
  const { page, password } = await launch(t);
  const student = await page();
  await credentials(student, '学生', 'lesson_reader', password, '');
  const frame = await loadPage(student, '进入学习');
  const next = frame.locator('#rv');
  await press(student, '播放讲解');
  await student.waitForFunction(() => document.querySelector('audio').currentTime > 0.05);
  await press(student, '暂停');
  for (let i = 1; i <= 3; i++) {
    const data = await observeSubmit(student, () => next.click());
    assert.equal(data.stepsSeen[0], i);
    assert.equal(data.coach?.status, i === 3 ? 'reflect' : undefined);
  }
  await press(student, '让我先试');
  await student.fill('[aria-label="向知点提问"]', '这页里的实心点和空心点怎样分开看？');
  await press(student, '发送 ↑');
  await student.locator('.reply details').first().click();
  assert.match(await student.innerText('.reply'), /OpenMAIC GH-02-K02/);
  await press(student, '笔记');
  await student.fill('[aria-label=私人笔记]', '两侧趋近与该点的值要分开看。');
  await press(student, '保存笔记');
  assert.equal(await frame.locator('.step.on').count(), 3);
  await student.reload();
  await frame.locator('.step.on').nth(2).waitFor();
  await press(student, '我的笔记');
  assert.match(await student.innerText('.journal'), /两侧趋近/);
  await press(student, '回到课程');
  await frame.locator('.step.on').nth(2).waitFor();
  const canvas = await loadPage(student, '概念讲解');
  await canvas.locator('#slide > *').first().waitFor();
  await check(student, 'canvas');
});

test('E2E-19 原生拖动实验按控件、情形和两次读数发起对照，切页后恢复参数', async t => {
  const { page, password } = await launch(t);
  const student = await page(1280);
  await credentials(student, '学生', 'lab_reader', password, '');
  await loadPage(student, '进入学习');
  const frame = await loadPage(student, '拖动实验');
  await frame.getByRole('button', { name: '跳跃间断' }).click();
  const change = () => frame.locator('#breakpoint-slider').press('ArrowRight');
  await observeSubmit(student, change);
  const data = await observeSubmit(student, change);
  assert.equal(data.coach.status, 'reflect');
  assert.equal(data.summary.wrong, 0);
  assert.deepEqual(data.coach.lab.pair, [0.5, 1]);
  assert.equal(data.coach.lab.scenario, 1);
  await press(student, '一起看看');
  assert.match(await student.innerText('.probe'), /跳跃间断/);
  assert.deepEqual(await student.locator('.values tr').last().locator('td').allInnerTexts(), ['3', '0']);
  await check(student, 'lab');
  await press(student, '让知点演示一次');
  await student.locator('.guide-preview [data-ready=yes]').waitFor();
  const copy = student.frameLocator('iframe.guide-frame');
  await copy.locator('.preset-btn.active').filter({ hasText: '跳跃间断' }).waitFor();
  assert.equal(await copy.locator('#breakpoint-slider').inputValue(), '0.5');
  await press(student, '看下一步');
  await copy.getByText('1.00', { exact: true }).first().waitFor();
  assert.equal(await copy.locator('#breakpoint-slider').inputValue(), '1');
  await press(student, '看下一步');
  await check(student, 'guide');
  await press(student, '回去自己试');
  await student.locator('iframe.guide-frame').waitFor({ state: 'detached' });
  assert.equal(await frame.locator('#breakpoint-slider').inputValue(), '1');
  await press(student, '不可以');
  await student.locator('[data-stage=withdraw]').waitFor();
  await loadPage(student, '关系图');
  await loadPage(student, '拖动实验');
  await frame.locator('.preset-btn.active').filter({ hasText: '跳跃间断' }).waitFor();
  assert.equal(await frame.locator('#breakpoint-slider').inputValue(), '1');
});

test('E2E-20 教师预览并发布条件对比，旧进度和新版本分离，过关后才开放预测', async t => {
  const { page, password, code } = await launch(t);
  const teacher = await page();
  await credentials(teacher, '教师', 'maic_teacher', password, code);
  const invite = await publish(teacher);
  const first = await page();
  await credentials(first, '学生', 'started01', password, invite);
  await loadPage(first, '进入学习');
  await press(teacher, '编辑课程');
  await teacher.locator('select[name=firstPage]').selectOption('1');
  await teacher.fill('[name=question]', '为什么两侧趋向相同的数？');
  await teacher.check('[name=compare]');
  await teacher.locator('.preview-stage .values').waitFor();
  await press(teacher, '保存草稿');
  await check(teacher, 'editor');
  await teacher.reload();
  await press(teacher, '发布 v1.1');
  await first.reload();
  assert.match(await first.innerText('.course-top'), /v1\.0/);
  const learner = await page(390);
  await credentials(learner, '学生', 'newcomer', password, invite);
  await loadPage(learner, '进入学习');
  assert.match(await learner.innerText('.course-top'), /v1\.1/);
  assert.match(await learner.innerText('.teacher-brief'), /为什么两侧/);
  assert.equal(await learner.locator('.maic-frame').getAttribute('data-kind'), 'slide');
  await press(learner, '开始图形探索');
  assert.equal(await learner.locator('.choices').count(), 0);
  await press(learner, '跟着实心点移动');
  assert.match(await learner.innerText('.notice'), /对照/);
  await press(learner, '两侧保持不变');
  await learner.locator('.choices').waitFor();
});
test('E2E-21 点选课件中的判据，学生确认后才能发问，引用可回到讲解原声', async t => {
  const { page, password } = await launch(t);
  const student = await page();
  await credentials(student, '学生', 'maic_pick', password, '');
  await loadPage(student, '进入学习');
  const canvas = await loadPage(student, '概念讲解');
  await press(student, '点选提问');
  await canvas.locator('#slide-element-limits-both .base-element-text').click();
  const field = student.locator('[aria-label=向知点提问]');
  await student.waitForFunction(() => document.querySelector('.ask textarea').value.length > 8);
  assert.match(await field.inputValue(), /这页.*极限/);
  assert.equal(await student.locator('.user-speech').count(), 0);
  await press(student, '发送 ↑');
  await student.locator('.reply details').click();
  await student.locator('.reply .cue').click();
  await student.waitForFunction(() => document.querySelector('audio').currentTime > 0.05);
  const cited = await student.locator('.reply details p').innerText();
  assert.equal(await student.locator('.narration-text').innerText(), cited);
  await press(student, '暂停');
  await check(student, 'source');
});
async function visibleCanvas(student) {
  const scene = student.locator('.maic-frame-holder[data-ready=yes] iframe');
  await scene.waitFor({ state: 'visible' });
  const box = await scene.boundingBox();
  assert.ok(box.width > 200 && box.height > 130);
  const kind = await scene.getAttribute('data-kind');
  const frame = student.frameLocator('.maic iframe');
  if (kind === 'worked') await frame.locator('#rv').waitFor({ state: 'visible' });
  if (kind === 'slide') await frame.locator('#slide .slide-element').first().waitFor({ state: 'visible' });
  if (kind === 'simulation') assert.ok(await frame.locator('input[type=range]').count() > 0);
  if (kind === 'mindMap') assert.ok((await frame.locator('body').innerText()).trim().length > 5);
  return kind;
}

test('E2E-22 四单元九课，逐页打开全部课堂资源，缩放后仍有可用的课件画面', async t => {
  const { page, password } = await launch(t);
  const student = await page(1366);
  await credentials(student, '学生', 'course_reader', password, '');
  const counts = { worked: 0, simulation: 0, slide: 0, mindMap: 0 };
  const lessons = student.locator('.lesson-row');
  assert.equal(await lessons.count(), 9);
  for (let i = 0; i < 9; i++) {
    await press(student, '开始学习', lessons.nth(i));
    const pages = student.locator('.maic-tabs button');
    for (let j = 0; j < await pages.count(); j++) {
      if (j > 0) await press(student, '下一页');
      const kind = await visibleCanvas(student);
      counts[kind]++;
      if (j === 0) {
        await press(student, '放大课件文字');
        assert.equal(await visibleCanvas(student), kind);
        await press(student, '放大课件文字');
      }
    }
    await press(student, '我的课程', student.locator('.course-top'));
  }
  // The two lessons on one-sided limits and point values share four authored pages.
  assert.deepEqual(counts, { worked: 6, simulation: 11, slide: 11, mindMap: 11 });
});
