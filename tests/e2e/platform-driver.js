import assert from 'node:assert/strict';

export async function settle(page) {
  await page.locator('body[aria-busy]').waitFor({ state: 'detached' });
  if (await page.locator('#status.error:visible').count()) throw new Error(await page.locator('#status').innerText());
}

export async function press(page, name, scope = page) {
  await scope.getByRole('button', { name, exact: true }).click();
  await settle(page);
}

export async function credentials(page, role, handle, password, code) {
  if (code !== undefined) {
    await press(page, role + '注册');
    await page.fill('[name=code]', code);
    const agreement = page.locator('[name=allowInference]');
    if (await agreement.count()) await agreement.check();
  }
  await page.fill('[name=handle]', handle);
  await page.fill('[name=password]', password);
  await page.locator('.signin [type=submit]').click();
  await settle(page);
  if (code !== undefined) await press(page, '我已保存');
}

export async function publish(page) {
  await press(page, '创建第一个班级');
  await page.fill('input[name=name]', '高等数学 · 周四一班');
  await press(page, '创建班级');
  await press(page, '发布任务');
  await press(page, '发布任务', page.locator('#modal'));
  await press(page, '班级邀请码');
  const invite = await page.locator('code.recovery').innerText();
  await press(page, '关闭', page.locator('#modal'));
  return invite;
}

export async function choose(page, i) {
  await page.locator('.option').nth(i).click();
  await page.locator('.question button[type=submit]').click();
  await settle(page);
}

export async function startStudent(page, take) {
  await take(page, 'student');
  await press(page, '进入学习');
  await page.locator('.maic-frame-holder[data-ready=yes]').waitFor();
  await take(page, 'openmaic');
  await press(page, '开始图形探索');
  await settle(page);
  await page.locator('.question input[type=range]').focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.inputValue('.question input[type=range]'), '2');
  await take(page, 'prediction');
  await choose(page, 0);
  await choose(page, 1);
  await page.locator('.invitation').waitFor();
  await take(page, 'invitation');
}

export async function intervention(page, take) {
  await press(page, '好，试一下');
  await page.locator('.probe').waitFor();
  await take(page, 'move');
  await press(page, '会跟着移动');
  await page.locator('.values').waitFor();
  await take(page, 'switch');
  await press(page, '只有 x = 1 这一列');
  await page.locator('[data-stage="withdraw"]').waitFor();
  await take(page, 'withdraw');
  await page.fill('[aria-label="向知点提问"]', '实心点为什么不能代表附近的趋势？');
  await press(page, '发送 ↑');
  await page.locator('.reply:visible').first().waitFor();
  await take(page, 'chat');
}

export async function finishLesson(page, take) {
  await choose(page, 0);
  await choose(page, 0);
  await page.locator('.independent').waitFor();
  assert.equal(await page.locator('#coach textarea').count(), 0);
  await take(page, 'independent');
  await choose(page, 1);
  await page.locator('.outcome').waitFor();
  assert.match(await page.innerText('.outcome'), /独立答对/);
  assert.match(await page.innerText('.key-moments'), /换个方法[\s\S]*收起引导[\s\S]*独立作答/);
  await take(page, 'result');
}

export async function teacherReport(page, take) {
  await press(page, '刷新');
  await take(page, 'teacher');
  await press(page, '预演知点的判断');
  await page.locator('.simulation-row').waitFor();
  await press(page, '错两次，先等一等');
  await page.locator('.simulation-row').nth(1).waitFor();
  await take(page, 'preview');
  await press(page, '关闭', page.locator('#previewDialog'));
  await press(page, '回看');
  const log = await page.innerText('#modal');
  assert.match(log, /换个方法/);
  assert.doesNotMatch(log, /为什么不能代表附近/);
  assert.match(await page.innerText('.record-stage'), /先询问/);
  await take(page, 'trace');
  const jumps = page.locator('.record-jumps');
  await press(page, '换个方法', jumps);
  assert.match(await page.innerText('.record-stage'), /换个方法/);
  await take(page, 'teacher-switch');
  await press(page, '收起引导', jumps);
  assert.match(await page.innerText('.record-stage'), /退出引导/);
  await press(page, '独立作答', jumps);
  assert.match(await page.innerText('.record-stage'), /独立检查/);
  await press(page, '先询问', jumps);
  await press(page, '连续回放');
  await press(page, '暂停回放');
  await press(page, '下一步');
  assert.equal(await page.locator('.record-item[aria-current=step]').count(), 1);
  await page.locator('.record-item').last().click();
  assert.match(await page.innerText('.record-stage'), /独立作答/);
  await press(page, '用这组选择做对照 ↗');
  await page.locator('.simulation-row').first().waitFor();
  assert.equal(await page.inputValue('#prior'), 'point');
  assert.match(await page.innerText('#previewResult'), /先征求同意/);
  await page.selectOption('#prior', 'stable');
  await page.locator('#previewResult').getByText('继续等待').waitFor();
  await press(page, '关闭', page.locator('#previewDialog'));
  await page.fill('#modal textarea', '上课时，请用自己的话解释为什么只改一个点不会改变极限。');
  await press(page, '保存反馈');
  await press(page, '关闭', page.locator('#modal'));
}
