import { catalog, lessonById } from './curriculum.js';

const active = (item, now) => !item.closed && (!item.due || item.due > now);

const checking = row => ['answer', 'why'].includes(row?.check?.stage);

function effectiveResult(row) {
  if (!row?.check?.result) return row?.result;
  const check = row.check;
  const both = check.result.judgement === 'both';
  return { firstPass: both, miss: both ? null : check.result.focus, reviewAt: check.completed + (both ? 172_800_000 : 0) };
}

export function historyFor(user, current, runs) {
  if (!user.memory) return null;
  const course = lessonById(current.lesson);
  const same = runs.filter(row => row.id !== current.id && row.result && row.lesson === current.lesson);
  const related = runs.find(row => row.result && row.lesson === course.prerequisite);
  const mostRecent = same[0];
  return {
    goal: user.goal,
    ...lastResult(mostRecent),
    priorCheck: checkLabel(mostRecent),
    priorMethod: mostRecent?.lastFocus ?? null, switched: mostRecent?.switched ?? false,
    prerequisite: related ? { lesson: lessonById(related.lesson).title, passed: effectiveResult(related).firstPass } : null
  };
}

function lastResult(row) {
  return { lastMiss: effectiveResult(row)?.miss ?? null, returnOutcome: row?.check?.result?.judgement ?? null };
}

function checkLabel(row) {
  if (!row) return '未做';
  return effectiveResult(row).firstPass ? '通过' : '需复习';
}

function buildItems(runs, rooms, now) {
  const personal = catalog.map(item => ({ lesson: item.id, room: null, active: true }));
  const assigned = rooms.flatMap(room => room.assignments.map(item =>
    ({ ...item, room: room.id, active: active(item, now) })));
  return [...assigned, ...personal].map(item => {
    const same = runs.filter(row => row.lesson === item.lesson && row.room === item.room);
    return { ...item, run: same[0] ?? null, first: same.find(row => row.round === 0) ?? null };
  });
}

function score(item, user, now) {
  const { run, room, due } = item;
  if (!item.active) return -1;
  if (checking(run)) return 130;
  if (run && !run.result && run.attempted !== false) return 130;
  if (run?.result) return reviewScore(user, upcomingResult(run), now);
  if (room) return assignmentScore(due, now);
  // A browsed self-study lesson stays available, below assignments and due reviews.
  return run ? 40 : 30;
}

function assignmentScore(due, now) {
  return Number(due) > now && due < now + 86_400_000 ? 120 : 90;
}

function upcomingResult(run) {
  const result = effectiveResult(run);
  if (run?.check?.stage !== 'ready' || run.check.due <= result.reviewAt) return result;
  return { ...result, reviewAt: run.check.due };
}

function reviewScore(user, result, now) {
  if (!user.memory || result.reviewAt > now) return -1;
  if (user.goal === 'review') return 115;
  return result.firstPass ? 60 : 95;
}

function why(item, user) {
  if (!item.run) {
    if (item.room) return '老师已经布置这节课。先做一个预测，再用两道练习检验思路。';
    return '从一个可以动手的例子开始，最后独立完成一道新题。';
  }
  if (!item.run.result) {
    if (item.run.phase === 'verification') return '两步准备已经做完。这道新题留给你独立判断。';
    if (item.run.attempted === false) return item.run.questions
      ? '上次提过问题，还没有提交作答。可以回到课件接着看。'
      : '已保留上次的位置。提交第一次作答后，这节课才计入进行中。';
    return '上次还没做完，已保存你的作答和当前进度。';
  }
  return reviewReason(item.run, user);
}

function reviewReason(run, user) {
  if (checking(run)) return '上次的回访还没完成。你可以从已保存的那一步继续。';
  if (run.check?.result) return run.check.result.judgement === 'both'
    ? '上次回访的结论和理由都核对过了。再换一组条件试试。' : '上次回访还有疑点。再练一道不同的题，检查自己的理由。';
  if (!run.result.firstPass) return '上次独立题没答对。换一组数练习，原来的结果会保留。';
  if (user.goal === 'review') return '按照你的复习目标，这一课已经到了回顾时间。';
  return '已经过了建议的复习间隔，再用一道新题检查记忆。';
}

function bridgeDue(run, now) {
  if (run?.check?.stage === 'ready' && run.check.revision && run.check.due > now) return false;
  return effectiveResult(run)?.firstPass === false;
}

function choose(items, user, now) {
  const available = items.filter(item => score(item, user, now) >= 0);
  available.sort((a, b) => score(b, user, now) - score(a, user, now)
    || (a.due ?? Infinity) - (b.due ?? Infinity) || (b.run?.updated ?? 0) - (a.run?.updated ?? 0));
  const best = available[0];
  if (!best) return null;
  const prerequisite = lessonById(best.lesson).prerequisite;
  const bridge = items.find(item => item.lesson === prerequisite && item.active && bridgeDue(item.run, now));
  if (user.memory && bridge && !best.run && score(best, user, now) < 120) {
    return { ...bridge, reason: '接下来要学「' + lessonById(best.lesson).title + '」。先修课的独立题还有疑点，可以先换题重练。' };
  }
  return { ...best, reason: why(best, user) };
}

export function studyPlan(runs, rooms, user, now) {
  const items = buildItems(runs, rooms, now);
  const completed = new Set(runs.filter(item => item.result).map(item => item.lesson));
  const candidates = items.filter(item => item.room || item.run || !completed.has(item.lesson));
  const recommendation = choose(candidates, user, now);
  const review = items.filter(item => item.active && user.memory && upcomingResult(item.run)?.reviewAt <= now && !checking(item.run));
  const reviews = returnPlan(items, runs, user, now);
  return { items, recommendation, completed: completed.size, review: review.length, reviews };
}

function returnPlan(items, runs, user, now) {
  const available = items.filter(item => item.active && item.run);
  const latest = new Set(available.map(item => item.run.id));
  const active = new Set(available.map(item => item.room + '/' + item.lesson));
  const eligible = runs.filter(row => {
    if (!row.check || !active.has(row.room + '/' + row.lesson)) return false;
    if (row.check.assigned || checking(row)) return true;
    return latest.has(row.id) && user.memory;
  });
  return eligible.map(row => {
    const { id, lesson, room, check, round } = row;
    const due = check.due <= now;
    const muted = user.mode === 'off' || user.mode === 'manual';
    const suggest = check.stage === 'ready' && due && (Boolean(check.assigned) || !muted);
    return { id, lesson, room, round, check, suggest, ongoing: checking(row) };
  }).sort((a, b) => Number(b.ongoing) - Number(a.ongoing) || Number(b.suggest) - Number(a.suggest)
    || Number(!!b.check.assigned) - Number(!!a.check.assigned) || a.check.due - b.check.due);
}
