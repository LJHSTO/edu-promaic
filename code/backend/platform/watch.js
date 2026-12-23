import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { day, id } from './accounts.js';
import { selectTask, ownedRoom } from './classes.js';
import { consume, requireThat } from './store.js';

export const changeWatch = z.discriminatedUnion('action', [
  selectTask.extend({ action: z.literal('arm'), online: z.boolean(), threshold: z.number().int().min(1).max(30) }),
  selectTask.extend({ action: z.literal('stop'), watch: id })
]);

export async function watchInfo(store, { room, lesson }) {
  const row = await store.get('SELECT w.id,w.online,w.threshold,w.expires,o.created,o.lease FROM lesson_watches w LEFT JOIN plan_outbox o ON w.id=o.watch WHERE w.room=? AND w.lesson=?', room, lesson);
  if (!row) return null;
  const { id, online, threshold, expires } = row;
  const status = row.lease ? 'preparing' : row.created != null ? 'queued' : 'armed';
  const counts = await store.get('SELECT count(*) n FROM watch_evidence WHERE watch=? GROUP BY topic ORDER BY n DESC LIMIT 1', id);
  return { id, online: Boolean(online), threshold, expires, status, count: counts?.n ?? 0 };
}

async function activeTask(store, room, lesson, now) {
  const task = await store.get('SELECT closed,due FROM assignments WHERE room=? AND lesson=?', room, lesson);
  return task && task.closed == null && (task.due == null || task.due > now);
}

export async function expireWatches(store, now) {
  await store.run('DELETE FROM lesson_watches WHERE expires<=? OR EXISTS (SELECT 1 FROM assignments a WHERE a.room=lesson_watches.room AND a.lesson=lesson_watches.lesson AND (a.closed IS NOT NULL OR a.due<=?))', now, now);
}

export async function setWatch(ctx, data, pending) {
  const { store, user, now } = ctx;
  const { room, lesson, threshold, online } = data;
  await ownedRoom(store, user, room);
  return store.tx(async () => {
    if (data.action === 'stop') {
      const changed = await store.run('DELETE FROM lesson_watches WHERE room=? AND lesson=? AND id=?', room, lesson, data.watch);
      requireThat(changed.changes, '观察状态已更新，请刷新查看。', 409);
      await store.audit('watch-stopped', data.watch, now);
      return { watch: null };
    }
    await expireWatches(store, now);
    requireThat(await activeTask(store, room, lesson, now), '请先发布或重新开放这节课。', 409);
    requireThat(!await pending(), '请先处理现有的备课建议。', 409);
    requireThat(!online || (ctx.connected && user.allowInference), '请先在账号设置中开启在线备课。', 403);
    requireThat(!await watchInfo(store, data), '本课正在观察，请先停止原来的观察。', 409);
    await consume(store, 'watch/' + user.id, 30, day, now);
    const watch = randomUUID();
    await store.run('INSERT INTO lesson_watches VALUES (?,?,?,?,?,?)', watch, room, lesson, threshold, Number(online), now + 7 * day);
    await store.audit('watch-armed', watch, now);
    return { watch: await watchInfo(store, data) };
  }, ['account/' + user.id, 'lesson/' + room + '/' + lesson]);
}

function firstRoundMistake(run, event) {
  return run.room && run.round === 0 && event.phase === 'practice' && event.action === 'answer'
    && !event.correct && ['point', 'gap'].includes(event.pattern);
}

// Inside the learner transaction. Only a per-rule pseudonym is used to count
// distinct learners, and the whole set disappears when the rule is consumed.
export async function enqueueIfDue(store, user, run, event, now) {
  if (!firstRoundMistake(run, event)) return;
  const suffix = store.kind === 'postgres' ? ' FOR UPDATE' : '';
  const watch = await store.get('SELECT id,threshold FROM lesson_watches WHERE room=? AND lesson=? AND expires>?' + suffix, run.room, run.lesson, now);
  if (!watch || await store.get('SELECT 1 FROM plan_outbox WHERE watch=?', watch.id)) return;
  const topic = store.digest('topic/' + watch.id, event.pattern);
  const member = store.digest('learner/' + topic, user.id);
  const added = await store.run('INSERT INTO watch_evidence VALUES (?,?,?) ON CONFLICT DO NOTHING', watch.id, topic, member);
  if (!added.changes) return;
  const { n } = await store.get('SELECT count(*) n FROM watch_evidence WHERE watch=? AND topic=?', watch.id, topic);
  if (n < watch.threshold) return;
  const payload = store.seal('outbox:' + watch.id, { focus: event.pattern, count: n, at: now });
  await store.run('INSERT INTO plan_outbox VALUES (?,?,?,?,0,NULL)', watch.id, now, payload, now);
  await store.audit('watch-triggered', watch.id, now);
}

const due = 'SELECT watch FROM plan_outbox WHERE available<=? ORDER BY available,created LIMIT 1';

async function claim(store, now) {
  const pending = await store.get(due + (store.kind === 'postgres' ? ' FOR UPDATE SKIP LOCKED' : ''), now);
  if (!pending) return;
  const lease = randomUUID();
  const sql = 'UPDATE plan_outbox SET lease=?,available=?,attempts=attempts+1 WHERE watch=? AND available<=?';
  const result = await store.run(sql, lease, now + 45_000, pending.watch, now);
  if (!result.changes) return;
  const task = await store.get('SELECT o.watch,o.payload,o.attempts,w.room,w.lesson,w.online,r.owner FROM plan_outbox o JOIN lesson_watches w ON o.watch=w.id JOIN rooms r ON r.id=w.room WHERE o.lease=?', lease);
  const trigger = store.open('outbox:' + task.watch, task.payload);
  return { ...task, trigger, lease };
}

async function permission(store, task, now) {
  const row = await store.get('SELECT a.profile FROM lesson_watches w JOIN plan_outbox o ON o.watch=w.id JOIN rooms r ON r.id=w.room JOIN accounts a ON a.id=r.owner WHERE w.id=? AND o.lease=? AND w.expires>? AND r.owner=?',
    task.watch, task.lease, now, task.owner);
  if (!row || !await activeTask(store, task.room, task.lesson, now)) return null;
  const profile = store.open('account:' + task.owner, row.profile);
  if (task.online && !profile.allowInference) return null;
  return { id: task.owner, role: 'teacher', allowInference: Boolean(task.online) };
}

async function retryOrClear(store, task, now) {
  const active = await permission(store, task, now);
  if (!active || task.attempts >= 3) {
    await store.run('DELETE FROM lesson_watches WHERE id=? AND EXISTS (SELECT 1 FROM plan_outbox WHERE lease=?)', task.watch, task.lease);
    await store.audit('watch-ended', task.watch, now);
    return;
  }
  await store.run('UPDATE plan_outbox SET available=?,lease=NULL WHERE watch=? AND lease=?', now + task.attempts * 8000, task.watch, task.lease);
  await store.audit('watch-retry', task.watch, now);
}

export async function drainOne(runtime, generate, signal) {
  const { store, clock } = runtime;
  const task = await store.tx(() => claim(store, clock()));
  if (!task) return false;
  const current = () => permission(store, task, clock());
  const user = await current();
  try {
    requireThat(user, '这次观察已结束。', 409);
    const context = { ...runtime, current, user, now: clock(), signal, lease: task.lease, trigger: task.trigger };
    await generate(context, { room: task.room, lesson: task.lesson, goal: 'diagnose', job: task.watch });
  } catch {
    if (!signal?.aborted) await store.tx(() => retryOrClear(store, task, clock()));
  }
  return true;
}
