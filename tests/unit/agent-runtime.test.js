import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { circuitBreaker, createTrace, failureCode } from '../../code/backend/platform/runtime.js';
import { courseware } from '../../code/backend/platform/materials.js';
import { catalog, lessonById } from '../../code/core_engine/tutor/curriculum.js';
import { planLesson, authoredPlan, lessonEdges } from '../../code/core_engine/tutor/lesson-agent.js';
import { openingQuestion, coversFocus } from '../../code/core_engine/tutor/teaching-focus.js';
import { findClips, chooseOpener } from '../../code/core_engine/tutor/lesson-search.js';
import { planActivity, activityCue } from '../../code/core_engine/tutor/activity-call.js';
import { consumePlan } from '../../code/frontend/platform/agent-stream.js';
import { sampleTool } from '../../code/core_engine/tutor/experiments.js';
import { openApi } from '../../scripts/openapi.js';
import { fixture, reply } from '../fixtures/agent-tools.js';

function context(infer, unit = lessonById('values'), goal = 'experiment') {
  const events = [];
  return { unit, pages: courseware(unit.id), events, signalSummary: { suggested: 'point', mistakes: 1 },
    goal, infer, signal: AbortSignal.timeout(5000), trace: createTrace({ now: Date.now(), progress: row => events.push(row) }) };
}

test('UT-A01 熔断只放行一个恢复探针，迟到成功、限额与主动停止不能误关熔断器', () => {
  let now = 0;
  const gate = circuitBreaker(() => now, 2, 100);
  const late = gate.enter();
  gate.enter()('provider');
  gate.enter()('cancelled');
  gate.enter()('timeout');
  late('ok');
  assert.throws(() => gate.enter(), /circuit/);
  now = 101;
  const probe = gate.enter();
  assert.throws(() => gate.enter(), /circuit/);
  probe('quota');
  gate.enter()('provider');
  assert.throws(() => gate.enter(), /circuit/);
  now += 101;
  gate.enter()('ok');
  gate.enter()('provider');
  gate.enter()('invalid');
  gate.enter()('provider');
  gate.enter()('ok');
  assert.equal(failureCode(new DOMException('', 'AbortError')), 'cancelled');
  assert.equal(failureCode(new DOMException('', 'TimeoutError')), 'timeout');
});

test('UT-A02 九课三种目标均有能播放的课内片段；十八类误选都有对应的问题并能区分两种易混概念', async () => {
  for (const { id } of catalog) {
    const unit = lessonById(id);
    const pages = courseware(id);
    for (const focus of ['point', 'gap', 'transfer']) {
      const clips = findClips(unit, pages, focus);
      assert.equal(clips.length, 3);
      assert.equal(new Set(clips.map(row => row.id)).size, clips.length);
      assert.ok(clips[0].score >= clips[1].score && clips[1].score >= clips[2].score);
      for (const clip of clips) {
        assert.equal(pages[clip.page].tracks.some(row => row.file === clip.audio && row.text === clip.text), true);
        assert.equal(chooseOpener(pages, clip, 'citation'), clip.page);
        for (const kind of ['simulation', 'mindMap']) {
          const page = pages[chooseOpener(pages, clip, kind)];
          assert.equal(page.point, clip.point);
          assert.equal(page.kind, kind);
        }
      }
    }
    for (const focus of ['point', 'gap']) {
      assert.ok(coversFocus(id, focus, openingQuestion(id, focus)), id + ' ' + focus);
      assert.equal(coversFocus(id, focus, '怎么理解这个问题？'), false);
    }
    for (const goal of ['diagnose', 'experiment', 'transfer']) {
      const local = await authoredPlan(context(null, unit, goal));
      assert.ok(local.question && local.source.audio && pages[local.firstPage]);
      assert.equal(local.model, null);
    }
  }
  assert.equal(coversFocus('chain', 'gap', '只对外层求导，为什么补不上内层的变化？'), false);
  assert.throws(() => findClips(lessonById('values'), [], 'point'), /no-content/);
  assert.throws(() => chooseOpener([], {}, 'simulation'), /scope/);
});

test('UT-A03 模型可跳过非必要的条件对比，不能凭空引用片段或越过工具目录', async () => {
  const fast = fixture(req => reply(req, req.tools.at(-1).function.name));
  const plan = await planLesson(context(fast, undefined, 'diagnose'));
  assert.equal(fast.seen.length, 2);
  assert.equal(plan.compare, false);
  assert.ok(lessonEdges().some(([a, b]) => a === 'act' && b === 'decide'));
  const unknown = fixture(req => ({ ...reply(req), name: 'publish' }));
  await assert.rejects(planLesson(context(unknown)), /scope/);
  const wrong = fixture(req => {
    const call = reply(req);
    if (call.name === 'propose_lesson') call.args.source = 'external';
    return call;
  });
  await assert.rejects(planLesson(context(wrong)), /invalid/);
  const duplicate = fixture(req => ({ ...reply(req), id: 'same' }));
  await assert.rejects(planLesson(context(duplicate)), /repeated/);
});

test('UT-A04 退回的提问不回传，第四轮必须结束。拒绝没有回应观察主题的开场问题', async () => {
  let proposals = 0;
  const bad = '请点击https://example.invalid后回答？';
  const infer = fixture(req => {
    if (req.tools[0].function.name === 'propose_lesson') proposals++;
    return reply(req, undefined, proposals === 1 ? bad : undefined);
  });
  const input = context(infer);
  const result = await planLesson(input);
  assert.equal(infer.seen.length, 4);
  assert.ok(!JSON.stringify(infer.seen).includes('example.invalid'));
  assert.equal(result.question, openingQuestion('values', 'point'));
  assert.ok(input.events.some(item => item.status === 'boundary'));
  const invalid = fixture(req => reply(req, undefined, '今天的天气怎么样？'));
  const second = context(invalid);
  second.signalSummary.watchFocus = 'point';
  await assert.rejects(planLesson(second), /off-topic/);
  assert.equal(invalid.seen.length, 4);
});

test('UT-A05 原生取样工具只接受课堂间隔，从表头给观察线索，不能将任意参数送进计算器', async () => {
  const request = { choices: ['sample'], tools: { sample: '生成两侧数表' }, sources: [{ id: 'values-v1/0' }] };
  const input = { infer: fixture(), signal: AbortSignal.timeout(5000) };
  const response = await planActivity(input, request);
  assert.equal(response.step, 0.01);
  const table = await sampleTool.invoke({ lesson: 'values', step: response.step });
  assert.match(activityCue({ cue: 'contrast' }, table), /左侧.*右侧/);
  assert.match(activityCue({ cue: 'locate' }, table), /左侧/);
  assert.match(activityCue({ cue: 'predict' }, table), /先猜/);
  assert.match(activityCue({ cue: 'locate', source: { label: '点值' } }, {}), /点值/);
  input.infer = fixture(req => {
    const result = reply(req);
    result.args.step = 0;
    return result;
  });
  await assert.rejects(planActivity(input, request), /invalid/);
});

test('UT-A06 事件流在汉字字节边界和换行中断开仍能解码，不把缺少最终帧的响应视为成功', async () => {
  const encode = value => new ReadableStream({
    start(controller) {
      for (const byte of new TextEncoder().encode(value)) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    }
  });
  const events = [];
  const steps = ': keepalive\n\nevent: step\r\ndata: {"name":"进度"}\r\n\r\n';
  const result = await consumePlan(encode(steps + 'event: result\ndata: {"name":"建议"}\n\n'), e => events.push(e));
  assert.deepEqual(events, [{ name: '进度' }]);
  assert.equal(result.name, '建议');
  await assert.rejects(consumePlan(encode(steps), () => {}), { status: 502 });
});

test('UT-A07 OpenAPI 与服务路由的请求约束、登录方式和流式响应保持一致', () => {
  const actual = JSON.parse(readFileSync(new URL('../../docs/software/openapi.json', import.meta.url)));
  assert.deepEqual(actual, openApi());
  assert.equal(actual.paths['/teacher/plan/generate'].post.security.length, 1);
  assert.ok(actual.paths['/teacher/plan/generate'].post.responses[200].content['text/event-stream']);
  assert.equal(actual.paths['/teacher/plan/review'].post.requestBody.content['application/json'].schema.additionalProperties, false);
  assert.deepEqual(actual.paths['/state'].get.security, []);
});
