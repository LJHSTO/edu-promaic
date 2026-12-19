// Each topic maps to an authored page and a concrete observation. Multiple courses can
// use the same knowledge point, so we match point and type instead of a global page number.
const paths = {
  functions: [
    ['01-K01', 'slide', 5, '先报出输入值，再跟着讲解查一次输出。'],
    ['01-K02', 'simulation', 0, '换两个输入，对照坐标的高度和图线的方向。']
  ],
  values: [
    ['02-K02', 'worked', 2, '把单点值和两侧趋近的高度分别写一行。'],
    ['02-K02', 'slide', 5, '跟着左右两侧的箭头，先不看中间的点。']
  ],
  limits: [
    ['02-K01', 'slide', 5, '读出表中左右两列的趋势，先把中间一格留空。'],
    ['02-K01', 'simulation', 0, '移动输入位置。在哪一点原分式没有定义？在它旁边呢？']
  ],
  sides: [
    ['02-K02', 'slide', 3, '先看左侧怎么取数，再听下一段的右侧取法。'],
    ['02-K02', 'simulation', 0, '选跳跃间断，把两个方向分别记录下来。']
  ],
  continuity: [
    ['02-K03', 'slide', 5, '核对点值、两侧趋势和两者的关系。'],
    ['02-K03', 'simulation', 0, '试着补点。留意哪些空缺可以只改一点来修复。']
  ],
  derivative: [
    ['03-K01', 'slide', 3, '看割线的倾斜程度，再和点的高度比较。'],
    ['03-K01', 'simulation', 0, '缩小两个点的间隔，观察割线斜率，不要直接把间隔取成零。']
  ],
  tangent: [
    ['03-K02', 'slide', 4, '标记切点，再分开记录起点高度和高度增量。'],
    ['03-K02', 'simulation', 0, '从切点出发，区分移动的距离和最终位置。']
  ],
  chain: [
    ['04-K03', 'slide', 4, '先听容易漏掉的那一步，再核对内层变化率。'],
    ['04-K03', 'simulation', 0, '改变内层斜率，观察两层变化率怎样组合。']
  ],
  integral: [
    ['06-K01', 'slide', 3, '选一个小矩形，找出宽度和高度各自的含义。'],
    ['06-K02', 'slide', 3, '观察流入和流出两段，比较总流量和净变化。']
  ]
};

function afterCheck(result, check) {
  if (check?.result) return check.result.judgement === 'both' ? null : 'return';
  return !result.firstPass || result.confidence === 'low' ? 'independent' : null;
}

function need(run, check) {
  if (run.phase === 'verification') return null;
  if (run.phase === 'complete') return afterCheck(run.result, check);
  if (run.coach?.status === 'pause') return 'paused';
  if (run.phase === 'practice' && run.coach?.status === 'invite') return 'invited';
  return null;
}

function focusFor(run, check) {
  return check?.result?.focus ?? run.result?.miss ?? run.coach?.focus ?? run.lastPattern;
}

export function suggestMaterial(run, check, pages, user) {
  const reason = need(run, check);
  if (!reason || ['off', 'manual'].includes(user.mode)) return null;
  const focus = focusFor(run, check);
  const index = ['gap', 'domain'].includes(focus) ? 1 : 0;
  const [point, kind, part, prompt] = paths[run.lesson][index];
  const scene = pages.findIndex(page => page.point === 'GH-' + point && page.kind === kind);
  if (scene < 0) return null;
  const page = pages[scene];
  const track = part && page.tracks?.[part - 1] ? part : 0;
  return { scene, kind, track, prompt, reason, title: page.title, lesson: run.lesson };
}
