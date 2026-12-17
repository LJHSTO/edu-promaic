import { lesson } from './classroom-content.js';
import { lookupKnowledge } from '../core_engine/learning_agent/knowledge.js';

const pageSize = 20;
export const verificationFilters = new Set(['all', 'first_pass', 'retry_pass', 'attempted_not_passed', 'not_submitted']);

function verificationStatus({ firstPass, completed, verificationAttempts }) {
  if (firstPass) return 'first_pass';
  if (completed) return 'retry_pass';
  return verificationAttempts > 0 ? 'attempted_not_passed' : 'not_submitted';
}

function filterSessions(sessions, status) {
  if (!verificationFilters.has(status)) throw new TypeError('验证结果筛选条件无效。');
  return status === 'all' ? sessions : sessions.filter(item => verificationStatus(item.result) === status);
}

function hasPointValueError({ events }, phase) {
  return events.some(event => event.phase === phase && event.misconception === 'limit_equals_function_value');
}

function summarize(sessions) {
  const count = predicate => sessions.filter(predicate).length;
  const verificationStarted = count(session => session.result.verificationAttempts > 0);
  const firstPass = count(session => session.result.firstPass);
  const completed = count(session => session.result.completed);
  return {
    sessions: sessions.length,
    practiceCompleted: count(session => session.phase !== 'practice'),
    verificationStarted,
    firstPass,
    completed,
    retryPass: completed - firstPass,
    notSubmitted: sessions.length - verificationStarted,
    usedHint: count(session => session.result.usedHint),
    pointValuePractice: count(session => hasPointValueError(session, 'practice')),
    pointValueVerification: count(session => hasPointValueError(session, 'verification'))
  };
}

// Compare only records that actually reached the second question.
function compareChoices(sessions) {
  const paired = sessions.filter(item => item.result.verificationAttempts > 0 && hasPointValueError(item, 'practice'));
  return {
    practicePointWithVerification: paired.length,
    repeatedPoint: paired.filter(item => hasPointValueError(item, 'verification')).length
  };
}

function interventionCounts(sessions) {
  const totals = { started: 0, invited: 0, accepted: 0, deferred: 0, switched: 0, withdrawn: 0, submitted: 0, verified: 0 };
  for (const { events, result } of sessions) {
    const invited = events.some(event => event.agent?.outcome === 'invited');
    const accepted = events.some(event => event.acceptedInvitation);
    const direct = events.some(event => event.action === 'answer' && event.hintLevel);
    if (!(invited || direct)) continue;
    totals.started++;
    totals.invited += Number(invited);
    totals.accepted += Number(accepted);
    totals.deferred += Number(events.some(event => event.action === 'defer'));
    totals.switched += Number(events.some(event => event.agent?.outcome === 'switch'));
    totals.withdrawn += Number(events.some(event => event.agent?.outcome === 'withdraw'));
    if ((accepted || direct) && result.verificationAttempts > 0) {
      totals.submitted++;
      totals.verified += Number(result.firstPass);
    }
  }
  return totals;
}

function replayEvent(event) {
  const view = { ...event };
  const sourceId = event.agent?.sourceIds?.[0];
  if (sourceId) {
    const source = lookupKnowledge({ id: sourceId, courseVersion: lesson.id });
    if (source) view.reference = { ...source.citation, text: source.text };
  }
  return view;
}

function teacherSession({ id, revision, phase, result, events }) {
  return { id, revision, phase, result, timeline: events.map(replayEvent) };
}

export function teacherView(classroom, { status = 'all', page = 1 } = {}) {
  const sessions = filterSessions(classroom.sessions, status);
  const pages = Math.max(1, Math.ceil(sessions.length / pageSize));
  const current = Math.min(page, pages);
  const end = sessions.length - (current - 1) * pageSize;
  return structuredClone({
    published: classroom.published, lesson, summary: summarize(sessions), comparison: compareChoices(sessions),
    outreach: interventionCounts(sessions),
    range: { status, page: current, pages, pageSize, total: classroom.sessions.length },
    sessions: sessions.slice(Math.max(0, end - pageSize), end).map(teacherSession)
  });
}

export function resultsCsv(sessions, status = 'all') {
  const header = 'session_id,practice_attempts,hint_used,verification_attempts,verification_status';
  const rows = filterSessions(sessions, status).map(({ id, result }) => [
    /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(id) ? id : '',
    Number.isSafeInteger(result.practiceAttempts) ? result.practiceAttempts : 0,
    result.usedHint === true,
    Number.isSafeInteger(result.verificationAttempts) ? result.verificationAttempts : 0,
    verificationStatus(result)
  ].join(','));
  return `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
}
