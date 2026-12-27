import { experimentEdges } from '../../core_engine/tutor/experiment-agent.js';
import { lessonEdges } from '../../core_engine/tutor/lesson-agent.js';
import { tutorEdges } from '../../core_engine/tutor/coach.js';
import { lessonById } from '../../core_engine/tutor/curriculum.js';
import { ownedRoom } from './classes.js';
import { day } from './accounts.js';

const graphs = { tutor: tutorEdges(), planning: lessonEdges(), experiment: experimentEdges() };
const limit = 100;
const period = 30 * day;

function origin(action, phase) {
  if (phase === 'verification') return 'protected';
  if (['probe', 'dismiss', 'defer', 'snooze', 'labPredict', 'labDismiss', 'labMute'].includes(action)) return 'feedback';
  if (['ask', 'sample', 'next', 'illustrate', 'labHelp', 'labRule', 'labChoose'].includes(action)) return 'requested';
  if (['redirect', 'accept', 'labOpen'].includes(action)) return 'accepted';
  return 'observe';
}

const responses = new Set(['probe', 'accept', 'redirect', 'sample', 'illustrate', 'defer', 'dismiss', 'snooze']);
const dispositions = { defer: 'defer', dismiss: 'dismiss', snooze: 'snooze' };

function correlation(store, run, event) {
  const events = run.events;
  if ((['labOpen', 'labChoose', 'labPredict', 'labDismiss', 'labMute'].includes(event.action) || event.receipt?.reason?.startsWith('TRIAL_'))) {
    const parent = events.findLast(row => ['labConsider', 'labHelp'].includes(row.action));
    return store.digest('episode', run.id + '/' + (parent ?? event).eventId).slice(0, 24);
  }
  let root = event;
  if (responses.has(event.action)) {
    const last = events.findLast(item => item.task === event.task &&
      ['invite', 'reflect', 'deliver'].includes(item.receipt?.status) && !responses.has(item.action));
    if (last) root = last;
  }
  return store.digest('episode', run.id + '/' + root.eventId).slice(0, 24);
}

function outcome(metrics, receipt, action) {
  const status = receipt.status ?? metrics.status ?? dispositions[action];
  const reason = receipt.reason ?? metrics.reason;
  return { status, reason };
}

export async function recordTutor(store, run, event, trace, now) {
  if (!run.room) return;
  const metrics = trace.snapshot();
  if (!event.receipt && !metrics.status && !dispositions[event.action]) return;
  const { action, phase, receipt = {} } = event;
  const value = {
    ...metrics, ...outcome(metrics, receipt, action),
    episode: correlation(store, run, event), order: run.revision, focus: receipt.focus,
    action, phase, origin: origin(action, phase), source: receipt.source, tool: receipt.tool,
    steps: receipt.steps ?? [], revision: run.edition?.revision ?? 0
  };
  const id = metrics.requestId;
  const sealed = store.seal('agent-trace:' + id, value);
  await store.run('INSERT INTO agent_traces(id,run,room,lesson,created,payload) VALUES (?,?,?,?,?,?)', id, run.id, run.room, run.lesson, now, sealed);
}

function planTrace(store, item) {
  const { trace, plan, status, fallback, baseRevision, trigger } = store.open('plan:' + item.id, item.payload);
  return { ...trace, origin: 'teacher', trigger, status, action: 'prepare', source: plan.source.id, focus: plan.focus,
    comparison: plan.compare, firstPage: plan.firstPage, inspection: plan.activity?.view,
    candidates: plan.candidates.map(row => row.id), revision: baseRevision, fallback: fallback === 'local' ? null : fallback };
}

function route(row) {
  if (row.origin === 'protected') return 'protected';
  if (row.fallback || row.calls.some(call => call.result !== 'ok')) return 'fallback';
  return row.calls.length ? 'online' : 'local';
}

function summarize(rows) {
  const calls = rows.flatMap(row => row.calls).filter(item => item.attempted);
  const reported = calls.filter(call => call.usage);
  const sorted = rows.map(row => row.ms).sort((a, b) => a - b);
  return {
    total: rows.length, calls: calls.length, metered: reported.length,
    tokens: reported.reduce((n, call) => n + call.usage.input + call.usage.output, 0),
    interventions: rows.filter(row => row.origin === 'observe' && ['invite', 'deliver', 'reflect'].includes(row.status)).length,
    fallback: rows.filter(row => row.route === 'fallback').length,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1] ?? null
  };
}

export async function operations(store, teacher, { room, lesson }, now) {
  await ownedRoom(store, teacher, room);
  const args = [room, lesson, now - period, limit];
  const sql = ' WHERE room=? AND lesson=? AND created>? ORDER BY created DESC,rowid DESC LIMIT ?';
  const tutor = (await store.all('SELECT id,payload FROM agent_traces' + sql, ...args))
    .map(item => store.open('agent-trace:' + item.id, item.payload));
  const plans = (await store.all('SELECT id,payload FROM lesson_plans' + sql, ...args)).map(item => planTrace(store, item));
  const rows = [...tutor, ...plans].sort((a, b) => b.at - a.at).slice(0, limit)
    .map(row => ({ ...row, route: route(row) }));
  return { rows, graphs, patterns: lessonById(lesson).patterns, summary: summarize(rows), limit, days: period / day };
}
