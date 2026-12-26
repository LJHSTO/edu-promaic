import { z } from 'zod';
import { buildReturnCheck, gradeReturnCheck, returnContrast, selectReturnFocus } from '../../core_engine/tutor/return-check.js';
import { day, id, requireRole } from './accounts.js';
import { checkAssignment, selectTask } from './classes.js';
import { requireThat } from './store.js';

const input = z.strictObject({ run: id, revision: z.number().int().nonnegative(), eventId: id });
const answer = z.number().int().min(0).max(2);
export const studentCheck = z.discriminatedUnion('action', [
  input.extend({ action: z.literal('start') }), input.extend({ action: z.literal('later') }),
  input.extend({ action: z.literal('answer'), choice: answer }), input.extend({ action: z.literal('why'), choice: answer })
]);
const audience = z.enum(['missed', 'assisted', 'all']);
export const checkAudience = selectTask.extend({ audience });
export const checkRelease = checkAudience.extend({ preview: z.string().regex(/^[a-f0-9]{64}$/) });

function openCheck(store, run, record) {
  return record ? store.open('check:' + run, record) : null;
}

async function lookup(store, run) {
  const row = await store.get('SELECT record FROM return_checks WHERE run=?', run);
  return openCheck(store, run, row?.record);
}

async function save(store, run, record, now, action) {
  const sealed = store.seal('check:' + run, record);
  await store.run('INSERT INTO return_checks VALUES (?,?,?) ON CONFLICT(run) DO UPDATE SET record=excluded.record,updated=excluded.updated',
    run, sealed, now);
  await store.audit('return-check-' + action, run, now);
}

function prepare(store, row) {
  const { focus } = selectReturnFocus(row);
  const seed = Number.parseInt(store.digest('return-task-v1', row.id).slice(0, 8), 16);
  return { revision: 0, stage: 'ready', task: buildReturnCheck(row.lesson, focus, seed), events: [] };
}

export function checkRunning(record) {
  return record?.stage === 'answer' || record?.stage === 'why';
}

function brief(row, record) {
  const { evidence, topic, due } = selectReturnFocus(row);
  const { stage = 'ready', assigned = null, revision = 0, completed = null, result = null, later } = record ?? {};
  return { evidence, topic, stage, assigned, revision, due: later ?? assigned ?? due, completed, result };
}

export function attachCheck(store, row, encrypted, contrasts) {
  if (!row.result) return row;
  const record = openCheck(store, row.id, encrypted);
  row.check = brief(row, record);
  if (contrasts && record?.result) contrasts.set(row.id, returnContrast(row.lesson, record));
  return row;
}

function completion(record) {
  const { task, selected, why } = record;
  const pair = (section, index) => ({ selected: section.options[index], expected: section.options[section.key] });
  return { text: task.text, answer: pair(task.answer, selected), reason: pair(task.why, why), explanation: task.explanation };
}

function view(row, record) {
  const status = brief(row, record);
  if (checkRunning(record)) {
    const task = record.task;
    return { stage: record.stage, revision: record.revision, text: task.text, options: task[record.stage].options,
      selected: record.stage === 'why' ? task.answer.options[record.selected] : undefined };
  }
  return record?.result ? { ...status, report: completion(record) } : status;
}

export async function checkView(store, row) {
  if (!row.result) return null;
  return view(row, await lookup(store, row.id));
}

async function activeVersion(store, row, user, check, now) {
  await checkAssignment(store, user.id, row.room, row.lesson, now);
  const latest = await store.get('SELECT id FROM runs WHERE room IS NOT DISTINCT FROM ? AND lesson=? AND "user"=? ORDER BY round DESC LIMIT 1',
    row.room, row.lesson, user.id);
  requireThat(latest.id === row.id || checkRunning(check) || check.assigned != null,
    '已有更新的复习记录，请从最近一轮开始。', 409);
}

function applyStep(record, data, now) {
  if (data.action === 'later') {
    requireThat(record.stage === 'ready', '已开始的回访可以从原进度继续。', 409);
    requireThat(!record.later || record.later <= now, '已经安排了下次提醒。', 409);
    record.later = now + day;
  } else if (data.action === 'start') {
    requireThat(record.stage === 'ready', '请接续已有的回访记录。', 409);
    record.stage = 'answer';
    record.later = null;
  } else {
    requireThat(record.stage === data.action, '回访已更新，请接续当前步骤。', 409);
    if (data.action === 'answer') {
      record.selected = data.choice;
      record.stage = 'why';
    } else {
      record.why = data.choice;
      record.result = gradeReturnCheck(record.task, record.selected, data.choice);
      record.stage = 'done';
      record.completed = now;
    }
  }
  record.events.push({ ...data, at: now });
  record.revision++;
}

// The teacher can publish the exact same unopened task while its result card
// is still on screen. No student action may be silently rebased.
function justAssigned(record, data) {
  return data.action === 'start' && data.revision === 0 && record.revision === 1
    && record.assigned != null && record.stage === 'ready' && record.events.length === 0;
}

export async function submitCheck(store, user, data, now) {
  requireRole(user, 'student');
  return store.tx(async () => {
    const entry = await store.get('SELECT summary FROM runs WHERE "user"=? AND id=?', user.id, data.run);
    requireThat(entry, '没有找到这轮学习。', 404);
    const row = store.open('summary:' + data.run, entry.summary);
    requireThat(row.result, '完成独立题后才能回访。', 409);
    if (row.room) await store.lock('lesson/' + row.room + '/' + row.lesson, true);
    const record = await lookup(store, data.run) ?? prepare(store, row);
    const prior = record.events.find(item => item.eventId === data.eventId);
    if (prior) {
      requireThat(prior.action === data.action && prior.choice === data.choice && prior.revision === data.revision,
        '请勿用同一请求编号提交不同操作。', 409);
      return view(row, record);
    }
    requireThat(data.revision === record.revision || justAssigned(record, data), '另一台设备已经更新了回访。', 409);
    await activeVersion(store, row, user, record, now);
    applyStep(record, data, now);
    await save(store, row.id, record, now, data.action);
    return view(row, record);
  }, ['account/' + user.id]);
}

export async function checkInProgress(store, id) {
  return checkRunning(await lookup(store, id));
}

function interested(check, audience) {
  if (!check || check.stage !== 'ready' || check.revision > 0) return false;
  if (audience === 'all') return true;
  if (audience === 'assisted') return check.evidence === 'assisted';
  return check.evidence === 'missed' || check.evidence === 'unsure';
}

// The teacher sees the exact recipients before confirming. Never expand the audience on submission.
async function selection(store, data, rows, now) {
  const { room, lesson, audience } = data;
  const task = await store.get('SELECT opened,closed,due FROM assignments WHERE room=? AND lesson=?', room, lesson);
  requireThat(task && task.closed === null && (!task.due || task.due > now), '请先开放当前任务。', 409);
  const targets = rows.filter(row => interested(row.latest?.check, audience));
  const ids = targets.map(row => row.latest.id).sort();
  const preview = store.digest('return-audience', JSON.stringify({ room, lesson, audience, task, ids }));
  return { targets, preview };
}

export async function prepareRelease(store, data, rows, now) {
  const { preview, targets } = await selection(store, data, rows, now);
  const sample = targets.length ? prepare(store, targets[0].latest).task : null;
  const example = sample && { text: sample.text, options: sample.answer.options, explanation: sample.explanation };
  return { preview, example, targets: targets.map(({ handle, latest }) => ({ handle, topic: latest.check.topic })) };
}

export async function releaseChecks(store, data, rows, now) {
  const { preview, targets } = await selection(store, data, rows, now);
  requireThat(preview === data.preview && targets.length > 0, '学生进度或名单有变化，请重新预览。', 409);
  for (const { latest } of targets) {
    const check = prepare(store, latest);
    check.assigned = now;
    check.revision++;
    await save(store, latest.id, check, now, 'assigned');
  }
  return { count: targets.length };
}
