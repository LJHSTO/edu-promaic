import { z } from 'zod';
import { courseware } from './materials.js';
import { dial, canReconsider } from '../../core_engine/tutor/studio.js';
import { lessonById } from '../../core_engine/tutor/curriculum.js';
import { requireThat } from './store.js';

const page = z.number().int().min(0).max(15);
const response = z.number().int().min(0).max(1);
export const courseEvents = [
  z.strictObject({ action: z.literal('page'), scene: page }),
  z.strictObject({ action: z.literal('reveal'), scene: page, step: z.number().int().min(1).max(16) }),
  z.strictObject({ action: z.literal('scenario'), scene: page, scenario: z.number().int().min(0).max(3) }),
  z.strictObject({ action: z.literal('parameter'), scene: page, index: z.number().int().min(0).max(24), value: z.number().finite(), scenario: z.number().int().min(0).max(3).default(0) }),
  z.strictObject({ action: z.literal('move'), value: z.number().int().min(-14).max(14) }),
  z.strictObject({ action: z.literal('explore') }),
  z.strictObject({ action: z.literal('reconsider') }),
  z.strictObject({ action: z.literal('challenge'), response }),
  z.strictObject({ action: z.literal('compare'), response }),
  z.strictObject({ action: z.literal('snooze') })
];
export const studioActions = new Set(courseEvents.map(schema => schema.shape.action.value));

function requireRange(scene, event) {
  requireThat(!['GH-03-K01', 'GH-04-K03'].includes(scene.point), '本页需要同时记录两个参数，请刷新课件。', 409);
  const slider = scene.ranges?.[event.index];
  requireThat(slider, '课件中没有这个参数。');
  const intervals = { 'GH-02-K01': [[-1, 5], [-8, 8], [-1, 9]], 'GH-02-K02': [null, null, null, null] };
  const choices = intervals[scene.point] ?? [null];
  requireThat(event.scenario < choices.length, '请选择当前课件中的情形。');
  const [min, max] = choices[event.scenario] ?? [slider.min, slider.max];
  requireThat(min <= event.value && event.value <= max, '参数不在当前课件的范围内。');
  return { ...event, control: slider.id };
}

function requireScenario(scene, data) {
  const total = { 'GH-02-K01': 3, 'GH-02-K02': 4 }[scene.point] ?? 0;
  requireThat(scene.kind === 'simulation' && data.scenario < total, '请先在当前实验里选择一种情形。');
  return data;
}

function requireScene(run, event) {
  const scene = courseware(run.lesson)[event.scene];
  requireThat(scene, '这一页不在当前课件里。');
  const data = { ...event, pageTitle: scene.title, point: scene.point, kind: scene.kind };
  if (event.action === 'page') return data;
  requireThat((run.scene ?? 0) === event.scene && run.coursePage !== 'explore', '已切换课件。', 409);
  if (event.action === 'scenario') return requireScenario(scene, data);
  if (event.action === 'parameter') return requireRange(scene, data);
  requireThat(scene.kind === 'worked', '当前页面没有分步推理。');
  requireThat(event.step <= 3 && event.step === (run.stepsSeen?.[event.scene] ?? 0) + 1, '推理进度已改变，请刷新课件。', 409);
  return data;
}

function requirePrediction(run, event) {
  requireThat(run.phase === 'predict', '请回到当前活动。', 409);
  if (event.action === 'explore') return event;
  if (event.action === 'move') {
    const { min, max } = dial(lessonById(run.lesson));
    requireThat(event.value >= min && event.value <= max, '课件参数超出范围。');
    return event;
  }
  return requireScene(run, event);
}

function verifyContrast(run) {
  requireThat(run.edition?.compare && run.phase === 'predict' && !run.contrastPassed, '本轮没有待核对的对比活动。', 409);
}

export function validateStudioEvent(user, run, event, now) {
  switch (event.action) {
    case 'challenge':
      requireThat(run.result && !run.challengeResult, '挑战需在独立题后完成，每轮一次。', 409);
      break;
    case 'reconsider':
      requireThat(canReconsider(run, now, user), '当前应先保留独立尝试。', 409);
      break;
    case 'snooze':
      requireThat(run.phase === 'practice' && run.coach?.status === 'invite', '没有正在等待的邀请。', 409);
      break;
    case 'compare':
      verifyContrast(run);
      break;
    default:
      return requirePrediction(run, event);
  }
  return event;
}
