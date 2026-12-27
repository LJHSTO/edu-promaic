import { sampleRequest } from './experiments.js';
import { helpIntent } from '../learning_agent/guardrails.js';

const reasons = {
  UNRESOLVED: '你记下的每一组数，都能用不止一种算法算出来。再换一个条件，能看出几种算法的差别。',
  DISPLACED: '你把两个点靠得更近了，但割线斜率没变，区间也没有覆盖想观察的位置。可以保留宽度，再换个位置对照。',
  CROSS_TASK_MATCH: '你在预测和第一题里选了相同类型的选项。单看一次误选很难判断，所以我先问你是否想核对。',
  REPEATED_PATTERN: '你在同一道题里两次选择了同一种判断。我想先和你核对其中的一个条件。',
  OSCILLATION: '你在两种判断之间来回试了几次。我建议把两种条件放在一起比较。',
  RATIONALE_CONFLICT: '选项是对的。你刚写的理由和选项似乎不一致，分数仍按你提交的选择计算。',
  RATIONALE_MATCH: '你写的理由和这次选择都指向同一个疑点。我建议核对一步。',
  EARLY_PREFERENCE: '你选了“一次误选就问我”。刚才这题没有答对，所以我先来询问。',
  LOW_CONFIDENCE: '你答对了，也标记了“不太确定”。我想问问你是否希望再核对一次。',
  MAIC_BOUNDARY: '你在课件里完成了一组观察。我邀请你换一个条件对照，这些操作不记错。',
  EXPLORATION_PAIR: '你在图上提交了两个不同的参数值，可以把它们对照起来。它们没有对错。',
  QUIET_RECHECK: '刚才有一次误选，之后留出了一段自查时间。我不确定你是否需要帮助，所以先询问。',
  PRIOR_REVIEW: '上次独立作答和这次练习指向了相同的疑点。我参考了你允许使用的过往记录。',
  RETURN_REVIEW: '最近回访的两步没有同时通过，这次也有相近的选择。可以先核对其中一个条件。',
  REPRESENTATION_GAP: '你在图上判断正确，化成算式后连续选了点值。可以先检查约分条件。'
};

function timing(run) {
  const prior = run.events.findLast(item => item.task === run.task && ['invite', 'reflect', 'deliver'].includes(item.receipt?.status)
    && ['answer', 'parameter', 'move', 'reveal', 'reconsider', 'labConsider'].includes(item.action));
  const reason = reasons[prior?.receipt.reason];
  if (!reason) return '当前这一步还没有主动提醒。如果你愿意，我可以根据课内操作、预测和作答，在有依据的时候先问一句。';
  return reason + ' 你可以直接说“我想自己试”，也可以在帮助偏好里改时间。';
}

function actionFor(input) {
  const command = sampleRequest(input);
  if (command?.step) input.event.step = command.step;
  if (command?.warning) return { intent: 'distance', warning: command.warning };
  return { intent: helpIntent(input.event.text) };
}

export function handleConversationControl(input) {
  const { run, event, unit } = input;
  if (event.action !== 'ask') return false;
  const { intent, warning } = actionFor(input);
  if (!intent) return false;
  let reply = warning;
  if (intent === 'timing') reply = timing(run);
  if (intent === 'intro') {
    reply = '这节课我们学“' + unit.title + '”。你可以问“' + unit.aim + '”，也可以让我换个例子、做一张数表或解释提醒的时机。独立题由你自己完成。';
  }
  if (intent === 'quiet') {
    run.coach = null;
    run.quietTask = run.task;
    if (run.experiment) run.experiment.muted = true;
    if (run.phase === 'predict') run.reflectionOffered = true;
    reply = run.phase === 'predict' ? '这轮讲解和图形探索我会保持安静。需要时随时提问。' : '这道题我不再主动提醒。你仍然可以手动提问。';
  }
  run.notice = null;
  run.messages.push({ role: 'student', task: run.task, text: event.text, control: intent },
    { role: 'tutor', task: run.task, text: reply, control: intent });
  event.receipt = { status: 'wait', reason: intent === 'quiet' ? 'SNOOZED' : 'SERVICE_SCOPE', steps: ['local-control'] };
  return true;
}
