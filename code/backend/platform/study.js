import { experimentEvents, validateExperiment } from './experiment-events.js';
import { experimentActions, experimentView } from '../../core_engine/tutor/experiment-state.js';
import { eventKey } from './schema.js';
import { enqueueIfDue } from './watch.js';
import { createTrace } from './runtime.js';
import { recordTutor } from './operations.js';
import { suggestMaterial } from '../../core_engine/tutor/route-material.js';
import { planExample } from '../../core_engine/tutor/guided-example.js';
import { lessonById } from '../../core_engine/tutor/curriculum.js';
import { randomUUID, randomInt } from 'node:crypto';
import { z } from 'zod';
import { distance } from '../../core_engine/tutor/experiments.js';
import { summaryOf, transition, initialRun, present } from '../../core_engine/tutor/session.js';
import { historyFor, studyPlan } from '../../core_engine/tutor/path.js';
import { reviewInput, maskContacts, lessonQuestionLimit } from '../../core_engine/learning_agent/guardrails.js';
import { attachCheck, checkInProgress, checkRunning, checkView } from './return-checks.js';
import { publication } from './editions.js';
import { courseContext, courseware } from './materials.js';
import { challenge, reflection, recheckWindow, studioPreset } from '../../core_engine/tutor/studio.js';
import { courseEvents, studioActions, validateStudioEvent } from './studio-events.js';
import { id, requireRole, saveProfile } from './accounts.js';
import { courseId, checkAssignment } from './classes.js';
import { requireThat } from './store.js';

export const start = z.strictObject({ room: id.nullable(), lesson: courseId, reviewOf: id.optional(), withExperiment: z.literal(true).optional() });
export const byRun = z.strictObject({ run: id });
const confidence = z.enum(['low', 'high', 'unsure']).default('unsure');
const action = value => z.strictObject({ action: z.literal(value) });
const events = z.discriminatedUnion('action', [
  ...courseEvents, ...experimentEvents,
  action('answer').extend({ choice: z.number().int().min(0).max(2), confidence, rationale: z.string().trim().max(120).optional() }),
  action('ask').extend({ text: z.string().max(lessonQuestionLimit).trim().min(1), replace: z.boolean().optional(), local: z.boolean().optional() }),
  action('erase').extend({ scope: z.enum(['last', 'all']) }),
  action('redirect').extend({ focus: z.enum(['point', 'gap', 'domain', 'contrast']) }),
  action('sample').extend({ step: distance }),
  action('probe').extend({ response: z.number().int().min(0).max(1) }),
  action('feedback').extend({ value: z.enum(['useful', 'early', 'different']) }),
  action('note').extend({ text: z.string().trim().max(480) }),
  ...['accept', 'next', 'defer', 'dismiss', 'continue', 'illustrate'].map(action)
]);
export const submit = byRun.extend({ eventId: id, revision: z.number().int().nonnegative(), event: events });
export const stale = '学习进度已在另一处更新，请刷新后继续。';

export function readSummary(store, row, contrasts) {
  const data = { ...store.open('summary:' + row.id, row.summary), updated: row.updated };
  // Older summaries did not distinguish opening a lesson from submitting the first prediction.
  data.attempted ??= data.phase === 'complete' || data.phase === 'verification'
    || (data.phase === 'practice' && (!data.round || data.wrong > 0 || data.pendingNext));
  return Object.hasOwn(row, 'record') ? attachCheck(store, data, row.record, contrasts) : data;
}

function feedbackOf(store, row) {
  return row.content ? { ...store.open('comment:' + row.id, row.content), updated: row.stamp } : null;
}

const withNotes = 'SELECT r.id,r.summary,r.updated,n.content,n.updated stamp,c.record FROM runs r LEFT JOIN annotations n ON n.run=r.id LEFT JOIN return_checks c ON c.run=r.id WHERE r."user"=? ORDER BY r.updated DESC,r.round DESC';

export async function studyDashboard(store, user, rooms, now) {
  const runs = (await store.all(withNotes, user.id)).map(row => ({ ...readSummary(store, row), teacher: feedbackOf(store, row) }));
  return { ...studyPlan(runs, rooms, user, now), runs };
}

async function readRun(store, user, run) {
  requireRole(user, 'student');
  const row = await store.get('SELECT detail FROM runs WHERE id=? AND "user"=?', run, user.id);
  requireThat(row, '找不到你的学习记录。', 404);
  return store.open('run:' + run, row.detail);
}

async function writeRun(store, user, run, now) {
  const detail = store.seal('run:' + run.id, run);
  const summary = store.seal('summary:' + run.id, summaryOf(run));
  if (run.revision === 0) {
    await store.run('INSERT INTO runs VALUES(?,?,?,?,?,?,?,?,?)',
      run.id, user.id, run.room, run.lesson, run.round, 0, now, summary, detail);
    await store.audit('study-start', run.id, now);
  } else {
    const updated = await store.run('UPDATE runs SET revision=?,updated=?,summary=?,detail=? WHERE id=? AND "user"=? AND revision=?',
      run.revision, now, summary, detail, run.id, user.id, run.revision - 1);
    requireThat(updated.changes, stale, 409);
    const event = run.events.at(-1);
    await store.audit('study-' + event.action + '-' + (event.receipt?.status ?? 'saved'), run.id, now);
  }
}

async function loadHistory(store, user, run) {
  if (!user.memory) return null;
  const rows = await store.all('SELECT r.id,r.summary,r.updated,c.record FROM runs r LEFT JOIN return_checks c ON c.run=r.id WHERE r."user"=? ORDER BY r.updated DESC,r.round DESC', user.id);
  return historyFor(user, run, rows.map(row => readSummary(store, row)));
}

function playerState({ scene, coursePage, stepsSeen, parameters, scenarios, exploration }) {
  return { scene: scene ?? 0, coursePage: coursePage ?? 'lecture', exploration: exploration ?? [],
    stepsSeen: stepsSeen ?? {}, parameters: parameters ?? {}, scenarios: scenarios ?? {} };
}

function studioView(run) {
  const unit = lessonById(run.lesson);
  const edition = run.edition ?? { revision: 0, compare: false };
  const classroom = run.phase === 'predict';
  return {
    edition, ...playerState(run),
    slides: classroom ? courseware(run.lesson) : [],
    contrast: classroom && edition.compare && !run.contrastPassed ? reflection(unit, null, 'assigned') : null,
    challenge: run.result ? challenge(unit, run.seed) : null,
    challengeResult: run.challengeResult
  };
}

async function show(store, user, run, now) {
  const row = await store.get('SELECT run id,content,updated stamp FROM annotations WHERE run=?', run.id);
  const projected = present(run, user);
  projected.experiment = experimentView(run, user);
  projected.recheck = recheckWindow(run, now, user);
  const followUp = await checkView(store, projected.summary);
  if (checkRunning(followUp)) {
    const { title, summary } = projected;
    return { title, summary, followUp, edition: { revision: summary.lessonRevision } };
  }
  const recommendation = suggestMaterial(run, followUp, courseware(run.lesson), user);
  return { ...projected, ...studioView(run), followUp, recommendation, teacher: row ? feedbackOf(store, row) : null, history: await loadHistory(store, user, run) };
}

export async function resume(store, user, data, now) {
  return show(store, user, await readRun(store, user, data.run), now);
}

export function begin(store, user, data, now) {
  requireRole(user, 'student');
  if (data.withExperiment) {
    requireThat(!data.room && data.reviewOf && ['chain', 'derivative'].includes(data.lesson), '只可在自主复习前重做本课实验。');
  }
  return store.tx(() => beginCourse(store, user, data, now), ['account/' + user.id]);
}

async function beginCourse(store, user, { room, lesson, reviewOf, withExperiment }, now) {
  if (room) await store.lock('lesson/' + room + '/' + lesson, true);
  const row = await store.get('SELECT id,round,detail FROM runs WHERE "user"=? AND room IS NOT DISTINCT FROM ? AND lesson=? ORDER BY round DESC LIMIT 1',
    user.id, room, lesson);
  if (row && !reviewOf) return show(store, user, store.open('run:' + row.id, row.detail), now);
  await checkAssignment(store, user.id, room, lesson, now);
  if (reviewOf) {
    requireThat(row?.id === reviewOf && store.open('run:' + row.id, row.detail).result, stale, 409);
    requireThat(!await checkInProgress(store, reviewOf), '请先完成正在进行的独立回访。', 409);
    requireThat(row.round < 100, '本课已达到复习次数上限。');
  }
  const seed = randomInt(100_000_000);
  const run = initialRun({ id: randomUUID(), lesson, room, round: row ? row.round + 1 : 0, seed }, now);
  run.edition = await publication(store, room, lesson);
  run.scene = run.edition.firstPage;
  if (withExperiment) Object.assign(run, { scene: 1, phase: 'predict', task: 0 });
  run.coursePage = 'lecture';
  await writeRun(store, user, run, now);
  return show(store, user, run, now);
}

function questionText(run, event) {
  const conversation = run.messages.some(item => item.task === run.task);
  const { text, compact, block, message } = reviewInput(event.text, run.lesson, conversation);
  requireThat(!block, message);
  if (event.replace) requireLastPair(run);
  return { ...event, text, example: /例子|举例|例题|表格|换个式子|动手/.test(compact) };
}

function requireLastPair(run) {
  const pair = run.messages.slice(-2);
  requireThat(pair.length === 2 && pair.every(msg => msg.task === run.task)
    && pair[0].role === 'student' && pair[1].role === 'tutor', '上一条对话已经改变。请刷新后再试。', 409);
}

function eraseCheck(run, event) {
  requireThat(run.phase !== 'verification', '请在独立作答后管理对话。', 409);
  if (event.scope === 'last') requireLastPair(run);
  return event;
}

function validateCoach(run, event) {
  const state = run.coach;
  if (['accept', 'redirect', 'defer'].includes(event.action)) {
    requireThat(['invite', 'reflect'].includes(state?.status), '这条邀请已经结束。', 409);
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
  if (run.phase === 'predict' && run.edition?.compare) requireThat(run.contrastPassed, '请先完成教师发布的条件对比。', 409);
  requireThat(!run.pendingNext, '本题已答对，直接进入下一题即可。', 409);
  if (!event.rationale) return event;
  requireThat(run.phase === 'practice', '仅在课前练习中可以提交思路。', 403);
  const { block, text, message } = reviewInput(event.rationale, run.lesson, false, true);
  requireThat(!block, message);
  return { ...event, rationale: text };
}

function validateEvent(user, run, event) {
  if (event.action === 'erase') return eraseCheck(run, event);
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
  requireThat(['practice', 'predict'].includes(run.phase) && user.mode !== 'off', '当前阶段不允许使用帮助。', 403);
  if (event.action === 'illustrate') requireThat(planExample(run, lessonById(run.lesson)), '先打开可演示的小检查。', 409);
  validateCoach(run, event);
  return event.action === 'ask' ? questionText(run, event) : event;
}

async function contextFor(context, run, data) {
  const { store, user, now, inference, signal } = context;
  const event = experimentActions.has(data.event.action) ? validateExperiment(user, run, data.event) : studioActions.has(data.event.action)
    ? validateStudioEvent(user, run, data.event, now)
    : validateEvent(user, run, data.event);
  const history = await loadHistory(store, user, run);
  const preference = user.goal === 'independent' ? 'more-time' : user.pace;
  const trace = createTrace(context);
  const infer = event.local ? null : inference(user, run.room, trace);
  const material = run.phase === 'predict' ? courseContext(run) : null;
  return { context: { run, now, trace, preference, allowInference: user.allowInference, profile: studioPreset(user), material, mode: user.mode, history, infer, signal }, event };
}

async function recordOnce(store, run, event) {
  const key = eventKey(store, run.id, event.eventId);
  const sql = 'INSERT INTO study_receipts(run,event_key,fingerprint,revision) VALUES (?,?,?,?) ON CONFLICT DO NOTHING';
  const result = await store.run(sql, run.id, key, event.fingerprint, run.revision);
  if (result.changes) return true;
  const prior = await store.get('SELECT fingerprint FROM study_receipts WHERE run=? AND event_key=?', run.id, key);
  requireThat(prior != null, stale, 409);
  requireThat(prior.fingerprint === event.fingerprint, '同一请求编号不能用于另一项操作。', 409);
  return false;
}

async function commitEvent(ctx, run, event, trace) {
  const { store, user, current, clock } = ctx;
  requireThat(!ctx.signal?.aborted, '已停止，未保存这次回复。', 409);
  const now = clock();
  if (run.room) await store.lock('lesson/' + run.room + '/' + run.lesson, true);
  const fresh = await current();
  requireThat(fresh?.id === user.id, '登录状态已更改，请重新登录。', 401);
  requireThat(JSON.stringify(fresh) === JSON.stringify(user), stale, 409);
  if (!['note', 'erase', 'challenge'].includes(event.action)) await checkAssignment(store, user.id, run.room, run.lesson, now);
  if (!await recordOnce(store, run, event)) return resume(store, user, { run: run.id }, now);
  if (event.action === 'feedback' && event.value === 'early') {
    user.pace = 'more-time';
    await saveProfile(store, user);
  }
  await writeRun(store, user, run, now);
  await recordTutor(store, run, event, trace, now);
  await enqueueIfDue(store, user, run, event, now);
  return show(store, user, run, now);
}

export async function applyEvent(ctx, data) {
  const { store, user, now } = ctx;
  const run = await readRun(store, user, data.run);
  if (run.result && data.event.action !== 'erase') requireThat(!await checkInProgress(store, run.id), '独立回访中暂停讲解、笔记和其他练习。', 409);
  const fingerprint = store.digest('event', JSON.stringify(data.event));
  const prior = run.events.find(item => item.eventId === data.eventId);
  if (prior) {
    requireThat(fingerprint === prior.fingerprint, '同一请求编号不能用于另一项操作。', 409);
    return show(store, user, run, now);
  }
  requireThat(run.revision === data.revision, stale, 409);
  if (!['note', 'erase', 'challenge'].includes(data.event.action)) await checkAssignment(store, user.id, run.room, run.lesson, now);
  const { context, event } = await contextFor(ctx, run, data);
  const saved = await transition(context, event);
  saved.eventId = data.eventId;
  saved.fingerprint = fingerprint;
  return store.tx(() => commitEvent(ctx, run, saved, context.trace), ['account/' + user.id]);
}
export async function removePersonalLesson(store, user, { lesson, latest }, now) {
  requireRole(user, 'student');
  return store.tx(async () => {
    const row = await store.get('SELECT id FROM runs WHERE "user"=? AND room IS NULL AND lesson=? ORDER BY round DESC LIMIT 1',
      user.id, lesson);
    requireThat(row?.id === latest, stale, 409);
    const result = await store.run('DELETE FROM runs WHERE "user"=? AND room IS NULL AND lesson=?', user.id, lesson);
    await store.audit('personal-history-deleted', user.id, now);
    return { removed: result.changes };
  }, ['account/' + user.id]);
}
export async function notebook(store, user) {
  requireRole(user, 'student');
  const rows = await store.all('SELECT r.id,r.lesson,r.room,r.detail,r.updated,c.record FROM runs r LEFT JOIN return_checks c ON c.run=r.id WHERE r."user"=? ORDER BY r.updated DESC', user.id);
  return { notes: rows.flatMap(({ detail, record, ...row }) => {
    const run = store.open('run:' + row.id, detail);
    if (!run.note || run.phase === 'verification' || checkRunning(record && store.open('check:' + run.id, record))) return [];
    const updated = run.events.findLast(event => event.action === 'note')?.at ?? row.updated;
    return [{ ...row, text: run.note, updated }];
  }).sort((a, b) => b.updated - a.updated) };
}
