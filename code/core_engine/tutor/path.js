import { catalog, lessonById } from './curriculum.js';

const active = (item, now) => !item.closed && (!item.due || item.due > now);

export function historyFor(user, current, runs) {
  if (!user.memory) return null;
  const course = lessonById(current.lesson);
  const same = runs.filter(row => row.id !== current.id && row.result && row.lesson === current.lesson);
  const related = runs.find(row => row.result && row.lesson === course.prerequisite);
  const mostRecent = same[0];
  return {
    goal: user.goal,
    lastMiss: mostRecent?.result.miss ?? null,
    priorCheck: checkLabel(mostRecent),
    priorMethod: mostRecent?.lastFocus ?? null, switched: mostRecent?.switched ?? false,
    prerequisite: related ? { lesson: lessonById(related.lesson).title, passed: related.result.firstPass } : null
  };
}

function checkLabel(row) {
  if (!row) return '未做';
  return row.result.firstPass ? '通过' : '需复习';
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
  if (run && !run.result) return 130;
  const urgent = due && due < now + 86_400_000;
  if (room && !run && urgent) return 120;
  if (run) return reviewScore(user, run.result, now);
  return room ? 90 : 30;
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
    return '上次还没做完，已保存你的作答和当前进度。';
  }
  if (!item.run.result.firstPass) return '上次独立题没答对。换一组数练习，原来的结果会保留。';
  if (user.goal === 'review') return '按照你的复习目标，这一课已经到了回顾时间。';
  return '已经过了建议的复习间隔，再用一道新题检查记忆。';
}

function choose(items, user, now) {
  const available = items.filter(item => score(item, user, now) >= 0);
  available.sort((a, b) => score(b, user, now) - score(a, user, now)
    || (a.due ?? Infinity) - (b.due ?? Infinity) || (b.run?.updated ?? 0) - (a.run?.updated ?? 0));
  const best = available[0];
  if (!best) return null;
  const prerequisite = lessonById(best.lesson).prerequisite;
  const bridge = items.find(item => item.lesson === prerequisite && item.active && item.run?.result?.firstPass === false);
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
  const review = items.filter(item => item.active && user.memory && item.run?.result?.reviewAt <= now);
  return { items, recommendation, completed: completed.size, review: review.length };
}
