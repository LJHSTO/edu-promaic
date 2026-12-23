import { z } from 'zod';
import { lessonById } from '../../core_engine/tutor/curriculum.js';
import { authoredPlan, objectives, planLesson } from '../../core_engine/tutor/lesson-agent.js';
import { createTrace, failureCode } from './runtime.js';
import { setWatch, watchInfo } from './watch.js';
import { id, day } from './accounts.js';
import { ownedRoom, selectTask } from './classes.js';
import { courseEditor, writeCourse } from './editions.js';
import { classOverview } from './teaching.js';
import { consume, requireThat } from './store.js';

export const jobInput = selectTask.extend({ job: id });
export const planInput = jobInput.extend({ goal: z.enum(Object.keys(objectives)) });
export const reviewInput = selectTask.extend({ job: id, action: z.enum(['approve', 'discard']) });

function signalSummary(aggregate, rows) {
  const { started, point, gap, outreach, completed, verified, returns } = aggregate;
  const mistakes = rows.filter(row => row.first?.wrong > 0).length;
  const suggested = gap > point ? 'gap' : 'point';
  return { started, mistakes, pointCount: point, gapCount: gap, outreach, completed, verified, returns, suggested };
}

async function inspect(store, teacher, data) {
  const { aggregate, rows, basis } = await classOverview(store, teacher, data);
  const { pages, version, draft, published } = await courseEditor(store, teacher, data);
  const summary = signalSummary(aggregate, rows);
  const stamp = store.digest('plan-input', JSON.stringify([version, summary]));
  return { pages, version, stamp, summary, basis, draft, published };
}

const key = (store, data) => store.digest('plan', JSON.stringify([data.room, data.lesson, data.job]));
const open = (store, row) => row && store.open('plan:' + row.id, row.payload);

async function latest(store, data) {
  const sql = 'SELECT id,payload FROM lesson_plans WHERE room=? AND lesson=? ORDER BY created DESC,rowid DESC LIMIT 1';
  return open(store, await store.get(sql, data.room, data.lesson));
}

function visible(record, stamp) {
  if (!record) return null;
  const { stamp: before, ...value } = record;
  return { ...value, stale: value.status === 'pending' && before !== stamp };
}

async function workspace(store, data, state) {
  const { pages, summary, basis, draft, published, stamp } = state;
  const labels = pages.map(page => page.title);
  return { labels, summary, basis, draft, published, watch: await watchInfo(store, data), patterns: lessonById(data.lesson).patterns, latest: visible(await latest(store, data), stamp) };
}

export async function loadWorkspace(store, user, data) {
  return workspace(store, data, await inspect(store, user, data));
}

export async function attention(store, user, data) {
  await ownedRoom(store, user, data.room);
  const last = await latest(store, data);
  return { watch: await watchInfo(store, data), pending: last?.status === 'pending' };
}

export async function overview(store, user, data) {
  return { ...await classOverview(store, user, data), attention: await attention(store, user, data) };
}

export function observe(ctx, data) {
  return setWatch(ctx, data, async () => (await latest(ctx.store, data))?.status === 'pending');
}

async function insert(store, data, record, now) {
  const pk = key(store, data);
  const sealed = store.seal('plan:' + pk, record);
  await store.run('INSERT INTO lesson_plans(id,room,lesson,created,payload) VALUES (?,?,?,?,?)', pk, data.room, data.lesson, now, sealed);
  await store.audit('plan-proposed', pk, now);
}

async function authorize(ctx) {
  requireThat(!ctx.signal?.aborted, '已停止本次备课。', 409);
  const fresh = await ctx.current();
  requireThat(fresh?.id === ctx.user.id, '登录状态已更改，请重新登录。', 401);
  requireThat(fresh.allowInference === ctx.user.allowInference, '在线备课设置已改变，请重新发起。', 409);
}

async function prepare(ctx, data, state, trace) {
  const infer = ctx.inference(ctx.user, data.room, trace);
  const signalSummary = ctx.trigger ? { ...state.summary, suggested: ctx.trigger.focus, watchFocus: ctx.trigger.focus } : state.summary;
  const input = { unit: lessonById(data.lesson), signalSummary, pages: state.pages, goal: data.goal, trace };
  let fallback = 'local';
  if (infer?.functions) {
    const timeout = AbortSignal.timeout(18_000);
    const signal = ctx.signal ? AbortSignal.any([ctx.signal, timeout]) : timeout;
    try {
      const invoke = async (request, pending) => {
        await authorize(ctx);
        return infer(request, pending);
      };
      const plan = await planLesson({ ...input, infer: invoke, signal });
      return { plan, fallback: null };
    } catch (error) {
      await authorize(ctx);
      fallback = timeout.aborted ? 'timeout' : failureCode(error);
    }
  }
  return { plan: await authoredPlan(input), fallback };
}

async function build(ctx, data) {
  const { user, store, clock } = ctx;
  const trace = createTrace(ctx);
  const state = await trace.step('read_class', () => inspect(store, user, data));
  const output = await prepare(ctx, data, state, trace);
  const record = {
    ...output, job: data.job, goal: data.goal, status: 'pending', stamp: state.stamp, summary: state.summary,
    trigger: ctx.trigger, baseRevision: state.published.revision, trace: trace.snapshot()
  };
  return store.tx(async () => {
    await authorize(ctx);
    const current = await inspect(store, user, data);
    if (ctx.trigger) {
      const removed = await store.run('DELETE FROM lesson_watches WHERE id=? AND EXISTS (SELECT 1 FROM plan_outbox WHERE watch=? AND lease=?)', data.job, data.job, ctx.lease);
      requireThat(removed.changes, '备课任务已由其他处理器接续。', 409);
    } else requireThat(!await watchInfo(store, data), '本课已开启观察。请先停止观察再手动备课。', 409);
    await insert(store, data, record, clock());
    return workspace(store, data, current);
  }, ['account/' + user.id, 'lesson/' + data.room + '/' + data.lesson]);
}

export async function generate(ctx, data) {
  const { store, locks, user } = ctx;
  await ownedRoom(store, user, data.room);
  const prior = open(store, await store.get('SELECT id,payload FROM lesson_plans WHERE id=?', key(store, data)));
  if (prior) {
    requireThat(prior.goal === data.goal, '同一请求编号不能用于另一项备课任务。', 409);
    return loadWorkspace(store, user, data);
  }
  if (!ctx.trigger) requireThat(!await watchInfo(store, data), '本课已开启观察。请先停止观察再手动备课。', 409);
  const lock = 'plan/' + user.id;
  requireThat(!locks.has(lock), '正在准备另一份教案，请稍后再试。', 409);
  const controller = new AbortController();
  locks.set(lock, { key: key(store, data), controller });
  const signal = ctx.signal ? AbortSignal.any([ctx.signal, controller.signal]) : controller.signal;
  try {
    await consume(store, lock, 80, day, ctx.now);
    return await build({ ...ctx, signal }, data);
  } finally {
    locks.delete(lock);
  }
}

export async function cancel({ store, user, locks }, data) {
  await ownedRoom(store, user, data.room);
  const active = locks.get('plan/' + user.id);
  if (active?.key !== key(store, data)) return { cancelled: false };
  active.controller.abort();
  return { cancelled: true };
}

async function approve(store, user, data, record, state, now) {
  requireThat(record.stamp === state.stamp, '课程或班情已经变化，请查看最新记录后重新生成。', 409);
  const { compare, firstPage, question } = record.plan;
  await writeCourse(store, user, {
    room: data.room, lesson: data.lesson, revision: record.baseRevision, version: state.version,
    action: 'save', compare, firstPage, question
  }, now);
}

export async function review(store, user, data, now) {
  return store.tx(async () => {
    const state = await inspect(store, user, data);
    const current = await latest(store, data);
    requireThat(current?.job === data.job, '这份建议已被替换，请刷新后查看新建议。', 409);
    const status = data.action === 'approve' ? 'approved' : 'discarded';
    if (current.status === status) return workspace(store, data, state);
    requireThat(current.status === 'pending', '这份建议已经处理过了。', 409);
    if (status === 'approved') await approve(store, user, data, current, state, now);
    const pk = key(store, data);
    const record = store.seal('plan:' + pk, { ...current, status, reviewed: now });
    await store.run('UPDATE lesson_plans SET payload=? WHERE id=?', record, pk);
    await store.audit('plan-' + status, pk, now);
    return loadWorkspace(store, user, data);
  }, ['lesson/' + data.room + '/' + data.lesson]);
}
