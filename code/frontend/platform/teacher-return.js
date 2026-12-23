import { api, box, button, by, date, details, h, notify, p, selection, showDialog, tag, title } from './ui.js';
import { boardButton } from './discussion.js';
import { glyph } from './symbols.js';

const segments = { missed: '独立题未过或把握不足', assisted: '练习有过帮助或误选，独立题已过', all: '全部已完成学生' };
const judgements = { both: '两步都对', reason: '理由需核对', calculation: '结论需核对', retry: '两步需核对' };

function status(check) {
  if (!check) return null;
  if (check.result) return judgements[check.result.judgement];
  if (check.stage !== 'ready') return '回访中';
  if (check.assigned) return '已布置回访';
  return null;
}

export function checkLabel(check) {
  const name = status(check);
  return name && h('small', { class: 'return-status' }, name);
}

async function preview(app, data, audience) {
  const payload = { ...data, audience };
  const plan = await api('/teacher/return/preview', payload);
  const { targets, example } = plan;
  const close = () => by('modal').close();
  const confirm = async () => {
    try {
      const done = await api('/teacher/return/publish', { ...payload, preview: plan.preview });
      close();
      await app.home(app.selected);
      notify('已给 ' + done.count + ' 位学生安排回访。');
    } catch (error) {
      if (error.status === 409) await preview(app, data, audience);
      throw error;
    }
  };
  const names = targets.map(t => h('li', {}, h('strong', {}, t.handle), p('核对是否存在“' + t.topic + '”的情况。')));
  const sample = example && box('return-sample', title('其中一人的新题', 3), p(example.text),
    p(example.options.join('　 /　 '), 'equation'), details('教师查看解析', p(example.explanation)));
  showDialog('预览回访', p(segments[audience] + ' · ' + targets.length + ' 人'),
    targets.length ? [p('每人按最近一轮的作答得到一道变式。先选结论，再选理由。学生可以稍后完成。', 'muted'), sample,
      details('核对名单和复习重点', h('ul', { class: 'targets' }, names))] :
      p('当前没有符合条件的新记录。已安排、已开始或选择稍后再做的学生不会重复收到。'),
    box('row apart', button('取消', close, 'secondary'), targets.length ? button('确认布置给 ' + targets.length + ' 人', confirm) : null));
}

function summary({ rows, aggregate }) {
  const checks = rows.flatMap(row => row.latest?.check ?? []);
  const finished = checks.filter(check => check.result);
  const pending = checks.filter(check => check.revision && !check.result).length;
  const eligible = checks.filter(check => check.revision === 0);
  const scope = eligible.find(check => ['missed', 'unsure'].includes(check.evidence)) ? 'missed' : 'all';
  return { ...aggregate.returns, scope, pending, finished: finished.length, total: checks.length, eligible: eligible.length };
}

export function teacherReturns(app, data, overview, active) {
  const results = summary(overview);
  const { scope, pending, finished, reason, both, eligible, calculation, retry } = results;
  const breakdown = [['两步都对', both], ['结论对，理由不符', reason], ['理由对，结论不符', calculation], ['两步都需核对', retry]];
  const audience = selection('audience', segments, scope, { 'aria-label': '回访对象' });
  const action = active && eligible ? box('row', audience,
    button(['预览回访', glyph('arrow', 16)], () => preview(app, data, audience.value), 'secondary')) : null;
  return box('card teacher-return',
    box('section-heading', title('换一道题，理由也对吗？'), tag('独立回访')),
    overview.board ? box('board-proposal', box('grow', title('下节课的辨析题', 3), p(overview.basis)),
      boardButton(overview.board)) : p(results.total ? '请同学们换个条件，再独立解释一次。' : '学生完成独立检查后，就可以安排两步回访。'),
    results.total > 0 && h('small', {}, '已完成 ' + finished + ' 人　·　待提交 ' + pending + ' 人　·　可布置 ' + eligible + ' 人'),
    results.total > 0 && box('return-counts', breakdown.map(([text, n]) =>
      box('return-count', h('strong', {}, n), h('small', {}, text)))),
    action, h('small', {}, '按每名学生最近一轮统计，首答分开保留。已安排或自主开始的回访不会重复布置。'));
}

export function returnRecord(check) {
  if (!check?.report) return null;
  const { report, result } = check;
  const item = (name, row, correct) => box('return-mark', box('row', tag(name + (correct ? '正确' : '需核对'), correct ? 'green' : 'orange')),
    p('选择了「' + row.selected + '」'), !correct && p('参考「' + row.expected + '」', 'expected'));
  return box('follow-up-record', box('row apart', title('独立回访 · ' + judgements[result.judgement], 3), h('small', {}, date(check.completed))),
    p(report.text), box('return-marks', item('结论', report.answer, result.correct), item('理由', report.reason, result.justified)),
    details('查看这道题的解析', p(report.explanation)));
}
