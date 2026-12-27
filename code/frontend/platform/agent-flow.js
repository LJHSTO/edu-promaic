import { box, button, h, p, showDialog, tag } from './ui.js';
import { glyph } from './symbols.js';
import { callList, duration } from './spans.js';

// Only coordinates and labels live here. Available edges are exported from
// the compiled StateGraph. The highlighted walk uses recorded node visits.
const tutor = {
  height: 393, nodes: {
    __start__: [69, 46, '学习事件'], understand: [222, 46, '检查思路'], observe: [404, 46, '判断时机'],
    retrieve: [117, 152, '检索材料'], plan: [117, 253, '选择工具'], execute: [117, 354, '执行活动'],
    probe: [346, 152, '核对反馈'], measure: [556, 152, '重算数表'], __end__: [556, 354, '返回课堂']
  },
  paths: {
    '__start__/understand': 'M125 46H149', 'understand/observe': 'M291 46H330',
    'observe/retrieve': 'M383 79V98H117V115', 'observe/probe': 'M404 79V107H346V115',
    'observe/measure': 'M429 79V98H556V115', 'observe/__end__': 'M473 46H702V354H617',
    'retrieve/plan': 'M117 185V216', 'plan/execute': 'M117 286V317',
    'execute/__end__': 'M186 354H495', 'measure/__end__': 'M556 185V317',
    'probe/__end__': 'M346 185V253H521V317'
  }
};
const lesson = {
  height: 232, nodes: {
    __start__: [71, 90, '备课任务'], decide: [259, 90, '选工具与参数'], act: [485, 90, '执行并核对'], __end__: [675, 90, '交教师审核']
  },
  paths: {
    '__start__/decide': 'M127 90H185', 'decide/act': 'M328 90H411', 'act/__end__': 'M554 90H614',
    'act/decide': 'M485 123V186H259V127'
  }
};

const investigation = {
  height: 300,
  nodes: {
    __start__: [69, 48, '实验读数'], design: [244, 48, '搜索候选'], choose: [465, 48, '选择下一步'],
    execute: [465, 221, '执行并核对'], __end__: [672, 221, '返回课堂']
  },
  paths: {
    '__start__/design': 'M124 48H171', 'design/choose': 'M312 48H392',
    'design/__end__': 'M244 79V276H672V258', 'choose/__end__': 'M533 48H672V184',
    'choose/execute': 'M435 79V184', 'execute/choose': 'M492 190V84', 'execute/__end__': 'M533 221H611'
  }
};

function svg(name, attrs, ...items) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  el.append(...items);
  return el;
}

function marker(active) {
  return svg('marker', { id: 'flow-tip-' + active, markerWidth: 8, markerHeight: 8, refX: 6, refY: 4,
    viewBox: '0 0 8 8', orient: 'auto' }, svg('path', { d: 'M0 1L6 4L0 7Z', fill: active ? '#445bdd' : '#bac6de' }));
}

function node([key, [x, y, caption]], visits) {
  const end = key.startsWith('__');
  const width = end ? 110 : 136;
  const count = visits.filter(value => value === key).length;
  const active = count > 0;
  const sub = count > 1 ? key + ' × ' + count : key;
  const name = svg('text', { x, y: end ? y + 5 : y - 3, 'text-anchor': 'middle' }, caption);
  const group = svg('g', { class: (active ? 'visited' : 'bypassed') + (end ? ' terminal' : '') },
    svg('rect', { x: x - width / 2, y: y - 31, width, height: 62, rx: end ? 31 : 12 }), name);
  if (!end) group.append(svg('text', { x, y: y + 18, class: 'node-id', 'text-anchor': 'middle' }, sub));
  return group;
}

function diagram(layout, edges, visits) {
  const segments = visits.slice(1).map((to, i) => visits[i] + '/' + to);
  const chart = svg('svg', { viewBox: '0 0 746 ' + layout.height, 'aria-hidden': 'true' },
    svg('defs', {}, marker(true), marker(false)));
  for (const edge of edges) {
    const key = edge.join('/');
    const active = segments.includes(key);
    if (layout.paths[key]) chart.append(svg('path', { d: layout.paths[key], class: active ? 'on-path' : 'off-path',
      'marker-end': 'url(#flow-tip-' + active + ')' }));
  }
  for (const entry of Object.entries(layout.nodes)) chart.append(node(entry, visits));
  return h('div', { class: 'decision-graph', tabindex: 0, role: 'region', 'aria-label': '分支路径图，窄屏可横向滚动' }, chart);
}

function planningVisits(row) {
  const result = ['__start__'];
  for (const span of row.spans) {
    if (span.name === 'read_class') continue;
    if (span.name === 'choose_tool') result.push('decide');
    else result.push('act');
  }
  return [...result, '__end__'];
}

function specFor(row, graphs) {
  if (row.experiment) {
    const phases = { design_experiments: 'design', choose_experiment: 'choose', verify_experiment: 'execute' };
    return { layout: investigation, edges: graphs.experiment, name: '对照实验选路',
      visits: ['__start__', ...row.spans.map(span => phases[span.name]).filter(Boolean), '__end__'],
      info: '先枚举可行操作。在线模型可预演两条路线、选用已试算的路线或暂缓。课内计算器可以直接返回已核验的建议。' };
  }
  const planning = row.origin === 'teacher';
  const layout = planning ? lesson : tutor;
  const edges = planning ? graphs.planning : graphs.tutor;
  const visits = planning ? planningVisits(row) : ['__start__', ...row.spans.map(span => span.name), '__end__'];
  const name = planning ? '备课工具循环' : '主动学伴决策图';
  const info = planning ? '每轮把工具结果交回模型，最多四轮。课程草稿由教师确认后写入。' :
    '课堂事件启动一次判断。本步结束后，学生下一次操作会携带已保存的进度继续。';
  return { layout, edges, visits, info, name };
}

function view(row, graphs) {
  const { layout, edges, visits, info, name } = specFor(row, graphs);
  const label = visits.map(key => layout.nodes[key]?.[2]).join(' → ');
  showDialog(name, box('diagram-panel',
    box('row apart', box('row', tag('LangGraph'), h('strong', {}, duration(row.ms))), h('small', {}, '蓝色为本次执行路径')),
    diagram(layout, edges, visits), p(label, 'route-description'), p(info, 'muted'), callList(row)));
}

export function flowButton(row, graphs) {
  if (!row.spans.length || (row.origin === 'teacher' && (row.fallback || !row.calls.length))) return null;
  return button([glyph('nodes', 16), '查看执行路径'], () => view(row, graphs), 'secondary graph-button');
}
