import test from 'node:test';
import assert from 'node:assert/strict';
import { answer, browserClass, checkPage, click, idle, prepare, textOf } from './browser.js';

test('E2E-04 断网和响应丢失后保留选择，重试相同事件，在教师端只计一次', async t => {
  const { page } = await browserClass(t, { width: 375 });
  await prepare(page);
  const events = [];
  await page.route('**/events', async route => {
    events.push(route.request().postDataJSON());
    if (events.length === 1) return route.abort('internetdisconnected');
    if (events.length === 2) {
      await route.fetch();
      return route.abort('connectionclosed');
    }
    await route.continue();
  });
  await answer(page, 'a');
  await page.locator('#requestError').waitFor();
  assert.match(await textOf(page, 'requestErrorText'), /检查网络/);
  assert.equal(await page.isChecked('[value=a]'), true);
  assert.equal(await page.isDisabled('#submitAnswer'), true);
  await checkPage(page, 'S13-offline');
  await click(page, 'retryButton');
  await idle(page);
  assert.match(await textOf(page, 'requestErrorText'), /稍后重试/);
  await click(page, 'retryButton');
  await page.locator('#answerFeedback').waitFor();
  assert.deepEqual(events, [events[0], events[0], events[0]]);
  assert.match(await textOf(page, 'attempts'), /1 次/);
  assert.equal(await page.isVisible('#hintText'), false);
  await click(page, 'teacherLink');
  await page.locator('#recentSessions button').click();
  assert.equal(await page.locator('#timeline > li').count(), 1);
});

test('E2E-05 慢请求可见、可停止，返回已保存进度且不会误计线索', async t => {
  const { page } = await browserClass(t);
  await prepare(page);
  const gate = Promise.withResolvers();
  await page.route('**/events', async route => {
    if (route.request().postDataJSON().action !== 'help') return route.continue();
    await gate.promise;
    await route.abort();
  });
  await click(page, 'requestHint');
  const waiting = page.locator('#loadingMessage');
  await waiting.waitFor({ timeout: 900 });
  assert.match(await waiting.innerText(), /准备线索/);
  assert.equal(await page.isDisabled('#requestHint'), true);
  await page.locator('#loadingText').getByText(/仍在等待/).waitFor({ timeout: 6500 });
  await click(page, 'cancelWait');
  await idle(page);
  gate.resolve();
  assert.match(await textOf(page, 'notice'), /同步/);
  assert.equal(await page.isDisabled('#requestHint'), false);
  await answer(page, 'b');
  await answer(page, 'c');
  assert.match(await textOf(page, 'practiceResult'), /独立完成/);
});

test('E2E-06 多标签同时操作时以服务器的验证阶段为准，旧页求助不显示', async t => {
  const { page, url } = await browserClass(t);
  await prepare(page);
  const other = await page.context().newPage();
  other.setDefaultTimeout(5000);
  await other.goto(url);
  await other.locator('#requestHint').waitFor();
  await answer(page, 'b');
  await click(other, 'requestHint');
  await other.locator('#verificationNote').waitFor();
  assert.match(await textOf(other, 'requestErrorText'), /已有更新|已更新/);
  assert.equal(await other.isVisible('#practiceHelp'), false);
  assert.equal(await other.isVisible('#retryButton'), false);
  await answer(other, 'c');
  assert.match(await textOf(other, 'practiceResult'), /独立完成/);
});

test('E2E-07 第 21 条出现后翻页核对首条回放，屏幕缩放后仍能操作', async t => {
  const { page, url } = await browserClass(t);
  await prepare(page);
  await answer(page, 'b');
  await answer(page, 'c');
  const first = (await textOf(page, 'sessionNumber')).split(' · ').at(-1);
  for (let i = 0; i < 20; i++) {
    const response = await page.request.post(url + '/api/classroom/sessions');
    assert.equal(response.status(), 201);
  }
  await click(page, 'teacherLink');
  await click(page, 'nextPage');
  await idle(page);
  assert.equal(await page.locator('#recentSessions li').count(), 1);
  await page.locator('#recentSessions button').click();
  assert.ok((await textOf(page, 'replaySummary')).includes(first));
  assert.equal(await page.locator('#timeline > li').count(), 2);
  for (const width of [1024, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await checkPage(page, 'S14-page2');
  }
});
