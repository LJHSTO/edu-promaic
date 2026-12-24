import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, lessons } from '../../code/core_engine/tutor/curriculum.js';
import { initialRun, transition, present, summaryOf } from '../../code/core_engine/tutor/session.js';
import { comparePage, inviteForParameter } from '../../code/core_engine/tutor/course-probe.js';
import { canReconsider, dial, studioPreset } from '../../code/core_engine/tutor/studio.js';
import { literalFocus } from '../../code/core_engine/tutor/rationale.js';
import { courseContext, courseware } from '../../code/backend/platform/materials.js';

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

test('UT-M07 三次调整只邀请一次，接受和追问都引用最后两次，换情形清除依据', async () => {
  const { act, run } = simulate('values');
  const change = value => act('parameter', { scene: 2, control: 'breakpoint-slider', index: 0, scenario: 1, value });
  await act('page', { scene: 2 });
  for (const value of [0.5, 1, 1.5]) await change(value);
  assert.equal(summaryOf(run).proactive, 1);
  assert.deepEqual(run.coach.lab.pair, [1, 1.5]);
  await act('accept');
  assert.deepEqual(run.coach.activity.table.rows, [[1, 3, 0], [1.5, 3.5, 0.5]]);
  const source = run.messages.at(-1).source;
  assert.equal(source.experiment, true);
  assert.match(source.text, /跳跃间断.+1 和 1\.5.+a \+ 2.+a − 1/);
  assert.equal(source.audio, undefined);
  await act('probe', { response: 1 });
  const ask = async text => {
    await act('ask', { text });
    return run.messages.at(-1).text;
  };
  assert.match(await ask('刚才我把分界点移到 1.5，两边差多少？'), /3\.5.+0\.5.+相差 3/);
  assert.match(await ask('第一次呢？'), /a = 1。.+趋向 3.+趋向 0/);
  assert.match(await ask('分界点为 9 的时候呢？'), /没有这个分界点/);
  await act('scenario', { scene: 2, scenario: 3 });
  assert.match(await ask('第一次呢？'), /还没有两次/);
  assert.equal(run.messages.at(-1).table, undefined);
  assert.equal(run.messages.at(-1).source, undefined);
});

test('UT-M08 等待确认时切换实验会撤下旧邀请。手动模式可追问和重算，不主动弹出', async () => {
  for (const mode of ['manual', 'ask']) {
    const { act, run } = simulate('values', { mode });
    await act('page', { scene: 2 });
    const change = (scenario, value) => act('parameter', { scene: 2, control: 'breakpoint-slider', index: 0, scenario, value });
    await change(1, 0.5);
    await change(1, 1);
    assert.equal(Boolean(run.coach), mode === 'ask');
    await act('scenario', { scene: 2, scenario: 2 });
    assert.equal(run.coach, null);
    await change(2, 1);
    assert.equal(run.labObservation, null);
    await change(2, 1.5);
    assert.equal(run.coach, null);
    await act('ask', { text: '刚才的分界点，两侧差多少？' });
    assert.match(run.messages.at(-1).text, /−∞.+\+∞.+不能/);
  }
});

test('UT-M09 点值和极限引用同条件原声。两侧不同的后续练习保持话题，答错后换成相同两侧再检查', async () => {
  const { run, act, context } = simulate('values');
  context.material = courseContext(run);
  await act('ask', { text: '为什么点值和极限可以不同？' });
  const reply = run.messages.at(-1);
  assert.match(reply.clip.id, /worked\/2$/);
  assert.match(reply.clip.text, /两侧靠向同一个数/);
  await act('ask', { text: '左右两侧极限不同怎么办？' });
  assert.match(run.messages.at(-1).clip.text, /两侧不相等/);
  await act('next');
  assert.equal(run.coach.activity.id, 'opposite-sides');
  await act('probe', { response: 0 });
  assert.equal(run.coach.activity.id, 'shared-limit');
  await act('probe', { response: 0 });
  assert.equal(run.coach.status, 'withdraw');
});

test('UT-M10 正确选择和错误理由同时出现时保留得分，提问、引用、否定和附带条件的说法不触发', async () => {
  const { run, act, answer } = simulate('values');
  await answer(1);
  const rationale = '我选 2，是因为极限就是这个点的函数值';
  await act('answer', { choice: 0, confidence: 'high', rationale });
  assert.equal(run.coach.reason, 'RATIONALE_CONFLICT');
  assert.equal(run.pendingNext, true);
  assert.equal(run.events.at(-1).correct, true);
  assert.equal(JSON.stringify(run).includes(rationale), false);
  for (const phrase of ['极限不一定等于函数值', '当它连续，极限就是这个点的函数值', '极限等于点值吗？',
    '以前以为极限就是函数值', '极限就是函数值这句话是错的', '若函数连续，极限等于函数值', '“极限等于点值”',
    '极限不由函数值决定', '恰好极限等于点值', '不应该只看函数值']) assert.equal(literalFocus('values', phrase), null, phrase);
});

test('UT-M11 九课的图形探索都用真实操作生成表格，同一值不算两次调整', async () => {
  for (const unit of lessons) {
    const { act, run } = simulate(unit.id);
    const { min, initial, max } = dial(unit);
    for (const value of [min, min, max, initial]) await act('move', { value });
    const { table } = run.coach;
    assert.equal(summaryOf(run).proactive, 1);
    await act('ask', { text: '刚才两次操作有什么变化？' });
    assert.deepEqual(run.messages.at(-1).table, table);
    assert.doesNotMatch(run.messages.at(-1).text, /undefined|NaN/);
  }
});

test('UT-M12 编辑短问与重复讲解分开，学生的单点问题不会换成左右极限不等的例子', async () => {
  const { act, run, context } = simulate('values');
  context.material = courseContext(run);
  const ask = async (text, replace = true) => {
    await act('ask', { text, replace });
    assert.equal(run.messages.length, 2);
    return run.messages.at(-1);
  };
  const initial = await ask('为什么不是4?', false);
  assert.match(initial.text, /1\.99/);
  const other = await ask('为什么不是4?');
  assert.match(other.text, /遮住实心点/);
  assert.equal(other.source.id, initial.source.id);
  assert.equal((await ask('为什么不是4?')).text, initial.text);
  const question = '只改点值会改变两侧趋势吗？';
  const first = await ask(question);
  const second = await ask(question);
  assert.equal(first.concept, 0);
  assert.equal(second.concept, 0);
  assert.notEqual(first.text, second.text);
  assert.doesNotMatch(second.text, /另一条曲线|左侧.*6/);
});
