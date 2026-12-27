import { api, box, button, date, details, download, h, p, tag, title } from './ui.js';
import { flowButton } from './agent-flow.js';
import { glyph } from './symbols.js';
import { actionName, reason } from './trace.js';
import { callList, duration, failureLabel, spanList } from './spans.js';

const decisions = {
  defer: '暂缓', dismiss: '结束检查', snooze: '本题静默', invite: '先询问', reflect: '邀请对照', deliver: '提供帮助', measure: '更新数表', wait: '保持安静',
  pause: '暂停检查', switch: '换个方法', withdraw: '退出引导', illustrate: '演示操作',
  pending: '待审核', approved: '已写入草稿', discarded: '已放弃'
};
const routes = { local: '本地执行', online: '在线推理', protected: '禁用帮助', fallback: '降级处理' };
const origin = {
  observe: '主动判断', feedback: '效果核对', requested: '学生求助', protected: '独立作答', accepted: '回应邀请', teacher: '教学备课'
};
const cues = { locate: '定位观察对象', contrast: '比较条件', predict: '先预测再核对' };

function caption(row) {
  if (row.origin === 'teacher') return '生成备课建议';
  if (row.origin === 'protected') return '独立作答';
  return actionName(row);
}

function status(row) {
  if (row.origin === 'protected') return '暂停帮助';
  return decisions[row.status] ?? '完成操作';
}

function ribbon({ summary: s }) {
  const cards = [
    ['主动发起', s.interventions, '邀请、对照和直接帮助'],
    ['推理请求', s.calls, '含失败的调用'],
    ['已报告 tokens', s.tokens.toLocaleString('zh-CN'), s.metered + ' 次请求返回了用量'],
    ['降级处理', s.fallback, '含额度与校验拦截'],
    ['执行 P95', s.p95 == null ? '—' : duration(s.p95), '含本地与在线步骤']
  ];
  return box('card operations-summary', cards.map(([name, value, detail]) =>
    box('runtime-metric', h('small', {}, name), h('strong', {}, value), h('small', {}, detail))));
}

function metadata(row) {
  const tool = row.fn ?? row.tool;
  const entries = [['决策依据', row.reason], ['工具', tool], ['观察方式', cues[row.cue]], ['间隔', row.instrumentStep],
    ['引用片段', row.source], ['课程版本', 'v1.' + row.revision]];
  if (row.experiment) {
    const experiment = row.experiment;
    entries.push(['记录组数', experiment.samples], ['仍相符的算法数', experiment.compatible], ['单步试算数', experiment.firstMoves],
      ['选定路线', experiment.selected], ['路线长度', experiment.length], ['限定变量', experiment.only], ['选路方式', experiment.planner],
      ['换条件前', experiment.previousLength], ['重新计算后', experiment.nextLength]);
  }
  if (row.origin === 'teacher') {
    entries.push(['起始页', row.firstPage + 1], ['条件对比', row.comparison ? '加入' : '跳过'], ['关注点', row.focus]);
  }
  return h('dl', { class: 'runtime-metadata' }, entries.filter(([, value]) => value != null)
    .map(([key, value]) => [h('dt', {}, key), h('dd', {}, h('code', {}, value))]));
}

function localLabel(row) {
  if (row.origin === 'protected') return '服务端直接判题并安排复习。独立作答期间不进入讲解流程。';
  if (row.action === 'labConsider' || row.action === 'labHelp') return '从当前读数出发，按课件精度比较可选路线。';
  return '课堂规则直接处理这次操作。';
}

function artifactDetails(row) {
  const candidates = row.candidates?.map(id => box('row', h('code', {}, id), id === row.source && tag('已引用', 'green')));
  const steps = row.steps?.map(name => h('code', {}, name));
  return details('工具与检索详情', metadata(row),
    candidates?.length > 0 && box('technical', h('strong', {}, '候选材料'), candidates),
    steps?.length > 0 && box('technical', h('strong', {}, '执行记录'), box('row', steps)),
    box('technical', h('strong', {}, '请求编号'), h('code', {}, row.requestId)));
}

const variants = { balanced: '结合多条线索', early: '一次误选就问', repeat: '等学生再试' };

const signals = { prediction: '本轮预测', rationale: '理由中的判断', prior: '往次学习记录', confidence: '把握程度' };

function replaySignals(row, patterns) {
  const trials = row.timing?.signals;
  if (!trials?.length) return null;
  return details('少一条线索，会怎样？',
    p('固定本次选项、提醒偏好和冷却时间。每次去掉一条线索，重新运行同一套决策规则。', 'muted'),
    trials.map(item => box('signal-test', h('strong', {}, '去掉' + signals[item.signal]),
      box('row', h('span', {}, '当时' + decisions[row.status]), glyph('arrow', 14),
        tag(item.changesAction ? '改为' + decisions[item.status] : '仍然' + decisions[item.status], item.changesAction ? 'orange' : '')),
      p(reason(item, patterns) || '沿用当前提醒设置。', 'muted'))),
    h('small', {}, '这里只复算是否介入，不会再打扰学生，也不调用模型。'));
}

function policy(row) {
  const state = row.timing;
  if (!state) return null;
  const previous = state.previousSeconds == null ? '本题首次判断前没有帮助' : '上次帮助距今 ' + state.previousSeconds + ' 秒';
  return details('对照介入时机', p('本题已误选 ' + state.errors + ' 次，已用主动提醒 ' + state.used + ' / ' + state.max + ' 次。' + previous + '。', 'muted'),
    state.variants.map(item => box('policy-comparison',
      box('row', h('strong', {}, variants[item.evidence]), state.current === item.evidence && tag('当前', 'green')),
      h('span', {}, decisions[item.status]), h('code', {}, item.reason))),
    p('只改变提醒时机，沿用这次的线索、帮助模式和冷却限制。对照结果不会发给学生。', 'muted'));
}

function episodeTrail(row, sequence, select) {
  if (sequence.length < 2) return null;
  return box('episode', h('small', {}, '同一次帮助 · 选择一步查看'),
    box('episode-steps', sequence.map((item, index) => [
      index > 0 && glyph('arrow', 12),
      button(status(item), () => select(item, true), 'quiet', { 'aria-pressed': String(item === row) })
    ])));
}

const followThrough = {
  switch: '这次小检查还没通过，换一个例子再核对。',
  pause: '连续两次小检查没通过，暂停提示，留出独立尝试的时间。',
  withdraw: '小检查已通过。学伴收起引导，让学生独立继续。',
  snooze: '学生选择暂时自己做，本题不再主动邀请。'
};

function executionContext(row, result) {
  const sequence = row.episode ? result.rows.filter(item => item.episode === row.episode).sort((a, b) => a.order - b.order) : [];
  const root = sequence[0] ?? row;
  const evidence = root.reason && reason(root, result.patterns);
  const trigger = row === root ? evidence : evidence && '最初的判断依据　' + evidence;
  const why = [followThrough[row.status], trigger].filter(Boolean).join(' ');
  return { sequence, why, initial: root };
}

function selectedRecord(row, result, select) {
  const { sequence, why, initial } = executionContext(row, result);
  const model = row.calls.find(call => call.model)?.model;
  const hasGraph = row.spans.length > 0;
  const head = origin[row.origin] + ' · ' + status(row);
  const mode = hasGraph && !(row.origin === 'teacher' && !row.calls.length) ? 'LangGraph' : '课堂规则';
  const warning = row.fallback && p(failureLabel(row.fallback) + '，已按本课材料处理。', 'notice');
  return box('card runtime-detail', box('section-heading', title(head), tag(routes[row.route], row.route === 'online' ? 'green' : '')),
    p([mode, model, date(row.at), duration(row.ms)].filter(Boolean).join(' · '), 'muted'), warning,
    flowButton(row, result.graphs), episodeTrail(row, sequence, select), why && hasGraph && p(why, 'evidence-note'),
    replaySignals(initial, result.patterns), policy(initial),
    hasGraph ? spanList(row.spans, true) : p(localLabel(row)), callList(row), artifactDetails(row));
}

function recordRow(row, selected, select) {
  return button([
    box('run-label', h('strong', {}, caption(row)), h('small', {}, date(row.at))),
    box('run-label', h('strong', {}, status(row)), h('small', {}, origin[row.origin])),
    box('run-label align-end', h('span', { class: 'route-' + row.route }, routes[row.route]), h('small', {}, duration(row.ms)))
  ], () => select(row), 'runtime-row', { 'aria-pressed': String(selected === row) });
}

function matches(row, key) {
  if (key === 'all') return true;
  if (key === 'models') return row.calls.some(call => call.attempted);
  return row.origin === key || row.route === key;
}

function masterDetail(result) {
  const list = box('runtime-items');
  const panel = box('runtime-inspector');
  const options = { all: '全部', observe: '主动判断', models: '模型', teacher: '备课', protected: '独立题', fallback: '降级' };
  let shown = result.rows;
  function select(row, focus) {
    list.replaceChildren(...shown.map(item => recordRow(item, row, next => select(next, true))));
    if (!row) list.append(p('这个分类还没有记录。', 'empty'));
    const linked = (item, focus) => {
      if (!shown.includes(item)) filter('all');
      select(item, focus);
      list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
    };
    panel.replaceChildren(...(row ? [selectedRecord(row, result, linked)] : []));
    if (focus) list.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
    if (focus && window.innerWidth < 970) panel.scrollIntoView({ block: 'start' });
  }
  const tabs = box('runtime-filters');
  function filter(key) {
    for (const control of tabs.children) control.setAttribute('aria-pressed', String(control.dataset.key === key));
    shown = result.rows.filter(row => matches(row, key));
    select(shown[0]);
  }
  tabs.append(...Object.entries(options).map(([key, name]) => button(name, () => filter(key), 'quiet', { 'data-key': key })));
  filter('all');
  return box('runtime-main', box('card runtime-list', tabs, list), panel);
}

function definitions() {
  return details('运行记录的统计口径',
    p('主动发起按事件计次。学生求助、邀请后的操作与独立题单独记录。同一位学生可能触发多次。'),
    p('计时从服务端准备执行开始，到决策或教案生成结束。P95 取耗时升序第 ⌈0.95 × 记录数⌉ 项，不含浏览器与网络往返。模型用量按服务商返回的输入与输出相加，缺失时不估算。'),
    p('这里收录已保存的班级学习决策和智能备课。自学、单独生成的开场提示和中途取消的任务不在统计内。导出只包含本页的运行数据。'));
}

export async function operationsView(app, unit, data) {
  const result = await api('/teacher/operations', data);
  const save = () => download('知点-' + unit.id + '-运行记录.json', JSON.stringify(result, null, 2), 'application/json');
  const prepare = () => app.home({ ...data, page: 'planning' });
  const scope = '最近 ' + result.days + ' 天 · 最多 ' + result.limit + ' 条 · 当前 ' + result.rows.length + ' 条';
  const inspect = h('a', { class: 'analysis-link', target: '_blank', rel: 'noopener noreferrer', href: './trace.html' }, '分析导出文件 ↗');
  const actions = box('row', inspect, button([glyph('sparkle', 16), '去备课'], prepare, 'secondary'),
    result.rows.length > 0 && button([glyph('save', 16), '导出运行记录'], save, 'secondary'));
  const empty = box('card side-stack', title('还没有运行记录'), p('学生开始本课练习或教师生成第一份备课建议后，这里会显示执行步骤和模型用量。', 'muted'));
  return box('side-stack operations', ribbon(result), box('section-heading', p(scope, 'muted'), actions),
    result.rows.length ? masterDetail(result) : empty, definitions());
}
