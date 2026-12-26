import { z } from 'zod';
import { courseware } from './materials.js';
import { lessonById } from '../../core_engine/tutor/curriculum.js';
import { courseFor } from '../../core_engine/tutor/review.js';
import { planDiscussion } from '../../core_engine/tutor/discussion.js';
import { teacherSuggestion } from '../../core_engine/tutor/coach.js';
import { summaryOf, timeline } from '../../core_engine/tutor/session.js';
import { maskContacts } from '../../core_engine/learning_agent/guardrails.js';
import { ownedRoom } from './classes.js';
import { id, requireRole } from './accounts.js';
import { readSummary } from './study.js';
import { checkView, prepareRelease, releaseChecks } from './return-checks.js';
import { requireThat } from './store.js';

export const commentInput = z.strictObject({ run: id, text: z.string().trim().min(1).max(240) });

async function roster(store, room, lesson, contrasts) {
  const members = await store.all('SELECT a.id,a.profile FROM accounts a JOIN members m ON a.id=m."user" WHERE m.room=? ORDER BY m.joined', room);
  const runs = await store.all('SELECT r."user",r.id,r.summary,r.updated,c.record FROM runs r LEFT JOIN return_checks c ON c.run=r.id WHERE r.room=? AND r.lesson=? ORDER BY r.round ASC', room, lesson);
  const groups = new Map();
  for (const row of runs) {
    if (!groups.has(row.user)) groups.set(row.user, []);
    groups.get(row.user).push(readSummary(store, row, contrasts));
  }
  return members.map(({ id, profile }) => {
    const attempts = groups.get(id) ?? [];
    const { handle } = store.open('account:' + id, profile);
    return { handle, first: attempts[0] ?? null, latest: attempts.at(-1) ?? null, rounds: attempts };
  });
}

function counts(rows) {
  const started = rows.map(row => row.first).filter(Boolean);
  const completed = started.filter(row => row.result);
  const proactive = started.filter(row => row.proactive);
  const check = list => list.filter(row => row.result?.firstPass).length;
  const n = name => started.filter(row => row[name]).length;
  const patternCount = value => started.filter(row => row.patterns.includes(value)).length;
  return {
    enrolled: rows.length, started: started.length, attempted: n('attempted'), completed: completed.length, verified: check(completed),
    point: patternCount('point'), gap: patternCount('gap'), help: n('help'), outreach: proactive.length,
    invited: n('invited'), accepted: n('accepted'), redirected: n('redirected'), deferred: n('deferred'),
    switched: n('switched'), withdrawn: n('withdrew'), paused: n('paused'), questions: n('questions'),
    outreachCompleted: proactive.filter(item => item.result).length, outreachPassed: check(proactive),
    classroom: n('reflected'), changed: started.filter(item => item.parameterChanges || item.moved).length,
    quiet: n('reconsidered'), compared: n('challenged'), reviewed: rows.filter(row => row.latest?.round && row.latest.result).length
  };
}

export async function classOverview(store, teacher, { room, lesson }) {
  await ownedRoom(store, teacher, room);
  const contrasts = new Map();
  const rows = await roster(store, room, lesson, contrasts);
  const unit = lessonById(lesson);
  const { board, totals, basis } = planDiscussion(unit, rows, contrasts);
  return { rows, aggregate: { ...counts(rows), returns: totals }, board, basis, patterns: unit.patterns, prompt: unit.discussion };
}

export async function inviteToCheck(store, teacher, data, now) {
  return store.tx(async () => {
    const { rows } = await classOverview(store, teacher, data);
    if (data.preview) return releaseChecks(store, data, rows, now);
    return prepareRelease(store, data, rows, now);
  }, ['lesson/' + data.room + '/' + data.lesson]);
}

async function authorizedRecord(store, user, run) {
  requireRole(user, 'teacher');
  const row = await store.get('SELECT r.detail,a.id,a.profile FROM runs r JOIN rooms s ON s.id=r.room JOIN accounts a ON a.id=r."user" WHERE r.id=? AND s.owner=?',
    run, user.id);
  requireThat(row, '找不到本班的学习记录。', 404);
  return { run: store.open('run:' + run, row.detail), handle: store.open('account:' + row.id, row.profile).handle };
}

export async function reviewStudent(store, teacher, data, now) {
  const { run, handle } = await authorizedRecord(store, teacher, data.run);
  const unit = courseFor(run);
  const log = timeline(run).map(event => {
    const question = unit.questions[event.task];
    if (event.action === 'predict' || event.action === 'answer') {
      return { ...event, text: question.text, selected: question.options[event.choice] };
    }
    return event;
  });
  const note = await store.get('SELECT content FROM annotations WHERE run=?', run.id);
  const comment = note ? store.open('comment:' + run.id, note.content).text : '';
  await store.audit('teacher-view', run.id, now);
  const check = await checkView(store, summaryOf(run));
  const followUp = check?.stage === 'done' ? check : undefined;
  return { handle, log, comment, followUp, lesson: unit.id, instrument: unit.instrument, pages: courseware(unit.id),
    title: unit.title, patterns: unit.patterns, revision: run.edition?.revision ?? 0 };
}

export async function annotate(store, user, data, now) {
  const { run } = await authorizedRecord(store, user, data.run);
  const text = maskContacts(data.text);
  requireThat(!/https?:\/\/|[<>]/iu.test(text), '请用普通文字给出反馈。');
  const value = store.seal('comment:' + run.id, { text });
  await store.run('INSERT INTO annotations VALUES(?,?,?) ON CONFLICT(run) DO UPDATE SET content=excluded.content,updated=excluded.updated', run.id, value, now);
  await store.audit('teacher-feedback', run.id, now);
  return { text, updated: now };
}

export async function discussion(ctx, data) {
  const { user, store, inference } = ctx;
  const { aggregate, patterns } = await classOverview(store, user, data);
  const suggestion = await teacherSuggestion(lessonById(data.lesson), { ...aggregate, patterns }, inference(user, data.room));
  await store.audit('teacher-plan', data.room, ctx.now);
  return suggestion;
}

export async function gradebook(store, user, data, now) {
  requireThat(user.security.clearance >= 2, '本账号仅可在班级内查看记录，未开放批量导出。', 403);
  const { rows } = await classOverview(store, user, data);
  await store.audit('class-export', data.room, now);
  const heading = ['账号', '已打开', '首轮练习误选', '首轮主动介入', '首轮使用帮助', '首轮独立题', '复习轮数', '最近一次独立题', '回访结论', '回访理由', '首轮已作答'];
  const check = (row, key) => row?.check?.result ? (row.check.result[key] ? '正确' : '需核对') : '未完成';
  const yes = value => value ? '是' : '否';
  const outcome = item => item?.result ? (item.result.firstPass ? '通过' : '未通过') : '未提交';
  return { heading, rows: rows.map(({ handle, first, latest }) => [
    handle, yes(first), first?.wrong ?? '', first?.proactive ?? '',
    yes(first?.help), outcome(first), latest?.round ?? 0, outcome(latest), check(latest, 'correct'), check(latest, 'justified'), yes(first?.attempted)
  ]) };
}
