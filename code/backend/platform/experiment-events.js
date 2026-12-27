import { z } from 'zod';
import { requireThat } from './store.js';
import { inExperiment, newExperiment, permittedCard } from '../../core_engine/tutor/experiment-state.js';
import { formulaSchema } from '../../core_engine/tutor/experiment-agent.js';
import { reviewInput, maskContacts } from '../../core_engine/learning_agent/guardrails.js';

const action = name => z.strictObject({ action: z.literal(name), scene: z.number().int().min(0).max(15) });
const knob = z.number().finite().min(-3).max(5);
export const experimentEvents = [
  action('labSample').extend({ input: z.tuple([knob, knob]) }),
  action('labTarget').extend({ goal: z.enum(['discover', 'outer', 'sum', 'height', 'target', 'rise', 'free']),
    target: z.number().min(-2.5).max(2.5).optional() }),
  action('labOnline').extend({ enabled: z.boolean() }),
  action('labCompose').extend({ formula: formulaSchema }),
  action('labRule').extend({ claim: z.string().trim().min(2).max(120) }),
  action('labPredict').extend({ answer: z.enum(['same', 'different', 'unsure']) }),
  action('labHelp').extend({ only: z.enum(['k', 'x', 'left', 'right']).optional(), another: z.boolean().optional() }),
  ...['labChoose', 'labConsider', 'labConfirm', 'labOpen', 'labMute', 'labResume', 'labDismiss'].map(action)
];

function validateTarget(spec, event) {
  requireThat(spec.goals.includes(event.goal), '请选择本实验支持的目标。');
  const point = event.target;
  const valid = Number.isFinite(point) && Math.abs(point * 20 - Math.round(point * 20)) < 1e-7;
  requireThat(event.goal === 'target' ? valid : point === undefined, '目标位置应在 −2.5 到 2.5 之间，以 0.05 为单位。');
}

function validateClaim(user, run, event) {
  requireThat(run.lesson === 'chain' && user.allowInference && user.mode !== 'off', '请先允许在线讲解。', 403);
  const checked = reviewInput(event.claim, run.lesson, false, true);
  requireThat(!checked.block, checked.message);
  requireThat(maskContacts(checked.text) === checked.text, '只需描述两个量的计算关系，请删掉个人信息。');
  return { ...event, claim: checked.text };
}

const conditions = {
  labOpen: (lab, active) => active && lab.card.stage === 'invite',
  labPredict: (lab, active) => active && lab.card.stage === 'predict',
  labHelp: (lab, _, { another }) => lab.rows.length > 0 && (!another || lab.card?.stage === 'result'),
  labConfirm: lab => Boolean(lab.proposed),
  labConsider: (lab, _, event, user) => lab.queued && !lab.muted && user.mode !== 'manual',
  labChoose: (lab, active) => active && lab.goal.kind !== 'target' && lab.card.stage !== 'invite',
  labDismiss: (lab, active) => active || Boolean(lab.trial)
};

function validateAction(user, lab, event, spec) {
  if (event.action === 'labCompose') return spec.initialGoal === 'discover';
  if (event.only) {
    requireThat(Object.hasOwn(spec.axes, event.only) && lab.goal.kind !== 'target', '当前实验没有这个可调量。');
  }
  const condition = conditions[event.action];
  return !condition || condition(lab, permittedCard(lab, user), event, user);
}

export function validateExperiment(user, run, event) {
  const spec = inExperiment(run);
  requireThat(spec && run.scene === event.scene, '请回到当前课件的拖动实验。', 409);
  if (event.action === 'labSample') requireThat(spec.valid(event.input), '请在课件允许的范围内调整控件。');
  if (event.action === 'labTarget') validateTarget(spec, event);
  if (event.action === 'labRule') return validateClaim(user, run, event);
  if (['labSample', 'labTarget'].includes(event.action)) return event;
  requireThat(user.mode !== 'off', '当前已暂停帮助。', 403);
  if (event.action === 'labOnline' && event.enabled) requireThat(user.allowInference, '在线讲解未开启。', 403);
  const lab = run.experiment ?? newExperiment(run.lesson);
  requireThat(validateAction(user, lab, event, spec), '实验条件已经改变，请按当前读数操作。', 409);

  return event;
}
