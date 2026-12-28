import { box, button, by, h, p, showDialog, title } from './ui.js';
import { experimentCard, axisLabels } from './lab-cards.js';
import { labSettings, questionFor, syncLabBar } from './lab-bar.js';
import { labEvent } from './lab-stream.js';
import { preferenceLabel } from './preferences.js';

const messages = {
  DISPLACED: '这两组读数可以再对照一下。',
  FREE_EXPLORATION: '自由探索中，知点只记读数。',
  DISTINGUISHED: '现有读数已经能排除选定的其他算法。',
  MANUAL_ONLY: '按你的设置，提出请求后才会给建议。',
  USER_OPTED_OUT: '学伴已暂停。',
  ON_TARGET: '当前区间已经覆盖目标位置。',
  MAKING_PROGRESS: '区间中心正在靠近目标。',
  LAB_MUTED: '这次实验已暂停提醒。',
  LAB_RELEASED: '可以继续拖动，原图和读数都在。',
  COOLDOWN: '已记下。先留点时间给你自己试。',
  BUDGET_EXHAUSTED: '本节的两次主动提醒已用完。',
  LAB_OBSERVE: '知点选择再看一组数据。',
  NO_SEPARATION: '在这些条件下，找不到能区分算法的读数。',
  LAB_UNAVAILABLE: '暂时无法在线转写。可直接选两个量组成算式。',
  LAB_QUOTA: '本次在线调用额度已用完。仍可手动组合算式。',
  CLARIFY_EXPRESSION: '还没得到明确算式。请换种说法，或直接选两个量。',
  LAB_EXPIRED: '刚才的建议已过期。'
};
const toolNames = {
  preview_experiment: '试算', suggest_experiment: '采用', keep_observing: '继续观察', local_search: '本地试算并选取'
};
const routes = { local: '课程计算器', 'deepseek-flash': 'DeepSeek Flash', 'deepseek-pro': 'DeepSeek Pro' };
const feedback = { quota: '在线次数已用完', timeout: '在线试算超时', unavailable: '在线试算未完成', invalid: '路线未通过核对', limit: '达到试算上限' };

function readings(run) {
  const { rows, fields, total } = run.experiment;
  const heading = run.summary.lesson === 'chain' ? '复合导数' : '割线斜率';
  return box('lab-record',
    box('row apart', title('我的读数', 3), h('small', {}, total > rows.length ? '显示最近 4 组' : total + ' 组')),
    rows.length ? h('table', { 'aria-label': '我的实验读数' },
      h('thead', {}, h('tr', {}, [...fields, heading].map(field => h('th', { scope: 'col' }, field)))),
      h('tbody', {}, rows.map(row => h('tr', {},
        row.input.map(n => h('td', {}, String(n))), h('td', {}, row.value.toFixed(2)))))) :
      p('记下当前读数，拖动一个滑块，再比较两组结果。也可以直接输入数值。', 'muted'));
}

function why(run) {
  const { plan, rules, reason } = run.experiment;
  const caption = plan.only ? '只能调整 ' + axisLabels[plan.only] : '每步改变一个因素';
  const routesTried = plan.history.map(op => {
    const path = plan.options.find(choice => choice.id === op.id);
    const route = path ? ' ' + path.changes.map(name => axisLabels[name]).join(' → ') : '';
    return h('li', {}, toolNames[op.name], path ? ' ' + op.id.toUpperCase() + ' ·' + route : '');
  });
  const route = routes[plan.provider] ?? plan.provider;
  showDialog('这次实验是怎么选的', box('lab-evidence', title(questionFor(run), 3),
    p('当前比较　' + rules.join('　/　')), p(caption + '。表中“有效”表示至少有两种算法会显示不同的读数。', 'muted'),
    h('table', {}, h('thead', {}, h('tr', {}, ['操作', '试算数', '有效'].map(s => h('th', { scope: 'col' }, s)))),
      h('tbody', {}, plan.checked.map(c => h('tr', {}, h('td', {}, (c.depth === 2 ? '两步，先改 ' : '只改 ') + axisLabels[c.first]),
        h('td', {}, c.examined.toLocaleString('zh-CN')), h('td', {}, c.useful.toLocaleString('zh-CN')))))),
    plan.checked.some(c => c.depth === 2) && p('从当前画面出发，所有单步调整都无法区分这些算法，才继续试两步。'),
    plan.another && p('这次跳过了上一次实验的终点。'),
    route && h('strong', {}, route + ' · 可选路线 ' + plan.alternatives + ' 条'),
    plan.fallback && p(feedback[plan.fallback] + '，课程计算器已接手。'),
    routesTried.length ? h('ol', {}, routesTried) : p(messages[reason] ?? messages.NO_SEPARATION),
    p('按课件显示的两位小数比较。先选最坏情况下剩余算法最少的路线，再保留数值简单或改动较小的选择。', 'muted')));
}

function restriction(app, run) {
  const lab = run.experiment;
  const choices = run.summary.lesson === 'chain' ? ['x', 'k'] : ['left', 'right'];
  const choose = async only => {
    by('modal').close();
    await labEvent(app, run, 'labHelp', { only });
  };
  showDialog('指定能改的量', p('知点会从你最后记下的位置重新试算。原图不动。'),
    box('row', choices.map(axis => button('只改 ' + axisLabels[axis], () => choose(axis), 'secondary')),
      button(lab.plan?.only ? '解除限制再试' : '不限制', () => choose())));
}

function operations(app, run) {
  const lab = run.experiment;
  const canLimit = (lab.card || lab.canAsk) && lab.goal.kind !== 'target';
  return box('lab-actions',
    lab.plan && button('查看试算记录', () => why(run), 'plain'),
    canLimit && button(lab.plan?.only ? '改动限制 · ' + axisLabels[lab.plan.only] : '指定能改的量', () => restriction(app, run), 'plain'),
    lab.muted && button('恢复提醒', () => labEvent(app, run, 'labResume'), 'plain'),
    lab.canAsk && button('帮我设计对照', () => labEvent(app, run, 'labHelp'), 'secondary'),
    ['LAB_UNAVAILABLE', 'LAB_QUOTA', 'CLARIFY_EXPRESSION'].includes(lab.reason) && button('手动选算式', () => labSettings(app, run), 'secondary'));
}

function near(app) {
  return app.state.user.surface === 'beside' || window.matchMedia('(max-width: 850px)').matches;
}

export function studentHelp(app, run) {
  const { plan, card, reason, proposed } = run.experiment;
  const detail = !card && !proposed && messages[reason];
  const note = !plan && !card ? preferenceLabel(app.state.user, 'mode') :
    routes[plan?.provider] ?? plan?.provider;
  return box('lab-info', detail && p(detail, 'lab-detail'), operations(app, run), note && h('small', {}, note));
}

function location(app, run) {
  const lab = run.experiment;
  if (lab.card || lab.proposed || lab.trial) return near(app);
  return lab.reason === 'NO_SEPARATION' && near(app);
}

export function labPanel(app, run) {
  const active = app.state.user.mode !== 'off';
  const here = active && !location(app, run);
  return box('lab-panel', here && experimentCard(app, run), readings(run), here && studentHelp(app, run));
}

export function labNearby(app, run) {
  if (!run.experiment || !location(app, run)) return [];
  return [experimentCard(app, run), studentHelp(app, run)].filter(Boolean);
}

export function updateExperiment(app, run) {
  if (!run.experiment) return;
  syncLabBar(run);
  const dock = by('lab-near');
  dock?.replaceChildren(...labNearby(app, run));
  if (run.experiment.card || run.experiment.trial) {
    const panel = document.querySelector('.studio-side');
    if (panel) panel.scrollTop = 0;
  }
}
