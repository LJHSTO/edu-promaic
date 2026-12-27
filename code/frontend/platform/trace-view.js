import { mountInvestigation } from './lab-proof.js';
import samples from './trace-samples.js';
import { box, by, h, p, number, title } from './ui.js';
import { duration, failureLabel, nodes } from './spans.js';
import { glyph } from './symbols.js';
import { readRecords, statistics } from './trace-reader.js';

const stories = [
  ['invite', '先征求同意', '预测和作答指向同一处误解', '学生预测极限会跟着点值变成 5，回到原图后又在练习中选了 4。两次都读了点值。知点先问是否愿意核对，等学生回应。'],
  ['accept', '移点前先预测', '接受邀请后，先预测再核对', '这次邀请针对点值，程序只开放 check_point。DeepSeek 从三段材料中选了第一段，提示学生先预测。图形、选项和读数由课堂程序生成。'],
  ['switch', '切换为数表', '第一次检查没有解决疑点', '学生仍认为两侧会跟着实心点移动。知点换成前后两行数表，保留函数和取样位置，只改变中间一点。'],
  ['withdraw', '收起引导', '学生指出了唯一变化的一列', '学生指出只有 x = 1 这一列变化。知点结束这次小检查，交还原题。后面的独立题另行计分。'],
  ['independent', '独立作答', '独立题由课堂服务直接判分', '进入独立题后，服务端停用讲解、材料推荐和模型工具。首次作答会单独保留，复习和回访不会覆盖它。'],
  ['automatic', '自动备课', '教师退出后，同类误选触发备课', '另一名学生出现点值误选，达到教师授权的 1 人阈值。后台先检索本课讲解。模型读过候选片段，直接引用第 7 段提交开场问题，等教师审核。'],
  ['manual', '动手比较', '先算两组数据，再提出问题', '另一测试班的教师要求“动手比较”。检索后，模型需要再调用一次工具，读取两行真实计算结果后才能提案。教师确认后保存到草稿，另行发布。'],
  ['wait', '预测 2 · 先等一等', '预测极限仍是 2，练习却选了 4', '学生先判断挪动实心点不影响极限，回到原图却选了点值。只有这次误选指向点值，课堂先留出自查时间。'],
  ['evidence', '预测 5 · 先询问', '同样选了 4，这次先问学生', '这名学生预测极限会随实心点变成 5，回到原图又选了 4。两次判断都跟着点值走。展开下方对照，可以单独检查这次预测起了什么作用。'],
  ['prepared', '自动备课 · 加做预演', '老师离线后，模型多做了一步计算', '12 月 26 日的另一个联调班也由 1 名新增误选触发。检索原声后，模型先请求条件预演，读到计算结果才提交建议，引用例题的第 2 段讲解。']
];
const outcomes = {
  deliver: '提供帮助', withdraw: '收起引导', invite: '先询问', switch: '换个方法', wait: '继续等待', pause: '暂停',
  reflect: '邀请对照', measure: '更新数表', pending: '待审核', approved: '已写入草稿', discarded: '已放弃',
  dismiss: '结束检查', defer: '暂缓', snooze: '本题静默', illustrate: '演示操作'
};
const roles = {
  teacher: '教学备课', observe: '主动判断', requested: '学生求助', accepted: '回应邀请', feedback: '核对反馈', protected: '独立作答'
};
const routes = { local: '本地执行', online: '在线推理', protected: '暂停帮助', fallback: '降级处理' };
const text = (table, key, other) => Object.hasOwn(table, key) ? table[key] : other;
const format = n => n.toLocaleString('zh-CN');
const metrics = (label, value) => box('value', h('dt', {}, label), h('dd', {}, value));
const ms = value => format(value) + ' ms';
const spanLabel = name => text(nodes, name, '其他步骤');
const desc = {
  design_experiments: '从课件当前状态开始枚举操作，比较最坏情况下剩余的算法数。',
  choose_experiment: '按已试算的路线动态提供下一轮动作，最多三次模型调用。',
  verify_experiment: '检查工具和路线是否获准，按课件的计算规则复算。',
  read_class: '读取班级汇总、课程版本和草稿版本。学生私聊不进入备课输入。',
  choose_tool: '向模型提供本轮允许的工具与已有结果。收到工具调用后，由应用解析下一步。',
  search_openmaic: '用本课的讲解片段检索依据。引用必须来自工具返回的候选集合。',
  preview_conditions: '运行课程中的数值计算规则，返回两次操作的读数和变化项。',
  propose_lesson: '核对引用、首屏和问题。允许的写入目标只有待审核建议。',
  understand: '核对这次学习操作的上下文和学生主动填写的思路。',
  observe: '综合作答信号、学生偏好、冷却时间与剩余提醒次数，判断是否介入。',
  retrieve: '检索当前课包中与本次学习任务相关的材料。',
  plan: '在允许的活动和讲解方式中选择下一步，核对工具参数和引用。',
  execute: '执行活动，返回由课堂程序生成的图形、读数或选项。',
  probe: '根据本次检查的回答，决定换一种检查方式还是收起引导。',
  measure: '按新的取样间隔重算两侧读数。'
};

const counterparts = {
  wait: ['evidence', '换成预测 5 的另一名学生'],
  evidence: ['wait', '看预测 2 的另一名学生'],
  automatic: ['prepared', '另一个班的自动备课多做了哪一步？'],
  prepared: ['automatic', '对照直接提案的两轮自动备课'],
  invite: ['evidence', '另一次邀请中，去掉预测会怎样？']
};

function comparisonLink(index) {
  const pair = counterparts[stories[index][0]];
  return pair ? h('a', { class: 'counterpart', href: '#' + pair[0] }, pair[1] + ' →') : null;
}

function timingBar(step, total) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'bar');
  const bar = document.createElementNS(svg.namespaceURI, 'line');
  const position = value => Math.min(100, value * 100 / (total || 1)) + '%';
  const line = { x1: position(step.start), y1: '50%', x2: position(step.start + step.ms), y2: '50%' };
  for (const [key, value] of Object.entries(line)) bar.setAttribute(key, value);
  svg.append(bar);
  return svg;
}

function stepDetail(step, row) {
  const bad = step.status !== 'ok';
  const picking = step.name === 'choose_tool' || step.name === 'plan';
  const style = bad ? 'miss' : picking ? 'choice' : 'work';
  const hint = text(desc, step.name, '课堂应用执行了这一步。');
  return h('details', { class: 'step ' + style },
    h('summary', {}, glyph('down', 14), box('label', h('strong', {}, spanLabel(step.name)), h('code', {}, step.name)),
      timingBar(step, row.ms), h('span', { class: 'time' }, ms(step.ms))),
    p('开始于 ' + ms(step.start) + '。' + hint + (bad ? '本步未完成，' + failureLabel(step.status) + '。' : ''), 'explain'));
}

function timeline(row) {
  if (!row.spans.length) return box('noGraph', title('课堂服务直接处理', 3),
    p(row.origin === 'protected' ? '检查独立题权限 → 判分 → 安排复习' : '本次记录没有图节点计时。'));
  return box('timeline', box('chart-head', title('节点时间轴', 3), h('span', {}, '展开节点查看职责')),
    box('axis', h('span', {}, '0 ms'), h('span', {}, ms(row.ms / 2)), h('span', {}, ms(row.ms))),
    row.spans.map(step => stepDetail(step, row)));
}

function countTokens(value) {
  if (value.calls && !value.metered) return '未报告';
  return format(value.tokens) + (value.metered < value.calls ? '（部分）' : '');
}

function inference(item, i) {
  const mode = item.protocol === 'tools' ? 'Function Calling' : 'JSON';
  const usage = item.usage ? '输入 ' + format(item.usage.input) + ' · 输出 ' + format(item.usage.output) : '用量未报告';
  const detail = item.attempted ? usage : '未发起推理';
  const error = item.result !== 'ok' && h('span', { class: 'error' }, failureLabel(item.result));
  return box('model', h('strong', {}, number(i + 1)), box('model-detail',
    h('b', {}, item.model ?? '模型网关'), h('small', {}, mode)), h('span', {}, detail), h('code', {}, ms(item.ms)), error);
}

function callInfo(row) {
  if (!row.calls.length) return null;
  return box('models', title('模型网关', 3), row.calls.map(inference));
}

function profileLabel(row) {
  if (row.experiment) return '学生端 · 实验选路';
  return row.origin === 'teacher' ? '教师端 · 工具调用循环' : '学生端 · 条件路由';
}

function heading(row, index, imported) {
  const badge = profileLabel(row);
  const paradigm = row.origin === 'protected' ? '学生端 · 独立判分' : badge;
  const label = roles[row.origin] + ' · ' + text(outcomes, row.status, '完成操作');
  const next = row.origin === 'protected' ? '独立题暂停帮助' : label;
  const summary = statistics([row]);
  const description = row.fallback ? '当前记录已降级，原因是' + failureLabel(row.fallback) + '。' : '';
  return box('piece',
    box('eyebrow', glyph('nodes', 19), paradigm, h('span', {}, routes[row.route])),
    h('h2', { id: 'eventTitle' }, imported ? next : stories[index][2]),
    imported ? description && p(description) : p(stories[index][3]),
    !imported && comparisonLink(index),
    h('dl', { class: 'metrics' }, metrics('服务端用时', ms(row.ms)), metrics('模型请求', summary.calls + ' 次'),
      metrics('已报告 tokens', countTokens(summary))));
}

function evidenceInfo({ timing, status }) {
  if (!timing?.signals?.length) return null;
  const names = { prediction: '本次预测', rationale: '这次理由', prior: '往次学习记录', confidence: '信心选择' };
  const action = value => text(outcomes, value, '其他操作');
  return box('omissions', title('少一条线索，会怎样？', 3),
    p('作答时逐项移除一条线索，保留其余条件。展开查看当时保存的结果。', 'muted'),
    timing.signals.map(item => h('details', {},
      h('summary', {}, '只去掉' + names[item.signal]),
      p('原判断为“' + action(status) + '”，去掉后' + (status === item.status ? '仍为' : '改为') + '“' + action(item.status) + '”。'),
      item.reason && h('code', {}, item.reason))));
}

function policyInfo({ timing }) {
  if (!timing) return null;
  const modes = { early: '一次误选就问', repeat: '等学生再试', balanced: '结合多条线索' };
  return box('models', title('同一次作答，换个提醒偏好', 3),
    p('观察值、冷却和授权保持不变。下表为提交时保存的策略对照。', 'muted'),
    timing.variants.map(item => box('policy',
      h('span', {}, modes[item.evidence], item.evidence === timing.current && h('b', {}, '实际')),
      h('strong', {}, text(outcomes, item.status, '其他操作')), h('code', {}, item.reason ?? '—'))));
}

function trialInfo({ experiment }) {
  if (!experiment) return null;
  const values = [
    ['记录组数', experiment.samples], ['相符算法', experiment.compatible], ['一步试算', experiment.firstMoves],
    ['原步数', experiment.previousLength], ['新步数', experiment.nextLength], ['选定路线', experiment.selected]
  ];
  return box('refs', values.filter(([, n]) => n != null).map(([label, value]) => [p(label), h('code', {}, value)]),
    experiment.tries.map(name => h('code', {}, name)));
}

function references(row) {
  const items = [];
  const cues = { predict: '先预测再核对', locate: '定位观察对象', contrast: '比较条件' };
  if (row.fn) items.push(p('调用工具'), h('code', {}, row.fn));
  if (row.cue) items.push(p('观察方式'), h('code', {}, cues[row.cue]));
  if (row.source) items.push(p('引用材料'), h('code', {}, row.source));
  if (row.trigger != null) items.push(p('观察触发'), h('code', {}, row.trigger + ' 人'));
  return items.length ? box('refs', items) : null;
}

function label(row, index, imported) {
  if (!imported) return stories[index][1];
  if (row.origin === 'protected') return '独立作答';
  return roles[row.origin] + ' · ' + text(outcomes, row.status, '已处理');
}

function detail(row, index, imported) {
  by('record').replaceChildren(heading(row, index, imported),
    box('measurements', evidenceInfo(row), timeline(row), policyInfo(row), trialInfo(row), references(row), callInfo(row)));
  by('announcement').textContent = by('eventTitle').textContent + '，服务端用时 ' + ms(row.ms);
}

function listItem(row, index, imported) {
  const name = label(row, index, imported);
  const attrs = imported ? { type: 'button' } : { href: '#' + stories[index][0] };
  return h(imported ? 'button' : 'a', { ...attrs, class: 'item', 'data-row': index },
    h('span', {}, number(index + 1)), h('strong', {}, name), h('code', {}, duration(row.ms)));
}
function sampleHeading(index) {
  if (index === 0) return '学生端 · 从预测到独立作答';
  if (index === 5) return '教师端 · 自动与手动备课';
  if (index === 7) return '12 月 26 日 · 另一个班';
  return null;
}

function table(rows, imported) {
  const items = [];
  const options = [];
  rows.forEach((row, index) => {
    const section = !imported && sampleHeading(index);
    if (section) items.push(h('h2', {}, section));
    items.push(listItem(row, index, imported));
    options.push(h('option', { value: index }, number(index + 1) + '　' + label(row, index, imported) + '　' + duration(row.ms)));
  });
  by('selector').replaceChildren(...options);
  by('queue').replaceChildren(...items);
}

function showStats(rows) {
  const summary = statistics(rows);
  return h('dl', { class: 'totals' }, metrics('记录数', rows.length), metrics('执行 P95', ms(summary.p95)),
    metrics('降级处理', summary.fallbacks), metrics('推理请求', summary.calls), metrics('已报告 tokens', countTokens(summary)));
}

let local = null;
let upload = 0;
let last = 1;
let first = true;

function pick(index) {
  const imported = local != null;
  by('selector').value = index;
  for (const item of by('queue').querySelectorAll('.item')) {
    if (Number(item.dataset.row) === index) item.setAttribute('aria-current', 'true');
    else item.removeAttribute('aria-current');
  }
  detail((local ?? samples)[index], index, imported);
}

function draw() {
  const imported = local != null;
  by('reset').hidden = !imported;
  by('stats').hidden = !imported;
  by('stats').replaceChildren(...(imported ? [showStats(local)] : []));
  by('scope').textContent = imported ? '本机文件 · 按导出顺序排列，统计由当前文件重算'
    : '2026 年 12 月 20 日与 26 日 · 三个联调班的模拟账号记录';
  table(local ?? samples, imported);
  pick(imported ? 0 : last);
}

function reset() {
  upload++;
  local = null;
  by('localFile').value = '';
  by('fileError').hidden = true;
  draw();
}

function showPanels(hash, architecture) {
  const experiment = hash === 'experiment';
  const proof = by('proofPanel');
  if (experiment && !proof.firstChild) mountInvestigation(proof);
  proof.hidden = !experiment;
  by('archPanel').hidden = !architecture;
  by('tracePanel').hidden = architecture || experiment;
  by('systemTab').setAttribute('aria-current', architecture ? 'page' : 'false');
  by('proofTab').setAttribute('aria-current', experiment ? 'page' : 'false');
  by('runTab').setAttribute('aria-current', architecture || experiment ? 'false' : 'page');
}

function navigate() {
  const hash = location.hash.slice(1);
  const architecture = hash === 'architecture';
  const index = stories.findIndex(row => row[0] === hash);
  const changing = by('archPanel').hidden === architecture;
  showPanels(hash, architecture);
  if (index >= 0) {
    last = index;
    if (local) reset();
    else pick(last);
  }
  if (first || changing || index < 0) window.scrollTo(0, 0);
  first = false;
}

async function loadFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const current = ++upload;
  by('fileError').hidden = true;
  event.target.value = '';
  const large = file.size > 1024 * 1024;
  try {
    if (large) throw new RangeError();
    const rows = readRecords(await file.text());
    if (current !== upload) return;
    local = rows;
    draw();
  } catch {
    if (current !== upload) return;
    by('fileError').textContent = large ? '文件超过 1 MB，请选择教师端直接导出的 JSON。' :
      '无法读取这份文件。请从教师端“智能体运行”导出含 1 至 100 条记录的 JSON。';
    by('fileError').hidden = false;
  }
}

by('open').addEventListener('click', () => by('localFile').click());
by('localFile').addEventListener('change', loadFile);
by('reset').addEventListener('click', () => { reset(); by('open').focus(); });
by('selector').addEventListener('change', event => {
  const index = Number(event.target.value);
  if (local) pick(index);
  else location.hash = stories[index][0];
});
by('queue').addEventListener('click', event => {
  const item = event.target.closest('button[data-row]');
  if (item) pick(Number(item.dataset.row));
});
window.addEventListener('hashchange', navigate);
window.addEventListener('pagehide', reset);
draw();
navigate();
