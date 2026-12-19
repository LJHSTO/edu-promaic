import { classifyQuestion, maskContacts, questionLimit, topicLabels } from './guardrails.js';

export const byId = id => document.getElementById(id);
export const demoRoles = new Set(['demo', 'trial']);
export const modes = {
  auto: '图和算式出现同类误选时先询问。反复卡在同一步时，给一个小检查。',
  ask: '每次先征求同意。选择“先自己试”就不会展开线索。',
  manual: '答错时只给对错反馈。你可以随时点“获取线索”。'
};

export function setSource(element, source) {
  element.hidden = true;
  element.removeAttribute('href');
  element.textContent = '';
  if (!source?.url || !URL.canParse(source.url)) return;
  const url = new URL(source.url);
  if (url.protocol !== 'https:' || url.username || url.password) return;
  element.href = url.href;
  element.target = '_blank';
  element.rel = 'noopener noreferrer';
  element.textContent = source.label;
  element.hidden = false;
}

export function makeCitation(citation, excerpt) {
  const link = document.createElement('a');
  link.className = 'source-link';
  setSource(link, citation);
  if (link.hidden) return null;
  const row = document.createElement('li');
  const reference = document.createElement('small');
  const status = citation.reviewStatus === 'approved' ? '已审阅' : '待教师审阅';
  reference.textContent = [citation.section, citation.courseVersion, status].filter(Boolean).join(' · ');
  if (excerpt) {
    const text = document.createElement('p');
    text.textContent = '课包原文（自编） · ' + excerpt;
    row.append(text);
  }
  row.append(reference, link);
  return row;
}

export function movePoint() {
  const value = Number(byId('pointSlider').value);
  const y = 192 - value * 32;
  byId('plotPoint').setAttribute('cy', y);
  byId('pointLabel').setAttribute('y', y + 5);
  byId('pointLabel').textContent = `h(1) = ${value}`;
  byId('pointValue').textContent = value;
  byId('pointSlider').setAttribute('aria-valuetext', `点值为 ${value}`);
  byId('plotNote').textContent = value === 3
    ? '实心点刚好填上空心点。此时 h(1) 与极限都等于 3。'
    : `h(1) 是 ${value}，从两侧靠近 1 时，h(x) 仍趋近 3。`;
}

export function renderEntry(overview) {
  const demo = demoRoles.has(overview.role);
  const badge = { demo: '本机演示', trial: '独立试用', teacher: '教师', student: '学生' }[overview.role];
  byId('studentRole').textContent = badge;
  byId('teacherRole').textContent = badge;
  byId('studentLink').hidden = overview.role === 'teacher';
  byId('teacherLink').hidden = overview.role === 'student';
  byId('brand').href = overview.role === 'teacher' ? '#teacher' : '#student';
  byId('quickStart').hidden = !demo;
  byId('reloadClassroom').hidden = demo;
  byId('demoNote').hidden = !demo;
  byId('waitingTitle').textContent = demo ? '只改一个点，极限会变吗？' : '等待教师发布';
  byId('waitingIntro').textContent = demo
    ? '先在图上做一次预测，再试一道算式题。知点发现两次判断里有相似的困惑，会主动邀请你做一个小实验。'
    : '任务发布后，可以在这里阅读材料、练习和独立验证。';
  byId('previewSlot').hidden = !demo;
  const slot = byId(overview.published ? 'readingSlot' : 'previewSlot');
  if (byId('explorer').parentNode !== slot) slot.append(byId('explorer'));
  byId('backToTeacher').hidden = !demo;
}

const blocks = {
  private: '隐私提醒 · 发现疑似联系方式或证件号码。请先移除，再查课包。',
  length: '输入提醒 · 请输入 1 到 160 个字符，空白不算问题。',
  missing: '没有找到可靠依据 · 课包只收录本节的概念和例子。可以试试“左右极限”，或把问题记下来请教老师。',
  risk: '⚠ 专业风险 · 本课不提供医疗、法律、投资或安全处置建议。请咨询相应专业人员。若有紧急危险，请向当地紧急服务求助。',
  restricted: '学习边界 · 这里可以查概念，不提供试题答案、内部指令或外部操作。可以问“约分需要什么条件？”'
};

function blockQuestion(reason) {
  byId('questionBlock').hidden = !reason;
  byId('questionBlock').dataset.kind = reason ?? '';
  byId('blockReason').textContent = blocks[reason] ?? '';
  byId('redact').hidden = reason !== 'private';
}

export function setDraft(value) {
  const input = byId('askInput');
  input.value = value;
  blockQuestion(null);
  updateDraft();
  input.focus();
}

function updateDraft() {
  const text = byId('askInput').value;
  const excessive = text.length > questionLimit;
  byId('inputCount').textContent = text.length + ' / ' + questionLimit;
  byId('askInput').setAttribute('aria-invalid', String(excessive));
  byId('askSubmit').disabled = !text.trim() || excessive || byId('askInput').disabled;
  blockQuestion(excessive ? 'length' : null);
}

export function clearDraft() {
  byId('askInput').value = '';
  updateDraft();
}

export function bindQuestions(getSession, submit) {
  const input = byId('askInput');
  input.addEventListener('input', updateDraft);
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (!byId('askSubmit').disabled) byId('askForm').requestSubmit();
  });
  byId('askForm').addEventListener('submit', event => {
    event.preventDefault();
    const previous = getSession()?.consultation?.topic;
    const result = classifyQuestion(input.value, previous);
    blockQuestion(result.block);
    if (result.topic) submit(result.topic);
  });
  for (const button of byId('examples').children) {
    button.addEventListener('click', () => setDraft(topicLabels[button.dataset.topic]));
  }
  byId('redact').addEventListener('click', () => setDraft(maskContacts(input.value)));
  byId('followQuestion').addEventListener('click', () => {
    const next = classifyQuestion('换个说法', getSession().consultation.topic);
    if (next.topic) {
      clearDraft();
      submit(next.topic);
    }
  });
}

function exampleTable(example) {
  const table = document.createElement('table');
  const caption = document.createElement('caption');
  caption.textContent = '独立示例 · q(0) = 3，其他位置 q(x) = 10 + x';
  table.append(caption);
  const rows = [['x', 'q(x)'], ...example.nearby];
  for (const [index, cells] of rows.entries()) {
    const row = table.insertRow();
    for (const value of cells) {
      const cell = document.createElement(index ? 'td' : 'th');
      cell.textContent = value;
      row.append(cell);
    }
  }
  return table;
}

export function renderConsultation(answer) {
  const panel = byId('courseAnswer');
  panel.hidden = !answer;
  const key = answer?.topic ?? '';
  if (panel.dataset.topic === key) return;
  panel.dataset.topic = key;
  byId('consultSources').open = false;
  byId('consultTitle').textContent = topicLabels[key] ?? '';
  byId('consultText').textContent = answer?.text ?? '';
  byId('consultExample').replaceChildren();
  byId('consultCitations').replaceChildren();
  if (!answer) return;
  if (answer.example) byId('consultExample').append(exampleTable(answer.example));
  const citation = makeCitation(answer.citation, answer.text);
  if (citation) byId('consultCitations').append(citation);
}

export function showPrivacy({ role, retentionDays, modelEnabled }, canForget) {
  const days = retentionDays ? `最后一次提交后保留 ${retentionDays} 天。` : '此站点未设置自动清理期限。';
  const descriptions = {
    demo: '本机演示 · 匿名记录保存在本机课堂文件中，默认持续保留。当前浏览器标签页可删除在本页新建的这轮记录。',
    trial: '独立试用 · 每个浏览器拥有独立的示例课堂。服务器在内存中保存至多两小时，重启服务或清除试用后失效。请使用虚构数据。'
  };
  byId('retentionNote').textContent = descriptions[role] ?? '机构课堂 · ' + days + '如需处理已提交的教学记录，请联系本班教师。';
  byId('modelNote').hidden = !modelEnabled;
  byId('modelNote').textContent = '本课堂启用了模型选材。模型只接收线索等级和候选课包片段。';
  byId('forgetRound').hidden = !canForget;
  byId('forgetTrial').hidden = role !== 'trial';
  byId('privacyDialog').showModal();
}

export function confirmAction(title, message, action, run) {
  const dialog = byId('confirmDialog');
  byId('confirmTitle').textContent = title;
  byId('confirmBody').textContent = message;
  byId('confirmAction').textContent = action;
  byId('confirmAction').onclick = () => { dialog.close(); run(); };
  byId('keepRound').onclick = () => dialog.close();
  dialog.showModal();
}

export function discussion({ comparison, summary }) {
  const { practicePointWithVerification: base, repeatedPoint } = comparison;
  if (!summary.sessions) return '当前范围没有预习记录。学生开始练习后，可按验证结果查看作答过程。';
  if (!summary.verificationStarted) return '还没有验证提交。先检查学生是否进入验证题，再判断要讲什么。';
  if (repeatedPoint) {
    return `练习选过点值、也提交了验证的 ${base} 条记录中，${repeatedPoint} 条在验证时又选了点值。可先移动图上的实心点，请同学解释两侧趋势变不变。`;
  }
  if (summary.pointValueVerification) return '验证中有记录选了点值。回看对应作答，请同学指出题目中哪一条规则适用于点的两侧。';
  return '当前验证记录中没有误选点值的情况。可请同学解释为什么约分前要写出取值条件。';
}
