// The projection reads the same study responses and uses the same actions as
// the student view. Only the previous table is kept, in memory on this page.
import { box, button, by, h, p, showDialog, title } from './ui.js';
import { predictions, ruleName } from './experiment-space.js';
import { experimentCard } from './lab-cards.js';
import { studentHelp } from './lab-panel.js';
import { labEvent } from './lab-stream.js';
import { preferenceLabel } from './preferences.js';
import traces from './lab-traces.js';

const number = n => Number(n.toFixed(2)).toString();
const count = n => n.toLocaleString('zh-CN');
const comparison = lab => lab.rows.map(row => {
  const [k, x] = row.input;
  const [outer] = predictions('chain', lab.goal, row.input, ['outer']);
  return [k, x, row.value, outer];
});

function currentTable(lab) {
  const lines = comparison(lab);
  if (!lines.length) return p('在左边改动 k 或 x，按回车记一行。也可以拖动课件里的滑块。', 'project-empty');
  const cells = lines.map(([k, x, actual, outer]) => h('tr', {},
    [k, x, actual, outer].map(n => h('td', {}, number(n))),
    h('td', { class: actual === outer ? 'match' : 'split' }, actual === outer ? '相同' : '不同')));
  return h('table', { class: 'project-grid', 'aria-label': '本组实测与只求外层的计算结果' },
    h('thead', {}, h('tr', {}, ['k', 'x', '复合导数', '只求外层', '比较'].map(s => h('th', { scope: 'col' }, s)))),
    h('tbody', {}, cells));
}

function lastLine(lab) {
  const recent = comparison(lab).slice(-2);
  const [first, last] = recent;
  let condition = '最近两行';
  if (first[0] === last[0]) condition = 'k = ' + first[0] + '　x = ' + first[1] + '、' + last[1];
  else if (first[1] === last[1]) condition = 'x = ' + first[1] + '　k = ' + first[0] + '、' + last[0];
  return condition + '　' + recent.map(([, , a, b]) => number(a) + (a === b ? ' = ' : ' ≠ ') + number(b)).join('　');
}

function restart(app, run, panel) {
  return async () => {
    const next = run.experiment;
    if (!next || next.goal.kind !== 'discover' || next.total < 2 || !panel.isConnected) return;
    if (document.querySelector('.study[data-adjusting]')) throw new Error('还有未记下的参数。请先按回车确认。');
    const previous = lastLine(next);
    await labEvent(app, run, 'labTarget', { goal: 'discover' });
    if (app.active !== run || run.experiment?.total !== 0 || !panel.isConnected) return;
    panel.dataset.previous = previous;
    renderComparison(app, run, panel);
    by('lab-bar').querySelector('input[type=number]').focus();
  };
}

function samples(app, run, panel) {
  const lab = run.experiment;
  const previous = panel.dataset.previous;
  const reset = lab.total >= 2 && !lab.card && !lab.pending && lab.trial?.state !== 'choose';
  return box('project-record',
    box('row apart', title(lab.total > 4 ? '最近四行' : '本组读数', 3),
      reset && button('留作对照，另起一组', restart(app, run, panel), 'secondary', {
        title: '保留最后两行作对照，重新开始一张空表。当前参数不变。' })),
    currentTable(lab),
    previous && box('project-before', h('strong', {}, '上组'), h('span', {}, previous)));
}

function totals(plan) {
  const singles = plan.checked.filter(entry => entry.depth === 1);
  return { singles, tried: singles.reduce((n, entry) => n + entry.examined, 0) };
}

const names = { preview_experiment: '试算', suggest_experiment: '采用', keep_observing: '暂缓', local_search: '课内选路' };

function routeLabel(plan) {
  return plan.history.map(op => [names[op.name], op.id?.toUpperCase()].filter(Boolean).join(' ')).join(' → ');
}

function trialDecision({ trial, card }) {
  if (!trial) return null;
  if (trial.state === 'found') return [trial.repeated ? '复现成功，停止引导' : '学生找出反例，停止引导', '已找到能区分算法的一组数'];
  if (trial.state === 'choose') return ['由学生选数', '原建议已撤下，等待新读数'];
  if (trial.state === 'revised' && card?.stage === 'predict' && !card.cursor) return ['按新条件重算', trial.before + ' 步 → ' + trial.after + ' 步'];
  return null;
}

function decision({ card, plan }) {
  if (card?.stage === 'invite') return ['知点主动邀请', '先征求学生同意'];
  if (card?.stage === 'result') return ['预测已核对', '由学生决定下一步'];
  if (card) return [card.manual ? '学生请求帮助' : '进入预测', card.size + ' 步方案'];
  if (plan?.decision === 'wait') return ['继续观察', '本轮没有发出邀请'];
  return null;
}

function idle(lab) {
  if (!lab.total) return ['等待实验', '尚未记录读数'];
  if (lab.reason === 'DISTINGUISHED') return ['已有反例，保持安静', '另外三种算法都与至少一行冲突'];
  if (lab.pending) return ['等待判断', '学生停手后再检查'];
  if (lab.reason === 'LAB_OBSERVE') return ['继续观察', '这次暂不邀请'];
  if (lab.reason === 'NO_SEPARATION') return ['当前限制下无解', '请学生决定是否放宽'];
  if (lab.reason === 'COLLECTING') return ['继续观察', '先让学生自己试'];
  return ['本轮未发起', '按当前帮助偏好执行'];
}

function toolTable(history) {
  const rows = history.filter(step => step.allowed?.length);
  if (!rows.length) return null;
  return h('table', { class: 'project-grid project-tools' },
    h('thead', {}, h('tr', {}, ['轮次', '这轮允许的操作', '模型选择'].map(s => h('th', { scope: 'col' }, s)))),
    h('tbody', {}, rows.map(({ name, id, allowed }, i) => h('tr', {},
      h('th', { scope: 'row' }, String(i + 1)), h('td', {}, allowed.map(a => names[a]).join('、')),
      h('td', {}, [names[name], id?.toUpperCase()].filter(Boolean).join(' '))))));
}

function modelEvidence(plan) {
  if (!plan) return null;
  const table = toolTable(plan.history);
  if (!table) return p(plan.fallback ? '在线选路未完成，本轮使用课程计算器。' :
    '本轮使用课程计算器，根据仍相符的算法查找下一步。', 'muted');
  return box('project-tool-log', title('本轮可用工具与实际选择', 3), table,
    p('P 是本轮候选路线的编号。只有试算过的路线才可采用。', 'muted'));
}

function inspectRules(lab) {
  const rules = ['product', 'outer', 'sum', 'height'];
  const terms = ['2kx × k', '2kx', '2kx + k', '(kx)²'];
  const readings = lab.rows.map(row => predictions('chain', lab.goal, row.input, rules));
  const headings = ['算法', ...lab.rows.map(row => '(' + row.input.join(', ') + ')'), '本组'];
  const row = (key, i) => {
    const name = ruleName(key, lab.goal);
    const matches = lab.rules.includes(name);
    return h('tr', {}, h('th', { scope: 'row' }, name, h('small', {}, terms[i])),
      readings.map(values => h('td', {}, number(values[i]))),
      h('td', { class: matches ? 'match' : 'split' }, matches ? '保留' : '排除'));
  };
  showDialog('本轮判断依据', box('project-log',
    p('每列对应一组 (k, x)。按两位小数比较，任一组与复合导数不同就排除。'),
    h('table', { class: 'project-grid hypotheses' }, h('thead', {}, h('tr', {},
      headings.map(name => h('th', { scope: 'col' }, name)))), h('tbody', {}, rules.map(row))),
    lab.total > 4 && p('表里只显示最近四行，保留结果计入了本组更早的读数。', 'muted'),
    modelEvidence(lab.plan)));
}

function agentState(lab) {
  const [heading, explanation] = trialDecision(lab) ?? decision(lab) ?? idle(lab);
  const n = lab.rules.length;
  const facts = n ? button(n + ' / 4 种算法相符　查看', () => inspectRules(lab), 'project-basis') :
    h('span', { class: 'project-basis' }, '初始 4 种算法');
  const stats = lab.plan && totals(lab.plan);
  const taken = stats?.tried ? stats.singles.map(entry => '只改 ' + entry.first + '　' + count(entry.useful) + ' / ' + count(entry.examined)).join('　　 ') : null;
  return box('project-judgment',
    box('row apart', title(heading, 2), facts),
    p(explanation),
    taken && box('project-counts', h('span', {}, '有效 / 试算'), h('strong', {}, taken)),
    toolReceipt(lab.plan));
}

function toolReceipt(plan) {
  if (plan?.fallback) return p('在线选路未完成，本轮由课程计算器选数。', 'project-route');
  if (!plan?.history.length || plan.provider === 'local') return null;
  return p((plan.provider ?? '在线选路') + '　' + routeLabel(plan), 'project-route');
}

function renderComparison(app, run, panel) {
  const lab = run.experiment;
  const card = experimentCard(app, run);
  const help = studentHelp(app, run);
  if (lab.reason === 'DISTINGUISHED') help.querySelector('.lab-detail')?.remove();
  if (lab.trial?.state === 'revised' && lab.card?.stage === 'predict') {
    card.querySelector(':scope > .lab-finding')?.remove();
  }
  panel.replaceChildren(samples(app, run, panel), agentState(lab), ...[card, help].filter(Boolean));
  panel.scrollTop = 0;
}

function openRecord() {
  const item = traces.cases.find(c => c.name === 'single');
  const start = item.readings.map(pair => '(' + pair.join(', ') + ')').join('、');
  const [[input, values]] = item.result;
  const calls = item.history.map(([name, id, allowed]) => ({ name, id, allowed }));
  showDialog('在线选路实录', box('project-log',
    h('strong', {}, traces.date + '　合成测试班 · 历史记录'),
    p('当时记录的两行 (k, x) 为 ' + start + '。'),
    toolTable(calls),
    p('采用 (' + input.join(', ') + ')。课件重新计算，两列分别为 ' + values.map(n => n.toFixed(2)).join(' 和 ') + '。'),
    p('模型只能采用已经试算的路线。选路时可以继续试算，也可以选择暂不打扰。'),
    p(item.model + '　' + item.calls + ' 次调用　' + (item.ms / 1000).toFixed(2) + ' 秒。查看记录不会发起新请求。', 'muted')));
}

function canShow(app, run) {
  return run.summary.lesson === 'chain' && run.experiment?.goal.kind === 'discover' &&
    app.state.user.mode !== 'off' && !run.experiment.proposed;
}

function leave() {
  const root = document.querySelector('.study.projecting');
  if (!root) return;
  root.classList.remove('projecting');
  root.querySelector('.project-toolbar')?.remove();
  root.querySelector('.project-panel')?.remove();
  by('project-start')?.focus({ preventScroll: true });
}

export function updateProjection(app, run) {
  const panel = by('project-panel');
  const trigger = by('project-start');
  if (!trigger) return;
  trigger.hidden = !canShow(app, run);
  if (!panel) return;
  if (trigger.hidden) return leave();
  renderComparison(app, run, panel);
  by('project-prefs').textContent = (run.experiment.online ? '在线选路' : '课内计算') + '　·　' + preferenceLabel(app.state.user, 'mode');
}

function show(app, run) {
  const root = document.querySelector('.study');
  if (!root || app.active !== run || !canShow(app, run) || by('project-panel')) return;
  const panel = h('aside', { id: 'project-panel', class: 'project-panel', 'aria-label': '本次实验的判断依据' });
  const header = box('project-toolbar', box('row', title('知点　复合函数实验', 1), h('span', { id: 'project-prefs' })),
    box('row', button('往期在线实录', openRecord, 'plain'), button('退出投影', leave, 'secondary', { id: 'project-close' })));
  root.prepend(header);
  header.addEventListener('keydown', e => {
    if (e.key === 'Escape') leave();
  });
  root.querySelector('.studio-grid').append(panel);
  root.classList.add('projecting');
  updateProjection(app, run);
  window.scrollTo(0, 0);
  by('project-close').focus({ preventScroll: true });
}

export function projectionButton(app, run) {
  if (run.summary.lesson !== 'chain' || !run.experiment) return null;
  return button('实验投影', () => show(app, run), 'secondary', { id: 'project-start', hidden: !canShow(app, run) });
}
