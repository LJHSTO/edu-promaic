import { z } from 'zod';
import { ClassroomError, createClassroom } from './classroom.js';
import { ActiveDecisionEngine } from '../core_engine/index.js';
import { createLearningAgent } from '../core_engine/learning_agent/agent.js';
import { predictionOptions } from '../core_engine/learning_agent/diagnosis.js';
import { hintAt } from './classroom-content.js';

const inputSchema = z.strictObject({
  prediction: z.enum([...predictionOptions, 'none']),
  choices: z.array(z.enum(['a', 'c'])).min(1).max(3)
});
const engine = new ActiveDecisionEngine();
const agent = createLearningAgent({ engine, approvedFallback: hintAt });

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
  const { prediction, choices } = parsed.data;
  let clock = Date.now();
  const sandbox = createClassroom({ engine, agent, now: () => clock });
  sandbox.publish();
  let session = sandbox.createSession();
  async function submit(data) {
    const { id, revision } = session;
    session = await sandbox.submit(id, { ...data, revision, eventId: 'preview-' + revision });
  }
  if (prediction !== 'none') await submit({ action: 'predict', prediction });
  for (const choice of choices) {
    clock += 15000;
    await submit({ action: 'answer', choice });
  }
  let lastOffer = null;
  const { timeline } = sandbox.teacherOverview().sessions[0];
  const attempts = timeline.filter(item => item.action === 'answer').map((event, index) => {
    const baseline = countingBaseline(index + 1, lastOffer);
    if (baseline === 'INTERVENE') lastOffer = index + 1;
    const { diagnosis, reason, outcome } = event.agent;
    return { choice: event.choice, baseline, outcome, reason, diagnosis };
  });
  return { attempts, prediction };
}
