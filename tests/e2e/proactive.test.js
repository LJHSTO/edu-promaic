import assert from 'node:assert/strict';
import test from 'node:test';
import { answer, browserClass, checkPage, click, idle, textOf } from './browser.js';

async function predict(page, value) {
  await click(page, 'quickStart');
  await page.locator(`[name=prediction][value=${value}]`).check();
  await click(page, 'startSession');
  await page.locator('#answerGroup').waitFor();
}

async function probe(page, value) {
  await page.locator(`#probeChoices [data-response="${value}"]`).click();
  await idle(page);
}

test('E2E-08 图像和算式同类误选，主动询问、换表核对、退场与异题验证', async t => {
  const { page } = await browserClass(t);
  await predict(page, 'point');
  await answer(page, 'a');
  assert.match(await textOf(page, 'inviteReason'), /跟着变成 2/);
  assert.equal(await page.isVisible('#hintText'), false);
  await checkPage(page, 'P01-invite');
  await click(page, 'acceptHint');
  await page.locator('#probeMove').waitFor();
  await click(page, 'probeMove');
  assert.match(await page.textContent('#movedText'), /= 2/);
  await checkPage(page, 'P02-graph');
  await probe(page, 0);
  assert.match(await textOf(page, 'probeNumbers'), /2.99/);
  await page.reload();
  await page.locator('#probeNumbers table').waitFor();
  await checkPage(page, 'P03-table');
  await probe(page, 0);
  assert.equal(await page.isVisible('#probePanel'), false);
  assert.match(await textOf(page, 'agentExit'), /已收起/);
  assert.match(await textOf(page, 'attempts'), /1 次/);
  await checkPage(page, 'P04-withdraw');
  await answer(page, 'b');
  assert.equal(await page.isVisible('#practiceHelp'), false);
  await answer(page, 'c');
  await click(page, 'backToTeacher');
  await page.locator('#decisionReview').waitFor();
  assert.match(await textOf(page, 'decisionReview'), /只计错会等待/);
  assert.match(await textOf(page, 'decisionReview'), /改换引导/);
  assert.match(await textOf(page, 'decisionReview'), /首次通过/);
  assert.match(await textOf(page, 'agentFunnel'), /1 \/ 1/);
  await checkPage(page, 'P05-review');
});

test('E2E-09 转换策略时先等，来回改选时询问；拒绝后可继续作答', async t => {
  const { page } = await browserClass(t, { width: 375 });
  await predict(page, 'stable');
  await page.selectOption('#helpMode', 'ask');
  await answer(page, 'a');
  await answer(page, 'c');
  assert.equal(await page.isVisible('#invitation'), false);
  assert.equal(await page.isVisible('#hintContent'), false);
  await answer(page, 'a');
  assert.match(await textOf(page, 'inviteReason'), /来回尝试/);
  await checkPage(page, 'P06-alternate');
  await click(page, 'deferHint');
  await answer(page, 'a');
  assert.equal(await page.isVisible('#probePanel'), false);
  await answer(page, 'b');
  await answer(page, 'a');
  await answer(page, 'c');
  assert.match(await textOf(page, 'practiceResult'), /独立完成/);
  await click(page, 'backToTeacher');
  await page.locator('#decisionReview').waitFor();
  assert.match(await textOf(page, 'decisionReview'), /只计错会给线索/);
  assert.match(await textOf(page, 'decisionReview'), /不同的错误选项/);
});

test('E2E-10 图上正确、算式反复选点值，转向等价式检查；上限后停止', async t => {
  const { page } = await browserClass(t, { width: 320 });
  await predict(page, 'stable');
  await answer(page, 'a');
  await answer(page, 'a');
  assert.match(await textOf(page, 'probeTitle'), /约分后/);
  await checkPage(page, 'P07-domain');
  await probe(page, 1);
  assert.match(await textOf(page, 'probeTitle'), /因子/);
  await probe(page, 0);
  assert.match(await textOf(page, 'agentExit'), /先停/);
  assert.equal(await page.isVisible('#probePanel'), false);
});

test('E2E-11 学生纠正初步判断，知点改查约分条件，不重复消耗主动次数', async t => {
  const { page } = await browserClass(t);
  await predict(page, 'point');
  await answer(page, 'a');
  await click(page, 'redirectHint');
  await page.locator('#probeNumbers table').waitFor();
  assert.match(await textOf(page, 'probeTitle'), /约分后的式子/);
  assert.equal(await page.isVisible('#probeMove'), false);
  await checkPage(page, 'P08-redirect');
  await probe(page, 0);
  await answer(page, 'b');
  await answer(page, 'c');
  await click(page, 'backToTeacher');
  await page.locator('#decisionReview').waitFor();
  assert.match(await textOf(page, 'decisionReview'), /纠正判断/);
});

test('E2E-12 教师改动一项预测，现场重算介入时机，预演不进入班级统计', async t => {
  const { page } = await browserClass(t);
  await click(page, 'teacherLink');
  await click(page, 'openPreview');
  await page.locator('#previewResult .simulation-row').waitFor();
  assert.match(await textOf(page, 'previewResult'), /先征求同意/);
  await checkPage(page, 'P09-preview');
  await page.selectOption('#prior', 'stable');
  await page.locator('#previewResult .simulation-row').waitFor();
  assert.match(await textOf(page, 'previewResult'), /继续等待/);
  await page.locator('[data-example=wait]').click();
  await page.locator('#previewResult .simulation-row').nth(1).waitFor();
  assert.match(await textOf(page, 'previewResult'), /不同的错误选项/);
  await checkPage(page, 'P10-preview-wait');
  await page.selectOption('#thirdChoice', 'a');
  await page.locator('#previewResult .simulation-row').nth(2).waitFor();
  assert.match(await textOf(page, 'previewResult'), /区分观察位置/);
  await page.setViewportSize({ width: 375, height: 812 });
  await checkPage(page, 'P11-preview-change');
  await page.keyboard.press('Escape');
  await click(page, 'refreshTeacher');
  await idle(page);
  assert.equal(await page.locator('[data-metric=sessions]').innerText(), '0');
  assert.equal(await page.locator('#publishLesson').isVisible(), true);
});
