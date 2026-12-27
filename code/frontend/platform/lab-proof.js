import recorded from './lab-traces.js';
import { box, h, p, selection, title } from './ui.js';
import { assess, experiments, readExperiment, ruleName, predictions } from './experiment-space.js';
import { designExperiments, verifyPlan } from './experiment-search.js';

const cases = [
  ['改一次就够', 'single'], ['起点换成零', 'bridge'], ['学生已经分开', 'separate'], ['学生提出取平均', 'new-rule']
];
const goals = {
  discover: '课件公式与三种备选算法', outer: '只求外层导数', sum: '把两层导数相加',
  height: '直接用函数值', custom: '取两层导数的平均值'
};
const trace = name => recorded.cases.find(item => item.name === name);
const target = kind => kind === 'custom' ? { kind, formula: { first: 'outer', operator: 'average', second: 'inner' } } : { kind };
const fmt = n => n.toLocaleString('zh-CN');
const choose = (text, fn, attrs = {}) => h('button', { type: 'button', onclick: fn, ...attrs }, text);
const field = (text, input) => h('label', {}, h('span', {}, text), input);

function table(columns, body) {
  const label = columns[0] === '数据' ? '对应算法的读数' : '试算范围';
  return h('div', { class: 'proof-scroll', role: 'region', tabindex: 0, 'aria-label': label + '，窄屏可横向滚动' }, h('table', {}, h('thead', {}, h('tr', {}, columns.map(name => h('th', { scope: 'col' }, name)))),
    h('tbody', {}, body.map(row => h('tr', {}, row.map((value, i) => i ? h('td', {}, value) : h('th', { scope: 'row' }, value)))))));
}

function design({ checked }) {
  return table(['实验操作', '尝试次数', '能区分'], checked.map(row => [
    (row.depth === 1 ? '只改 ' : '两步，先改 ') + row.first, fmt(row.examined), fmt(row.useful)
  ]));
}

function explain(path, only) {
  if (!path) return [only ? '只改 ' + only + ' 无法区分' : '当前实验不能区分这些算法', '在允许的刻度里，课件显示的两位小数始终相同。'];
  if (path.visits.length === 2) return ['从这里要走两步', '只改一个量时，算法给出的结果始终相同。先移动一个量，为下一步创造条件。'];
  return ['只需改一次 ' + path.visits[0].axis, '本地先选能缩小最大分组的条件。在同样有效的方案里，保留好口算或移动距离小的数。'];
}

function pathTable(goal, rules, rows, path) {
  const visible = [...rows.map((row, i) => ({ label: '记录 ' + (i + 1), input: row.input,
    values: predictions('chain', goal, row.input, rules) })),
  ...(path?.visits.map((row, i) => ({ ...row, label: '试算 ' + (i + 1) })) ?? [])];
  return table(['数据', 'k', 'x', ...rules.map(key => ruleName(key, goal))],
    visible.map(row => [row.label, ...row.input, ...row.values.map(value => value.toFixed(2))]));
}

function solution(pairs, goal, only) {
  const rows = pairs.map(pair => readExperiment('chain', pair, goal));
  const assessment = assess('chain', goal, rows);
  const request = { lesson: 'chain', rows, goal, assessment, only };
  const { rules } = assessment;
  if (rules.length === 1) {
    const start = goal.kind === 'discover' ? ['product', 'outer', 'sum', 'height'] : ['product', goal.kind];
    return [title('现有读数已经够用'), p('备选算法都和至少一组记录不同。知点不再提出实验。'), pathTable(goal, start, rows)];
  }
  const result = designExperiments(request);
  const path = result.options.length ? verifyPlan(request, result.options[0]) : null;
  const [heading, detail] = explain(path, only);
  return [title(heading), p(detail), pathTable(goal, rules, rows, path), design(result)];
}

function receipt(record) {
  if (!record) return [p('已改动实验条件。这里按课堂算法重新计算，没有调用模型。', 'muted')];
  if (!record.calls) return [title('在线联调时，模型调用为 0 次', 3), p('两组数据已能区分这些算法，流程在选路之前结束。')];
  const trial = record.result.map(([point, values]) => '(' + point.join(', ') + ') 得到 ' + values.join(' 与 '));
  const events = record.history.map(([name, id]) => (name === 'preview_experiment' ? '试算 ' : '采用 ') + id.toUpperCase());
  const note = record.name === 'new-rule' ? '含 1 次文字转写。' : '';
  return [title('在线联调记录', 3), h('strong', {}, events.join('　→　')), p(trial.join('，再在') + '。'),
    p(record.model + ' · 共 ' + record.calls + ' 次调用。' + note + '服务端选路耗时 ' + fmt(record.ms) + ' ms。', 'muted')];
}

function number(name, k) {
  return h('input', { type: 'number', 'aria-label': name, step: k ? '0.1' : '0.05', min: k ? '0.1' : '-3', max: k ? '5' : '3', required: true });
}

function editLine(i, fields) {
  const name = '记录 ' + (i + 1);
  return box('proof-line', h('strong', {}, name),
    ...['k', 'x'].map((s, n) => {
      const input = number(name + ' 的 ' + s, n === 0);
      fields.push(input);
      return field(s, input);
    }));
}

export function mountInvestigation(root) {
  const fields = [];
  const objective = selection('objective', goals, 'discover');
  const limit = selection('limit', { both: '每一步只改一个量', k: '只允许改变 k', x: '只允许改变 x' }, 'both');
  const result = h('section', { class: 'proof-result', 'aria-live': 'polite' });
  const saved = box('proof-receipt');
  const group = box('proof-buttons');
  const controls = box('proof-edit', field('用课件公式对照', objective), editLine(0, fields), editLine(1, fields),
    field('操作约束', limit), p('k 取 0.1 至 5，步长 0.1。x 取 −3 至 3，步长 0.05。', 'muted'));
  function calculate(record) {
    saved.replaceChildren(...receipt(record));
    const pairs = [[fields[0].valueAsNumber, fields[1].valueAsNumber], [fields[2].valueAsNumber, fields[3].valueAsNumber]];
    if (!pairs.every(experiments.chain.valid)) return result.replaceChildren(p('请按课件刻度输入两行数。'));
    if (pairs[0].every((n, i) => n === pairs[1][i])) return result.replaceChildren(p('两组数完全相同，先改变一个量。'));
    result.replaceChildren(...solution(pairs, target(objective.value), limit.value === 'both' ? undefined : limit.value));
  }
  function use(name) {
    for (const button of group.children) button.setAttribute('aria-pressed', String(button.dataset.entry === name));
    const record = trace(name);
    if (record) {
      objective.value = name === 'new-rule' ? 'custom' : 'discover';
      limit.value = 'both';
      record.readings.flat().forEach((x, i) => { fields[i].value = String(x); });
    }
    calculate(record);
  }
  controls.addEventListener('input', () => use(null));
  group.append(...cases.map(([label, name]) => choose(label, () => use(name), { 'data-entry': name })));
  const proof = box('proof-main', controls, result);
  root.replaceChildren(box('heading', box('', h('h1', { id: 'proof-title' }, '换一组数，知点会怎么选？'),
    p('内层 g(x) = kx，外层 f(u) = u²。复合导数为 2kx × k。试算沿用课堂代码，在本页完成。', 'muted')),
    h('a', { href: './', class: 'action' }, '去课堂做实验 ↗')),
  group, proof, saved, p('表中按两位小数重算，只展示数学判断。课堂还会核对介入偏好和时机。联调数据来自 ' +
    recorded.date + ' 的合成测试班。', 'muted proof-note'),
  h('a', { href: 'https://github.com/LJHSTO/edu-promaic/tree/main/tests/investigation', target: '_blank', rel: 'noreferrer' },
    '核对对照条件和调用记录 ↗'));
  use('single');
}
