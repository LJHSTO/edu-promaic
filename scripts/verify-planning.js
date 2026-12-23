// Opt-in only. Uses authored course materials and synthetic counts, never a classroom.
import { writeFileSync, mkdirSync } from 'node:fs';
import { createInference } from '../code/backend/platform/inference.js';
import { createTrace, failureCode } from '../code/backend/platform/runtime.js';
import { courseware } from '../code/backend/platform/materials.js';
import { catalog, lessonById } from '../code/core_engine/tutor/curriculum.js';
import { planLesson } from '../code/core_engine/tutor/lesson-agent.js';

const infer = createInference(process.env.PROMAIC_MODEL_FILE);
if (!infer || !process.argv.includes('--online')) throw new Error('请配置 PROMAIC_MODEL_FILE 并明确指定 --online。最多调用模型 36 次。');

function checkPlan(plan, pages) {
  const matched = pages[plan.source.page].tracks.some(track => track.file === plan.source.audio && track.text === plan.source.text);
  return matched && Boolean(pages[plan.firstPage]) && (!plan.compare || !!plan.activity);
}

async function check(unit, i) {
  const goal = ['experiment', 'diagnose', 'transfer'][i % 3];
  const watchFocus = i % 3 === 1 ? 'gap' : undefined;
  const trigger = watchFocus ? { watchFocus } : {};
  const pages = courseware(unit.id);
  const summary = {
    started: 6, mistakes: 3, pointCount: watchFocus ? 1 : 3, gapCount: watchFocus ? 3 : 0, outreach: 2, completed: 4,
    verified: 2, returns: { both: 0, reason: 0, calculation: 0, retry: 0 }, suggested: watchFocus ?? 'point', ...trigger
  };
  const trace = createTrace({ now: Date.now() });
  const sample = { lesson: unit.id, goal, watchFocus };
  const native = (request, signal) => infer(request, signal, metadata => trace.recordCall(metadata));
  try {
    const plan = await planLesson({ unit, goal, signalSummary: summary, pages, trace, infer: native, signal: AbortSignal.timeout(18_000) });
    const valid = checkPlan(plan, pages);
    Object.assign(sample, { valid, source: plan.source.id, opener: pages[plan.firstPage].title, compare: plan.compare, question: plan.question });
  } catch (error) {
    Object.assign(sample, { valid: false, error: failureCode(error) });
  }
  const { calls, spans, ms } = trace.snapshot();
  const tokens = calls.reduce((sum, item) => sum + (item.usage ? item.usage.input + item.usage.output : 0), 0);
  return { ...sample, ms, tokens, responses: calls.length, model: calls[0]?.model, steps: spans.map(row => row.name) };
}

const samples = [];
for (const [index, row] of catalog.entries()) {
  const result = await check(lessonById(row.id), index);
  samples.push(result);
  console.log(result.lesson, result.valid, result.ms, result.error ?? result.question);
}
mkdirSync('output/quality', { recursive: true });
writeFileSync('output/quality/planning-live.json', JSON.stringify({ date: new Date().toISOString(), samples }, null, 2) + '\n');
if (samples.some(row => !row.valid)) process.exitCode = 1;
