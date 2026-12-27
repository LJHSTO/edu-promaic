import { labPanel } from './lab-panel.js';
import { suggestedPage } from './library.js';
import { box, button, details, h, p, title } from './ui.js';
import { glyph } from './symbols.js';
import { illustrate } from './guidance.js';
import { preferenceLabel } from './preferences.js';
import { composeQuestion } from './conversation.js';
import { graph } from './graph.js';
import { citation, reason } from './trace.js';

const helper = { reflect: '邀请对照', invite: '想核对一步', switch: '换个角度', withdraw: '已收起引导', pause: '先停一下', deliver: '正在陪练' };
const corrections = {
  values: ['我想检查点值', '我想看空心点'], functions: ['我想检查输入', '我没分清斜率和高度'], integral: ['我想检查区间', '我没看懂正负号'],
  limits: ['我没分清点值', '我卡在约分'], sides: ['我想看另一侧', '我不懂为什么不能取平均'],
  continuity: ['我想检查点值', '我想判断两侧趋势'], derivative: ['我混淆了高度和斜率', '我想检查怎么取极限'],
  tangent: ['我想看起点', '我没分清位移'], chain: ['我想看内层', '我想看变化率怎么组合']
};
const hints = { functions: '如何在图上找到对应的输出？', values: '为什么点值和极限可以不同？', integral: '怎样计算带符号的面积？', limits: '为什么要分开看点值和极限？', sides: '为什么需要看两侧？', continuity: '连续有哪些条件？',
  derivative: '割线斜率怎样变成导数？', tangent: '为什么位移有正负？', chain: '内层和外层的变化率怎么组合？' };

function observations(items) {
  if (!items.length) return null;
  return box('observations', items.map(item => box('observation', h('small', {}, item.label), h('strong', {}, item.text))));
}

function invitation({ summary, coach, patterns, observations: history }, act) {
  const lesson = summary.lesson;
  const shift = ['point', 'contrast'].includes(coach.focus);
  const focus = shift ? (lesson === 'limits' ? 'domain' : 'gap') : 'point';
  const alternate = corrections[lesson][shift ? 1 : 0];
  return box('invitation', title('要一起检查一步吗？', 3), observations(history), p(reason(coach, patterns)),
    button('好，试一下', () => act({ action: 'accept' }), 'primary wide', { pending: '正在挑选一个合适的例子…' }),
    button(alternate + '，换个检查', () => act({ action: 'redirect', focus }), 'secondary wide'),
    button('本题不再提醒', () => act({ action: 'snooze' }), 'quiet'),
    button(summary.pendingNext ? '跳过检查，继续下一题' : '我想先自己试', () => act({ action: summary.pendingNext ? 'continue' : 'defer' }), 'plain'));
}

function reflect({ coach }, act) {
  return box('invitation', title('刚才，什么变了？', 3),
    p(coach.prompt ?? '你刚调整了两次数值。我们一起对照一下，哪些量跟着变了？'),
    coach.table && comparison(coach.table),
    box('row', button('一起看看', () => act({ action: 'accept' })),
      button('让我先试', () => act({ action: 'defer' }), 'secondary')));
}

export function comparison(data) {
  const rows = Array.isArray(data) ? data : [data.header, ...data.rows];
  return h('table', { class: 'values' }, h('tbody', {}, rows.map((row, i) =>
    h('tr', {}, row.map((cell, j) => h(!i || !j ? 'th' : 'td', {}, cell))))));
}

function adjustStep(activity, act) {
  return box('sample-step', h('small', {}, '取样间隔'), [1, 0.1, 0.01, 0.001].map(step =>
    button(String(step), () => act({ action: 'sample', step }), 'quiet', { 'aria-pressed': String(step === activity.step), disabled: step === activity.step })));
}

function sampleHistory(activity) {
  const prev = activity.previous;
  if (!prev) return p('也可以输入“把间隔改成 0.01”，直接比较两次取样。', 'muted');
  return box('sample-history', h('strong', {}, '两次取样 · ' + prev.label),
    prev.rows.map(([step, left, right]) => box('row apart', h('small', {}, '间隔 ' + step),
      h('span', {}, '左 ' + left), h('span', {}, '右 ' + right))));
}

function probe(run, act) {
  const { coach } = run;
  const { activity } = coach;
  const visual = { graph: 'point', hole: 'hole', value: 'value' }[activity.visual];
  return box('probe', coach.status === 'switch' && p('刚才没对上，换一种方法试试。', 'highlight'),
    title(activity.title, 3), activity.setup && p(activity.setup),
    visual && graph(visual, { brief: true, className: 'mini' }),
    activity.id === 'sample' && adjustStep(activity, act),
    activity.table && comparison(activity.table),
    activity.id === 'sample' && sampleHistory(activity),
    illustrate(run, act, comparison), h('strong', {}, activity.prompt),
    box('probe-options', activity.choices.map((option, response) =>
      button(option, () => act({ action: 'probe', response }), 'secondary'))),
    button('收起检查，回到原题', () => act({ action: 'dismiss' }), 'plain'));
}

function originText(item) {
  const messages = {
    circuit: '在线服务正在恢复，本次使用课包',
    unsupported: '当前依据不足',
    quota: '在线讲解暂时达到使用上限，已切换到课内材料',
    check: '在线回复未通过核对，本次使用课包',
    slow: '在线讲解等待较久，本次使用课包',
    unavailable: '在线讲解暂不可用，本次使用课包'
  };
  if (item.calculation) return item.calculation + ' · 按课程公式计算';
  if (item.control) return '知点 · 本次会话设置';
  if (item.bound) return '在线选材 · ' + item.model + '　课堂工具执行';
  return item.model ? '在线讲解 · ' + item.model : (messages[item.fallback] ?? '使用本课材料');
}

function reply(item, compact = false) {
  if (item.role === 'student') return p(item.text, 'speech user-speech');
  return box('reply', item.following && h('small', { class: 'thread-topic' }, '接着看 · ' + item.following), p(item.text), item.guide && h('ol', { class: 'guide-list' }, item.guide.map(step => h('li', {}, step))),
    item.table && !compact && comparison(item.table),
    item.example && box('example', h('strong', {}, '看一个例子'), p(item.example)), h('small', {}, originText(item)),
    item.source && !compact && citation(item.source, item.clip, item.text));
}

export function thread(items) {
  return details('回看对话 · ' + items.length + ' 条', box('messages', items.map(item => reply(item))));
}

function latest(run) {
  const items = run.messages;
  if (!items.length) return null;
  const keep = items.at(-2)?.role === 'student' ? 2 : 1;
  const prior = items.slice(0, -keep);
  const active = run.coach?.status === 'deliver' || items.at(-1)?.control;
  if (!active) return thread(items);
  return box('messages', prior.length && thread(prior) || null, items.slice(-keep).map(item => reply(item)));
}

function evaluate(run, act) {
  if (!run.messages.length || run.messages.at(-1).control || run.coach?.status === 'invite') return null;
  if (run.feedback) return p('已记录这次反馈。', 'muted');
  return box('rate', h('small', {}, '刚才的帮助'), button('有帮助', () => act({ action: 'feedback', value: 'useful' }), 'quiet'),
    button('换种讲法', () => act({ action: 'ask', text: '我还是没懂，可以换个角度讲吗？' }), 'quiet'),
    button('提醒太早', () => act({ action: 'feedback', value: 'early' }), 'quiet'));
}

function ongoing(run, act, user) {
  const { coach } = run;
  if (coach?.status === 'reflect') return reflect(run, act);
  if (coach?.status === 'invite') return invitation(run, act);
  if (coach?.activity) return probe(run, act);
  if (coach?.status === 'withdraw') return afterHelp(run, act, user);
  return options(run, act, user);
}

function options(run, act, user) {
  const { coach } = run;
  if (!coach && !run.messages.length && run.summary.phase === 'predict') return intro(run, user);
  return box('assist',
    coach?.status === 'pause' && p('先停在这一步。可以自己试试，或记下想问老师的问题。', 'highlight'),
    !coach && !run.messages.length && p('这里可以换例子、核对思路和追问。我会把最后一步留给你。', 'muted'),
    box('row', button(run.messages.length ? '换个例子再练' : '给我一个小检查', () => act({ action: 'next' }), 'secondary'),
      button('动手算一张表', () => act({ action: 'sample', step: 0.1 }), 'secondary')));
}

function afterHelp(run, act, user) {
  const back = () => document.querySelector('.question, .maic')?.scrollIntoView({ block: 'center' });
  const again = () => act({ action: 'sample', step: 0.01 });
  return box('assist', p('这一步核对好了。接下来由你判断。', 'highlight'),
    box('row', user.after !== 'resume' && button('再练一次', again, user.after === 'more' ? 'primary' : 'secondary'),
      button(run.summary.phase === 'practice' ? '回到原题' : '继续观察', back, 'plain')));
}

function intro(run, user) {
  const lesson = run.coursePage === 'lecture';
  const current = run.slides[run.scene];
  const prompts = {
    worked: '试着逐步展开推理。每次展开前，先猜一猜下一步要用什么条件。',
    simulation: '拖动一个滑块，保留其余条件。对比两次结果，看看哪些量一起变化。',
    mindMap: '从中心概念出发，试着用自己的话解释一条连线。',
    slide: '可以听分段讲解，也可以问我当前这一页里的概念。'
  };
  return box('intro',
    h('small', {}, lesson ? current.title : run.title + ' · 图形探索'),
    title(lesson ? '先按你的节奏观察。' : '先说说你的判断。', 3),
    p(lesson ? prompts[current.kind] : '移动图上的参数，再做一个预测。我会结合接下来的作答，判断是否需要帮忙。'),
    box('current-prefs', h('small', {}, '当前帮助方式'),
      h('span', {}, preferenceLabel(user, 'mode'), ' · ', preferenceLabel(user, 'approach'))));
}

function beside(app, run) {
  if (run.summary.phase !== 'practice' || app.state.user.surface !== 'beside') return false;
  return run.coach?.status === 'invite' || Boolean(run.coach?.activity);
}

export function nextToTask(app, run, act) {
  if (!beside(app, run)) return null;
  return box('beside', box('row', glyph('sparkle'), h('strong', {}, '知点助教')),
    latest(run), ongoing(run, act, app.state.user));
}

function labContent(app, run, act) {
  const lab = labPanel(app, run);
  if (app.state.user.mode === 'off') return [lab, button('调整帮助偏好', app.settings, 'secondary')];
  const openChat = run.messages.length > 0 || run.coach?.activity;
  return [lab, latest(run), openChat && ongoing(run, act, app.state.user),
    composeQuestion(run, act, app, hints[run.summary.lesson])];
}

function panelContent(app, run, act) {
  if (run.experiment) return labContent(app, run, act);
  const { phase, lesson } = run.summary;
  if (phase === 'verification') return box('independent', title('现在由你独立完成', 3),
    p('只记录你的首次作答。提交后可以回看讲解、笔记和知点的判断过程。'));
  if (app.state.user.mode === 'off') return box('intro', p('你已暂停练习帮助。'), button('调整帮助偏好', app.settings, 'secondary'));
  const local = beside(app, run);
  const content = local ? p('这次帮助放在题目旁了。', 'muted') : [latest(run), ongoing(run, act, app.state.user)];
  return [content, suggestedPage(app, run), evaluate(run, act), composeQuestion(run, act, app, hints[lesson]),
    phase === 'practice' && details('查看本课要点', p(run.reading), graph(run.instrument), p(hints[lesson], 'muted'))];
}

function badgeText(run, independent) {
  if (run.experiment) return run.experiment.online ? '在线选路' : '课内计算';
  return helper[run.coach?.status] ?? (independent ? '提示已收起' : '跟随当前活动');
}

export function companion(app, run, act) {
  const independent = run.summary.phase === 'verification';
  const badge = badgeText(run, independent);
  const element = h('aside', { class: 'companion', id: 'coach', tabindex: -1 },
    box('row apart coach-title', box('row', glyph('sparkle', 20), title('知点助教')), h('small', {}, badge)),
    panelContent(app, run, act));
  if (run.coach?.status) element.dataset.stage = run.coach.status;
  return element;
}
