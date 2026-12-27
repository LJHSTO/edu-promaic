import { handleConversationControl } from './dialogue-control.js';
import { planExample, recordExample } from './guided-example.js';
import { experimentActions, handleExperiment, interruptExperiment } from './experiment-state.js';
import { quietAttempt, studioEvent } from './studio.js';
import { runTutor } from './coach.js';
import { patternFor } from './curriculum.js';
import { courseFor, reviewAfter, followUpText } from './review.js';

function newTask(task, phase) {
  return { task, phase, errors: 0, budget: 0, lastHelp: null, level: 0, coach: null, pendingNext: false, lastPattern: null, feedback: null };
}

export function initialRun({ id, room, lesson, round, seed }, now) {
  const review = round > 0;
  return {
    id, room, lesson, round, seed, started: now, kind: review ? 'review' : 'lesson',
    ...newTask(review ? 4 : 0, review ? 'practice' : 'predict'),
    revision: 0, events: [], messages: [], result: null, note: '', notice: null
  };
}

export function summaryOf(run) {
  const { id, phase, task, lesson, room, round, revision, started, result, events } = run;
  const any = status => events.some(event => event.receipt?.status === status);
  const count = action => events.filter(item => item.action === action).length;
  const practice = events.filter(item => item.phase === 'practice' && item.action === 'answer');
  const starts = practice.filter(item => ['invite', 'deliver'].includes(item.receipt?.status));
  const wrong = practice.filter(item => !item.correct);
  const experiments = events.filter(event => event.action === 'labConsider' && ['invite', 'deliver'].includes(event.receipt?.status));
  const previous = events.findLast(item => item.receipt?.status === 'deliver' && item.receipt.focus);
  return {
    id, phase, task, lesson, room, round, revision, started, result, lessonRevision: run.edition?.revision ?? 0,
    attempted: events.some(event => ['predict', 'answer'].includes(event.action)),
    moved: count('move'), parameterChanges: count('parameter') + count('labSample'), reflected: any('reflect'), reconsidered: count('reconsider'), challenged: Boolean(run.challengeResult),
    pendingNext: run.pendingNext, rationaleChecks: starts.filter(item => item.receipt.reason.startsWith('RATIONALE')).length,
    wrong: wrong.length, lastPattern: wrong.at(-1)?.pattern, patterns: [...new Set(wrong.map(item => item.pattern))],
    lastFocus: previous?.receipt.focus ?? null, uncertain: practice.some(item => item.confidence === 'low'),
    help: any('deliver') || any('measure'), proactive: starts.length + experiments.length + count('reconsider') + Number(any('reflect')), invited: any('invite') || any('reflect'), direct: [...starts, ...experiments].some(item => item.receipt.status === 'deliver'),
    accepted: count('accept') + count('redirect') + count('labOpen'), redirected: count('redirect'), deferred: count('defer'),
    paused: any('pause'), switched: any('switch'), withdrew: any('withdraw'), questions: count('ask'), experiments: count('sample') + count('labPredict'),
    feedback: events.findLast(item => item.action === 'feedback')?.value ?? null
  };
}

function verify(run, event, now) {
  const stats = summaryOf(run);
  const firstPass = event.correct;
  const uncertain = stats.uncertain || event.confidence === 'low';
  const progress = { firstPass, uncertain, help: stats.help, wrong: stats.wrong, round: run.round };
  run.phase = 'complete';
  run.result = {
    firstPass, confidence: event.confidence, miss: firstPass ? null : event.pattern,
    completed: now, reviewAt: reviewAfter(progress, now), plan: followUpText(progress)
  };
  run.notice = null;
  event.receipt = { status: 'wait', reason: 'PROTECTED_ASSESSMENT', steps: ['guard', 'grade', 'schedule'] };
}

function advance(run, event) {
  const prediction = run.phase === 'predict';
  const independent = [2, 4].includes(run.task);
  if (prediction) {
    event.action = 'predict';
    event.prediction = event.pattern;
    event.phase = 'practice';
  }
  const next = prediction && run.kind === 'review' ? 4 : run.task + 1;
  Object.assign(run, newTask(next, independent ? 'verification' : 'practice'));
  run.notice = prediction ? '已记下你的预测。下面换一种形式，再试一次。' : '答对了。' + (independent ? '接下来换一道新题，独立完成。' : '换一道题，再试试刚才的思路。');
}

function addMessage(run, role, text, response = {}) {
  const { model, source, tool, fallback, guide, example, clip, concept, following, bound, calculation, table } = response;
  run.messages.push({ task: run.task, role, text, model, source, tool, fallback, guide, example, clip, concept, following, bound, calculation, table });
}

function afterProbe(run, event, receipt, activity) {
  event.activity = run.coach.activity.title;
  event.selected = run.coach.activity.choices[event.response];
  event.correct = receipt.status === 'withdraw';
  if (activity) {
    run.coach = { ...run.coach, activity, status: 'switch', step: 2 };
    event.next = activity.title;
  } else {
    run.coach = { status: receipt.status, focus: run.coach.focus };
  }
}

function sampleStatus(coach, activity) {
  const step = coach?.activity?.id === 'sample' ? coach.step : 1;
  return { status: 'deliver', focus: 'contrast', activity, step };
}

function activityTitle(activity) {
  return activity.title + (activity.step ? ' · 间隔 ' + activity.step : '');
}

function recordTurn({ run, event, alternate }, response, level) {
  if (event.text) addMessage(run, 'student', event.text);
  addMessage(run, 'tutor', response.text, response);
  if (alternate) run.messages.at(-1).alternate = true;
  run.level = level;
  event.hintLevel = level;
}

function afterTutor(input, output) {
  const { run, event, now } = input;
  const { receipt, activity, response } = output;
  event.receipt = receipt;
  event.support = activity;
  if (receipt.status === 'measure') {
    run.coach = sampleStatus(run.coach, activity);
    event.activity = activityTitle(activity);
    event.hintLevel = 1;
    run.lastHelp = now;
    return;
  }
  if (receipt.status === 'wait') {
    run.coach = null;
    return;
  }
  if (event.action === 'probe') {
    afterProbe(run, event, receipt, activity);
    run.lastHelp = now;
    return;
  }
  if (['answer', 'reconsider'].includes(event.action)) run.budget++;
  run.lastHelp = now;
  run.feedback = null;
  const { focus, status, reason, diagnosis } = receipt;
  if (response) recordTurn(input, response, receipt.level);
  if (activity?.id === 'courseware') run.courseLab = run.coach.lab;
  run.coach = { status, focus, reason, diagnosis, activity, step: 1 };
  if (activity) event.activity = activityTitle(activity);
}

async function answer(input) {
  const { run, event, unit, now } = input;
  event.pattern = patternFor(unit.questions[run.task], event.choice);
  event.correct = event.pattern === 'stable';
  if (run.phase === 'verification') return verify(run, event, now);
  if (run.phase === 'predict') return advance(run, event);
  if (event.correct) {
    if (event.rationale || event.confidence === 'low') {
      const checked = await runTutor(input);
      if (checked.receipt.status === 'invite') {
        afterTutor(input, checked);
        run.pendingNext = true;
        run.notice = '作答正确，已记下这次结果。可以直接继续，也可以先核对思路。';
        return;
      }
    }
    return advance(run, event);
  }
  run.errors++;
  run.lastPattern = event.pattern;
  run.notice = '这次没有对上，检查一下再试。';
  afterTutor(input, await runTutor(input));
}

function erase(run, scope) {
  if (scope === 'last') run.messages.splice(-2);
  else run.messages = [];
  run.coach = null;
  run.feedback = null;
  run.notice = '对话已移除。已提交的作答和帮助次数仍然保留。';
}

function replaceTurn(run, data) {
  if (!data.replace) return false;
  const [question, reply] = run.messages.splice(-2);
  return question?.text === data.text && !reply?.alternate;
}

export async function transition(context, data) {
  const { run, now } = context;
  const event = { ...data, at: now, task: run.task, phase: run.phase };
  const input = { ...context, event, unit: courseFor(run), alternate: replaceTurn(run, data) };
  if (experimentActions.has(event.action)) await handleExperiment(input);
  else {
    interruptExperiment(run, event);
    if (!handleConversationControl(input) && !studioEvent(input)) await learningEvent(input);
  }
  if (event.receipt && context.profile) event.settings = context.profile;
  delete event.text;
  delete event.rationale;
  run.events.push(event);
  run.revision++;
  return event;
}

async function learningEvent(input) {
  const { event, run, now } = input;
  switch (event.action) {
    case 'erase':
      erase(run, event.scope);
      break;
    case 'answer':
      await answer(input);
      break;
    case 'continue':
      advance(run, event);
      break;
    case 'defer':
    case 'dismiss':
      run.coach = null;
      run.lastHelp = now;
      run.notice = '已收起帮助，按你的节奏继续。';
      break;
    case 'feedback':
      run.feedback = event.value;
      if (event.value === 'early') {
        run.coach = null;
        run.notice = '下次会多等一会儿。你可以在学伴设置里随时改回来。';
      }
      break;
    case 'illustrate':
      recordExample(run, planExample(run, input.unit), event);
      break;
    case 'note':
      run.note = event.text;
      break;
    default:
      afterTutor(input, await runTutor(input));
      run.notice = null;
  }
}

function report(run, unit) {
  const seen = run.events.filter(item => item.action === 'answer' || item.action === 'predict');
  const keys = [...new Set(seen.map(item => item.task))];
  return keys.map(key => {
    const q = unit.questions[key];
    const responses = seen.filter(item => item.task === key);
    return {
      text: q.text, first: q.options[responses[0].choice], tries: responses.length,
      correct: responses[0].correct, answer: q.options[q.correct], explanation: q.explanation
    };
  });
}

function publicEvent(event) {
  const { phase, task, action, receipt, correct, at, value, activity, next, confidence, choice, pattern } = event;
  const { control, scenario, scene, step, support, selected } = event;
  const pair = action === 'labSample' ? event.input : undefined;
  return { control, scenario, scene, step, support, selected, pair, settings: event.settings, pageTitle: event.pageTitle, phase: action === 'predict' ? 'predict' : phase, task, action, receipt, correct, at, value, activity, next, confidence, choice, pattern };
}

export function timeline(run) {
  return run.events.filter(event => event.action !== 'note').map(publicEvent);
}

function observedChoices(run, unit) {
  if (run.phase !== 'practice') return [];
  const attempts = run.events.filter(item => item.action === 'answer' && item.task === run.task);
  if (!attempts.length) return [];
  const prediction = run.events.find(item => item.action === 'predict');
  const choices = attempts.slice(-3);
  if (run.task === 1 && prediction && choices.length < 3) choices.unshift(prediction);
  return choices.map(item => ({
    label: item.action === 'predict' ? '原先预测' : attempts.length > 1 ? '第 ' + (attempts.indexOf(item) + 1) + ' 次选择' : '练习选择',
    text: unit.questions[item.task].options[item.choice]
  }));
}

function visibleCoach(run, user, visible) {
  if (!visible) return null;
  if (user.mode === 'manual' && ['invite', 'reflect'].includes(run.coach?.status)) return null;
  return run.coach;
}

function readingNotes(run, unit) {
  return run.phase === 'verification' ? {} : { reading: unit.reading, note: run.note };
}

export function present(run, user) {
  const unit = courseFor(run);
  const { title, aim, instrument, patterns, source, version } = unit;
  const extra = readingNotes(run, unit);
  const { text, options } = unit.questions[run.task];
  const complete = run.phase === 'complete';
  const visible = ['practice', 'predict'].includes(run.phase) && user.mode !== 'off';
  const messages = run.messages.filter(item => complete || (visible && item.task === run.task));
  return {
    summary: summaryOf(run), version, title, aim, instrument, ...extra, source, patterns,
    question: complete ? null : { text, options }, notice: run.notice, messages,
    observations: visible ? observedChoices(run, unit) : [],
    examplePlan: visible ? planExample(run, unit) : null,
    coach: visibleCoach(run, user, visible), feedback: run.feedback,
    recentAttempt: run.events.at(-1)?.at ?? null, quietEligible: quietAttempt(run),
    review: complete ? report(run, unit) : null, log: complete ? timeline(run) : null
  };
}
