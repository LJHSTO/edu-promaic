// A response pattern selects a hypothesis to check, never a mastery label.
export const predictionOptions = Object.freeze(['point', 'stable', 'gap']);

export function collectEvidence(events, current) {
  const practice = events.filter(item => item.phase === 'practice');
  const prior = practice.find(item => item.action === 'predict')?.prediction ?? null;
  const lastSupport = practice.findLastIndex(item => ['probe', 'defer', 'dismiss-probe'].includes(item.action)
    || item.hintLevel || item.action === 'consult' || item.action === 'toggle-help');
  const recent = practice.slice(lastSupport + 1).filter(item => item.action === 'answer');
  const patterns = recent.slice(-2).map(item => item.pattern);
  return {
    prior: lastSupport < 0 ? prior : null,
    previous: patterns.at(-1) ?? null,
    earlier: patterns.at(-2) ?? null,
    latest: current.pattern,
    afterSupport: lastSupport >= 0
  };
}

export function assessAttempt(evidence) {
  const { prior, latest, previous, earlier, afterSupport } = evidence;
  if (latest === previous) {
    if (prior === 'stable' && latest === 'point') return { code: 'REPRESENTATION_GAP', focus: 'domain', offer: true };
    return { code: 'REPEATED_PATTERN', focus: latest, offer: true };
  }
  if (previous && !earlier) return { code: 'STRATEGY_CHANGE', focus: null, offer: false };
  if (earlier && latest === earlier) return { code: 'OSCILLATION', focus: 'contrast', offer: true };
  if (prior === latest) return { code: 'CROSS_TASK_MATCH', focus: latest, offer: true };
  return { code: afterSupport ? 'TRY_AFTER_SUPPORT' : 'SINGLE_ATTEMPT', focus: null, offer: false };
}

export function adaptDecision(baseline, evidence, nextLevel) {
  const diagnosis = { ...assessAttempt(evidence), evidence, baseline: baseline.action };
  // Neither evidence nor an earlier graph prediction can override a hard guard, cooldown or budget.
  if (!['OBSERVE', 'REPEATED_ERRORS'].includes(baseline.reasonCode)) return { ...baseline, diagnosis };
  return {
    action: diagnosis.offer ? 'INTERVENE' : 'SILENCE',
    level: diagnosis.offer ? Math.min(nextLevel, 5) : 0,
    reasonCode: diagnosis.code,
    diagnosis
  };
}
