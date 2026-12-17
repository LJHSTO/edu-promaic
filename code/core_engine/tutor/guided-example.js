import { compare, dial } from './studio.js';
import { courseActivity } from './course-probe.js';

// Plans contain values for one teaching control only. No model output is executed in the player.
export function planExample(run, unit) {
  const activity = run.coach?.activity;
  if (!activity) return null;
  if (activity.id === 'courseware' && run.courseLab) {
    const { control, pair, scenario } = run.courseLab;
    return { kind: 'courseware', scene: run.scene, control, pair, scenario,
      prompt: activity.prompt, table: courseActivity(run.courseLab).table, setup: activity.setup };
  }
  if (activity.table && activity.id !== 'reflection') {
    return { kind: 'rows', prompt: activity.prompt, table: activity.table, setup: activity.setup };
  }
  return graphExample(run, unit, activity);
}

function graphExample(run, unit, activity) {
  const { initial, min, max } = dial(unit);
  const other = unit.id === 'limits' ? 2 : initial === max ? min : max;
  const pair = activity.id === 'reflection' ? (run.comparisonPair ?? run.exploration.slice(-2)) : [initial, other];
  if (pair.length !== 2 || (activity.id !== 'reflection' && !['graph', 'value'].includes(activity.visual))) return null;
  return { kind: 'graph', instrument: unit.instrument, pair, prompt: activity.prompt,
    setup: '先记录初始状态，再只改一个量。', table: compare(unit, ...pair) };
}

export function recordExample(run, plan, event) {
  const name = { graph: '对比图形', rows: '对照数表', courseware: '重放两次课件操作' }[plan.kind];
  event.activity = name;
  event.support = { ...plan, id: 'illustration', title: name };
  event.receipt = { status: 'illustrate', reason: 'GUIDE_REQUEST', steps: ['consent', 'reconstruct', 'hand-back'] };
}
