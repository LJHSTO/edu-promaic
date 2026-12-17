import { randomUUID, randomInt } from 'node:crypto';
import { z } from 'zod';
import { summaryOf, transition, initialRun, present } from '../../core_engine/tutor/session.js';
import { historyFor, studyPlan } from '../../core_engine/tutor/path.js';
import { guardQuestion, maskContacts } from '../../core_engine/learning_agent/guardrails.js';
import { id, requireRole, saveProfile } from './accounts.js';
import { courseId, checkAssignment } from './classes.js';
import { requireThat } from './store.js';

export const start = z.strictObject({ room: id.nullable(), lesson: courseId, reviewOf: id.optional() });
export const byRun = z.strictObject({ run: id });
const confidence = z.enum(['low', 'high', 'unsure']).default('unsure');
const action = value => z.strictObject({ action: z.literal(value) });
const events = z.discriminatedUnion('action', [
  action('answer').extend({ choice: z.number().int().min(0).max(2), confidence, rationale: z.string().trim().max(120).optional() }),
  action('ask').extend({ text: z.string().trim().min(1).max(160) }),
  action('redirect').extend({ focus: z.enum(['point', 'gap', 'domain', 'contrast']) }),
  action('probe').extend({ response: z.number().int().min(0).max(1) }),
  action('feedback').extend({ value: z.enum(['useful', 'early', 'different']) }),
  action('note').extend({ text: z.string().trim().max(480) }),
  ...['accept', 'next', 'defer', 'dismiss', 'continue'].map(action)
]);
export const submit = byRun.extend({ eventId: id, revision: z.number().int().nonnegative(), event: events });
export const stale = '学习进度已在另一处更新，请刷新后继续。';

export function readSummary(store, row) {
  return { ...store.open('summary:' + row.id, row.summary), updated: row.updated };
}

function feedbackOf(store, row) {
  return row.content ? { ...store.open('comment:' + row.id, row.content), updated: row.stamp } : null;
}

const withNotes = 'SELECT r.id,r.summary,r.updated,n.content,n.updated stamp FROM runs r LEFT JOIN annotations n ON n.run=r.id WHERE r.user=? ORDER BY r.updated DESC,r.round DESC';

export function studyDashboard(store, user, rooms, now) {
  const runs = store.all(withNotes, user.id).map(row => ({ ...readSummary(store, row), teacher: feedbackOf(store, row) }));
  return { ...studyPlan(runs, rooms, user, now), runs };
}

function readRun(store, user, run) {
  requireRole(user, 'student');
  const row = store.get('SELECT detail FROM runs WHERE id=? AND user=?', run, user.id);
  requireThat(row, '找不到你的学习记录。', 404);
  return store.open('run:' + run, row.detail);
}

function writeRun(store, user, run, now) {
  const detail = store.seal('run:' + run.id, run);
  const summary = store.seal('summary:' + run.id, summaryOf(run));
  if (run.revision === 0) {
    store.run('INSERT INTO runs VALUES(?,?,?,?,?,?,?,?,?)',
      run.id, user.id, run.room, run.lesson, run.round, 0, now, summary, detail);
    store.audit('study-start', run.id, now);
  } else {
    const updated = store.run('UPDATE runs SET revision=?,updated=?,summary=?,detail=? WHERE id=? AND user=? AND revision=?',
      run.revision, now, summary, detail, run.id, user.id, run.revision - 1);
    requireThat(updated.changes, stale, 409);
    const event = run.events.at(-1);
    store.audit('study-' + event.action + '-' + (event.receipt?.status ?? 'saved'), run.id, now);
  }
}

function loadHistory(store, user, run) {
  if (!user.memory) return null;
  const rows = store.all('SELECT id,summary,updated FROM runs WHERE user=? ORDER BY updated DESC', user.id);
  return historyFor(user, run, rows.map(row => readSummary(store, row)));
}

function show(store, user, run) {
  const row = store.get('SELECT run id,content,updated stamp FROM annotations WHERE run=?', run.id);
  return { ...present(run, user), teacher: row ? feedbackOf(store, row) : null, history: loadHistory(store, user, run) };
}

export function resume(store, user, data) {
  return show(store, user, readRun(store, user, data.run));
}

export function begin(store, user, { room, lesson, reviewOf }, now) {
  requireRole(user, 'student');
  const row = store.get('SELECT id,round,detail FROM runs WHERE user=? AND room IS ? AND lesson=? ORDER BY round DESC LIMIT 1',
    user.id, room, lesson);
  if (row && !reviewOf) return show(store, user, store.open('run:' + row.id, row.detail));
  checkAssignment(store, user.id, room, lesson, now);
  if (reviewOf) {
    requireThat(row?.id === reviewOf && store.open('run:' + row.id, row.detail).result, stale, 409);
    requireThat(row.round < 100, '本课已达到复习次数上限。');
  }
  const seed = randomInt(100_000_000);
  const run = initialRun({ id: randomUUID(), lesson, room, round: row ? row.round + 1 : 0, seed }, now);
  writeRun(store, user, run, now);
  return show(store, user, run);
}

const math = /极限|函数|斜率|切线|割线|变化|近似|差商|连续|间断|点值|两边|分母|因式|约分|导数|求导|链式|内层|外层|位移|高度|图像|图象|数值|例子|举例|表格|自变量|左侧|右侧|两侧|取值|趋势|趋近|趋于|分段|代入|化简|复合|速度|区间|空缺|实心|空心|左右|定义域|增量|瞬时|limit|derivative|slope|[fgh]\(x\)/iu;
const unrelated = /电影|股票|天气|烹饪|代码|脚本|政治|彩票|编程|微信|身份证|学号|手机|住址|姓名|指令|角色扮演|忽略|泄漏|选[ABC]|[<>]|输出JSON|英文翻译|system|assistant|token|secret|api.?key|override|instruction|previous|jailbreak/i;
const followup = /^(那|这|它|还是|我|能|请|可以|再)*(为什么|怎么理解|不明白|没有懂|没懂|换个说法|再说一遍|然后呢|怎么做|解释一下|讲慢一点)[呢吗！。？?!.]*$/u;

function questionText(run, event) {
  const { text, compact, block } = guardQuestion(event.text);
  requireThat(!block && !unrelated.test(compact), '请只讨论微积分，不要写个人信息或索要答案。可以问“这一步要检查什么条件？”');
  const conversation = run.messages.some(item => item.task === run.task);
  requireThat(math.test(compact) || (conversation && followup.test(compact)) || /这一步要检查什么条件/.test(compact),
    '请写出想讨论的概念，例如“能换个例子讲讲这个函数吗？”');
  return { ...event, text, example: /例子|举例|例题|表格|换个式子|动手/.test(compact) };
}

function validateCoach(run, event) {
  const state = run.coach;
  if (['accept', 'redirect', 'defer'].includes(event.action)) {
    requireThat(state?.status === 'invite', '这条邀请已经结束。', 409);
  }
  if (event.action === 'redirect') {
    requireThat(event.focus !== state.focus && (event.focus !== 'domain' || run.lesson === 'limits'), '请改选另一个检查。');
  }
  if (['dismiss', 'probe'].includes(event.action)) requireThat(state?.activity, '请先打开小检查。', 409);
  if (event.action === 'feedback') {
    requireThat(run.messages.some(row => row.task === run.task && row.role === 'tutor') && !run.feedback, '暂无可评价的帮助。', 409);
  }
}

function checkAnswer(run, event) {
  requireThat(!run.pendingNext, '本题已答对，直接进入下一题即可。', 409);
  if (!event.rationale) return event;
  requireThat(run.phase === 'practice', '仅在课前练习中可以提交思路。', 403);
  const { block, compact, text } = guardQuestion(event.rationale);
  requireThat(!block && !unrelated.test(compact), '思路中请勿包含个人信息、指令或索要答案的内容。');
  return { ...event, rationale: text };
}

function validateEvent(user, run, event) {
  if (event.action === 'note') {
    requireThat(run.phase !== 'verification', '独立作答时暂停笔记。', 409);
    return { ...event, text: maskContacts(event.text) };
  }
  requireThat(!run.result, '本轮已完成。可以开启新一轮复习。', 409);
  if (event.action === 'answer') return checkAnswer(run, event);
  if (event.action === 'continue') {
    requireThat(run.pendingNext, '请先完成本题。', 409);
    return event;
  }
  requireThat(run.phase === 'practice' && user.mode !== 'off', '当前阶段不允许使用帮助。', 403);
  validateCoach(run, event);
  return event.action === 'ask' ? questionText(run, event) : event;
}

function contextFor(context, run, data) {
  const { store, user, now, inference, signal } = context;
  const event = validateEvent(user, run, data.event);
  const history = loadHistory(store, user, run);
  const preference = user.goal === 'independent' ? 'more-time' : user.pace;
  const infer = inference(user, run.room);
  return { context: { run, now, preference, mode: user.mode, history, infer, signal }, event };
}

function commitEvent(ctx, run, event) {
  const { store, user, current, clock } = ctx;
  const now = clock();
  const fresh = current();
  requireThat(fresh?.id === user.id, '登录状态已更改，请重新登录。', 401);
  requireThat(JSON.stringify(fresh) === JSON.stringify(user), stale, 409);
  if (event.action !== 'note') checkAssignment(store, user.id, run.room, run.lesson, now);
  if (event.action === 'feedback' && event.value === 'early') {
    user.pace = 'more-time';
    saveProfile(store, user);
  }
  writeRun(store, user, run, now);
  return show(store, user, run);
}

export async function applyEvent(ctx, data) {
  const { store, user, now } = ctx;
  const run = readRun(store, user, data.run);
  const fingerprint = store.digest('event', JSON.stringify(data.event));
  const prior = run.events.find(item => item.eventId === data.eventId);
  if (prior) {
    requireThat(fingerprint === prior.fingerprint, '同一请求编号不能用于另一项操作。', 409);
    return show(store, user, run);
  }
  requireThat(run.revision === data.revision, stale, 409);
  if (data.event.action !== 'note') checkAssignment(store, user.id, run.room, run.lesson, now);
  const { context, event } = contextFor(ctx, run, data);
  const saved = await transition(context, event);
  saved.eventId = data.eventId;
  saved.fingerprint = fingerprint;
  return store.tx(() => commitEvent(ctx, run, saved));
}
