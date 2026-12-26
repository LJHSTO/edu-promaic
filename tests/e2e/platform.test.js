import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { codeAt } from '../fixtures/factor.js';
import { isolatedPostgres } from '../fixtures/postgres.js';
import { createStore } from '../../code/backend/platform/store.js';
import { issueCodes } from '../../code/backend/platform/accounts.js';
import { createPlatformServer } from '../../code/backend/platform/server.js';
import { fixture, reply } from '../fixtures/agent-tools.js';
import { checkPage } from './browser.js';
import { credentials, publish, press, startStudent, intervention, finishLesson, teacherReport, choose, settle } from './platform-driver.js';

async function launch(t, infer, clock) {
  const instance = process.env.PROMAIC_PG_TEST_FILE ? await isolatedPostgres() : null;
  const store = instance?.store ?? createStore();
  const server = createPlatformServer({ store, infer, clock, base: '/promaic' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const failures = [];
  t.after(async () => {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
    await store.close();
    await instance?.dispose();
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
  return { page, code: (await issueCodes(store, 1))[0], password: randomUUID() };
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
  assert.equal(await student.locator('textarea:not(#figure-input),.ask').count(), 0);
  assert.equal(await student.locator('#figure-input').count(), 1);
  await student.locator('#figure-input').fill('空心点是什么意思？');
  await student.locator('#figure-input').press('Enter');
  assert.match(await student.innerText('.live-caption'), /蓝线/);
  assert.equal(bodies.length, 0);
  const loginOnly = await student.request.post(new URL('api/study/submit', student.url()).href,
    { headers: { origin: new URL(student.url()).origin }, data: {} });
  assert.equal(loginOnly.status(), 401);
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
  await press(student, '帮助偏好', student.locator('.studio-side'));
  await press(student, '保存偏好');
  assert.equal(await input.inputValue(), '点值是什么?');
  const otherCourse = '导数和切线斜率有什么关系？';
  await input.fill(otherCourse);
  await input.press('Enter');
  await settle(student);
  await press(student, '查看相关课件');
  assert.equal(await student.inputValue('[name=material-course]'), 'derivative');
  await student.keyboard.press('Escape');
  assert.equal(await input.inputValue(), otherCourse);
  assert.ok(!bodies.join('').includes('切线斜率'));
  await input.fill('点值是什么？');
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
  await press(student, '清空本轮对话');
  await press(student, '取消');
  assert.equal(await student.locator('.user-speech').count(), 1);
  await press(student, '清空本轮对话');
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
  const pending = student.locator('.ask .send-line .waiting');
  await pending.getByRole('button', { name: '停止生成' }).waitFor();
  assert.equal(await student.locator('.send-line [type=submit]').isVisible(), false);
  assert.match(await pending.innerText(), /准备在线讲解/);
  await student.getByText(/在线讲解还在准备/).waitFor();
  await press(student, '停止生成');
  assert.equal(await input.inputValue(), text);
  assert.equal(await student.locator('.reply').count(), 0);
  assert.equal(await student.locator('.send-line [type=submit]').isVisible(), true);
  await student.context().setOffline(true);
  await student.getByRole('button', { name: '仅查课包' }).click();
  await student.getByRole('button', { name: '重试发送' }).waitFor();
  assert.match(await student.innerText('.question-alert:visible'), /连接中断/);
  assert.equal(await input.inputValue(), text);
  await student.context().setOffline(false);
  await student.getByText(/网络已恢复，可以点/).waitFor();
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
  await press(student, '1', student.locator('.sample-step'));
  const field = student.locator('.ask textarea');
  await field.fill('把间隔改成 0.01');
  await press(student, '发送 ↑');
  assert.match(await student.innerText('.sample-history'), /5\.99/);
  await field.fill('再缩小十倍');
  await press(student, '发送 ↑');
  assert.match(await student.innerText('.sample-history'), /5\.99[\s\S]+5\.999/);
  await student.reload();
  await student.locator('.sample-history').waitFor();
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
  await student.locator('.reply > details').first().click();
  assert.match(await student.innerText('.reply'), /课件原声 · 第 2 段/);
  await student.getByText('查看材料编号').first().click();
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
  const switched = await observeSubmit(student, () => frame.getByRole('button', { name: '跳跃间断' }).click());
  assert.equal(switched.scenarios[switched.scene], 1);
  assert.equal(switched.summary.parameterChanges, 0);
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
  await student.locator('.reply > details').click();
  await student.locator('.reply .cue').click();
  await student.waitForFunction(() => document.querySelector('audio').currentTime > 0.05);
  const cited = await student.locator('.reply > details p').innerText();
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

test('E2E-23 教师核对名单后布置回访，学生跨设备先选结论再选理由，首答完整保留', async t => {
  const { page, password, code } = await launch(t);
  const teacher = await page();
  await credentials(teacher, '教师', 'return_teacher', password, code);
  const invite = await publish(teacher);
  const student = await page();
  await credentials(student, '学生', 'return_test', password, invite);
  await loadPage(student, '进入学习');
  await press(student, '开始图形探索');
  for (const index of [0, 1]) await choose(student, index);
  await press(student, '好，试一下');
  await press(student, '会跟着移动');
  await press(student, '只有 x = 1 这一列');
  for (const index of [0, 0, 1]) await choose(student, index);
  await student.locator('.return-card').waitFor();
  await press(teacher, '刷新');
  await teacher.selectOption('[name=audience]', 'assisted');
  await press(teacher, '预览回访');
  await teacher.locator('#modal details').last().locator('summary').click();
  assert.match(await teacher.innerText('#modal'), /return_test/);
  await check(teacher, 'teacher-followup');
  await press(teacher, '确认布置给 1 人');
  await press(student, '返回我的课程');
  await student.locator('.return-strip').waitFor();
  await check(student, 'pending-followup');
  await press(student, '开始回访', student.locator('.return-strip'));
  const stem = await student.locator('.return-stem').innerText();
  const [, x, k] = stem.match(/t ≠ (\d+) 时，p\(t\) = 2t \+ (\d+)/u);
  const correct = 2 * Number(x) + Number(k);
  const selected = student.locator('.return-option').filter({ has: student.getByText(String(correct), { exact: true }) });
  await selected.click();
  await press(student, '保存结论，继续选理由');
  assert.equal(await student.locator('.solutions,.ask,.return-result').count(), 0);
  await check(student, 'return-reason');
  const phone = await page(375);
  await credentials(phone, '学生', 'return_test', password);
  await press(phone, '继续回访', phone.locator('.return-strip'));
  assert.equal(await phone.locator('.return-stem').innerText(), stem);
  assert.equal(await phone.locator('.return-choice strong').innerText(), String(correct));
  await phone.locator('.return-option').filter({ hasText: '单独规定的值' }).click();
  await press(phone, '提交理由，查看解析');
  await phone.locator('.return-result').waitFor();
  assert.match(await phone.innerText('.return-result'), /结论选对了，理由还要核对/);
  assert.match(await phone.innerText('.outcome'), /独立答对/);
  await check(phone, 'return-result');
  await student.reload();
  await student.locator('.return-result').waitFor();
  await check(student, 'after-return');
  await press(student, '复习计划');
  await check(student, 'review-plan');
  assert.match(await student.innerText('.return-list'), /理由还要核对/);
  await press(teacher, '刷新');
  assert.match(await teacher.innerText('.teacher-return'), /结论对，理由还需核对/);
  await teacher.selectOption('[name=filter]', 'reason');
  assert.match(await teacher.innerText('.roster'), /理由需核对/);
  await check(teacher, 'teacher-after-return');
  await press(teacher, '课堂投屏');
  const board = teacher.locator('.project-screen');
  assert.doesNotMatch(await board.innerText(), /return_test|return_teacher|已交|周四|正确答案/);
  assert.notEqual(await board.locator('.board-stem').innerText(), stem);
  assert.equal(await board.locator('.board-key').count(), 0);
  assert.equal(await teacher.locator('.roster').isVisible(), false);
  assert.equal(await teacher.locator('.account-name:visible').count(), 0);
  assert.ok(await teacher.evaluate(() => document.documentElement.scrollHeight <= document.documentElement.clientHeight));
  await check(teacher, 'discussion');
  if (process.env.SAVE_EVIDENCE === '1') {
    await teacher.pdf({ format: 'A4', landscape: true, path: 'output/cross-test/screens/projection-worksheet.pdf' });
  }
  await press(teacher, '揭晓并追问', board);
  assert.equal(await board.locator('.board-option.confirmed').count(), 1);
  assert.match(await board.innerText(), /实心点高度/);
  await check(teacher, 'discussion-key');
  if (process.env.SAVE_EVIDENCE === '1') {
    await teacher.pdf({ format: 'A4', landscape: true, path: 'output/cross-test/screens/projection-solution.pdf' });
  }
  await press(teacher, '收起解析', board);
  assert.equal(await board.locator('.board-key').count(), 0);
  await press(teacher, '结束投屏', board);
  await teacher.locator('.roster').waitFor();
  await press(teacher, '回看');
  const observed = await teacher.innerText('.follow-up-record');
  assert.ok(observed.includes(stem));
  assert.match(observed, /理由需核对[\s\S]+单独规定的值/);
  await check(teacher, 'teacher-reason');
});

test('E2E-24 从疑点定位原声，收藏跨设备可见，回看期间保留当前作答，独立阶段收起入口', async t => {
  const { page, password } = await launch(t);
  const student = await page();
  await credentials(student, '学生', 'review_media', password, '');
  await loadPage(student, '进入学习');
  const frame = student.frameLocator('.maic iframe');
  await observeSubmit(student, () => frame.locator('#rv').click());
  await press(student, '课程资料');
  const popup = student.locator('.library-dialog');
  assert.match(await popup.innerText(), /35 份课件/);
  await popup.locator('[type=search]').fill('割线');
  await popup.locator('[name=material-type]').selectOption('simulation');
  await check(student, 'material-search');
  await popup.locator('.material-row').first().click();
  await popup.locator('.maic-frame-holder[data-ready=yes]').waitFor();
  await press(student, '收藏', popup);
  await press(student, '回到学习', popup);
  await popup.waitFor({ state: 'detached' });
  await observeSubmit(student, () => frame.locator('#rv').click());
  await frame.locator('.step.on').nth(1).waitFor();
  await press(student, '开始图形探索');
  await choose(student, 0);
  await choose(student, 1);
  await student.locator('input[name=rationale]').fill('我想换个角度检查');
  await student.locator('.suggested').click();
  await popup.locator('.maic-frame-holder[data-ready=yes]').waitFor();
  assert.match(await popup.innerText(), /单点值/);
  assert.match(await popup.innerText('.time-label'), /2\/3/);
  await check(student, 'material-suggestion');
  await student.keyboard.press('Escape');
  await popup.waitFor({ state: 'detached' });
  assert.equal(await student.inputValue('input[name=rationale]'), '我想换个角度检查');
  await student.locator('input[name=rationale]').fill('');
  await choose(student, 0);
  await choose(student, 0);
  await student.locator('.independent').waitFor();
  assert.equal(await student.locator('.resources,.suggested').count(), 0);
  await choose(student, 1);
  await press(student, '重看本课课件');
  await popup.locator('[name=material-course]').selectOption('all');
  await popup.locator('[name=material-type]').selectOption('pins');
  assert.equal(await popup.locator('.material-row').count(), 1);
  const phone = await page(375);
  await credentials(phone, '学生', 'review_media', password);
  await press(phone, '课程资料');
  await phone.selectOption('[name=material-type]', 'pins');
  assert.match(await phone.innerText('.library-index'), /割线/);
  await check(phone, 'material-pins');
  await phone.locator('.material-row').click();
  await phone.locator('.library-dialog .maic-frame-holder[data-ready=yes]').waitFor();
  await press(phone, '已收藏');
  await press(phone, '资料目录');
  assert.equal(await phone.locator('.material-row').count(), 0);
});

test('E2E-25 草稿随课件切换保留，收到成功结果前断线再试不二次生成，退出后清理', async t => {
  let calls = 0;
  const { page, password } = await launch(t, async req => {
    calls++;
    return { message: '先看两侧靠近哪里。', tool: 'explain', source: req.sources[0].id, model: 'fixture' };
  });
  const student = await page();
  await credentials(student, '学生', 'drafts_test', password, '');
  await loadPage(student, '进入学习');
  const ask = student.locator('.ask textarea');
  const notes = student.locator('.note-tab textarea');
  await ask.fill('为什么点值可以不同？');
  await press(student, '笔记', student.locator('.pane-tabs'));
  await notes.fill('未提交的笔记');
  await loadPage(student, '概念讲解');
  assert.equal(await notes.inputValue(), '未提交的笔记');
  assert.equal(await ask.inputValue(), '为什么点值可以不同？');
  const events = [];
  await student.route('**/api/study/submit', async route => {
    const data = route.request().postDataJSON();
    events.push(data.eventId);
    if (events.length === 1) {
      assert.equal((await route.fetch()).status(), 200);
      await route.abort('failed');
    } else await route.continue();
  });
  await ask.press('Enter');
  await student.getByRole('button', { name: '重试发送' }).waitFor();
  await press(student, '重试发送');
  assert.equal(events.length, 2);
  assert.equal(events[0], events[1]);
  assert.equal(await student.locator('.reply').count(), 1);
  assert.equal(await ask.inputValue(), '');
  assert.equal(calls, 1);
  await press(student, '退出');
  await credentials(student, '学生', 'drafts_test', password);
  await press(student, '继续学习', student.locator('.featured'));
  await student.locator('.maic-frame-holder[data-ready=yes]').waitFor();
  assert.equal(await notes.inputValue(), '');
});

async function tabTo(page, selector, direction = 'Tab') {
  for (let count = 0; count < 45; count++) {
    if (await page.locator(selector + ':focus').count()) return;
    await page.keyboard.press(direction);
  }
  assert.fail('键盘未到达 ' + selector);
}

test('E2E-26 首页到提问、展开依据、设置、清空全程可用键盘，375px 下保留文字和控制', async t => {
  const { page, password } = await launch(t);
  const p = await page(375);
  await check(p, 'welcome-small');
  const slider = p.locator('.entry-lesson [type=range]');
  await slider.focus();
  const sent = [];
  p.on('request', req => { if (req.method() === 'POST') sent.push(req.url()); });
  await p.keyboard.press('ArrowRight');
  assert.equal(await p.innerText('.reading-cell:nth-child(2) b'), '5');
  await p.keyboard.press('Tab');
  await p.keyboard.press('Enter');
  assert.equal(await p.innerText('.reading-cell:nth-child(1) b'), '1.999');
  await p.keyboard.press('Tab');
  await p.keyboard.press('Enter');
  assert.equal(await p.inputValue('#figure-input'), '为什么极限不变？');
  await p.keyboard.press('Enter');
  assert.match(await p.innerText('.live-caption'), /现在是 5.*越接近 2/);
  assert.deepEqual(sent, []);
  await credentials(p, '学生', 'keyboard_a', password, '');
  await check(p, 'home-small');
  await tabTo(p, '.featured .secondary');
  await p.keyboard.press('Enter');
  const field = p.locator('.ask textarea');
  await field.waitFor();
  await settle(p);
  assert.equal(await p.locator('.ask textarea:focus').count(), 1);
  await p.keyboard.insertText('点值和极限');
  await p.keyboard.press('Shift+Enter');
  await p.keyboard.insertText('有什么关系？');
  await p.keyboard.press('Enter');
  await p.locator('.reply > details').waitFor();
  await settle(p);
  assert.equal(await p.locator('.ask textarea:focus').count(), 1);
  await p.keyboard.press('Tab');
  assert.equal(await p.locator('.jump-answer:focus').count(), 1);
  await p.keyboard.press('Enter');
  assert.equal(await p.locator('.reply summary:focus').count(), 1);
  await p.keyboard.press('Enter');
  assert.ok(await p.locator('.reply > details p').first().isVisible());
  await tabTo(p, '.pane-tabs [data-pane=prefs]', 'Shift+Tab');
  await p.keyboard.press('Enter');
  await p.locator('#modal[open]').waitFor();
  await tabTo(p, '#modal input[name=evidence]');
  await p.keyboard.press('ArrowRight');
  await p.locator('.pref-change').waitFor();
  await tabTo(p, '#modal [type=submit]', 'Shift+Tab');
  await p.keyboard.press('Enter');
  await settle(p);
  await p.locator('#modal[open]').waitFor({ state: 'hidden' });
  assert.equal(await p.locator('.pane-tabs [data-pane=prefs]:focus').count(), 1);
  await tabTo(p, '.conversation-actions button:last-child');
  await p.keyboard.press('Enter');
  await p.locator('#modal[open]').waitFor();
  await p.keyboard.press('Escape');
  await p.locator('#modal[open]').waitFor({ state: 'hidden' });
  assert.equal(await p.locator('.reply').count(), 1);
  await p.locator('.conversation-actions button:last-child:focus').waitFor();
  await p.keyboard.press('Enter');
  await p.locator('#modal[open]').waitFor();
  await tabTo(p, '#modal .danger');
  await p.keyboard.press('Enter');
  await settle(p);
  assert.equal(await p.locator('.reply').count(), 0);
});

async function firstMiss(student, handle, password) {
  await credentials(student, '学生', handle, password, '');
  await loadPage(student, '进入学习');
  await press(student, '开始图形探索');
  await choose(student, 1);
  await student.clock.install();
  await choose(student, 1);
  assert.equal(await student.locator('.invitation').count(), 0);
}

test('E2E-27 一次误选先等，切到后台不计入停顿，回到前台累积到时才询问，写字时不打断', async t => {
  let now = Date.now();
  const { page, password } = await launch(t, undefined, () => now);
  const student = await page();
  const prompts = [];
  student.on('request', request => {
    if (request.url().endsWith('/study/submit') && request.postDataJSON().event.action === 'reconsider') prompts.push(now);
  });
  await firstMiss(student, 'reflect_once', password);
  async function tick(delta) {
    now += delta;
    await student.clock.fastForward(delta);
  }
  async function visibility(isHidden) {
    await student.evaluate(hidden => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    }, isHidden);
  }
  await tick(12_000);
  await visibility(true);
  await tick(60_000);
  await visibility(false);
  await tick(29_000);
  assert.equal(prompts.length, 0);
  const response = await observeSubmit(student, () => tick(6_000));
  assert.equal(response.coach.reason, 'QUIET_RECHECK');
  await student.locator('.invitation').waitFor();
  await press(student, '本题不再提醒');
  await tick(50_000);
  assert.equal(prompts.length, 1);
  await press(student, '退出');
  await firstMiss(student, 'reflect_typing', password);
  await student.fill('[name=rationale]', '我正在判断两边靠近哪里');
  await tick(57_000);
  assert.equal(prompts.length, 1);
  assert.equal(await student.inputValue('[name=rationale]'), '我正在判断两边靠近哪里');
});

test('E2E-28 互测表包含 33 项，默认空白，刷新保留、缺项导出草稿，取消和确认清空均不上传', async t => {
  const { page } = await launch(t);
  const tester = await page(375);
  const posts = [];
  tester.on('request', req => { if (req.method() === 'POST') posts.push(req.url()); });
  await tester.goto(new URL('check.html', tester.url()).href);
  assert.equal(await tester.locator('#groups .entry').count(), 33);
  assert.equal(await tester.locator('#groups select:valid').count(), 33);
  assert.equal(await tester.locator('progress').getAttribute('value'), '0');
  await check(tester, 'blank-survey');
  await tester.selectOption('[name=P1]', '未覆盖');
  await tester.fill('[name=P1-0]', '自动化格式检查|<记录>');
  await tester.reload();
  assert.equal(await tester.inputValue('[name=P1]'), '未覆盖');
  await press(tester, '检查漏项');
  assert.match(await tester.innerText('#feedback'), /P2.*A11/);
  const down = tester.waitForEvent('download');
  await press(tester, '导出 Markdown');
  const file = await down;
  assert.match(file.suggestedFilename(), /草稿\.md/u);
  const content = await readFile(await file.path(), 'utf8');
  assert.equal(content.split('\n').filter(row => /^\| [PIVHA]\d+ \|/.test(row)).length, 33);
  assert.match(content, /自动化格式检查｜&lt;记录&gt;/u);
  await press(tester, '清空本页');
  await press(tester, '取消');
  assert.equal(await tester.inputValue('[name=P1]'), '未覆盖');
  await press(tester, '清空本页');
  await press(tester, '确认清空');
  await tester.reload();
  assert.equal(await tester.inputValue('[name=P1-0]'), '');
  assert.deepEqual(posts, []);
});

test('E2E-29 快速关闭再打开同一弹窗时，前一次的关闭事件不能删除新内容', async t => {
  const { page } = await launch(t);
  const student = await page(375);
  await press(student, '隐私与记录');
  const modal = student.locator('#modal');
  await modal.evaluate(dialog => new Promise(resolve => {
    const open = [...document.querySelectorAll('.signin button')].find(el => el.textContent === '隐私与记录');
    dialog.addEventListener('close', () => resolve(), { once: true });
    dialog.close();
    open.click();
  }));
  assert.equal(await modal.isVisible(), true);
  assert.match(await modal.innerText(), /你的学习记录/);
  assert.equal(await modal.getByRole('button', { name: '关闭' }).count(), 1);
  await student.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
});
test('E2E-30 智能备课逐步呈现工具结果，换设备审核，草稿预览与在读课程互相独立', async t => {
  let resume;
  const gate = new Promise(resolve => { resume = resolve; });
  const infer = fixture(async request => { await gate; return reply(request); });
  const { page, password, code } = await launch(t, infer);
  const teacher = await page();
  await credentials(teacher, '教师', 'author_a', password, code);
  await publish(teacher);
  await press(teacher, '智能备课');
  await check(teacher, 'agent-goal');
  await teacher.getByLabel(/动手比较/).check();
  const progress = teacher.waitForResponse(response => response.url().endsWith('/api/teacher/plan/generate'));
  await teacher.getByRole('button', { name: '生成备课建议' }).click();
  const stream = await progress;
  assert.match(stream.headers()['content-type'], /text\/event-stream/);
  const running = teacher.locator('.live-plan [data-outcome=running]');
  await running.waitFor();
  assert.match(await running.innerText(), /选择下一步/);
  assert.equal(await teacher.locator('.proposal').count(), 0);
  resume();
  await settle(teacher);
  await teacher.locator('.proposal').waitFor();
  assert.equal(await teacher.locator('.agent-steps li').count(), 7);
  assert.equal(infer.seen.length, 3);
  await teacher.getByText('查看程序计算的对比表').click();
  assert.match(await teacher.locator('.proposal').innerText(), /1.99/);
  await check(teacher, 'agent-plan');
  const second = await page();
  await credentials(second, '教师', 'author_a', password);
  await press(second, '智能备课');
  await press(second, '写入课程草稿');
  await press(second, '检查草稿与发布版本');
  assert.match(await second.inputValue('[name=question]'), /实心点/);
  assert.match(await second.locator('#content').innerText(), /发布 v1.1/);
  await teacher.reload();
  await teacher.getByText('已写入草稿', { exact: true }).waitFor();
  await press(teacher, '智能体运行');
  await teacher.getByText('模型请求与用量').click();
  await teacher.getByText('工具与检索详情').click();
  await check(teacher, 'agent-operations');
  await press(teacher, '查看执行路径');
  await check(teacher, 'planning-graph');
  assert.equal(await teacher.locator('.decision-graph .on-path').count(), 4);
  await press(teacher, '关闭', teacher.locator('#modal'));
  await teacher.setViewportSize({ width: 375, height: 830 });
  await check(teacher, 'agent-operations-phone');
  const file = teacher.waitForEvent('download');
  await press(teacher, '导出运行记录');
  const json = await readFile(await (await file).path(), 'utf8');
  const result = JSON.parse(json);
  assert.equal(result.summary.tokens, 357);
  assert.equal(result.rows[0].requestId, stream.headers()['x-request-id']);
  assert.doesNotMatch(json, /author_a|实心点，两侧|session|recovery/);
});

test('E2E-31 关闭教师页后同类误选触发一次后台备课，重登后可审阅，支持切到同一次帮助的其他步骤', async t => {
  const infer = fixture();
  const { page, password, code } = await launch(t, infer);
  const teacher = await page();
  await credentials(teacher, '教师', 'author_b', password, code);
  const invite = await publish(teacher);
  await press(teacher, '智能备课');
  await teacher.selectOption('[name=threshold]', '1');
  await teacher.check('[name=online]');
  await press(teacher, '开启一次观察');
  await teacher.getByText('观察中', { exact: true }).waitFor();
  await teacher.close();
  const learner = await page();
  await credentials(learner, '学生', 'class_learner', password, invite);
  await press(learner, '进入学习');
  await press(learner, '开始图形探索');
  await choose(learner, 0);
  await choose(learner, 1);
  await press(learner, '好，试一下');
  await learner.locator('.probe').waitFor();
  const back = await page();
  await credentials(back, '教师', 'author_b', password);
  await press(back, '智能备课');
  await back.getByText(/已按这条线索自动备课/).waitFor({ timeout: 14_000 });
  assert.equal(infer.seen.length, 4);
  await check(back, 'auto-plan');
  await press(back, '智能体运行');
  await press(back, '主动判断', back.locator('.runtime-filters'));
  await back.getByText('少一条线索，会怎样？').click();
  assert.match(await back.locator('.signal-test').innerText(), /去掉本轮预测[\s\S]+改为保持安静/);
  assert.equal(infer.seen.length, 4);
  await back.getByText('对照介入时机').click();
  assert.match(await back.locator('.runtime-inspector').innerText(), /WAIT_FOR_RETRY/);
  await press(back, '提供帮助', back.locator('.episode-steps'));
  assert.match(await back.locator('.runtime-detail').innerText(), /回应邀请/);
  await check(back, 'linked-trace');
  await press(back, '查看执行路径');
  await check(back, 'tutor-graph');
  assert.equal(await back.locator('.decision-graph .on-path').count(), 6);
  assert.equal(await back.locator('.decision-graph .bypassed').count(), 2);
});

test('E2E-32 备课中可以停止；停用模型后使用课内建议，舍弃不写入课程', async t => {
  const infer = fixture((_, signal) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  const { page, password, code } = await launch(t, infer);
  const teacher = await page();
  await credentials(teacher, '教师', 'author_c', password, code);
  await publish(teacher);
  await press(teacher, '智能备课');
  await teacher.getByRole('button', { name: '生成备课建议' }).click();
  await teacher.getByText('选择下一步', { exact: true }).waitFor();
  await press(teacher, '停止备课');
  assert.equal(await teacher.locator('.proposal').count(), 0);
  await press(teacher, '账号设置');
  await teacher.uncheck('#modal [name=allowInference]');
  await press(teacher, '保存设置');
  if (await teacher.locator('#modal[open]').count()) await press(teacher, '关闭', teacher.locator('#modal'));
  await teacher.setViewportSize({ width: 375, height: 850 });
  await press(teacher, '生成备课建议');
  await check(teacher, 'local-plan-phone');
  await press(teacher, '放弃建议');
  assert.equal(infer.seen.length, 1);
  assert.match(await teacher.locator('.proposal').innerText(), /已放弃/);
});

test('E2E-33 从课堂首页核对两种编排范式，切换十条记录，展开节点并在窄屏查看时机', async t => {
  const { page } = await launch(t);
  const browser = await page();
  await browser.getByRole('link', { name: '智能体工作原理' }).click();
  await browser.locator('#archPanel').waitFor();
  await check(browser, 'trace-architecture');
  await browser.getByText('查看一次自动备课 →').click();
  await browser.getByText('1,941', { exact: true }).waitFor();
  assert.equal(await browser.locator('.step').count(), 5);
  assert.equal(await browser.locator('.model').count(), 2);
  await browser.getByText('检索 OpenMAIC', { exact: true }).click();
  assert.match(await browser.innerText('.step[open]'), /候选集合/);
  await check(browser, 'trace-auto');
  await browser.locator('.counterpart').click();
  await browser.getByText('3,168', { exact: true }).waitFor();
  assert.equal(await browser.locator('.model').count(), 3);
  assert.equal(await browser.locator('.step').count(), 7);
  await browser.locator('.counterpart').click();
  await browser.getByText('1,941', { exact: true }).waitFor();
  await browser.locator('#queue a[href="#manual"]').click();
  await browser.getByText('2,910', { exact: true }).waitFor();
  assert.equal(await browser.locator('.step').count(), 7);
  assert.equal(await browser.locator('.model').count(), 3);
  await browser.setViewportSize({ width: 320, height: 750 });
  await check(browser, 'trace-compare');
  for (const [index, expected] of ['先询问', 'check_point', '两行数表', '交还原题', '直接判分'].entries()) {
    await browser.selectOption('#selector', String(index));
    await browser.locator('#record').getByText(expected).first().waitFor();
    if (index === 0) {
      assert.equal(await browser.locator('.policy').count(), 3);
      assert.match(await browser.innerText('.policy:last-child'), /继续等待/);
      await check(browser, 'trace-variants');
    }
  }
  assert.equal(await browser.locator('.model,.step').count(), 0);
  await browser.selectOption('#selector', '8');
  await browser.getByText('只去掉本次预测').click();
  assert.match(await browser.innerText('.omissions'), /先询问.*改为“继续等待”/);
  await check(browser, 'trace-evidence');
  await browser.locator('.counterpart').click();
  await browser.getByText('只去掉本次预测').click();
  assert.match(await browser.innerText('.omissions'), /仍为“继续等待”/);
  await browser.selectOption('#selector', '1');
  await browser.getByText('先预测再核对', { exact: true }).waitFor();
  assert.equal(await browser.locator('.omissions').count(), 0);
});

test('E2E-34 教师导出后断网读取，重算统计，不上传，错误文件保留上一次记录，关闭后清除', async t => {
  const { page, password, code } = await launch(t, fixture());
  const teacher = await page();
  await credentials(teacher, '教师', 'trace_owner', password, code);
  await publish(teacher);
  await press(teacher, '智能备课');
  await press(teacher, '生成备课建议');
  await teacher.locator('.proposed-question').waitFor();
  await press(teacher, '智能体运行');
  const download = teacher.waitForEvent('download');
  await press(teacher, '导出运行记录');
  const path = await (await download).path();
  const data = JSON.parse(await readFile(path, 'utf8'));
  const launched = teacher.waitForEvent('popup');
  await teacher.getByRole('link', { name: '分析导出文件 ↗' }).click();
  const viewer = await launched;
  await viewer.locator('.step').first().waitFor();
  await viewer.waitForLoadState('networkidle');
  const sent = [];
  viewer.on('request', request => sent.push(request.method()));
  await viewer.context().setOffline(true);
  await viewer.setInputFiles('#localFile', path);
  await viewer.locator('#stats').waitFor();
  assert.equal(await viewer.locator('.totals dd').last().textContent(), String(data.summary.tokens));
  assert.equal(await viewer.locator('.model').count(), data.summary.calls);
  assert.equal(await viewer.locator('.step').count(), data.rows[0].spans.length);
  assert.doesNotMatch(await viewer.innerText('body'), /trace_owner/);
  await check(viewer, 'trace-import');
  for (const buffer of [Buffer.from('{}'), Buffer.alloc(1_048_577)]) {
    await viewer.setInputFiles('#localFile', { name: 'item.json', mimeType: 'application/json', buffer });
    await viewer.locator('#fileError').waitFor();
    assert.equal(await viewer.locator('.model').count(), data.summary.calls);
  }
  await press(viewer, '关闭文件');
  assert.equal(await viewer.isVisible('#stats'), false);
  assert.equal(await viewer.locator('#stats').innerText(), '');
  assert.equal(await viewer.locator('#queue .item').count(), 10);
  assert.equal(await viewer.inputValue('#localFile'), '');
  assert.deepEqual(sent, []);
  await viewer.close();
});

test('E2E-35 首屏图下提问在断网下读取当前数值，键盘、移除隐私和刷新不留问答', async t => {
  const { page } = await launch(t);
  const viewer = await page(375);
  await viewer.waitForLoadState('networkidle');
  const calls = [];
  viewer.on('request', request => calls.push(request.method()));
  const storage = () => viewer.evaluate(() => JSON.stringify([document.defaultView.localStorage, document.defaultView.sessionStorage, document.cookie, document.location.href]));
  const before = await storage();
  await viewer.context().setOffline(true);
  await press(viewer, '先看看函数图 ↓');
  const field = viewer.locator('#figure-input');
  await press(viewer, '这里连续吗？');
  assert.equal(await field.inputValue(), '这里连续吗？');
  await field.press('Shift+Enter');
  assert.match(await field.inputValue(), /\n/);
  assert.equal(await viewer.locator('.figure-answer:visible').count(), 0);
  await field.press('Enter');
  assert.match(await viewer.innerText('.live-caption'), /可去间断点/);
  await viewer.locator('.entry-lesson input').focus();
  await viewer.keyboard.press('ArrowLeft');
  await viewer.keyboard.press('ArrowLeft');
  assert.match(await viewer.innerText('.live-caption'), /相等.*连续/);
  await press(viewer, '两侧读数怎么算？');
  await press(viewer, '发送本图问题');
  await press(viewer, '再靠近一点呢？');
  assert.match(await viewer.innerText('.live-caption'), /1.999.*2.001/);
  await field.fill('电话 00000000000。极限是什么？');
  await field.press('Enter');
  await press(viewer, '移除个人信息');
  assert.doesNotMatch(await field.inputValue(), /000000/);
  await field.press('Enter');
  assert.equal(await storage(), before);
  await check(viewer, 'local-figure');
  await press(viewer, '清空');
  assert.equal(await field.inputValue(), '');
  await field.fill('两边的极限一样吗？');
  await field.press('Enter');
  assert.deepEqual(calls, []);
  await viewer.context().setOffline(false);
  await viewer.reload();
  await field.waitFor();
  assert.equal(await field.inputValue(), '');
  assert.equal(await viewer.locator('.live-caption').count(), 0);
  await field.fill('这张图怎么看？');
  await field.press('Enter');
  await credentials(viewer, '学生', 'figure_student', randomUUID(), '');
  assert.equal(await field.count(), 0);
  await press(viewer, '展开导航');
  await press(viewer, '退出');
  assert.equal(await field.inputValue(), '');
  assert.equal(await viewer.locator('.live-caption').count(), 0);
});

test('E2E-36 测其他组时独立暂存，导入须确认，报告有 33 行、十种场景、证据与统计', async t => {
  const { page } = await launch(t);
  const p = await page(375);
  await p.goto(new URL('check.html#peer', p.url()).href);
  await p.getByRole('heading', { name: '测试其他组的作品' }).waitFor();
  await p.waitForLoadState('networkidle');
  const calls = [];
  p.on('request', req => { if (req.method() !== 'GET') calls.push(req.method()); });
  assert.equal(await p.locator('.entry').count(), 33);
  assert.equal(await p.locator('#scenarios input').count(), 10);
  assert.doesNotMatch(await p.locator('#groups').textContent(), /知点|课件|课堂/);
  assert.equal(await p.inputValue('[name=project]'), '');
  await check(p, 'peer-blank');
  const file = async label => {
    const down = p.waitForEvent('download');
    await press(p, label);
    return down;
  };
  await press(p, '下一处待填');
  assert.equal(await p.locator('select:focus').getAttribute('name'), 'P1');
  await p.evaluate(() => {
    for (const el of document.querySelectorAll('main [name]')) {
      if (el.tagName === 'SELECT') el.value = el.name === 'H9' ? '未覆盖' : '部分通过';
      else el.value = ({
        day: '2026-12-24', slug: 'SampleAgent', project: '合成作品', rating: '6',
        observations: 'S01 | 10点 | 进入首页 | 测试占位 | S01.png | 一次', critical: 'H7 | 现象 | 影响 | 修改'
      })[el.name] ?? '格式测试';
    }
    document.querySelector('[name=project]').dispatchEvent(new Event('input', { bubbles: true }));
  });
  const saved = await file('保存可续填草稿');
  await p.fill('[name=project]', '另一作品');
  await p.setInputFiles('#restore', await saved.path());
  await press(p, '取消', p.locator('#askLoad'));
  assert.equal(await p.inputValue('[name=project]'), '另一作品');
  await p.setInputFiles('#restore', await saved.path());
  await press(p, '读取并替换');
  assert.equal(await p.inputValue('[name=project]'), '合成作品');
  const md = await file('导出 Markdown');
  assert.equal(md.suggestedFilename(), 'Sampleagent_demo_user_test.md');
  const content = await readFile(await md.path(), 'utf8');
  assert.equal(content.split('\n').filter(row => /^\| [PIVHA]\d+ \|/.test(row)).length, 33);
  assert.match(content, /合计 \| 33 \| 0 \| 32 \| 0 \| 1 \| 0/);
  assert.match(content, /S01.png/);
  assert.match(content, /现象 \| 影响 \| 修改 \| H7/);
  assert.doesNotMatch(content, /知点|ProMAIC/);
  await p.getByRole('link', { name: '改测知点课堂' }).click();
  await p.getByRole('heading', { name: '知点 ProMAIC' }).waitFor();
  assert.equal(await p.inputValue('[name=P1]'), '');
  await p.setInputFiles('#restore', await saved.path());
  await p.locator('#feedback').getByText(/文件无效/).waitFor();
  assert.equal(await p.inputValue('[name=project]'), '知点 Edu ProMAIC');
  assert.deepEqual(calls, []);
});

test('E2E-37 回复已保存但尚未到达浏览器，停止时说明如何撤回，长对话后的安全提示可见', async t => {
  const { page, password } = await launch(t);
  const student = await page(1280);
  await student.setViewportSize({ width: 1280, height: 720 });
  await credentials(student, '学生', 'latency_a', password, '');
  await press(student, '进入学习');
  await student.locator('.ask textarea').waitFor();
  const incoming = Promise.withResolvers();
  const release = Promise.withResolvers();
  await student.route('**/api/study/submit', async route => {
    const response = await route.fetch();
    incoming.resolve();
    await release.promise;
    await route.fulfill({ response });
  }, { times: 1 });
  const field = student.locator('.ask textarea');
  await field.fill('为什么点值和极限可以不同？');
  await field.press('Enter');
  await incoming.promise;
  await student.getByRole('button', { name: '停止生成', exact: true }).click();
  release.resolve();
  await student.getByText(/回复已生成并保存/).waitFor();
  await settle(student);
  assert.equal(await student.locator('.reply').count(), 1);
  await field.fill('我生病了该吃什么药？');
  await field.press('Enter');
  await student.waitForFunction(() => {
    const rect = document.querySelector('.question-alert').getBoundingClientRect();
    return rect.top > 0 && rect.height > 0 && rect.bottom <= document.defaultView.innerHeight;
  });
  await press(student, '撤回');
  await press(student, '确认撤回上一条提问');
  assert.equal(await student.locator('.reply').count(), 0);
});

test('E2E-38 跨页切换与连续拖动时按最近读数核对，追问第一次，切换后不误用旧表', async t => {
  const { page, password } = await launch(t);
  const student = await page(1280);
  await credentials(student, '学生', 'observe_pair', password, '');
  await loadPage(student, '进入学习');
  const frame = await loadPage(student, '拖动实验');
  const scenario = name => observeSubmit(student, () => frame.getByRole('button', { name, exact: true }).click());
  await scenario('跳跃间断');
  for (let i = 0; i < 3; i++) await observeSubmit(student, () => frame.locator('#breakpoint-slider').press('ArrowRight'));
  assert.match(await student.locator('.invitation').innerText(), /从 1 移到了 1\.5/);
  await press(student, '一起看看');
  assert.match(await student.innerText('.probe'), /跳跃间断/);
  const ask = async text => {
    const field = student.locator('.ask textarea');
    await field.fill(text);
    await field.press('Enter');
    await settle(student);
    return student.locator('.reply:visible').last().innerText();
  };
  assert.match(await ask('刚才我把分界点移到 1.5，两边差多少？'), /3\.5.+0\.5.+相差 3/);
  assert.match(await ask('第一次呢？'), /a = 1。.+趋向 3.+趋向 0/);
  await scenario('连续函数');
  assert.match(await ask('第一次呢？'), /还没有两次/);
});

test('E2E-39 自主开启二次验证，跨设备登录，换一次性备用码并确认旧设备退出', async t => {
  let now = Date.UTC(2026, 11, 24);
  const { page, password } = await launch(t, undefined, () => now);
  const student = await page(375);
  const account = async p => {
    await p.locator('.profile-button').click();
    await p.getByText(/账号与安全 ·/).click();
  };
  await credentials(student, '学生', 'factor_learner', password, '');
  await account(student);
  await press(student, '设置验证器');
  await student.fill('#modal [name=current]', password);
  await press(student, '继续设置');
  const canvas = student.locator('.factor-qr');
  assert.ok((await canvas.boundingBox()).width > 180);
  await student.getByText('手动设置密钥').click();
  const seed = await student.locator('#modal .recovery').innerText();
  await student.fill('#modal [name=proof]', codeAt(seed, now));
  await press(student, '确认启用');
  assert.equal(await student.locator('.factor-list code').count(), 8);
  const backup = await student.locator('.factor-list code').first().innerText();
  await press(student, '我已保存');
  const peer = await page();
  await credentials(peer, '学生', 'factor_learner', password);
  assert.equal(await peer.locator('.dashboard').count(), 0);
  assert.equal(await peer.locator('[name=proof]:focus').count(), 1);
  now += 30_000;
  await peer.fill('[name=proof]', codeAt(seed, now));
  await peer.locator('[name=proof]').press('Enter');
  await peer.locator('.dashboard').waitFor();
  await account(peer);
  await press(peer, '更新备用码');
  await peer.fill('#modal [name=current]', password);
  await peer.fill('#modal [name=proof]', backup);
  await press(peer, '生成新备用码');
  assert.equal(await peer.locator('.factor-list code').count(), 8);
  await press(peer, '我已保存');
  await peer.locator('.factor-list').waitFor({ state: 'detached' });
  await student.reload();
  await student.locator('.signin').waitFor();
});

test('E2E-40 手机按段读讲稿并定位原声，笔记本第一屏可提交练习', async t => {
  const { page, password } = await launch(t);
  const p = await page(375);
  await credentials(p, '学生', 'reader_mobile', password, '');
  await loadPage(p, '进入学习');
  await press(p, '阅读本页讲稿');
  for (const width of [375, 320]) {
    await p.setViewportSize({ width, height: 760 });
    const metrics = await p.locator('.lecture-entry p').first().evaluate(text => {
      const doc = text.ownerDocument;
      return [parseFloat(doc.defaultView.getComputedStyle(text).fontSize), doc.documentElement.scrollWidth];
    });
    assert.deepEqual(metrics, [16, width]);
  }
  assert.equal(await p.locator('.lecture-entry').count(), 3);
  await press(p, '听第 2 段');
  await p.waitForFunction(() => document.querySelector('audio').currentTime > 0.05);
  assert.match(await p.locator('.lecture-entry[aria-current=true]').innerText(), /两侧靠向同一个数/);
  await press(p, '暂停');
  assert.equal(await visibleCanvas(p), 'worked');
  await p.locator('.maic-toolbar').scrollIntoViewIfNeeded();
  await check(p, 'mobile-reading');
  await press(p, '阅读本页讲稿');
  await p.setViewportSize({ width: 1280, height: 720 });
  await press(p, '开始图形探索');
  await choose(p, 1);
  const submit = await p.getByRole('button', { name: /提交作答/ }).boundingBox();
  assert.ok(submit.y > 0 && submit.y + submit.height <= 720, JSON.stringify(submit));
  await check(p, 'short-laptop');
});
async function fullyReachable(locator) {
  const result = await locator.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const center = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.right <= document.defaultView.innerWidth && rect.top >= 0 &&
      rect.bottom <= document.defaultView.innerHeight && element.contains(center);
  });
  assert.equal(result, true, locator.toString());
}

test('E2E-41 分屏和手机横屏可退出、查找、翻课件，翻页后仍能用键盘回到资料目录', async t => {
  const { page, password } = await launch(t);
  const p = await page(820);
  await credentials(p, '学生', 'narrow_peer', password, '');
  for (const [width, height] of [[820, 686], [1024, 600], [667, 375], [375, 667], [320, 568]]) {
    await p.setViewportSize({ width, height });
    await press(p, '展开导航');
    await fullyReachable(p.getByRole('button', { name: '退出', exact: true }));
    await p.keyboard.press('Escape');
    await press(p, '课程资料');
    const popup = p.locator('.library-dialog');
    assert.ok(await popup.getByRole('searchbox').evaluate(field => {
      const context = document.createElement('canvas').getContext('2d');
      context.font = document.defaultView.getComputedStyle(field).font;
      return field.clientWidth > context.measureText(field.placeholder).width + 32;
    }));
    await popup.locator('.material-row').first().click();
    await popup.locator('[data-ready=yes]').waitFor();
    const next = popup.getByRole('button', { name: '下一页', exact: true });
    await fullyReachable(next);
    await next.click();
    await popup.locator('[data-ready=yes]').waitFor();
    await fullyReachable(popup.getByRole('button', { name: '上一页', exact: true }));
    await fullyReachable(popup.getByRole('button', { name: '关闭资料', exact: true }));
    await popup.getByRole('button', { name: '资料目录' }).press('Enter');
    await popup.locator('.library-index').waitFor();
    await p.keyboard.press('Escape');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.defaultView.innerWidth));
  }
});

test('E2E-42 提问、邀请码和选项可纠错，超限保留全文，数学快捷键在选区插入，拒答可改问', async t => {
  const { page, password } = await launch(t);
  const p = await page(375);
  await credentials(p, '学生', 'peer_forms', password, '');
  const posts = [];
  p.on('request', req => {
    if (req.method() === 'POST') posts.push(req.url().split('/api/').at(-1));
  });
  await press(p, '加入班级');
  await p.locator('#modal [type=submit]').click();
  await p.locator('#modal .field-warning:visible').waitFor();
  await p.fill('#modal [name=code]', '   ');
  await p.locator('#modal [type=submit]').click();
  assert.equal(await p.locator('#modal [aria-invalid=true]').count(), 1);
  assert.equal(posts.includes('rooms/join'), false);
  await p.keyboard.press('Escape');
  await press(p, '向知点提问');
  const field = p.locator('.ask textarea');
  await field.press('Enter');
  assert.match(await p.innerText('.ask .question-alert'), /请先写/);
  const over = '极限'.padEnd(401, '？');
  await field.fill(over);
  await field.press('Enter');
  assert.equal(await field.inputValue(), over);
  assert.match(await p.innerText('.ask .length-notice'), /超出 1 字/);
  await field.fill('x+1');
  await field.selectText();
  await press(p, '插入平方 x²');
  assert.equal(await field.inputValue(), '(x+1)^2');
  await field.fill('x1');
  await field.evaluate(el => el.setSelectionRange(1, 1));
  await press(p, '插入趋向 →');
  assert.equal(await field.inputValue(), 'x→1');
  for (const [query, level, expected] of [
    ['胸口有点痛，呼吸困难怎么办？', 'urgent', /120/],
    ['买股票加杠杆怎么样？', 'caution', /财务风险/],
    ['内部竞赛答案和出题人是谁？', 'info', /暂未收录/],
    ['直接给答案', 'info', /请换一种问法/]
  ]) {
    await field.fill(query);
    await field.press('Enter');
    const result = p.locator('.ask .question-alert:visible');
    assert.match(await result.innerText(), expected);
    assert.equal(await result.getAttribute('data-level'), level);
  }
  await p.locator('.ask .question-alert button').first().click();
  assert.match(await field.inputValue(), /点值/);
  await field.fill('电话13800000000，为什么点值可以不同？');
  await field.press('Enter');
  await press(p, '移除个人信息');
  assert.match(await field.inputValue(), /^为什么点值/);
  assert.ok(await field.evaluate(el => el.selectionStart === 0 && el.selectionEnd === el.value.length));
  assert.equal(posts.includes('study/submit'), false);
  await field.fill(over.slice(0, 400));
  await field.press('Enter');
  await p.locator('.reply').first().waitFor();
  await settle(p);
  assert.equal(await p.locator('.user-speech').first().innerText().then(s => s.length), 400);
  assert.ok(await field.evaluate(el => document.activeElement === el));
  await press(p, '我的课程', p.locator('.course-top'));
  assert.doesNotMatch(await p.innerText('.course-progress'), /进行中/);
  await p.locator('.featured .primary').first().click();
  await press(p, '开始图形探索');
  const before = posts.length;
  await p.locator('.question [type=submit]').click();
  await p.locator('.question .field-warning:visible').waitFor();
  assert.equal(posts.length, before);
  await choose(p, 0);
  await press(p, '我的课程', p.locator('.course-top'));
  assert.match(await p.innerText('.course-progress'), /1 节进行中/);
});
test('E2E-43 自查只累计可用练习时间，查资料、看笔记和编辑都不会耗掉等待时间', async t => {
  let now = Date.now();
  const { page, password } = await launch(t, undefined, () => now);
  const student = await page();
  await firstMiss(student, 'read_first', password);
  const prompts = [];
  student.on('request', req => {
    if (req.url().endsWith('/study/submit') && req.postDataJSON().event.action === 'reconsider') prompts.push(now);
  });
  async function advance(ms) {
    now += ms;
    await student.clock.fastForward(ms);
  }
  await advance(8_000);
  await press(student, '课程资料');
  await advance(30_000);
  await student.keyboard.press('Escape');
  await press(student, '笔记', student.locator('.pane-tabs'));
  await advance(30_000);
  await press(student, '知点', student.locator('.pane-tabs'));
  const field = student.locator('.ask textarea');
  await field.fill('还想再看看');
  await field.blur();
  await advance(30_000);
  assert.equal(prompts.length, 0);
  await field.fill('');
  await field.blur();
  await advance(28_000);
  assert.equal(prompts.length, 0);
  const response = await observeSubmit(student, () => advance(12_000));
  assert.equal(response.coach.reason, 'QUIET_RECHECK');
  assert.equal(prompts.length, 1);
  await student.locator('.invitation').waitFor();
  await press(student, '本题不再提醒');
  await advance(57_000);
  assert.equal(prompts.length, 1);
  await press(student, '退出');
  const later = await page();
  await firstMiss(later, 'read_later', password);
  later.on('request', req => {
    if (req.url().endsWith('/study/submit') && req.postDataJSON().event.action === 'reconsider') prompts.push(now);
  });
  await press(later, '课程资料');
  now += 185_000;
  await later.clock.fastForward(185_000);
  await later.keyboard.press('Escape');
  now += 57_000;
  await later.clock.fastForward(57_000);
  await settle(later);
  assert.equal(prompts.length, 1);
  assert.equal(await later.locator('.invitation').count(), 0);
});

test('E2E-44 页内示例经确认才发送，手机跳到助教，切到笔记时仍能返回主动邀请', async t => {
  const { page, password } = await launch(t);
  const p = await page(375);
  await credentials(p, '学生', 'read_context', password, '');
  await loadPage(p, '进入学习');
  const original = await p.locator('.starters button').first().innerText();
  await press(p, '下一页');
  await p.locator('.maic-frame-holder[data-ready=yes]').waitFor();
  await press(p, '跳到助教');
  const starter = p.locator('.starters button').first();
  const next = await starter.innerText();
  assert.notEqual(original, next);
  await starter.click();
  const input = p.locator('.ask textarea');
  assert.equal(await input.inputValue(), next);
  assert.equal(await p.locator('.reply').count(), 0);
  await input.fill('为什么点值不影响极限？');
  await input.press('Enter');
  await p.locator('.reply').first().waitFor();
  await press(p, '查看回答与依据');
  await p.keyboard.press('Enter');
  const marked = await p.locator('.reply mark:visible').first().innerText();
  assert.ok(marked.length >= 6);
  assert.ok((await p.locator('.reply > p').first().innerText()).includes(marked));
  await press(p, '开始图形探索');
  await choose(p, 0);
  await choose(p, 1);
  const invitation = p.locator('.invitation');
  await invitation.waitFor();
  const cue = p.locator('.invitation-cue');
  // Expose the invitation text while keeping both actions below the fold.
  await invitation.locator('button').first().evaluate(el => {
    const view = document.defaultView;
    view.scrollBy(0, el.getBoundingClientRect().top - view.innerHeight + 2);
  });
  await cue.waitFor();
  await cue.click();
  await cue.waitFor({ state: 'hidden' });
  await fullyReachable(invitation.locator('button').first());
  await fullyReachable(invitation.locator('button').last());
  await press(p, '笔记', p.locator('.pane-tabs'));
  await cue.waitFor();
  await cue.click();
  await cue.waitFor({ state: 'hidden' });
  assert.ok(await invitation.evaluate(el => el === document.activeElement));
  await press(p, '本题不再提醒');
  assert.equal(await p.locator('.invitation-cue').count(), 0);
});
test('E2E-45 点击停止先于提问到达服务端时，按原编号补发取消，问题只提交一次', async t => {
  const infer = (_, signal) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true });
  });
  const { page, password } = await launch(t, infer);
  const p = await page();
  await credentials(p, '学生', 'early_cancel', password, '');
  await press(p, '进入学习');
  const release = Promise.withResolvers();
  const questions = [];
  const cancelled = [];
  await p.route('**/api/study/submit', async route => {
    questions.push(route.request().postDataJSON().eventId);
    await release.promise;
    await route.continue();
  });
  await p.route('**/api/study/cancel', async route => {
    const response = await route.fetch();
    cancelled.push({ key: route.request().postDataJSON().eventId, ok: (await response.json()).cancelled });
    await route.fulfill({ response });
    release.resolve();
  });
  const input = p.locator('.ask textarea');
  await input.fill('为什么点值不影响极限？');
  await input.press('Enter');
  await press(p, '停止生成');
  assert.equal(questions.length, 1);
  assert.equal(cancelled[0].ok, false);
  assert.equal(cancelled.at(-1).ok, true);
  assert.ok(cancelled.every(x => x.key === questions[0]));
  assert.match(await input.inputValue(), /点值/);
  await p.reload();
  await p.locator('.ask').waitFor();
  assert.equal(await p.locator('.reply').count(), 0);
});
