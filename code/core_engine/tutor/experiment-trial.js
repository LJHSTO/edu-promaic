import { assess, predictions, ruleName } from './experiment-space.js';
import { planExperiment } from './experiment-agent.js';

// Keep the counterexample even when it falls outside the rolling display buffer.
// A rejected equation cannot become compatible again until the objective changes.
export function updateEvidence(run, row) {
  const { lesson, experiment: lab } = run;
  if (lab.goal.kind === 'target') return assess(lesson, lab.goal, lab.rows);
  const next = assess(lesson, lab.goal, [row]);
  if (lab.goal.kind === 'free' || !lab.assessment) return next;
  const rules = lab.assessment.rules.filter(key => next.rules.includes(key));
  return { rules, reason: rules.length > 1 ? 'UNRESOLVED' : 'DISTINGUISHED' };
}

export function beginTrial(lab) {
  const { card, plan, assessment } = lab;
  lab.trial = {
    state: 'choose', before: plan.chosen.preview.visits.length, only: plan.only,
    demonstrated: card.stage === 'result' ? card.reveals.at(-1).input : null,
    rules: assessment.rules, manual: card.manual
  };
  lab.card = null;
  lab.plan = null;
  lab.queued = false;
}

export function canContinueTrial(lab, mode) {
  return lab.trial?.state === 'choose' && mode !== 'off' && (mode !== 'manual' || lab.trial.manual);
}

function evidence(lesson, lab, input) {
  const { rules, demonstrated, before } = lab.trial;
  const values = predictions(lesson, lab.goal, input, rules);
  const repeated = demonstrated && input.every((x, i) => demonstrated[i] === x);
  return { names: rules.map(key => ruleName(key, lab.goal)), values, before, repeated: Boolean(repeated) };
}

// The student asks to test one point of their own. No further network call or
// second prompt is needed. If it fails, recompute from that new origin.
export async function checkTrial({ run, profile, signal, trace }, row) {
  const { lesson, experiment: lab } = run;
  const check = evidence(lesson, lab, row.input);
  if (new Set(check.values).size > 1) {
    lab.trial = { ...check, state: 'found', after: 0 };
    return 'TRIAL_FOUND';
  }
  const { goal, rows, assessment } = lab;
  const { only } = lab.trial;
  const plan = await planExperiment({ lesson, rows, goal, assessment, only, preference: profile.approach, signal, trace }, true);
  lab.plan = { ...plan, only };
  const after = plan.chosen?.preview.visits.length ?? 0;
  lab.trial = { ...check, state: 'revised', after };
  if (!after) return 'NO_SEPARATION';
  lab.card = { stage: 'predict', cursor: 0, reveals: [], manual: true };
  return 'TRIAL_REVISED';
}
