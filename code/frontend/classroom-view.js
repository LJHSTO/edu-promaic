import { byId, demoRoles, modes, setSource, makeCitation, renderConsultation, discussion } from './classroom-ui.js';
import { renderCoach, renderOutreach, renderDecisionReview, studentAction } from './proactive.js';
import { topicLabels } from './guardrails.js';

const phaseLabels = {
  reading: '阅读材料',
  practice: '概念练习',
  verification: '独立验证',
  complete: '预习结果'
};
const phaseOrder = Object.keys(phaseLabels);
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'medium' });
const agentOutcomes = {
  grounded: '已提供有课程依据的线索',
  fallback: '本次未能核对检索依据，改用课包预设线索。',
  invited: '已询问是否需要帮助，尚未提供线索',
  silent: '未触发线索',
  blocked: '当前条件下不提供线索',
  switch: '改用另一种检查',
  withdraw: '确认后收起引导',
  pause: '结束本次帮助'
};
const agentSteps = {
  guard: '核对当前学习阶段',
  assess: '比较图像判断和近期作答',
  'plan-activity': '选择一项小检查',
  policy: '判断提示时机与层级',
  memory: '读取本轮作答与已用材料',
  'concept-graph': '关联当前知识点和相邻概念',
  retrieve: '检索课程知识片段',
  'retrieve-related': '补查相关概念的知识片段',
  'model-rank': '请模型从候选课程材料中选择',
  'rank-locally': '按检索顺序选择课程材料',
  compose: '根据材料组织线索',
  validate: '校验线索与引用',
  fallback: '采用课程预设线索'
};
const agentTools = {
  expand_course_concept: '扩展课程概念',
  retrieve_course_passages: '查找课程段落',
  compare_point_neighborhood: '计算点值与附近数值的对照',
  move_point: '移动单点', compare_nearby_values: '计算邻近数值', inspect_domain: '检查空缺处',
  compare_expressions: '比较约分前后', check_factor: '检查因子', compare_sides: '核对左右趋势'
};

export function renderStudent({ overview, session, collapsed, startKey }) {
  byId('studentTitle').textContent = overview.lesson.title;
  byId('studentObjective').textContent = overview.lesson.objective;
  byId('unpublished').hidden = overview.published;
  byId('published').hidden = !overview.published;
  const phase = session?.phase ?? 'reading';
  const phaseIndex = phaseOrder.indexOf(phase);
  for (const step of byId('progressSteps').children) {
    const current = step.dataset.phase === phase;
    if (current) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
    step.classList.toggle('is-past', phaseOrder.indexOf(step.dataset.phase) < phaseIndex);
  }
  byId('reading').hidden = phase !== 'reading';
  byId('exercise').hidden = !session?.question;
  byId('result').hidden = phase !== 'complete';
  byId('prework').textContent = overview.lesson.prework;
  byId('startSession').textContent = startKey ? '恢复概念练习' : '开始概念练习';
  setSource(byId('lessonSource'), overview.lesson.source);
  byId('lessonSource').textContent = '教材 · OpenStax §2.2 ↗';
  setOptionalText('sessionNumber', session ? '本轮编号 · ' + session.id.slice(0, 8) : '');
  renderExercise(session, collapsed);
  if (phase === 'complete') {
    byId('reviewSlot').append(byId('explorer'));
    renderResults(session.result);
  }
}

function makeChoice(choice) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  const letter = document.createElement('span');
  input.type = 'radio';
  input.name = 'choice';
  input.value = choice.id;
  letter.className = 'choice-letter';
  letter.textContent = choice.id.toUpperCase();
  label.append(input, letter, document.createTextNode(choice.text));
  return label;
}

function renderPrompt(prompt) {
  const legend = byId('questionPrompt');
  const parts = /^(.*?，)([fg]\(x\)) = \(([^()]+)\)\/\(([^()]+)\)，(.*)$/.exec(prompt);
  if (!parts) {
    legend.textContent = prompt;
    return;
  }
  const [, condition, name, numerator, denominator, question] = parts;
  const expression = document.createElement('span');
  expression.className = 'equation';
  expression.setAttribute('aria-hidden', 'true');
  const fraction = document.createElement('span');
  fraction.className = 'fraction';
  for (const term of [numerator, denominator]) {
    const line = document.createElement('span');
    line.textContent = term;
    fraction.append(line);
  }
  expression.append(name + ' = ', fraction);
  const accessible = document.createElement('span');
  accessible.className = 'sr-only';
  accessible.textContent = name + ' 等于（' + numerator + '）除以（' + denominator + '）。';
  legend.replaceChildren(condition, accessible, expression, question);
}

function renderQuestion(session) {
  const options = byId('answerOptions');
  const question = session?.question;
  const id = session?.id;
  const questionKey = question ? `${id}/${question.id}` : '';
  if (options.dataset.question !== questionKey) {
    options.replaceChildren(...(question?.choices ?? []).map(makeChoice));
    options.dataset.question = questionKey;
    renderPrompt(question?.prompt ?? '');
  }
}

function renderExercise(session, collapsed) {
  const { phase, feedback } = session ?? {};
  renderQuestion(session);
  byId('questionTitle').textContent = phaseLabels[phase] ?? '';
  byId('verificationNote').hidden = phase !== 'verification';
  byId('exercise').classList.toggle('independent', phase === 'verification');
  const count = phase === 'verification' ? session.result.verificationAttempts : session?.result.practiceAttempts;
  byId('attempts').textContent = count ? '已提交 ' + count + ' 次' : '尚未作答';
  renderFeedback(feedback);
  renderHelp(phase === 'practice' ? session : null, collapsed);
}

function renderFeedback(feedback) {
  byId('answerFeedback').hidden = !feedback;
  byId('answerFeedback').textContent = feedback?.message ?? '';
  byId('answerFeedback').dataset.kind = feedback?.type ?? '';
}

function setOptionalText(id, text) {
  const node = byId(id);
  node.hidden = !text;
  node.textContent = text;
}

function labelFor(dictionary, key) {
  return typeof key === 'string' && Object.hasOwn(dictionary, key) ? dictionary[key] : '';
}

function labelsFor(dictionary, keys) {
  if (!Array.isArray(keys)) return [];
  return [...new Set(keys.map(key => labelFor(dictionary, key)).filter(Boolean))];
}

function setList(id, rows) {
  const list = byId(id);
  list.hidden = rows.length === 0;
  list.replaceChildren(...rows);
}

function makeStage(text) {
  const row = document.createElement('li');
  row.textContent = text;
  return row;
}

function renderHintEvidence(hint, citations) {
  const trace = hint?.trace;
  const details = byId('hintEvidence');
  details.hidden = !trace && citations.length === 0;
  if (details.hidden) details.open = false;
  setOptionalText('hintOutcome', labelFor(agentOutcomes, trace?.outcome));
  const pointValueErrors = trace?.memory?.pointValueErrors;
  const observation = Number.isSafeInteger(pointValueErrors) && pointValueErrors > 0
    ? `近期记录中有 ${pointValueErrors} 次把点值当作极限的作答。` : '';
  setOptionalText('hintMemory', observation);
  setList('hintSteps', labelsFor(agentSteps, trace?.steps).map(makeStage));
  setList('hintCitations', citations.map(c => makeCitation(c, hint.excerpt)).filter(Boolean));
}

export function renderHint(hint, collapsed) {
  setOptionalText('hintText', hint?.text ?? '');
  const example = hint?.example?.text ?? '';
  byId('hintExample').hidden = !example;
  byId('hintExampleText').textContent = example;
  const citations = hint?.citations ?? [];
  byId('hintContent').hidden = !hint || collapsed;
  byId('collapseHint').hidden = !hint;
  byId('collapseHint').textContent = collapsed ? '展开线索' : '收起线索';
  byId('collapseHint').setAttribute('aria-expanded', String(!collapsed));
  renderHintEvidence(hint, citations);
}

function renderHelp(session, collapsed) {
  const hint = session?.hint;
  const enabled = session?.helpEnabled;
  const mode = session?.mode ?? 'auto';
  byId('practiceHelp').hidden = !session;
  byId('preferences').hidden = !session;
  byId('helpMode').value = mode;
  byId('modeDescription').textContent = modes[mode];
  byId('resetMode').hidden = mode === 'auto';
  byId('invitation').hidden = !session?.invitation;
  byId('consultPanel').hidden = !enabled;
  byId('toggleHelp').textContent = enabled ? '暂停提示' : '恢复提示';
  renderCoach(session);
  renderHint(hint, collapsed);
  renderHelpActions(session);
  renderConsultation(session?.consultation);
}

function renderHelpActions(session) {
  if (!session) return;
  const { hint, invitation, currentLevel, coaching } = session;
  const full = currentLevel >= 5;
  const status = session.helpEnabled ? '先独立试一试。需要时，每次看一条线索。' : '提示已暂停。恢复提示后可以继续求助。';
  setOptionalText('hintStatus', hint || coaching ? '' : status);
  setOptionalText('hintLevel', hint ? '第 ' + hint.level + ' / 5 层' : '');
  byId('requestHint').hidden = Boolean(invitation || (hint && full));
  byId('requestHint').textContent = hint ? '再给一点线索' : '获取线索';
}

function renderResults(result) {
  const practiceDetail = result.usedHint ? '使用过线索' : '独立完成';
  byId('nextStep').textContent = result.firstPass
    ? '试着向同学解释，如果只改变某点的函数值，极限会怎样变化？'
    : '再看一遍示例图。分别说出实心点的高度和两侧靠近的高度。';
  byId('practiceResult').textContent = `${practiceDetail} · ${result.practiceAttempts} 次作答`;
  byId('verificationResult').textContent = result.firstPass ? '首次通过' : `第 ${result.verificationAttempts} 次作答后通过`;
}

export function renderTeacher(state) {
  const { published, lesson, summary, sessions, range } = state.teacher;
  byId('publishTitle').textContent = lesson.title;
  byId('teacherObjective').textContent = lesson.objective;
  byId('publishStatus').textContent = published ? '已发布' : '待发布';
  byId('publishLesson').hidden = published;
  byId('openStudent').hidden = !published || !demoRoles.has(state.overview.role);
  for (const metric of document.querySelectorAll('[data-metric]')) {
    metric.textContent = summary[metric.dataset.metric];
  }
  renderOutreach(state.teacher.outreach);
  byId('discussion').textContent = discussion(state.teacher);
  renderMetrics(summary, range, state);
  byId('sessionsEmpty').hidden = Boolean(sessions.length);
  byId('sessionsEmpty').textContent = range.total ? '没有符合筛选条件的记录，请换一个验证结果。' : '学生开始练习后，这里会出现预习记录。';
  byId('recentSessions').replaceChildren(...sessions.toReversed().map(makeSessionRow));
  renderReplay(state);
}

function renderMetrics(summary, range, state) {
  const { firstPass, retryPass, verificationStarted, notSubmitted, pointValuePractice, pointValueVerification } = summary;
  const verificationMetrics = byId('verificationMetrics');
  const ratio = verificationStarted ? `${firstPass} / ${verificationStarted}` : '暂无提交';
  const text = `首次通过 / 已提交验证 · ${ratio}，重试后通过 ${retryPass} 条，未提交 ${notSubmitted} 条。误选点值的记录，练习 ${pointValuePractice} 条，验证 ${pointValueVerification} 条。按预习轮次统计。`;
  if (verificationMetrics.textContent !== text) verificationMetrics.textContent = text;
  byId('filterCount').textContent = `筛选 ${summary.sessions} / 共 ${range.total} 条`;
  byId('resultFilter').value = state.filter;
  byId('pagination').hidden = range.pages <= 1;
  byId('currentPage').textContent = `${range.page} / ${range.pages}`;
  byId('prevPage').disabled = state.busy || range.page <= 1;
  byId('nextPage').disabled = state.busy || range.page >= range.pages;
}

function sessionLabel(id) {
  return `匿名记录 ${id.slice(0, 8)}`;
}

function makeSessionRow(session) {
  const row = document.createElement('li');
  const button = document.createElement('button');
  const summary = document.createElement('small');
  button.type = 'button';
  button.dataset.session = session.id;
  summary.textContent = resultLabel(session);
  button.append(document.createTextNode(sessionLabel(session.id)), summary);
  row.append(button);
  return row;
}

function resultLabel(session) {
  const { firstPass, completed, verificationAttempts, usedHint } = session.result;
  const noPass = verificationAttempts ? '已提交未通过' : phaseLabels[session.phase];
  const label = completed ? (firstPass ? '首次通过' : '重试后通过') : noPass;
  return label + (usedHint ? ' · 用过线索' : ' · 未用线索');
}

export function renderReplay(state) {
  const selected = state.teacher.sessions.find(session => session.id === state.teacherSelection);
  for (const button of byId('recentSessions').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.session === selected?.id));
  }
  renderDecisionReview(selected);
  byId('replayEmpty').hidden = Boolean(selected);
  byId('replayContent').hidden = !selected;
  if (!selected) return;
  const { result, timeline } = selected;
  const details = [
    sessionLabel(selected.id),
    `练习 ${result.practiceAttempts} 次`,
    `验证 ${result.verificationAttempts} 次`
  ];
  if (result.completed) details.push(result.firstPass ? '验证首次通过' : '验证重试后通过');
  byId('replaySummary').textContent = details.join(' · ');
  byId('timelineEmpty').hidden = Boolean(timeline.length);
  byId('timeline').replaceChildren(...timeline.map(makeTimelineEntry));
}

function timelineLabel(event) {
  if (event.action === 'answer') {
    const choice = event.choice.toUpperCase();
    const outcome = event.correct ? '答对' : '答错';
    const misconception = event.misconception === 'limit_equals_function_value' ? ' · 选了该点的函数值' : '';
    return `${phaseLabels[event.phase]} · 选择 ${choice} · ${outcome}${misconception}`;
  }
  return studentAction(event) || helpLabel(event);
}

function helpLabel(event) {
  if (event.action === 'help') return event.acceptedInvitation ? '接受提示邀请' : '主动获取线索';
  if (event.action === 'toggle-help') return ({ true: '恢复提示', false: '暂停提示' })[event.enabled] ?? '调整提示设置';
  if (event.action === 'defer') return '暂不看线索';
  if (event.action === 'set-mode') return '调整提示 · ' + modes[event.mode];
  if (event.action === 'consult') return '查课包 · ' + topicLabels[event.topic];
  if (event.action === 'clear-consultation') return '清空当前问答';
  return '开始课前预习';
}

function makeAgentReceipt(trace) {
  const outcome = labelFor(agentOutcomes, trace.outcome);
  const tools = labelsFor(agentTools, trace.tools);
  const sourceCount = trace.sourceIds?.length ?? 0;
  const sources = sourceCount ? `引用 ${sourceCount} 个课程片段` : '';
  const selection = labelsFor(agentSteps, (trace.steps ?? []).filter(step => ['model-rank', 'rank-locally'].includes(step)));
  const text = [outcome, ...tools, ...selection, sources].filter(Boolean).join(' · ');
  const receipt = document.createElement('p');
  receipt.className = 'timeline-agent';
  receipt.hidden = text.length === 0;
  receipt.textContent = text;
  return receipt;
}

function makeTimelineEntry(event) {
  const row = document.createElement('li');
  const time = document.createElement('time');
  const date = new Date(typeof event.at === 'string' ? event.at : NaN);
  let label = timelineLabel(event);
  if (event.hintLevel) label += ` · 线索 L${event.hintLevel}`;
  if (Number.isFinite(date.getTime())) {
    time.dateTime = date.toISOString();
    time.textContent = dateFormat.format(date);
  } else time.textContent = '时间未知';
  row.append(label, time);
  if (event.agent) row.append(makeAgentReceipt(event.agent));
  if (event.reference) {
    const details = document.createElement('details');
    const title = document.createElement('summary');
    title.textContent = '核对课包片段';
    const list = document.createElement('ul');
    const citation = makeCitation(event.reference, event.reference.text);
    if (citation) list.append(citation);
    details.append(title, list);
    row.append(details);
  }
  return row;
}
