import * as current from '../../code/core_engine/tutor/session.js';
import { studioPreset } from '../../code/core_engine/tutor/studio.js';
import { experimentView } from '../../code/core_engine/tutor/experiment-state.js';

export function labFixture(lesson = 'chain', params = {}, engine = current) {
  const { infer, ...prefs } = params;
  const user = { mode: 'ask', allowInference: Boolean(infer), ...prefs };
  const ctx = { now: 1000000, profile: studioPreset(user), mode: user.mode, infer, allowInference: user.allowInference,
    preference: user.goal === 'independent' ? 'more-time' : user.pace };
  const run = engine.initialRun({ id: 'synthetic', lesson, room: null, round: 0, seed: 4 }, ctx.now);
  ctx.run = run;
  const act = (action, fields) => engine.transition(ctx, { action, scene: 1, ...fields });
  const sample = input => act('labSample', { input });
  const view = () => experimentView(run, user);
  const review = async () => {
    if (view().pending) await act('labConsider');
    return view();
  };
  return { run, ctx, user, act, sample, view, review };
}

export async function experimentOn(inputs, params, lesson = 'chain') {
  const lab = labFixture(lesson, params);
  await lab.act('page');
  if (params?.infer) await lab.act('labOnline', { enabled: true });
  for (const input of inputs) await lab.sample(input);
  return lab;
}

export const average = { first: 'outer', operator: 'average', second: 'inner' };
export const oneStep = [[1, 1.5], [1, 2]];
export const twoSteps = [[1, 1.5], [1, 0]];
export const distinguished = [[1.5, 1], [2, 1]];
