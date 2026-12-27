import { beginTrial, canContinueTrial, checkTrial, updateEvidence } from './experiment-trial.js';
import { experimentFor, experiments, formulaLabel, initialGoal, readExperiment, ruleName } from './experiment-space.js';
import { interpretConjecture, planExperiment } from './experiment-agent.js';

export function inExperiment(run) {
  return run.phase === 'predict' && run.coursePage !== 'explore' && experimentFor(run.lesson, run.scene);
}

export function newExperiment(lesson, goal = initialGoal(lesson), prior = {}) {
  return {
    goal, rows: [], total: 0, offered: prior.offered ?? 0, lastOffer: prior.lastOffer ?? null,
    online: Boolean(prior.online), plan: null, card: null, muted: Boolean(prior.muted), queued: false, reason: 'COLLECTING'
  };
}

const thresholds = { early: 1, balanced: 2, repeat: 3 };
const inspectable = new Set(['UNRESOLVED', 'DISPLACED']);

function thresholdsFor(profile, slower) {
  const normal = thresholds[profile.evidence] ?? 2;
  return slower ? Math.max(normal, 3) : normal;
}

function suppress(lab, profile, slower, now) {
  if (profile.mode === 'off') return 'USER_OPTED_OUT';
  if (profile.mode === 'manual') return 'MANUAL_ONLY';
  if (lab.muted) return 'LAB_MUTED';
  if (!inspectable.has(lab.assessment.reason)) return lab.assessment.reason;
  if (new Set(lab.rows.map(row => row.input.join('/'))).size < thresholdsFor(profile, slower)) return 'COLLECTING';
  if (lab.offered >= 2) return 'BUDGET_EXHAUSTED';
  if (lab.lastOffer !== null && now - lab.lastOffer < (slower ? 120000 : 60000)) return 'COOLDOWN';
  return null;
}

function policy(input) {
  const { run, now, preference, profile } = input;
  return suppress(run.experiment, profile, preference === 'more-time', now);
}

function measurements({ plan, goal, total, assessment, trial }) {
  const check = { objective: goal.kind, samples: total, compatible: assessment?.rules.length,
    trial: trial?.state, previousLength: trial?.before, nextLength: trial?.after };
  if (!plan) return check;
  const { chosen, history, checked } = plan;
  return { ...check, firstMoves: checked.filter(test => test.depth === 1).reduce((sum, test) => sum + test.examined, 0),
    length: chosen?.preview?.visits.length, tries: history.map(item => item.name),
    selected: chosen?.id, planner: chosen?.provider, only: plan.only };
}

function log(input, status, reason, steps) {
  const { event, trace, run } = input;
  const lab = run.experiment;
  event.receipt = { status, reason, steps };
  trace?.decision({ reason, status, experiment: measurements(lab), fallback: lab.plan?.chosen?.fallback });
}

function rememberRow(input) {
  const { event, run } = input;
  const lab = run.experiment;
  const spec = experiments[run.lesson];
  const row = readExperiment(run.lesson, event.input, lab.goal);
  run.parameters ??= {};
  for (const [i, value] of row.input.entries()) run.parameters[event.scene + '-' + i] = value;
  event.activity = spec.fields.map((field, i) => field + ' = ' + row.input[i]).join('，') + '　读数 ' + row.value;
  const previous = lab.rows.at(-1)?.input;
  if (previous && row.input.every((x, i) => x === previous[i])) return;
  const repeated = lab.rows.some(old => old.input.every((x, i) => x === row.input[i]));
  lab.rows = [...lab.rows, row].slice(-12);
  lab.total++;
  lab.plan = null;
  lab.card = null;
  lab.assessment = updateEvidence(run, row);
  lab.proposed = null;
  lab.queued = false;
  return { row, repeated };
}

async function recordInput(input) {
  const lab = input.run.experiment;
  const saved = rememberRow(input);
  if (!saved) return;
  if (canContinueTrial(lab, input.profile.mode)) {
    lab.reason = await checkTrial(input, saved.row);
    const steps = lab.plan ? ['test_own_input', 'design_experiments', 'local_search'] : ['test_own_input', 'finish_experiment'];
    return log(input, lab.card ? 'switch' : 'withdraw', lab.reason, steps);
  }
  lab.trial = null;
  const reason = saved.repeated ? 'REPEATED_SAMPLE' : policy(input);
  lab.queued = !reason;
  lab.queuedAt = input.now;
  lab.reason = reason ?? 'EXPERIMENT_READY';
  log(input, 'wait', lab.reason, ['read_controls', 'evaluate_rules', 'apply_preferences']);
}

function authorize(input, manual) {
  const { run } = input;
  const lab = run.experiment;
  if (!manual && input.now - lab.queuedAt > 15000) return 'LAB_EXPIRED';
  if (manual) return inspectable.has(lab.assessment.reason) ? null : lab.assessment.reason;
  return policy(input);
}

function planningFields({ run, profile, trace, infer, signal, event }) {
  const lab = run.experiment;
  const exclude = event.another ? lab.plan?.chosen?.preview?.visits.at(-1).input : undefined;
  return { only: event.only, exclude, lesson: run.lesson, goal: lab.goal, assessment: lab.assessment,
    rows: lab.rows, preference: profile.approach, infer: lab.online ? infer : null, signal, trace };
}

async function reviewExperiment(input) {
  const { run, profile, event } = input;
  const lab = run.experiment;
  const manual = event.action === 'labHelp';
  lab.queued = false;
  const stop = authorize(input, manual);
  if (stop) {
    lab.reason = stop;
    return log(input, 'wait', stop, ['apply_preferences']);
  }
  lab.trial = null;
  const fields = planningFields(input);

  const plan = await planExperiment(fields, manual);
  lab.card = null;
  lab.plan = { ...plan, only: event.only, another: Boolean(fields.exclude) };
  const steps = ['evaluate_rules', 'design_experiments', ...plan.history.map(item => item.name)];
  if (plan.decision !== 'suggest') {
    lab.reason = plan.decision === 'wait' ? 'LAB_OBSERVE' : 'NO_SEPARATION';
    return log(input, 'wait', lab.reason, steps);
  }
  if (!manual) {
    lab.offered++;
    lab.lastOffer = input.now;
  }
  const invite = !manual && profile.mode === 'ask';
  lab.card = { stage: invite ? 'invite' : 'predict', cursor: 0, reveals: [], manual };
  lab.reason = lab.assessment.reason;
  event.activity = '设计对照实验';
  log(input, invite ? 'invite' : 'deliver', lab.reason, steps);
}

function reveal(input) {
  const { run, event, profile } = input;
  const lab = run.experiment;
  const { card, plan } = lab;
  const visits = plan.chosen.preview.visits;
  const experiment = visits[card.cursor];
  const equal = new Set(experiment.values).size === 1;
  card.reveals.push({ input: experiment.input, readings: experiment.values, equal, predicted: event.answer });
  event.activity = '在副本中核对第 ' + (card.cursor + 1) + ' 次变化';
  event.selected = { same: '相同', different: '不同', unsure: '先看读数' }[event.answer];
  card.cursor++;
  const done = card.cursor === visits.length;
  card.stage = done ? 'result' : 'predict';
  if (done) card.after = profile.after;
  lab.reason = done ? 'PLAN_COMPLETE' : 'CONTROL_NEXT';
  log(input, done ? 'withdraw' : 'switch', lab.reason, ['test_prediction', done ? 'finish_experiment' : 'continue_experiment']);
}

function chooseOwn(input) {
  const lab = input.run.experiment;
  beginTrial(lab);
  lab.reason = 'TRIAL_REQUESTED';
  log(input, 'wait', lab.reason, ['ask_own_input']);
}

function close(input) {
  const { event, run } = input;
  const lab = run.experiment;
  const muted = event.action === 'labMute';
  if (muted) lab.muted = true;
  lab.trial = null;
  lab.card = null;
  lab.queued = false;
  lab.reason = muted ? 'LAB_MUTED' : 'LAB_RELEASED';
  log(input, muted ? 'snooze' : 'dismiss', lab.reason, ['end_experiment']);
}

function compose(input) {
  const lab = input.run.experiment;
  lab.proposed = input.event.formula;
  lab.plan = null;
  lab.card = null;
  lab.queued = false;
  lab.reason = 'CONFIRM_EXPRESSION';
  log(input, 'wait', lab.reason, ['compose_conjecture']);
}

async function propose(input) {
  const { event, run, infer, signal } = input;
  const lab = run.experiment;
  const claim = event.claim;
  delete event.claim;
  lab.card = null;
  lab.plan = null;
  let reason = 'CLARIFY_EXPRESSION';
  lab.proposed = await interpretConjecture(infer, claim, signal, response => { reason = response; });
  lab.queued = false;
  lab.reason = lab.proposed ? 'CONFIRM_EXPRESSION' : reason;
  log(input, 'wait', lab.reason, ['read_conjecture']);
}

function target(input) {
  const { run, event } = input;
  const prior = run.experiment;
  const goal = event.action === 'labConfirm' ? { kind: 'custom', formula: prior.proposed } :
    { kind: event.goal, target: event.target };
  run.experiment = newExperiment(run.lesson, goal, prior);
  event.activity = '更换实验目标';
  if (goal.kind === 'custom') event.activity = '确认计算式';
  log(input, 'wait', 'LAB_GOAL', ['change_objective']);
}

function online(input) {
  const lab = input.run.experiment;
  lab.online = input.event.enabled;
  lab.queued = false;
  lab.proposed = null;
  log(input, 'wait', lab.online ? 'LAB_ONLINE' : 'LAB_LOCAL', ['change_permission']);
}

function open(input) {
  const lab = input.run.experiment;
  lab.card.stage = 'predict';
  log(input, 'deliver', 'LAB_ACCEPTED', ['confirm_experiment']);
}

function resume(input) {
  const lab = input.run.experiment;
  lab.muted = false;
  if (input.run.quietTask === input.run.task) input.run.quietTask = null;
  lab.queued = false;
  lab.card = null;
  lab.plan = null;
  lab.reason = 'COLLECTING';
}

const actions = {
  labChoose: chooseOwn, labCompose: compose, labSample: recordInput, labTarget: target, labConfirm: target, labRule: propose, labOnline: online,
  labConsider: reviewExperiment, labHelp: reviewExperiment, labOpen: open,
  labPredict: reveal, labDismiss: close, labMute: close, labResume: resume
};
export const experimentActions = new Set(Object.keys(actions));

export async function handleExperiment(input) {
  const { run, event } = input;
  run.experiment ??= { ...newExperiment(run.lesson), muted: run.quietTask === run.task };
  if (['labRule', 'labCompose', 'labResume'].includes(event.action)) run.experiment.trial = null;
  if (input.allowInference === false) run.experiment.online = false;
  await actions[event.action](input);
}

export function interruptExperiment(run, event) {
  if (!run.experiment || event.action === 'note') return;
  run.experiment.trial = null;
  run.experiment.card = null;
  run.experiment.queued = false;
  run.experiment.proposed = null;
  run.experiment.plan = null;
  run.experiment.reason = 'COLLECTING';
}

export function permittedCard(lab, user) {
  if (user.mode === 'off') return false;
  return Boolean(lab.card && (lab.card.manual || (user.mode !== 'manual' && (lab.card.stage !== 'invite' || user.mode === 'ask'))));
}

function sharePlan(lab) {
  const { checked, decision, history, chosen, options } = lab.plan;
  return {
    only: lab.plan.only, another: lab.plan.another, checked, decision, history, alternatives: options.length,
    approach: chosen?.approach, provider: chosen?.provider, fallback: chosen?.fallback,
    selected: chosen?.id, options: options.map(option => ({ id: option.id, changes: option.path.map(step => step.axis) }))
  };
}

function currentCard(lab, user) {
  if (!permittedCard(lab, user)) return null;
  const { visits } = lab.plan.chosen.preview;
  const { cursor } = lab.card;
  const step = visits[cursor];
  return { ...lab.card, size: visits.length, next: step && { axis: step.axis, input: step.input } };
}

function canRequest(lab, card) {
  return inspectable.has(lab.assessment?.reason) && !card && !lab.proposed && lab.trial?.state !== 'choose';
}

function shareTrial(lab, user, card) {
  const trial = lab.trial;
  if (!trial) return null;
  if (trial.state === 'choose') return canContinueTrial(lab, user.mode) ? { state: 'choose' } : null;
  if (trial.state === 'revised' && !card && lab.card) return null;
  return trial;
}

function controls(lab, user, card) {
  if (user.mode === 'off') return { plan: null, card: null, rules: [], online: false };
  return {
    card, trial: shareTrial(lab, user, card), plan: lab.plan && sharePlan(lab), reason: lab.reason,
    proposed: lab.proposed ? formulaLabel(lab.proposed) : null,
    rules: (lab.assessment?.rules ?? []).map(rule => ruleName(rule, lab.goal)),
    online: Boolean(lab.online && user.allowInference),
    pending: user.mode !== 'manual' && lab.queued && !lab.muted,
    canAsk: canRequest(lab, card)
  };
}

export function experimentView(run, user) {
  const spec = inExperiment(run);
  if (!spec) return null;
  const lab = run.experiment ?? newExperiment(run.lesson);
  const { goal, rows, total, muted } = lab;
  return {
    goal: { kind: goal.kind, target: goal.target, label: goal.formula && formulaLabel(goal.formula) },
    rows: rows.slice(-4), total, fields: spec.fields, initial: spec.initial, muted,
    ...controls(lab, user, currentCard(lab, user))
  };
}
