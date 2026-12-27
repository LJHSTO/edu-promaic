import { z } from 'zod';
import { accessGranted, accessDenied } from './access-audit.js';
import { authPolicy } from './identity.js';
import { provider } from './runtime.js';
import { catalog } from '../../core_engine/tutor/curriculum.js';
import { inputSchema, previewStrategy } from '../strategy-preview.js';
import { consume, requireThat } from './store.js';
import * as accounts from './accounts.js';
import * as editions from './editions.js';
import * as rooms from './classes.js';
import * as study from './study.js';
import * as teaching from './teaching.js';
import * as planning from './planning.js';
import { changeWatch, drainOne } from './watch.js';
import { operations } from './operations.js';
import * as checks from './return-checks.js';
import * as library from './library.js';

const noArgs = z.strictObject({});
const publicRoutes = new Set(['/register', '/login', '/recover', '/state']);

async function updateSettings({ store, user, now }, values) {
  await store.tx(async () => {
    await accounts.saveProfile(store, { ...user, ...values });
    if (!values.allowInference && user.role === 'teacher') {
      await store.run('DELETE FROM lesson_watches WHERE online=1 AND room IN (SELECT id FROM rooms WHERE owner=?)', user.id);
    }
    await store.audit('settings', user.id, now);
  }, ['account/' + user.id]);
  return { saved: true };
}

async function state({ store, user, now, connected, policy }) {
  if (!user) return { user: null, connected, strict: policy === 'campus' };
  if (user.security.restricted) {
    const { handle, role, security } = user;
    return { user: { handle, role, security }, connected: false };
  }
  const groups = await rooms.myRooms(store, user);
  const plan = user.role === 'student' ? await study.studyDashboard(store, user, groups, now) : null;
  const { id, ...profile } = user;
  const devices = (await store.get('SELECT count(*) n FROM sessions WHERE "user"=? AND seen>? AND expires>?', id, now - accounts.idleLimit, now)).n;
  return { user: profile, connected, catalog, rooms: groups, plan, devices, now };
}

async function preview({ store, user, now }, data) {
  accounts.requireRole(user, 'teacher');
  await store.audit('teacher-preview', user.id, now);
  return previewStrategy(data);
}

function handler(fn) {
  return ({ store, user, now }, data) => fn(store, user, data, now);
}

function atomic(fn) {
  return (ctx, data) => {
    const keys = ['account/' + ctx.user.id];
    if (data.room && data.lesson) keys.push('lesson/' + data.room + '/' + data.lesson);
    return ctx.store.tx(() => fn(ctx, data), keys);
  };
}

const routes = new Map([
  ['/state', [noArgs, state]],
  ['/register', [accounts.signUp, (ctx, data) => accounts.register(ctx.store, data, rooms.addMember, ctx.now, ctx.policy)]],
  ['/recover', [accounts.recovery, (ctx, data) => accounts.recover(ctx.store, data, ctx.now, ctx.policy)]],
  ['/login', [accounts.login, (ctx, data) => accounts.signIn(ctx.store, data, ctx.now, ctx.policy)]],
  ['/password', [accounts.change, accounts.changePassword]],
  ['/factor', [accounts.factorRequest, accounts.factor]],
  ['/logout', [z.strictObject({ all: z.boolean().default(false) }),
    atomic((ctx, data) => accounts.signOut(ctx.store, ctx.user, ctx.token, data.all, ctx.now))]],
  ['/settings', [accounts.preferences, updateSettings]],
  ['/rooms/create', [rooms.newRoom, atomic(handler(rooms.createRoom))]],
  ['/rooms/join', [rooms.enrollment, handler(rooms.joinRoom)]],
  ['/rooms/invite', [rooms.roomInvite, atomic(handler(rooms.changeInvite))]],
  ['/rooms/assign', [rooms.assignment, atomic(handler(rooms.setAssignment))]],
  ['/library', [library.collection, handler(library.listLibrary)]],
  ['/library/pin', [library.bookmark, handler(library.updatePin)]],
  ['/study/return', [checks.studentCheck, handler(checks.submitCheck)]],
  ['/study/start', [study.start, handler(study.begin)]],
  ['/study/personal/delete', [z.strictObject({ lesson: rooms.courseId, latest: accounts.id }), handler(study.removePersonalLesson)]],
  ['/study/notes', [noArgs, handler(study.notebook)]],
  ['/study/read', [study.byRun, handler(study.resume)]],
  ['/study/cancel', [study.byRun.extend({ eventId: accounts.id }), cancel]],
  ['/study/submit', [study.submit, study.applyEvent]],
  ['/teacher/watch/status', [rooms.selectTask, handler(planning.attention)]],
  ['/teacher/watch', [changeWatch, planning.observe]],
  ['/teacher/operations', [rooms.selectTask, handler(operations)]],
  ['/teacher/planning', [rooms.selectTask, handler(planning.loadWorkspace)]],
  ['/teacher/plan/generate', [planning.planInput, planning.generate]],
  ['/teacher/plan/cancel', [planning.jobInput, planning.cancel]],
  ['/teacher/plan/review', [planning.reviewInput, handler(planning.review)]],
  ['/teacher/editor', [rooms.selectTask, handler(editions.courseEditor)]],
  ['/teacher/design', [editions.editCourse, handler(editions.saveCourse)]],
  ['/teacher/return/preview', [checks.checkAudience, handler(teaching.inviteToCheck)]],
  ['/teacher/return/publish', [checks.checkRelease, handler(teaching.inviteToCheck)]],
  ['/teacher/overview', [rooms.selectTask, handler(planning.overview)]],
  ['/teacher/preview', [inputSchema, preview]],
  ['/teacher/review', [study.byRun, handler(teaching.reviewStudent)]],
  ['/teacher/comment', [teaching.commentInput, atomic(handler(teaching.annotate))]],
  ['/teacher/discussion', [rooms.selectTask, teaching.discussion]],
  ['/teacher/export', [rooms.selectTask, handler(teaching.gradebook)]]
]);

export const methodFor = path => path === '/state' ? 'GET' : 'POST';

export function requestContracts() {
  return Array.from(routes, ([path, [schema]]) => ({
    path, method: methodFor(path), authenticated: !publicRoutes.has(path),
    input: z.toJSONSchema(schema, { io: 'input', target: 'draft-2020-12' })
  }));
}

function parse(path, data) {
  const route = routes.get(path);
  requireThat(route, '请求的服务不存在。', 404);
  const [schema, run] = route;
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    const messages = {
      handle: '账号需用字母开头，共 4 至 32 位。可以使用字母、数字、点、横线或下划线。',
      password: '密码为 10 至 128 个字符，须包含字母和数字。',
      name: '班级名称为 2 至 40 个字符，以文字或数字开头。'
    };
    requireThat(false, messages[field] ?? '请检查填写的内容。');
  }
  return { run, input: parsed.data };
}

async function limit(ctx, path) {
  const { store, now, user } = ctx;
  if (path === '/register') await consume(store, 'registrations', 100, 10 * 60_000, now);
  if (path === '/state' && !user) return;
  const scope = user ? 'user/' + user.id : 'signin-all';
  await consume(store, scope, user ? 180 : 300, 60_000, now);
}

function cancel({ locks, user }, { run, eventId }) {
  const lock = locks.get(user.id + '/' + run);
  if (!lock || lock.eventId !== eventId || !lock.cancellable) return { cancelled: false };
  lock.controller.abort();
  return { cancelled: true };
}

async function locked(run, ctx, input) {
  const { user, signal, locks } = ctx;
  const key = user.id + '/' + input.run;
  requireThat(!locks.has(key), '上一条学习操作还在处理中，请稍后再试。', 409);
  const controller = new AbortController();
  const cancellable = ['ask', 'next', 'accept', 'redirect', 'labConsider', 'labHelp', 'labRule'].includes(input.event.action);
  locks.set(key, { controller, eventId: input.eventId, cancellable });
  ctx.signal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  try {
    return await run(ctx, input);
  } catch (error) {
    requireThat(!controller.signal.aborted, '已停止，未保存这次回复。', 409);
    throw error;
  } finally {
    locks.delete(key);
  }
}

const onboarding = new Set(['/state', '/factor', '/password', '/logout']);

async function dispatch(ctx, path, data) {
  requireThat(ctx.user || publicRoutes.has(path), '登录已过期，请重新登录。', 401);
  if (ctx.user?.security.restricted) requireThat(onboarding.has(path), '请先完成账号安全设置。', 403);
  await limit(ctx, path);
  const { run, input } = parse(path, data);
  const result = path === '/study/submit' ? await locked(run, ctx, input) : await run(ctx, input);
  await accessGranted(ctx, path, input);
  return result;
}

export function createService({ store, infer, clock = Date.now, daily = 600, policy = 'classroom' }) {
  authPolicy(policy);
  const inference = provider(store, infer, clock, daily);
  const locks = new Map();
  async function invoke(path, data, token, signal, { requestId, progress } = {}) {
    const current = () => accounts.sessionAccount(store, token, clock(), policy);
    const user = await current();
    const ctx = { requestId, progress, locks, user, current, inference, store, token, policy, clock, now: clock(), signal, connected: Boolean(infer) };
    try {
      return await dispatch(ctx, path, data);
    } catch (error) {
      await accessDenied(ctx, path, data, error, routes.has(path));
      throw error;
    }
  }
  const drain = signal => drainOne({ store, clock, locks, inference }, planning.generate, signal);
  return Object.assign(invoke, { drain });
}
