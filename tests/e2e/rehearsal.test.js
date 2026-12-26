import test from 'node:test';
import assert from 'node:assert/strict';
import { rehearse } from '../../scripts/rehearse.js';

test('E2E-46 答辩彩排 · 教师退出后观察两名学生，复算邀请并采纳到草稿', async () => {
  const stages = [];
  const roles = new Set();
  const capture = async (page, stage) => {
    stages.push(stage);
    roles.add(page.context());
    if (stage === 'wait') assert.equal(await page.locator('.invitation,.invitation-cue').count(), 0);
    if (stage === 'invite') assert.equal(await page.locator('.invitation').isVisible(), true);
    if (stage === 'table') assert.equal(await page.locator('.probe .values').isVisible(), true);
  };
  await rehearse({ check: true, capture, viewport: { width: 1280, height: 720 } });
  assert.equal(roles.size, 3);
  assert.deepEqual(stages, [
    'watch', 'wait', 'invite', 'plan', 'probe', 'table', 'return',
    'comparison', 'graph', 'approved', 'independent'
  ]);
});

test('E2E-47 从首题误选到课堂讨论，缺少理由不投屏，班情更新后旧备课提案失效', async () => {
  const stages = [];
  const capture = async (page, stage) => {
    stages.push(stage);
    if (stage === 'before-answer') assert.equal(await page.locator('.invitation,.invitation-cue').count(), 0);
    if (stage === 'unpaired') assert.equal(await page.locator('.teacher-return .board-proposal').count(), 0);
    if (stage === 'board') assert.equal(await page.locator('.account-name:visible,.roster:visible').count(), 0);
  };
  await rehearse({ lesson: true, check: true, capture, viewport: { width: 1280, height: 720 } });
  assert.deepEqual(stages, [
    'watch', 'wait', 'before-answer', 'invite', 'probe', 'table', 'return', 'plan', 'independent',
    'first-pass', 'preview', 'follow-up', 'reason', 'unpaired', 'paired', 'summary', 'board', 'explain', 'stale'
  ]);
});
