import { api, box, button, by, check, form, h, label, notify, p, selection, showDialog, submit, tag, title } from './ui.js';
import { inferenceOption } from './auth.js';
import { glyph } from './symbols.js';

const goals = { course: '优先完成课堂任务', review: '优先复习到期内容', independent: '多留时间独立尝试' };
const defaults = { evidence: 'balanced', mode: 'ask', pace: 'normal', approach: 'hint', surface: 'panel',
  after: 'choose', goal: 'course', memory: true, allowInference: false };
const dimensions = [
  ['evidence', '判断依据', { balanced: '结合预测、操作与作答', early: '一次误选就问我', repeat: '等我再试一次' }],
  ['mode', '介入方式', { ask: '先问我是否需要', auto: '适时给出帮助', manual: '我提问时再答', off: '暂停帮助' }],
  ['pace', '提醒间隔', { normal: '至少一分钟', 'more-time': '至少两分钟' }],
  ['approach', '怎么讲', { hint: '先给一条线索', steps: '分步骤引导', worked: '先看一个例子' }],
  ['surface', '显示位置', { beside: '放在当前题目旁', panel: '放在助教面板' }],
  ['after', '检查之后', { choose: '让我自己选', resume: '回到原题', more: '再练一次' }]
];

export function preferenceLabel(user, name) {
  const row = dimensions.find(item => item[0] === name);
  return row[2][user[name] ?? defaults[name]];
}

function field([key, name, choices], values) {
  const cells = Object.entries(choices).map(([value, text]) =>
    h('label', { class: 'pref-cell' }, h('input', { type: 'radio', value, name: key, checked: value === values[key] }), text));
  return h('fieldset', { class: 'pref-row' }, h('legend', {}, name), box('pref-options', cells));
}

function policy(values) {
  if (values.mode === 'off') return ['只保留课件与练习', '知点暂停响应。你可以随时回来重新开启。'];
  if (values.mode === 'manual') return ['你开口，我再帮忙', '你可以问当前页、请我换个例子，或一起算一张表。'];
  const slow = values.pace === 'more-time' || values.goal === 'independent';
  const wait = slow || values.evidence === 'repeat';
  const heading = wait ? '给你一次自查的机会' : values.evidence === 'early' ? '出现一次误选时' : '两条线索指向同一处时';
  return [heading, values.mode === 'ask' ? '要一起看看点两侧的趋势吗？' : '反复卡住时，我会直接给一个小检查。'];
}

function preview(values) {
  const [headline, example] = policy(values);
  const proactive = ['ask', 'auto'].includes(values.mode);
  const sample = values.mode === 'ask' && box('row', tag('先让我试试'), tag('一起看看'));
  const labels = ['approach', 'surface', 'after'].map(name => preferenceLabel(values, name));
  const limit = values.pace === 'more-time' || values.goal === 'independent' ? '至少两分钟' : '至少一分钟';
  return [box('pref-label', glyph('play'), '你的帮助预览'), title(headline), box('card pref-sample', p(example), sample),
    values.mode !== 'off' && labels.map(text => box('preview-line', glyph('check', 16), text)),
    proactive && p('练习中每题最多主动提醒两次，间隔' + limit + '。独立检查时知点会收起提示。', 'muted')];
}

function labPreview(values) {
  const count = values.goal === 'independent' || values.pace === 'more-time' ? 3 :
    { balanced: 2, early: 1, repeat: 3 }[values.evidence];
  if (!['ask', 'auto'].includes(values.mode)) return [];
  return p('在对照实验中，至少记下 ' + count + ' 组不同的数。多种算法仍给出相同结果时，知点才会考虑介入。', 'muted');
}

function preferenceChanges(before, after) {
  const rows = dimensions.filter(([name]) => before[name] !== after[name])
    .map(([name, label]) => label + '　' + preferenceLabel(before, name) + ' → ' + preferenceLabel(after, name));
  if (before.goal !== after.goal) rows.push('学习安排　' + goals[after.goal]);
  if (before.memory !== after.memory) rows.push(after.memory ? '参考过去的作答安排复习' : '暂停跨课记忆，保留已有记录');
  if (before.allowInference !== after.allowInference) rows.push(after.allowInference ? '将启用在线讲解' : '仅使用课内材料');
  if (!rows.length) return [];
  return [box('pref-change', title('保存后会改变', 3), rows.map(text => p(text)))];
}

function toValues(data) {
  return { ...data, memory: Boolean(data.memory), allowInference: Boolean(data.allowInference) };
}

export function preferences(app, modal = false, origin) {
  const previewPanel = box('card preview-card');
  const fields = box('card preferences-list');
  const values = { ...defaults, ...app.state.user };
  const refresh = () => {
    const next = toValues(Object.fromEntries(new FormData(editor)));
    previewPanel.replaceChildren(...[...preview(next), labPreview(next), ...preferenceChanges(values, next)].flat().filter(Boolean));
  };
  function render(data) {
    fields.replaceChildren(...dimensions.map(row => field(row, data)),
      label('下一步安排', selection('goal', goals, data.goal)),
      check('允许知点参考过去的作答来推荐复习、调整提醒。', 'memory', data.memory),
      inferenceOption(app, data.allowInference, false));
  }
  const save = async data => {
    const next = toValues(data);
    await api('/settings', next);
    Object.assign(app.state.user, next);
    if (modal) {
      by('modal').close();
      await app.updateStudy();
      const ask = origin === 'ask' && document.querySelector('[data-settings="ask"]');
      (ask || document.querySelector('[data-pane="prefs"]'))?.focus();
    } else await app.home(app.selected);
    notify('偏好已保存，当前课程已使用新设置。');
  };
  const editor = form(save, box('pref-layout', fields, previewPanel));
  render(values);
  const buttons = box('row', button('恢复默认设置', () => { render(defaults); refresh(); }, 'secondary'), submit(['保存偏好', glyph('check', 16)]));
  editor.prepend(box('section-heading', box('grow', title('你希望知点怎样帮你？', modal ? 3 : 1),
    p('随时调整，已提交的作答和课件进度会保留。', 'muted')), buttons));
  editor.onchange = refresh;
  refresh();
  return box(modal ? 'pref-dialog' : 'page preferences', editor);
}

export function openPreferences(app, origin) {
  if (app.state.user.role === 'teacher') return app.account();
  if (!app.current) return app.home({ ...app.selected, page: 'prefs' });
  showDialog('帮助偏好', preferences(app, true, origin));
}
