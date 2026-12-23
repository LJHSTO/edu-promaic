import { z } from 'zod';
import { ClassroomError } from './classroom.js';
import { ActiveDecisionEngine } from '../core_engine/index.js';
import { initialRun, transition } from '../core_engine/tutor/session.js';
import { predictionOptions } from '../core_engine/learning_agent/diagnosis.js';

export const inputSchema = z.strictObject({
  lesson: z.enum(['values', 'limits']).default('limits'),
  prediction: z.enum([...predictionOptions, 'none']),
  choices: z.array(z.enum(['a', 'c'])).min(1).max(3)
});
const engine = new ActiveDecisionEngine();

// Both policies see the same wrong choices, 15 seconds apart. Each keeps its own cooldown.
function countingBaseline(count, lastOffer) {
  return engine.evaluate({
    consecutiveErrors: count,
    interventionsUsed: lastOffer === null ? 0 : 1,
    secondsSinceLastIntervention: lastOffer === null ? null : (count - lastOffer) * 15
  }).action;
}

export async function previewStrategy(input) {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new ClassroomError(400, '请选择图像判断和一到三次算式误选。');
  const { prediction, choices, lesson } = parsed.data;
  const ctx = {
    now: Date.now(), mode: 'auto',
    run: initialRun({ lesson, room: null, round: 0 }, Date.now())
  };
  if (prediction === 'none') Object.assign(ctx.run, { phase: 'practice', task: 1 });
  else await transition(ctx, { action: 'answer', choice: predictionOptions.indexOf(prediction) });
  const attempts = [];
  let lastOffer = null;
  const pointChoice = lesson === 'values' ? 1 : 0;
  for (const choice of choices) {
    const number = attempts.length + 1;
    ctx.now += 15_000;
    const { receipt } = await transition(ctx, { action: 'answer', choice: choice === 'a' ? pointChoice : 2 });
    const baseline = countingBaseline(number, lastOffer);
    if (baseline === 'INTERVENE') lastOffer = number;
    const outcome = { wait: 'silent', invite: 'invited', deliver: 'grounded' }[receipt.status];
    attempts.push({ choice, baseline, outcome, reason: receipt.reason, diagnosis: receipt.diagnosis });
  }
  return { attempts, prediction };
}
