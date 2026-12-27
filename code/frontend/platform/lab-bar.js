import { box, button, by, details, form, h, input, label, p, selection, showDialog, submit } from './ui.js';
import { captureMode, editPosition, labEvent, saveReading } from './lab-stream.js';

const objectives = {
  chain: { discover: '检验链式法则里的乘号', outer: '只求外层导数行吗？', sum: '把两层导数相加行吗？',
    height: '函数值就是导数吗？', free: '自由探索，只记录读数' },
  derivative: { target: '用割线估计指定点的斜率', rise: '只看纵向变化够吗？', free: '自由探索，只记录读数' }
};
const quantities = { outer: '外层导数 2kx', inner: '内层导数 k', input: '输入 x', middle: '内层输出 kx', output: '复合函数值 (kx)²' };
const operators = { plus: '相加', minus: '相减（前者减后者）', times: '相乘', average: '取平均值' };

function onlineSettings(app, run, apply) {
  if (!app.state.connected) return p('本次使用课程内置计算器。', 'muted');
  if (!app.state.user.allowInference) return box('row', p('在线选路与文字猜想已关闭。', 'muted'),
    button('调整在线讲解权限', () => app.settings(), 'plain'));
  const enabled = run.experiment.online;
  return box('lab-permission',
    button(enabled ? '改用本地选路' : '本节启用在线选路', () => apply('labOnline', { enabled: !enabled }), 'secondary'),
    p('在线时，模型最多分三次调用工具。只提供目标、最近四组读数、讲解偏好和候选实验。超时后由课程计算器接手。', 'muted'));
}

function ownRule(app, apply) {
  const allowed = app.state.user.allowInference && app.state.connected;
  const words = allowed && form(({ claim }) => apply('labRule', { claim }),
    label('写下你的猜想', input('claim', { maxlength: 120, minlength: 2, autocomplete: 'off', placeholder: '例如，把内层和外层的导数取平均' }),
      '只将这句话发送给在线模型，应用不保存原文。下一步由你确认算式。'),
    submit('请知点转成算式', 'secondary'));
  if (words) words.dataset.pending = '知点正在转写你的猜想…';
  const manual = form(formula => apply('labCompose', { formula }),
    box('lab-formula', label('第一个量', selection('first', quantities, 'outer')),
      label('第二个量', selection('second', quantities, 'inner')),
      label('运算', selection('operator', operators, 'average'))), submit('核对算式', 'secondary'));
  const panel = details('提出自己的算法', words, p('也可以直接选两个量，组合成一个算式。', 'muted'), manual);
  if (allowed) panel.open = true;
  return panel;
}

function objectiveForm(run, apply) {
  const { goal } = run.experiment;
  const { lesson } = run.summary;
  const type = selection('goal', objectives[lesson], goal.kind);
  const point = input('target', { type: 'number', step: 0.05, min: -2.5, max: 2.5, value: goal.target ?? 1 });
  const target = label('目标位置', point);
  function refresh() {
    point.disabled = target.hidden = type.value !== 'target';
  }
  type.onchange = refresh;
  refresh();
  return form(data => apply('labTarget', { goal: data.goal, target: point.disabled ? undefined : Number(data.target) }),
    box('lab-pick', label('选择要检验的想法', type), target, submit('开始新一组')),
    p('更换目标会清空当前表格，课件位置保持不变。你也可以保留同一目标重新记录。', 'muted'));
}

export function labSettings(app, run) {
  const apply = async (action, fields) => {
    await labEvent(app, run, action, fields);
    by('modal').close();
  };
  const help = app.state.user.mode !== 'off';
  showDialog('设置实验', box('lab-settings', objectiveForm(run, apply),
    help && run.summary.lesson === 'chain' && ownRule(app, apply), help && onlineSettings(app, run, apply)));
}

export function questionFor(run) {
  const { goal } = run.experiment;
  if (goal.kind === 'target') return '估算 x = ' + goal.target + ' 处的斜率';
  return goal.label ?? objectives[run.summary.lesson][goal.kind];
}

function numberControl(run, field, index) {
  const k = field === 'k';
  const value = run.parameters[run.scene + '-' + index] ?? run.experiment.initial[index];
  return h('label', { class: 'lab-var' }, h('b', {}, field), h('input', {
    type: 'number', min: k ? 0.1 : -3, max: k ? 5 : 3, step: k ? 0.1 : 0.05, value, required: true,
    autocomplete: 'off', 'aria-label': '课件参数 ' + field, oninput: editPosition
  }));
}

export function syncLabBar(run) {
  if (!run.experiment || !by('lab-bar')) return;
  by('lab-objective').textContent = questionFor(run);
  by('lab-status').textContent = run.experiment.total ? '已记 ' + run.experiment.total + ' 组' : '先记一组数';
}

export function labBar(app, run) {
  const { fields, total } = run.experiment;
  const controls = form(saveReading, fields.map((field, i) => numberControl(run, field, i)), submit('记下读数'));
  controls.className = 'lab-numbers';
  return h('section', { class: 'lab-bar', id: 'lab-bar', 'aria-label': '实验控制台' },
    box('lab-aim',
      h('strong', { id: 'lab-objective' }, questionFor(run)),
      button('设置实验', () => labSettings(app, run), 'plain', { 'aria-label': '设置实验' })),
    controls,
    box('lab-save', h('small', { id: 'lab-status', role: 'status' }, total ? '已记 ' + total + ' 组' : '先记一组数'),
      h('label', {}, h('input', { type: 'checkbox', checked: true, onchange: e => captureMode(e.target.checked) }), '拖动后自动记数')));
}
