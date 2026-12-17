import { box, date, details, h, link, p, tag, title } from './ui.js';

const labels = {
  CROSS_TASK_MATCH: '预测和刚才的选择指向同一个疑点。',
  RATIONALE_CONFLICT: '选项是对的。你写的理由里有个地方值得再看一眼。', LOW_CONFIDENCE: '你选对了，也标了“不太确定”。用另一道小题检查一下？',
  RATIONALE_MATCH: '这次的选择和你写的理由指向同一个疑点。',
  REPEATED_PATTERN: '连续两次选择了相同的误选项。',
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
  sample: '数值实验', erase: '学生整理了对话', continue: '继续下一题', predict: '初始预测', redirect: '学生纠正判断', probe: '小检查', feedback: '帮助反馈',
  defer: '学生暂缓', accept: '学生接受邀请', ask: '学生提问', next: '请求小检查', dismiss: '结束帮助'
};
const outcomes = {
  measure: '重算数表', wait: '继续等待', invite: '先征求同意', deliver: '提供帮助', switch: '换个方法', withdraw: '收起引导', pause: '停在这一步'
};
const feedback = { useful: '有帮助', early: '提醒太早', different: '需要换个说法' };

export function reason(receipt, patterns) {
  const why = labels[receipt?.reason] ?? '';
  if (!['CROSS_TASK_MATCH', 'REPEATED_PATTERN', 'PRIOR_REVIEW', 'RATIONALE_CONFLICT', 'RATIONALE_MATCH'].includes(receipt?.reason)) return why;
  return why + '可以先检查一下有没有“' + patterns[receipt.focus === 'gap' ? 1 : 0] + '”的情况。';
}

export function citation(source) {
  return details('材料依据 · ' + source.label, p(source.text), h('small', {}, source.chapter + ' · 自编课包 ' + source.id),
    link('参考 OpenStax §' + source.section, source.url));
}

function actionName(item) {
  if (item.action === 'answer') return item.phase === 'verification' ? '独立作答' : '课前练习';
  return actions[item.action] ?? '学习操作';
}

function resultText(event) {
  if (event.value) return feedback[event.value];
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

function evidence(event, patterns) {
  const { receipt } = event;
  const marker = markerFor(receipt, event.phase);
  const path = [event.activity, event.next].filter(Boolean).join(' → ');
  const decision = receipt?.diagnosis;

  return h('li', {},
    box('row', h('strong', {}, actionName(event)), marker, h('small', {}, date(event.at))),
    resultText(event) && p(resultText(event)), path && p(path, 'action-name'),
    receipt && p(reason(receipt, patterns), 'muted'),
    decision && comparison(decision),
    receipt?.source && h('small', {}, [receipt.model ?? '课包', receipt.source].join(' · ')));
}

export function trace(log, patterns) {
  return h('section', { class: 'trace', tabindex: 0, 'aria-label': '知点的判断过程' }, title('知点的判断过程', 3), h('ol', {}, log.map(row => evidence(row, patterns))));
}
