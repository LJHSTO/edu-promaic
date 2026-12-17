import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, lessons } from '../../code/core_engine/tutor/curriculum.js';
import { initialRun, transition, present, summaryOf } from '../../code/core_engine/tutor/session.js';
import { comparePage, inviteForParameter } from '../../code/core_engine/tutor/course-probe.js';
import { canReconsider, dial, studioPreset } from '../../code/core_engine/tutor/studio.js';
import { courseware } from '../../code/backend/platform/materials.js';

function simulate(lesson, settings = {}) {
  const run = initialRun({ id: 'inline', room: null, lesson, round: 0, seed: 31 }, 700);
  const profile = studioPreset(settings);
  const context = { run, profile, mode: profile.mode, preference: profile.pace, now: 800 };
  const act = (action, fields) => transition(context, { action, ...fields });
  return { run, context, act, answer: choice => act('answer', { choice }) };
}

test('UT-M01 课件覆盖四个单元，每个知识点都有概念页、实验、关系图和原声', () => {
  const pages = new Map(catalog.flatMap(unit => courseware(unit.id)).map(page => [page.file, page]));
  assert.equal(pages.size, 35);
  const points = new Set([...pages.values()].map(p => p.point));
  assert.equal(points.size, 10);
  assert.equal(new Set(catalog.map(row => row.unit)).size, 4);
  const tracks = [...pages.values()].flatMap(item => item.tracks?.map(track => track.file) ?? []);
  assert.equal(new Set(tracks).size, 72);
  for (const point of points) {
    const kinds = [...pages.values()].filter(page => page.point === point).map(page => page.kind);
    for (const kind of ['slide', 'simulation', 'mindMap']) assert.ok(kinds.includes(kind));
  }
});

test('UT-M02 九课按真实调整值生成比较，不重复干预，不记为误选', async () => {
  for (const unit of lessons) {
    const { act, run } = simulate(unit.id);
    const { max, min } = dial(unit);
    await act('move', { value: min });
    await act('move', { value: min });
    assert.equal(run.coach, null);
    await act('move', { value: max });
    assert.equal(run.coach.status, 'reflect');
    assert.deepEqual(run.coach.pair, [min, max]);
    const table = run.coach.table;
    await act('accept');
    assert.deepEqual(run.coach.activity.table, table);
    assert.equal(run.coach.activity.id, 'reflection');
    await act('probe', { response: 0 });
    await act('move', { value: min });
    assert.equal(summaryOf(run).proactive, 1);
    assert.equal(summaryOf(run).wrong, 0);
  }
});

test('UT-M03 四种函数情形分别计算两侧极限，区分有限和无穷', () => {
  const cases = [[2, 2, 0], [3, 0, 1], ['−∞', '+∞', 1], [2, 2, 0]];
  cases.forEach(([left, right, answer], scenario) => {
    const lab = { pair: [0.5, 1], control: 'breakpoint-slider', scenario };
    const result = comparePage(lab);
    assert.deepEqual(result.table.rows.at(-1), [1, left, right]);
    assert.equal(result.answer, answer);
  });
  assert.equal(inviteForParameter({ control: 'speed-slider', value: 2 }, 1), null);
  assert.equal(inviteForParameter({ control: 'breakpoint-slider', value: 1 }, 1), null);
});

test('UT-M04 数表保留无定义，间距滑块按对数还原，不把换情形当成连续操作', async () => {
  for (const [scenario, target] of [2, 0, 4].entries()) {
    const result = comparePage({ pair: [1.5, target], control: 'x-position-slider', scenario });
    assert.equal(result.table.rows.at(-1)[2], '无定义');
    assert.ok(Number.isFinite(result.table.rows[0][2]));
  }
  assert.match(comparePage({ control: 'h_value-slider', pair: [-2, -3] }).setup, /0\.01.*0\.001/);
  const { run, act } = simulate('values');
  const change = (scenario, value) => act('parameter', { scenario, value, scene: 2, index: 0, control: 'breakpoint-slider' });
  await change(1, 0.5);
  await change(0, 1);
  assert.equal(run.coach, null);
  await change(0, 1.5);
  assert.equal(run.coach.status, 'reflect');
  await act('accept');
  assert.ok(!Object.hasOwn(run.coach.activity, 'answer'));
  await act('probe', { response: 0 });
  assert.equal(run.coach.status, 'withdraw');
});

test('UT-M05 单次误选的复核窗口为 45 到 180 秒，主动静默、切题、尚无误选均不触发', async () => {
  const { run, context, answer, act } = simulate('values');
  const check = (elapsed, settings = {}) => canReconsider(run, context.now + elapsed, { ...context.profile, ...settings });
  await answer(1);
  assert.equal(check(45_000), false);
  await answer(1);
  assert.equal(run.coach, null);
  for (const [elapsed, allowed] of [[44_999, false], [45_000, true], [180_000, true], [180_001, false]]) {
    assert.equal(check(elapsed), allowed);
  }
  for (const profile of [{ mode: 'off' }, { mode: 'manual' }, { evidence: 'repeat' }, { pace: 'more-time' }]) {
    assert.equal(check(48_000, profile), false);
  }
  context.now += 46_000;
  await act('reconsider');
  assert.equal(run.coach.reason, 'QUIET_RECHECK');
  await act('snooze');
  context.now += 100_000;
  await answer(1);
  assert.equal(run.coach, null);
  assert.equal(run.events.at(-1).receipt.reason, 'SNOOZED');
  await answer(0);
  assert.equal(check(46_000), false);
});

test('UT-M06 首次邀请、再试一次、暂停和三种支持方式均实际改变决策或交付', async () => {
  for (const approach of ['hint', 'worked', 'steps']) {
    const { run, answer, act, context } = simulate('values', { evidence: 'early', approach });
    await answer(1);
    await answer(1);
    assert.equal(run.coach.reason, 'EARLY_PREFERENCE');
    await act('accept');
    const message = present(run, context.profile).messages.at(-1);
    assert.equal(Boolean(message.guide), approach === 'steps');
    assert.equal(Boolean(message.example), approach === 'worked');
  }
  for (const setting of [{ mode: 'manual' }, { mode: 'off' }, { evidence: 'repeat' }]) {
    const { run, answer, act } = simulate('values', setting);
    await act('reveal', { scene: 0, step: 3 });
    await act('move', { value: 4 });
    await act('move', { value: 5 });
    assert.equal(run.coach, null);
    await answer(0);
    await answer(1);
    assert.equal(run.coach, null);
  }
});
