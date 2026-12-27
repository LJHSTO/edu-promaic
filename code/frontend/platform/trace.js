import { citedVoice } from './player.js';
import { box, date, details, h, link, p, tag, title } from './ui.js';

const labels = {
  LAB_UNAVAILABLE: '在线转写暂时不可用。', LAB_QUOTA: '在线转写次数已用完。', TRIAL_REVISED: '按学生刚选的数重新设计实验。', TRIAL_FOUND: '学生选的数能区分算法。', TRIAL_REQUESTED: '由学生选择实验条件。',
  EXPERIMENT_READY: '读数已保存，等你停下后再考虑下一步。', LAB_EXPIRED: '实验条件已经改变。',
  UNRESOLVED: '已有的读数还不能区分几种算法。', DISTINGUISHED: '已有读数可以区分这些算法。',
  FREE_EXPLORATION: '学生选择了自由探索。', COLLECTING: '继续收集不同条件下的读数。', REPEATED_SAMPLE: '已有相同读数。',
  DISPLACED: '区间缩短了，中心仍偏离目标。', MAKING_PROGRESS: '区间中心正在接近目标。', ON_TARGET: '区间已覆盖目标位置。',
  LAB_MUTED: '本次实验已暂停提醒。', LAB_RELEASED: '继续自主探索。', LAB_ONLINE: '允许在本节课在线选路。', LAB_LOCAL: '使用课内计算器。',
  LAB_GOAL: '更新实验目标，重新记录读数。', CONFIRM_EXPRESSION: '等待学生确认算式。', CLARIFY_EXPRESSION: '暂时没有明确的算式。',
  LAB_OBSERVE: '这次继续观察。', NO_SEPARATION: '指定条件下，课件无法区分算法。', CONTROL_NEXT: '已核对第一步，接下来改变另一个量。',
  PLAN_COMPLETE: '已核对各步预测，原课件保持不变。', LAB_ACCEPTED: '学生接受了对照实验邀请。',
  SERVICE_SCOPE: '说明本步判断和可用操作。',
  GUIDE_REQUEST: '学生要求重现这个例子，演示使用单独的副本。',
  MAIC_BOUNDARY: '刚完成一组课件操作，可以换个条件检查理解。',
  EXPLORATION_PAIR: '刚调整了两次数值，可以对照前后两次观察。',
  EXPLORING: '保留操作结果，先让你继续观察。',
  QUIET_RECHECK: '刚才尝试了一次，停了一会儿。可以先核对一个条件。',
  WAIT_FOR_RETRY: '按偏好等你再试一次。', SNOOZED: '这道题已暂停主动提醒。',
  EARLY_PREFERENCE: '根据你设置的介入时机，第一次误选后先询问。', CORRECT: '这一步已经答对，继续学习。',
  CROSS_TASK_MATCH: '预测和刚才的选择指向同一个疑点。',
  RATIONALE_CONFLICT: '选项是对的。你写的理由里有个地方值得再看一眼。', LOW_CONFIDENCE: '你选对了，也标了“不太确定”。用另一道小题检查一下？',
  RATIONALE_MATCH: '这次的选择和你写的理由指向同一个疑点。',
  REPEATED_PATTERN: '连续两次选择了相同的误选项。',
  RETURN_REVIEW: '上次回访仍有疑点，这次又出现了相近的选择。',
  PRIOR_REVIEW: '上轮独立题和刚才的作答有相同的疑点。',
  REPRESENTATION_GAP: '图上判断正确，做算式时却反复选了点值。先查化简条件。',
  OSCILLATION: '你在两种判断间来回尝试，适合用另一个例子做比较。',
  STRATEGY_CHANGE: '前后选了不同的误选项，先留一次自查机会。',
  SINGLE_ATTEMPT: '只有一次误选，还需要更多线索。',
  TRY_AFTER_SUPPORT: '帮助结束后，先留一次独立尝试。',
  MORE_TIME: '按你的设置多等一会儿。', COOLDOWN: '还在提醒间隔内，留时间重试。',
  BUDGET_EXHAUSTED: '这道题已有两次主动提醒。', MANUAL_ONLY: '只在你求助时回答。',
  USER_OPTED_OUT: '已经暂停练习帮助。', PROTECTED_ASSESSMENT: '独立题不调用学伴。',
  LEARNER_CORRECTION: '根据学生的纠正换了检查内容。', REQUESTED_HELP: '根据学生的请求提供帮助。'
};
const actions = {
  labChoose: '学生自己选数',
  labSample: '记下实验读数', labConsider: '知点试算对照实验', labHelp: '学生要求设计实验', labRule: '转写学生猜想',
  labConfirm: '确认算式', labCompose: '组合算式', labTarget: '开始新一组实验', labOnline: '选择试算方式',
  labOpen: '接受实验邀请', labPredict: '核对实验预测', labDismiss: '收起实验', labMute: '暂停实验提醒', labResume: '恢复实验提醒',
  illustrate: '请求演示',
  page: '切换课件', move: '调整图形', parameter: '课件实验', scenario: '切换实验情形', reveal: '例题推理',
  explore: '图形探索', compare: '条件对比', challenge: '换条件挑战', snooze: '本题静默', reconsider: '自查后再询问',
  sample: '数值实验', erase: '学生整理了对话', continue: '继续下一题', predict: '初始预测', redirect: '学生纠正判断', probe: '小检查', feedback: '帮助反馈',
  defer: '学生暂缓', accept: '学生接受邀请', ask: '学生提问', next: '请求小检查', dismiss: '结束帮助'
};
const outcomes = {
  illustrate: '分步演示',
  reflect: '邀请对照', measure: '重算数表', wait: '继续等待', invite: '先征求同意', deliver: '提供帮助', switch: '换个方法', withdraw: '收起引导', pause: '停在这一步'
};
const feedback = { useful: '有帮助', early: '提醒太早', different: '需要换个说法' };

export function reason(receipt, patterns) {
  const why = labels[receipt?.reason] ?? '';
  if (!['CROSS_TASK_MATCH', 'REPEATED_PATTERN', 'PRIOR_REVIEW', 'RETURN_REVIEW', 'RATIONALE_CONFLICT', 'RATIONALE_MATCH'].includes(receipt?.reason)) return why;
  return why + '可以先检查一下有没有“' + patterns[receipt.focus === 'gap' ? 1 : 0] + '”的情况。';
}

// Mark only verbatim sentences shared with the reply. A paraphrase stays unmarked.
function quotedText(text, reply) {
  const sentence = reply?.split(/[。！？；\n]/u).map(s => s.trim()).find(s => s.length >= 6 && text.includes(s));
  if (!sentence) return p(text);
  const start = text.indexOf(sentence);
  return h('p', {}, text.slice(0, start), h('mark', {}, sentence), text.slice(start + sentence.length));
}

function excerpt(source, reply) {
  const kind = source.experiment ? 'OpenMAIC 实验' : '课程讲义';
  const part = source.courseware ? '课件原声 · 第 ' + source.id.split('/').at(-1) + ' 段' : kind + ' · ' + source.label;
  return [quotedText(source.text, reply), h('small', {}, source.chapter + ' · ' + part),
    details('查看材料编号', h('small', {}, (source.courseware ? 'OpenMAIC' : kind) + ' ' + source.id)),
    source.audio && citedVoice(source.audio)];
}

export function citation(source, clip, reply) {
  const short = source.courseware ? '课件讲解 ' + source.id.split('/').at(-1) : source.label;
  return details('材料依据 [1] · ' + short, excerpt(source, reply),
    clip && box('voice-source', h('strong', {}, '[2] 课件原声'), excerpt(clip, reply)),
    link('参考 OpenStax §' + source.section, source.url));
}

export function actionName(item) {
  if (item.action === 'answer') return item.phase === 'verification' ? '独立作答' : '课前练习';
  return actions[item.action] ?? '学习操作';
}

export function resultText(event) {
  if (event.action === 'feedback') return feedback[event.value];
  if (event.action === 'move') return '参数调整到 ' + event.value;
  if (event.correct == null) return '';
  if (event.selected != null) return '选了「' + event.selected + '」 · ' + (event.correct ? '正确' : '未通过');
  return event.correct ? '通过' : '未通过';
}

function comparison(decision) {
  const baseline = decision.baseline === 'INTERVENE' ? '提醒' : '等待';
  const origin = decision.evidence?.model;
  return h('small', {}, '只按连续误选计数会' + baseline, origin && ' · 思路分类 ' + origin);
}

function markerFor(receipt, phase) {
  if (!receipt || phase === 'verification') return null;
  return tag(outcomes[receipt.status], receipt.status === 'wait' ? '' : 'green');
}

const stepLabels = {
  test_own_input: '核对学生所选条件', ask_own_input: '让学生选择条件',
  read_controls: '读取课件参数', evaluate_rules: '比较可能的算法', apply_preferences: '核对偏好', design_experiments: '搜索实验条件',
  preview_experiment: '预演路线', suggest_experiment: '选择已预演的实验', keep_observing: '继续观察', local_search: '本地试算',
  test_prediction: '对比预测与读数', finish_experiment: '完成对照', continue_experiment: '改变下一个量', end_experiment: '结束实验',
  read_conjecture: '识别猜想', compose_conjecture: '组合算式', change_objective: '换实验目标', change_permission: '更新授权', confirm_experiment: '接受实验',
  'read-observations': '读取本轮条件', 'verify-calculation': '按课件规则重算',
  'follow-concept': '沿用上个疑点', 'compare-sides': '对比左右极限',
  'function-call': '核对活动、选材与观察方式',
  'requested-distance': '核对指定的间隔', 'compare-samples': '对照前后两次数值', sample_neighborhood: '按间隔计算两侧读数',
  'local-control': '本地处理会话设置', 'bind-tool': '按实际工具呈现操作', 'follow-thread': '衔接本题追问', insufficient: '说明材料不足',
  consent: '收到学生授权', reconstruct: '重建示例', 'hand-back': '保留原题',
  'parameter-context': '读取本页参数', 'compare-lab': '按函数规则对照',
  guard: '检查权限与偏好', evidence: '组合学习线索', timing: '判断介入时机', 'openmaic-page': '读取当前课件',
  'compare-reasoning': '核对选择和理由', 'parameter-commit': '记录参数', compare: '对照两次操作', invite: '发起邀请',
  'course-only': '课内讲解', 'model-plan': '在线选择工具', validate: '核验来源与内容', 'course-fallback': '采用课内讲解',
  find_course_evidence: '查阅课程材料', 'compare-instrument': '计算对照表', courseware: '读取课件操作',
  withdraw: '收起引导', recheck: '验证小检查', grade: '核对作答', schedule: '安排复习', explain: '解释概念'
};

function execution(receipt) {
  if (!receipt?.steps?.length) return null;
  return details('查看执行过程', p(receipt.steps.map(name => stepLabels[name] ?? '执行课内检查').join(' → ')));
}

function evidence(event, patterns) {
  const { receipt } = event;
  const marker = markerFor(receipt, event.phase);
  const path = [event.activity, event.next].filter(Boolean).join(' → ');
  const decision = receipt?.diagnosis;

  return h('li', {},
    box('row', h('strong', {}, actionName(event)), marker, h('small', {}, date(event.at))),
    resultText(event) && p(resultText(event)), path && p(path, 'action-name'),
    receipt && p(reason(receipt, patterns), 'muted'),
    execution(receipt),
    decision && comparison(decision),
    receipt?.source && h('small', {}, [receipt.model ?? '课包', receipt.source].join(' · ')));
}

export function trace(log, patterns) {
  return h('section', { class: 'trace', tabindex: 0, 'aria-label': '知点的判断过程' }, title('知点的判断过程', 3), h('ol', {}, log.map(row => evidence(row, patterns))));
}

const names = {
  reflect: '主动邀请对照', invite: '先询问', deliver: '给出引导', switch: '换个方法', pause: '暂停引导', withdraw: '收起引导'
};

const studentChoices = { snooze: '本题静默', defer: '暂不需要', redirect: '纠正判断' };

function landmarkName(event) {
  const { action, phase, receipt } = event;
  if (action === 'answer' && phase === 'verification') return '独立作答';
  if (studentChoices[action]) return studentChoices[action];
  if (receipt?.status === 'wait' && action === 'answer' && !event.correct) return '先等待';
  return names[receipt?.status];
}

// Keep the first occurrence of each decision, in order. The full trace remains available.
export function landmarks(log) {
  const items = new Map();
  for (const [index, event] of log.entries()) {
    const name = landmarkName(event);
    if (name && !items.has(name)) items.set(name, { name, event, index });
  }
  return [...items.values()];
}

function summaryText(event, patterns) {
  if (event.phase === 'verification') return event.correct ? '独立题首次作答正确。' : '首次作答未通过，可以对照解析。';
  if (event.action === 'probe' && event.next) return '从「' + event.activity + '」换成「' + event.next + '」。';
  if (event.receipt?.status === 'withdraw') return '通过了「' + event.activity + '」，回到原题。';
  if (event.support?.title) return event.support.title;
  return reason(event.receipt, patterns) || actionName(event);
}

export function decisionSummary(log, patterns) {
  const list = landmarks(log);
  return box('card decision-summary', title('这轮学习的关键步骤', 3),
    h('ol', { class: 'key-moments' }, list.map(({ name, event }) => h('li', {},
      h('strong', {}, name), p(summaryText(event, patterns), 'muted')))),
    details('全部判断记录 · ' + log.length + ' 步', trace(log, patterns)));
}
