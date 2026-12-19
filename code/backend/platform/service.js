import { z } from 'zod';
import { catalog } from '../../core_engine/tutor/curriculum.js';
import { inputSchema, previewStrategy } from '../strategy-preview.js';
import { consume, requireThat } from './store.js';
import * as accounts from './accounts.js';
import * as editions from './editions.js';
import * as rooms from './classes.js';
import * as study from './study.js';
import * as teaching from './teaching.js';
import * as checks from './return-checks.js';
import * as library from './library.js';

const noArgs = z.strictObject({});
const publicRoutes = new Set(['/register', '/login', '/recover', '/state']);

function updateSettings({ store, user, now }, values) {
  accounts.saveProfile(store, { ...user, ...values });
  store.audit('settings', user.id, now);
  return { saved: true };
}

function state({ store, user, now, connected }) {
  if (!user) return { user: null, connected };
  const groups = rooms.myRooms(store, user);
  const plan = user.role === 'student' ? study.studyDashboard(store, user, groups, now) : null;
  const { id, ...profile } = user;
  const devices = store.get('SELECT count(*) n FROM sessions WHERE user=? AND seen>? AND expires>?', id, now - accounts.idleLimit, now).n;
  return { user: profile, connected, catalog, rooms: groups, plan, devices, now };
}

function preview({ store, user, now }, data) {
  accounts.requireRole(user, 'teacher');
  store.audit('teacher-preview', user.id, now);
  return previewStrategy(data);
}

function handler(fn) {
  return ({ store, user, now }, data) => fn(store, user, data, now);
}

const routes = new Map([
  ['/state', [noArgs, state]],
  ['/register', [accounts.signUp, (ctx, data) => accounts.register(ctx.store, data, rooms.addMember, ctx.now)]],
  ['/recover', [accounts.recovery, (ctx, data) => accounts.recover(ctx.store, data, ctx.now)]],
  ['/login', [accounts.login, (ctx, data) => accounts.signIn(ctx.store, data, ctx.now)]],
  ['/password', [accounts.change, handler(accounts.changePassword)]],
  ['/logout', [z.strictObject({ all: z.boolean().default(false) }),
    (ctx, data) => accounts.signOut(ctx.store, ctx.user, ctx.token, data.all, ctx.now)]],
  ['/settings', [accounts.preferences, updateSettings]],
  ['/rooms/create', [rooms.newRoom, handler(rooms.createRoom)]],
  ['/rooms/join', [rooms.enrollment, handler(rooms.joinRoom)]],
  ['/rooms/invite', [rooms.roomInvite, handler(rooms.changeInvite)]],
  ['/rooms/assign', [rooms.assignment, handler(rooms.setAssignment)]],
  ['/library', [library.collection, handler(library.listLibrary)]],
  ['/library/pin', [library.bookmark, handler(library.updatePin)]],
  ['/study/return', [checks.studentCheck, handler(checks.submitCheck)]],
  ['/study/start', [study.start, handler(study.begin)]],
  ['/study/personal/delete', [z.strictObject({ lesson: rooms.courseId, latest: accounts.id }), handler(study.removePersonalLesson)]],
  ['/study/notes', [noArgs, handler(study.notebook)]],
  ['/study/read', [study.byRun, handler(study.resume)]],
  ['/study/cancel', [study.byRun.extend({ eventId: accounts.id }), cancel]],
  ['/study/submit', [study.submit, study.applyEvent]],
  ['/teacher/editor', [rooms.selectTask, handler(editions.courseEditor)]],
  ['/teacher/design', [editions.editCourse, handler(editions.saveCourse)]],
  ['/teacher/return/preview', [checks.checkAudience, handler(teaching.inviteToCheck)]],
  ['/teacher/return/publish', [checks.checkRelease, handler(teaching.inviteToCheck)]],
  ['/teacher/overview', [rooms.selectTask, handler(teaching.classOverview)]],
  ['/teacher/preview', [inputSchema, preview]],
  ['/teacher/review', [study.byRun, handler(teaching.reviewStudent)]],
  ['/teacher/comment', [teaching.commentInput, handler(teaching.annotate)]],
  ['/teacher/discussion', [rooms.selectTask, teaching.discussion]],
  ['/teacher/export', [rooms.selectTask, handler(teaching.gradebook)]]
]);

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

function provider(store, infer, clock, daily) {
  return function inferenceFor(user, room) {
    if (!infer || !user.allowInference) return null;
    return (request, signal) => {
      const now = clock();
      const available = room ? 36 : 6;
      store.tx(() => {
        consume(store, 'model-per-minute/' + user.id, 6, 60_000, now);
        consume(store, 'model/' + (room ? 'class/' : 'personal/') + user.id, available, accounts.day, now);
        consume(store, 'all-inference', daily, accounts.day, now);
      });
      return infer(request, signal);
    };
  };
}

function limit(ctx, path) {
  const { store, now, user } = ctx;
  if (path === '/register') consume(store, 'registrations', 100, 10 * 60_000, now);
  if (path === '/state' && !user) return;
  const scope = user ? 'user/' + user.id : 'signin-all';
  consume(store, scope, user ? 180 : 300, 60_000, now);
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
  const cancellable = ['ask', 'next', 'accept', 'redirect'].includes(input.event.action);
  locks.set(key, { controller, eventId: input.eventId, cancellable });
  ctx.signal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  try {
    return await run(ctx, input);
  } finally {
    locks.delete(key);
  }
}

export function createService({ store, infer, clock = Date.now, daily = 600 }) {
  const inference = provider(store, infer, clock, daily);
  const locks = new Map();
  async function invoke(path, data, token, signal) {
    const current = () => accounts.sessionAccount(store, token, clock());
    const user = current();
    requireThat(user || publicRoutes.has(path), '登录已过期，请重新登录。', 401);
    const ctx = { locks, user, current, inference, store, token, clock, now: clock(), signal, connected: Boolean(infer) };
    limit(ctx, path);
    const { run, input } = parse(path, data);
    if (path !== '/study/submit') return run(ctx, input);
    return locked(run, ctx, input);
  }
  return invoke;
}
