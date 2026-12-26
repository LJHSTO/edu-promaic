import { discussionProblem } from './return-check.js';

const approach = {
  reason: ['结论对，理由还需核对', '你支持哪一种解释？', '先选能解释现象的理由，再用题目中的数据验证。'],
  calculation: ['理由对，结论还需核对', '哪一个结果成立？', '两人一组，先说清用哪个条件，再核对两个结果。'],
  retry: ['结论和理由都需核对', '判断时应该看哪个条件？', '先指出决定结果的条件，再比较两种说法。'],
  both: ['两步都对', '换个条件，哪种解释仍然成立？', '先独立判断，再试着举出一个能推翻另一种说法的例子。']
};

// Among unresolved submissions, use the most frequent outcome. Stable tie break favors
// checking reasoning. An unfinished check never enters the distribution.
function leading(totals) {
  const open = ['reason', 'calculation', 'retry'].filter(name => totals[name] > 0);
  return open.sort((a, b) => totals[b] - totals[a])[0] ?? 'both';
}

// Pick one coherent contrast within the leading judgement. Never mix the
// reasoning in one question family with the numbers from a different one.
function chooseContrast(runs, contrasts) {
  const counts = new Map();
  for (const run of runs) {
    const choice = contrasts.get(run.id);
    if (!choice) continue;
    const rank = Number(choice.focus === 'gap') * 4 + (choice.shape ?? 0) * 2 + choice.alternate;
    if (!counts.has(rank)) counts.set(rank, { choice, rank, count: 0 });
    counts.get(rank).count++;
  }
  const [first, next] = [...counts.values()].sort((a, b) => b.count - a.count || a.rank - b.rank);
  return first && { ...first, tie: next?.count === first.count };
}

function rationale(chosen, mode, exercise) {
  if (!chosen) return '建议用新题再核对一次。';
  const prefix = chosen.count > 1 ? '其中 ' + chosen.count + ' 人选了同一类' + (mode === 'calculation' ? '结果' : '理由') + '。' : '';
  const topic = mode === 'calculation' ? '用新题核对对应的计算结果。'
    : '建议用新题检验“' + exercise.options[1 - exercise.key] + '”';
  return prefix + (chosen.tie ? '有并列选项，可结合回看决定。' : '') + topic;
}

export function planDiscussion(unit, rows, contrasts = new Map()) {
  const done = rows.map(row => row.latest).filter(run => run?.check?.result);
  const tally = key => done.filter(run => run.check.result.judgement === key).length;
  const totals = { both: tally('both'), reason: tally('reason'), calculation: tally('calculation'), retry: tally('retry') };
  if (!done.length) return { totals, board: null, basis: null };
  const mode = leading(totals);
  const subset = done.filter(run => run.check.result.judgement === mode);
  const chosen = mode === 'both' ? null : chooseContrast(subset, contrasts);
  const gap = subset.filter(run => run.check.result.focus === 'gap').length;
  const focus = chosen?.choice.focus ?? (gap * 2 > subset.length ? 'gap' : 'point');
  const [description, title, instruction] = approach[mode];
  const seed = done.length + totals.reason + 2 * totals.retry + 3 * totals.calculation;
  const exercise = discussionProblem(unit.id, focus, mode, seed, chosen?.choice);
  const basis = mode === 'both' ? '已完成回访的同学两步都答对了。用新情形练习举反例。'
    : '已交 ' + done.length + ' 人中，有 ' + totals[mode] + ' 人“' + description + '”。' + rationale(chosen, mode, exercise);
  // This is the only object handed to the projection layer. No roster, counts or learner text.
  const board = { lesson: unit.title, title, instruction, exercise, extension: unit.discussion };
  return { totals, board, basis };
}
