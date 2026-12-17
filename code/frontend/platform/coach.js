import { box, button, details, form, h, p, submit, tag, title } from './ui.js';
import { graph } from './graph.js';
import { citation, reason } from './trace.js';

const helper = { invite: '想核对一步', switch: '换个角度', withdraw: '已收起引导', pause: '先停一下', deliver: '正在陪练' };
const corrections = {
  limits: ['我没分清点值', '我卡在约分'], sides: ['我想看另一侧', '我不懂为什么不能取平均'],
  continuity: ['我想检查点值', '我想判断两侧趋势'], derivative: ['我混淆了高度和斜率', '我想检查怎么取极限'],
  tangent: ['我想看起点', '我没分清位移'], chain: ['我想看内层', '我想看变化率怎么组合']
};
const hints = { limits: '为什么要分开看点值和极限？', sides: '为什么需要看两侧？', continuity: '连续有哪些条件？',
  derivative: '割线斜率怎样变成导数？', tangent: '为什么位移有正负？', chain: '内层和外层的变化率怎么组合？' };

function invitation({ summary, coach, patterns }, act) {
  const lesson = summary.lesson;
  const shift = ['point', 'contrast'].includes(coach.focus);
  const focus = shift ? (lesson === 'limits' ? 'domain' : 'gap') : 'point';
  const alternate = corrections[lesson][shift ? 1 : 0];
  return box('invitation', title('要一起检查一步吗？', 3), p(reason(coach, patterns)),
    button('好，试一下', () => act({ action: 'accept' }), 'primary wide', { pending: '正在挑选一个合适的例子…' }),
    button(alternate + '，换个检查', () => act({ action: 'redirect', focus }), 'secondary wide'),
    button('我想先自己试', () => act({ action: 'defer' }), 'plain'));
}

function comparison(data) {
  const rows = Array.isArray(data) ? data : [data.header, ...data.rows];
  return h('table', { class: 'values' }, h('tbody', {}, rows.map((row, i) =>
    h('tr', {}, row.map((cell, j) => h(!i || !j ? 'th' : 'td', {}, cell))))));
}

function probe({ coach }, act) {
  const { activity } = coach;
  const showPlot = ['graph', 'hole'].includes(activity.visual);
  return box('probe', coach.status === 'switch' && p('刚才没对上，换一种方法试试。', 'highlight'),
    title(activity.title, 3), activity.setup && p(activity.setup),
    showPlot && graph(activity.visual === 'graph' ? 'point' : 'hole', { brief: true, className: 'mini' }),
    activity.table && comparison(activity.table), h('strong', {}, activity.prompt),
    box('probe-options', activity.choices.map((option, response) =>
      button(option, () => act({ action: 'probe', response }), 'secondary'))),
    button('收起检查，回到原题', () => act({ action: 'dismiss' }), 'plain'));
}

function reply(item, compact = false) {
  if (item.role === 'student') return p(item.text, 'speech user-speech');
  return box('reply', p(item.text), h('small', {}, item.model ? '在线讲解 · ' + item.model : '使用本课材料'),
    item.source && !compact && citation(item.source));
}

export function thread(items) {
  return details('回看对话 · ' + items.length + ' 条', box('messages', items.map(item => reply(item))));
}

function latest(run) {
  const items = run.messages;
  if (!items.length) return null;
  const keep = items.at(-2)?.role === 'student' ? 2 : 1;
  const prior = items.slice(0, -keep);
  const active = run.coach?.status === 'deliver';
  if (!active) return thread(items);
  return box('messages', prior.length && thread(prior) || null, items.slice(-keep).map(item => reply(item)));
}

function evaluate(run, act) {
  if (!run.messages.length || run.coach?.status === 'invite') return null;
  if (run.feedback) return p('已记录这次反馈。', 'muted');
  return box('rate', h('small', {}, '刚才的帮助'), button('有帮助', () => act({ action: 'feedback', value: 'useful' }), 'quiet'),
    button('提醒太早', () => act({ action: 'feedback', value: 'early' }), 'quiet'));
}

function ask(run, act, app) {
  const hint = hints[run.summary.lesson];
  const prompt = h('textarea', { name: 'text', required: true, rows: 2, maxlength: 160, 'aria-label': '向知点提问', placeholder: hint });
  const compose = form(({ text }) => act({ action: 'ask', text }), prompt,
    box('row apart', button('填入示例', () => { prompt.value = hint; prompt.focus(); }, 'plain'), submit('发送 ↑')));
  compose.dataset.pending = '知点正在查阅本课材料…';
  const model = app.state.connected && app.state.user.allowInference;
  return box('ask', box('row apart', title('问知点', 3),
    button(model ? '在线讲解已开' : '课包讲解 · 设置', app.settings, 'plain')), compose,
  p('只讨论本课内容。请勿输入个人信息。', 'muted'));
}

function ongoing(run, act) {
  const { coach } = run;
  if (coach?.status === 'invite') return invitation(run, act);
  if (coach?.activity) return probe(run, act);
  const exits = { withdraw: '小检查通过。引导已收起，回原题试一下吧。', pause: '先不加新提示。可以重试原题，或记下想问老师的问题。' };
  return box('assist',
    exits[coach?.status] && p(exits[coach.status], 'highlight'),
    !coach && !run.messages.length && p('你先试。我会对照预测和作答，有足够线索时再提醒。', 'muted'),
    button(run.messages.length ? '换个例子再练' : '给我一个小检查', () => act({ action: 'next' }), 'secondary'));
}

function panelContent(app, run, act) {
  const { phase, lesson } = run.summary;
  if (phase === 'verification') return box('independent', title('现在由你独立完成', 3),
    p('这一步会记录首次作答。提交前，提示、讲解和历史对话都会暂时收起。'));
  if (phase === 'predict') return box('intro', title('先说说你的判断', 3),
    p('试着改变左图里的数值。知点会把这次预测和下一步的作答放在一起看。'),
    p('预测不计入独立题结果。', 'muted'));
  if (app.state.user.mode === 'off') return box('intro', p('你已暂停练习帮助。'), button('调整学伴设置', app.settings, 'secondary'));
  return [latest(run), ongoing(run, act), evaluate(run, act), ask(run, act, app),
    details('查看本课要点', p(run.reading), graph(run.instrument), p(hints[lesson], 'muted'))];
}

export function companion(app, run, act) {
  const normal = run.summary.phase === 'practice';
  const badge = helper[run.coach?.status] ?? (normal ? '等你先试' : '暂不介入');
  const element = h('aside', { class: 'card companion', id: 'coach', tabindex: -1 },
    box('row apart', box('row', h('img', { src: './mark.svg', alt: '', width: 32 }), title('知点')), tag(badge, 'green')),
    panelContent(app, run, act));
  if (run.coach?.status) element.dataset.stage = run.coach.status;
  return element;
}
