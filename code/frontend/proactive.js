import { byId, makeCitation } from './classroom-ui.js';

const titles = {
  point: '一起移一个点，看看两边？',
  gap: '要不要看看空缺处的两侧？',
  domain: '换个式子，检查约分条件？',
  contrast: '一起找出要观察的位置？'
};
const descriptions = {
  CROSS_TASK_MATCH: {
    point: '图上你选了“跟着变成 2”，这道题又选了 f(5) 的值。我们把点上的值和两侧的趋势分开看。',
    gap: '图上你选了“极限不存在”，算式题也做了同样的判断。我们看看中间缺一个点时，两边会发生什么。'
  },
  REPEATED_PATTERN: {
    point: '连续两次都选了题目给出的单点取值。先在另一张图上做一次比较。',
    gap: '你两次都认为极限不存在。先核对分母为零能告诉我们什么。'
  },
  REPRESENTATION_GAP: { domain: '图上的判断正确，到了算式题却反复选了点值。换一组数，检查什么时候可以约分。' },
  OSCILLATION: { contrast: '你在两个不同的选项间来回尝试。我们先确认判断极限需要观察哪些位置。' }
};
const stateLabels = {
  invited: '想和你核对一步', check: '一起试试', switch: '换个角度',
  withdraw: '交还给你', pause: '暂时停止'
};

function promptReason(diagnosis) {
  return descriptions[diagnosis?.code]?.[diagnosis?.focus] ?? '需要时可以先看一条线索。';
}

export function moveProbe(moved) {
  byId('movedDot').setAttribute('transform', moved ? 'translate(0 63)' : 'translate(0 0)');
  byId('movedText').textContent = moved ? 'h(1) = 2' : 'h(1) = 5';
  byId('probeMove').textContent = moved ? '移回 5' : '把实心点移到 2';
  byId('probeMove').setAttribute('aria-pressed', String(moved));
}

function element(name, text) {
  const item = document.createElement(name);
  item.textContent = text;
  return item;
}

function comparisonTable(table) {
  const node = document.createElement('table');
  const [first, second] = table.rows;
  for (const [index, cells] of [table.header, ...table.rows].entries()) {
    const row = node.insertRow();
    for (const [column, value] of cells.entries()) {
      const cell = element(index && column ? 'td' : 'th', value);
      if (column && first[column] !== second[column]) cell.className = 'changed-cell';
      row.append(cell);
    }
  }
  return node;
}

function renderTask({ task, status }) {
  const changed = status === 'switch';
  byId('probeStage').textContent = changed ? '刚才没对上，换一种方式核对' : '用另一组数试一试';
  byId('probeTitle').textContent = task.title;
  byId('probeSetup').textContent = task.setup;
  byId('probePrompt').textContent = task.prompt;
  byId('probeGraphic').hidden = !['graph', 'hole'].includes(task.visual);
  byId('movedDot').setAttribute('visibility', task.visual === 'graph' ? 'visible' : 'hidden');
  byId('probeMove').hidden = task.visual !== 'graph';
  moveProbe(false);
  const table = byId('probeNumbers');
  table.replaceChildren();
  if (task.table) table.append(comparisonTable(task.table));
  byId('probeChoices').replaceChildren(...task.choices.map((text, index) => {
    const button = element('button', text);
    button.type = 'button';
    button.className = 'secondary';
    button.dataset.response = index;
    return button;
  }));
  const reference = makeCitation(task.citation, task.excerpt);
  byId('probeSource').replaceChildren(...(reference ? [reference] : []));
  byId('probePanel').querySelector('details').open = false;
}

function clearProbe() {
  for (const id of ['probeTitle', 'probeSetup', 'probePrompt', 'probeNumbers', 'probeChoices', 'probeSource']) {
    byId(id).replaceChildren();
  }
}

export function renderCoach(session) {
  const plan = session?.coaching;
  const status = plan?.status;
  const diagnosis = plan?.diagnosis;
  const state = session?.helpEnabled ? '等你先试' : '已暂停';
  byId('agentState').textContent = stateLabels[status] ?? state;
  byId('practiceHelp').dataset.coaching = status ?? '';
  byId('inviteTitle').textContent = titles[diagnosis?.focus] || '要看一条线索吗？';
  byId('inviteReason').textContent = promptReason(diagnosis);
  updateCorrection(diagnosis);
  refreshProbe(session, plan);
  renderExit(status);
}

function updateCorrection(diagnosis) {
  const redirect = byId('redirectHint');
  const algebra = diagnosis?.focus === 'point' || diagnosis?.focus === 'contrast';
  redirect.dataset.focus = algebra ? 'domain' : 'point';
  redirect.textContent = algebra ? '我卡在约分，换个检查' : '我没分清点值，换个检查';
}

function refreshProbe(session, plan) {
  const panel = byId('probePanel');
  panel.hidden = !plan?.task;
  const key = plan?.task ? session.id + '/' + plan.task.id : '';
  if (key !== panel.dataset.active) {
    panel.dataset.active = key;
    if (plan?.task) renderTask(plan);
    else clearProbe();
  }
}

function renderExit(status) {
  const note = byId('agentExit');
  note.hidden = !['withdraw', 'pause'].includes(status);
  note.textContent = !note.hidden ? (status === 'withdraw'
    ? '✓ 小检查通过。知点已收起引导，原题留给你做。'
    : '先停在这一步，不继续加提示。你可以回到原题，或记下这个疑问。') : '';
}

export function renderOutreach(data) {
  const metrics = [
    ['主动发起', data.started], ['接受邀请', data.accepted], ['换用工具', data.switched],
    ['核对后退出', data.withdrawn], ['换题首次通过', data.verified + ' / ' + data.submitted]
  ];
  byId('agentFunnel').replaceChildren(...metrics.map(([label, value]) => {
    const item = document.createElement('li');
    item.append(element('span', label), element('strong', value));
    return item;
  }));
  byId('agentSummary').textContent = data.started
    ? `按轮次统计。主动询问 ${data.invited} 轮，学生暂缓 ${data.deferred} 轮。换题结果只看收到主动引导且已提交验证的轮次。`
    : '当前范围还没有主动介入记录。学生自己求助的次数不计入主动发起。';
}

const predictionLabels = { point: '跟着变成 2', stable: '仍然是 3', gap: '极限不存在' };
export const activityLabels = {
  point: '移动实心点', 'point-table': '比较移动前后的数值', gap: '观察空缺两侧',
  domain: '比较原式与约分式', factor: '检查约分条件', contrast: '区分观察位置'
};

export function studentAction(event) {
  if (event.action === 'predict') return '图像预测 · ' + predictionLabels[event.prediction];
  if (event.action === 'redirect') return '学生纠正判断 · 改查' + (event.focus === 'point' ? '点值与趋势' : '约分条件');
  if (event.action === 'dismiss-probe') return '学生结束引导，返回原题';
  if (event.action === 'probe') {
    return '小检查 · ' + activityLabels[event.activityId] + (event.correct ? ' · 通过' : ' · 未通过');
  }
  return null;
}

function decisionNote(event) {
  const { diagnosis, outcome, reason } = event.agent;
  if (reason === 'MANUAL_ONLY') return '学生选择了只在求助时显示。';
  if (reason === 'COOLDOWN') return '仍在提示间隔内，给学生时间重试。';
  if (reason === 'BUDGET_EXHAUSTED') return '本题主动帮助已达上限。';
  if (diagnosis.code === 'STRATEGY_CHANGE') return '两次选了不同的错误选项，先留一次自查机会。';
  if (diagnosis.code === 'TRY_AFTER_SUPPORT') return '刚结束引导，先观察一次新尝试。';
  if (outcome === 'silent') return '只有一次误选，先让学生自己试。';
  const rationales = {
    CROSS_TASK_MATCH: '预测和练习指向同一个疑点，先征求学生同意。',
    REPEATED_PATTERN: '相邻两次作答重复选择同一错误项。',
    REPRESENTATION_GAP: '图上判断正确，算式反复误选。先检查约分前提。',
    OSCILLATION: '三个选择来回切换，先核对正在观察的位置。'
  };
  return rationales[diagnosis.code] ?? '按练习记录提供线索。';
}

function decisionRow(event) {
  const { diagnosis, outcome } = event.agent;
  const baseline = diagnosis.baseline === 'INTERVENE' ? '给线索' : '等待';
  const decision = ({ invited: '主动询问', silent: '等待', grounded: '给引导', fallback: '用预设线索' })[outcome];
  const row = document.createElement('li');
  row.className = 'decision-row';
  row.append(element('small', '练习选 ' + event.choice.toUpperCase() + ' · 只计错会' + baseline),
    element('strong', '知点选择' + decision), element('p', decisionNote(event)));
  return row;
}

function explanation(event) {
  if (['predict', 'redirect'].includes(event.action)) return studentAction(event);
  if (event.action === 'defer') return '暂缓邀请 · 本次没有展开线索';
  if (event.action === 'dismiss-probe') return studentAction(event);
  if (event.activityId && event.action !== 'probe') return '执行 · ' + activityLabels[event.activityId];
  const status = event.agent?.outcome;
  if (status === 'switch') return '改换引导 · ' + activityLabels[event.activityId] + '未通过，改用' + activityLabels[event.nextActivityId];
  if (status === 'withdraw') return '退出 · 小检查已通过，回原题独立作答';
  if (status === 'pause') return '停止 · 两次小检查未通过，留给教师跟进';
  return '';
}

export function renderDecisionReview(selected) {
  const review = byId('decisionReview');
  const id = selected ? selected.id : '';
  if (review.dataset.session !== id) byId('rawTimeline').open = false;
  review.dataset.session = id;
  review.replaceChildren();
  review.hidden = !selected;
  if (!selected) return;
  const rows = document.createElement('ol');
  for (const event of selected.timeline) {
    if (event.agent?.diagnosis && event.action === 'answer') rows.append(decisionRow(event));
    const note = explanation(event);
    if (note) rows.append(element('li', note));
  }
  appendVerification(rows, selected.timeline);
  if (!rows.childElementCount) review.hidden = true;
  review.append(element('h3', '知点的介入依据'), rows);
}

function appendVerification(rows, timeline) {
  const first = timeline.find(item => item.phase === 'verification' && item.action === 'answer');
  if (first) rows.append(element('li', first.correct ? '独立验证 · 首次通过' : '独立验证 · 首次未通过'));
}

const scenarios = {
  early: ['point', 'a', '', ''],
  wait: ['stable', 'a', 'c', ''],
  different: ['stable', 'a', 'a', '']
};
const decisionLabels = { invited: '先征求同意', grounded: '直接引导', fallback: '预设线索', silent: '继续等待' };
const fieldIds = ['prior', 'firstChoice', 'secondChoice', 'thirdChoice'];

function simulatedRow(attempt, index) {
  const name = attempt.choice === 'a' ? '点值' : '不存在';
  const baseline = attempt.baseline === 'INTERVENE' ? '提醒' : '等待';
  const row = document.createElement('div');
  row.className = 'simulation-row';
  const decides = element('strong', decisionLabels[attempt.outcome]);
  if (attempt.outcome !== 'silent') decides.append(' · ' + activityLabels[attempt.diagnosis.focus]);
  row.append(element('span', (index + 1) + ' · ' + name), element('span', baseline), decides);
  const text = element('p', decisionNote({ agent: attempt }));
  const item = document.createElement('section');
  item.append(row, text);
  return item;
}

export function bindPreview(api, lesson = 'limits') {
  const dialog = byId('previewDialog');
  const result = byId('previewResult');
  let run = 0;
  async function simulate() {
    const id = ++run;
    byId('thirdChoice').disabled = !byId('secondChoice').value;
    if (byId('thirdChoice').disabled) byId('thirdChoice').value = '';
    const [prediction, ...values] = fieldIds.map(key => byId(key).value);
    const payload = { prediction, choices: values.filter(Boolean) };
    if (lesson === 'values') payload.lesson = lesson;
    result.textContent = '正在比较两种策略…';
    byId('retryPreview').hidden = true;
    try {
      const { attempts } = await api('/teacher/preview', { method: 'POST', payload });
      if (id === run) result.replaceChildren(...attempts.map(simulatedRow));
    } catch {
      if (id !== run) return;
      result.textContent = '这次预演未完成，请检查课堂连接和账号权限。';
      byId('retryPreview').hidden = false;
    }
  }
  function preset(name) {
    fieldIds.forEach((key, index) => { byId(key).value = scenarios[name][index]; });
    void simulate();
  }
  const intro = byId('comparisonHint');
  if (intro) {
    const pointLesson = lesson === 'values';
    const name = pointLesson ? '函数值与极限' : '约分条件与极限';
    intro.textContent = '用「' + name + '」的预测和前三次误选对比两种策略。按自动帮助模式重新计算，班级记录保持不变。';
    byId('prior').options[1].textContent = pointLesson ? '极限仍然是 2' : '极限仍然是 3';
    byId('previewPresets').lastElementChild.textContent = pointLesson ? '两次都选点值' : '换到约分检查';
  }
  byId('openPreview').onclick = () => { dialog.showModal(); preset('early'); };
  byId('closePreview').onclick = () => dialog.close();
  byId('retryPreview').onclick = simulate;
  for (const key of fieldIds) byId(key).onchange = simulate;
  for (const button of byId('previewPresets').children) button.onclick = () => preset(button.dataset.example);
  return (prediction, choices) => {
    const values = [prediction, ...choices];
    fieldIds.forEach((key, index) => { byId(key).value = values[index] ?? ''; });
    dialog.showModal();
    return simulate();
  };
}
