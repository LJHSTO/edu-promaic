import { discussionProblem } from './return-check.js';

const approach = {
  reason: ['结论对，理由还需核对', '你支持哪一种解释？', '先选能解释现象的理由，再用题目中的数据验证。'],
  calculation: ['理由对，结论还需核对', '哪一个结果成立？', '两人一组，分别核对代入的位置、运算和符号。'],
  retry: ['结论和理由都需核对', '判断时应该看哪个条件？', '先指出决定结果的条件，再比较两种说法。'],
  both: ['两步都对', '换个条件，哪种解释仍然成立？', '先独立判断，再试着举出一个能推翻另一种说法的例子。']
};

// Among unresolved submissions, use the most frequent outcome. Stable tie break favors
// checking reasoning. An unfinished check never enters the distribution.
function leading(totals) {
  const open = ['reason', 'calculation', 'retry'].filter(name => totals[name] > 0);
  return open.sort((a, b) => totals[b] - totals[a])[0] ?? 'both';
}

export function planDiscussion(unit, rows) {
  const done = rows.flatMap(row => row.latest?.check?.result ?? []);
  const tally = key => done.filter(result => result.judgement === key).length;
  const totals = { both: tally('both'), reason: tally('reason'), calculation: tally('calculation'), retry: tally('retry') };
  if (!done.length) return { totals, board: null, basis: null };
  const mode = leading(totals);
  const subset = done.filter(result => result.judgement === mode);
  const gap = subset.filter(result => result.focus === 'gap').length;
  const focus = gap * 2 > subset.length ? 'gap' : 'point';
  const [description, title, instruction] = approach[mode];
  const basis = mode === 'both' ? '已完成回访的同学两步都答对了。用新情形练习举反例。'
    : '已交 ' + done.length + ' 人中，有 ' + totals[mode] + ' 人“' + description + '”。建议讨论“' + unit.patterns[Number(focus === 'gap')] + '”。';
  const seed = done.length + totals.reason + 2 * totals.retry + 3 * totals.calculation;
  const exercise = discussionProblem(unit.id, focus, mode, seed);
  // This is the only object handed to the projection layer. No roster, counts or learner text.
  const board = { lesson: unit.title, title, instruction, exercise, extension: unit.discussion };
  return { totals, board, basis };
}
