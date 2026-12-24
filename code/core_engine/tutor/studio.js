import { inviteForParameter } from './course-probe.js';

// Every comparison is reconstructed from two submitted parameter settings.
// The client supplies the input, never the observation, diagnosis or answer.
const definitions = {
  function: [1, 5, 3, '输入 x', '移到另一个输入，直线的斜率会改变吗？', '斜率保持不变', '斜率跟着变', 0],
  value: [1, 5, 4, '实心点高度', '比较这两次操作，两侧趋近的高度改变了吗？', '跟着实心点移动', '两侧保持不变', 1],
  point: [1, 5, 5, '点值', '改动点值会改变两侧那条直线吗？', '会', '不会', 1],
  sides: [2, 5, 4, '右侧高度', '刚才只调整了右侧。左侧高度怎样变化？', '不变', '同时变化', 0],
  continuity: [1, 5, 5, '点值', '什么情况下实心点能补上曲线中的空缺？', '点值等于极限', '点值只要存在就行', 0],
  secant: [-14, 14, 10, '间距 h', '比较两次取样，哪些信息由同一个固定点决定？', '所有割线的斜率', '固定点的坐标', 1],
  tangent: [-10, 10, 1, '水平位移', '沿切线走动，切线自身的斜率变了吗？', '没有变', '跟着位移改变', 0],
  chain: [1, 8, 1, '输入增量', '两次输入不同，两层合起来的放大倍数呢？', '仍相同', '不相同', 0],
  area: [1, 6, 2, '正向区间宽度', '当正向区间变宽，固定的负贡献会随它改变吗？', '会', '不会', 1]
};

export function dial(unit) {
  const [min, max, initial, label] = definitions[unit.instrument];
  return { min, max, initial, label };
}

const round = n => Number(n.toFixed(5));
const calculate = {
  function: x => [['输入', x], ['输出', 2 * x + 1], ['斜率', 2]],
  value: y => [['f(1)', y], ['f(0.99)', 1.99], ['f(1.01)', 2.01]],
  point: y => [['h(1)', y], ['h(0.99)', 2.99], ['h(1.01)', 3.01]],
  sides: y => [['左侧趋向', 2], ['右侧趋向', y], ['高度差', y - 2]],
  secant: n => [['间距 h', n / 10], ['固定点', '(3, 9)'], ['割线斜率', n ? 6 + n / 10 : '无定义']],
  tangent: n => [['位移', n / 10], ['切线高度', round(4 + 4 * n / 10)], ['斜率', 4]],
  chain: x => [['Δx', x], ['Δu', 3 * x], ['Δy', 12 * x]],
  area: x => [['正向宽度', x], ['正贡献', x * 3], ['负贡献', -4]]
};

export function compare(unit, a, b) {
  const compute = calculate[unit.instrument] ?? calculate.point;
  const first = compute(a);
  const second = compute(b);
  return {
    header: ['操作', ...first.map(row => row[0])],
    rows: [[ '之前', ...first.map(row => row[1]) ], ['之后', ...second.map(row => row[1])]]
  };
}

export function reflection(unit, pair, id = 'reflection') {
  const [, , , , prompt, ...items] = definitions[unit.instrument];
  const raw = pair ?? [dial(unit).initial, dial(unit).initial === dial(unit).max ? dial(unit).min : dial(unit).max];
  return { id, title: '比较两次操作', setup: '先找保持不变的量，再看哪一项跟着参数变化。', prompt,
    choices: items.slice(0, 2), table: compare(unit, ...raw) };
}

export const correctComparison = (unit, response) => definitions[unit.instrument][7] === response;

export function studioPreset(user = {}) {
  return {
    evidence: user.evidence ?? 'balanced', pace: user.pace ?? 'normal',
    approach: user.approach ?? 'hint', surface: user.surface ?? 'panel', after: user.after ?? 'choose',
    mode: user.mode ?? 'auto'
  };
}

function updatePair(run, unit, trail) {
  if (run.coach?.status !== 'reflect' || !run.coach.pair || trail.length < 2) return;
  const pair = trail.slice(-2);
  run.comparisonPair = pair;
  Object.assign(run.coach, { pair, table: compare(unit, ...pair) });
}

export function moveInstrument({ unit, run, event, profile, mode }) {
  const trail = run.exploration ?? [];
  if (event.value !== trail.at(-1)) trail.push(event.value);
  run.exploration = trail.slice(-12);
  run.coursePage = 'explore';
  event.device = unit.instrument;
  const quiet = ['manual', 'off'].includes(mode) || profile?.evidence === 'repeat';
  if (!quiet) updatePair(run, unit, trail);
  if (quiet || run.reflectionOffered || run.coach || trail.length < 2) {
    return { status: 'wait', reason: 'EXPLORING', steps: ['parameter-commit'] };
  }
  run.reflectionOffered = true;
  const pair = trail.slice(-2);
  run.comparisonPair = pair;
  const receipt = { status: 'reflect', reason: 'EXPLORATION_PAIR', focus: 'contrast', steps: ['parameter-commit', 'compare', 'invite'] };
  run.coach = { ...receipt, table: compare(unit, ...pair), pair };
  return receipt;
}

export function quietAttempt(run) {
  return run.phase === 'practice' && !run.pendingNext && !run.coach && run.errors === 1
    && run.budget < 2 && run.lastHelp === null && run.quietTask !== run.task;
}

function listenOnly(profile) {
  return ['off', 'manual'].includes(profile.mode) || profile.evidence === 'repeat' || profile.pace === 'more-time';
}

const minimumReflection = 45_000;
const freshness = 180_000;

// Send a relative lifetime so a slow client or a different device clock cannot revive a stale mistake.
export function recheckWindow(run, now, profile) {
  if (!quietAttempt(run) || listenOnly(profile) || profile.goal === 'independent') return null;
  const last = run.events.at(-1);
  if (last?.action !== 'answer' || last.correct || last.task !== run.task) return null;
  const age = now - last.at;
  if (age < 0 || age > freshness) return null;
  return { delayMs: minimumReflection + 1000, expiresMs: freshness - age };
}

export function canReconsider(run, now, profile) {
  const window = recheckWindow(run, now, profile);
  return window !== null && window.expiresMs <= freshness - minimumReflection;
}

export function challenge(unit, seed) {
  const { initial, max, min } = dial(unit);
  const other = min + (seed % (max - min + 1));
  return reflection(unit, [initial, initial === other ? (initial === min ? max : min) : other], 'challenge');
}

const demonstrations = {
  functions: ['拿到输入，先找图上的横坐标。', '把这个数代入指定的函数。', '沿竖线找到图像，再检查纵坐标。', '若 r(t) = 4t − 3，输入 3 会得到 9。图上的点写作 (3, 9)，斜率另看系数 4。'],
  values: ['先把实心点的高度单独记一行。', '在它左右各找一个很近的点。', '缩小两侧的距离，看它们是否靠近同一高度。', '设 r(t) 在 t ≠ 3 时取 t + 4，另给 r(3) = 10。2.99 和 3.01 对应 6.99 和 7.01。如果只把 10 改成 11，这两个样本会变吗？'],
  limits: ['先标出分母为零的位置。', '在这个位置以外把分子拆成因式。', '检查约分后的式子适用于哪些输入，再看两侧。', '看 (t² − 25)/(t − 5)。当 t ≠ 5 时能约去 t − 5，剩下 t + 5。原式能直接取 t = 5 吗？'],
  sides: ['标出分界点。', '分别写出左边和右边的计算规则。', '两侧都有有限极限时，再比较是否相同。', '设左边的高度趋近 7，右边趋近 9。无论怎样给中间那个点赋值，这两侧仍各自沿着原来的曲线走。'],
  continuity: ['先看这个点有没有定义。', '再看两侧能否趋近同一个有限值。', '最后把这个值和点上的取值比较。', '一条直线在 t = 4 留了个洞，两侧趋向 7。要把曲线接起来，你会把实心点放在什么高度？'],
  derivative: ['选定要求变化率的位置。', '计算到邻近点的纵向变化和横向变化之比。', '让两点靠近，观察这个比值的趋势。', '设路程为 s(t) = t²。在 t = 4 和 t = 4.1 两处，路程增加 0.81，用时 0.1。这一段的平均速度怎样算？'],
  tangent: ['写下切点的高度和斜率。', '用带符号的水平位移乘斜率。', '把算出的高度变化加回起点。', '起点高度为 10，切线斜率为 2，向左移动 0.1。高度变化为 −0.2，终点高度要从哪里算起？'],
  chain: ['写出中间变量和外层的关系。', '在对应的中间值上求外层变化率。', '再看输入变化怎样传到中间变量。', '每多做一份模型要加 2 个零件，每个零件要用 5 克原料。用这两层关系，怎样算每份模型多用的原料？'],
  integral: ['按高度或方向变化的位置分段。', '算各段的宽度乘高度，保留正负号。', '把带符号的贡献加起来。', '水箱以每分钟 2 升进水 4 分钟，又以每分钟 1 升排水 3 分钟。水量增加了 8 升，又减少了 3 升。']
};

export function adjustSupport(unit, profile, response, event) {
  if (event.action === 'ask' || !profile || response.tool === 'compare-lab') return response;
  const hints = demonstrations[unit.id];
  if (profile.approach === 'steps') return { ...response, guide: hints.slice(0, 3) };
  if (profile.approach === 'worked') return { ...response, example: hints[3] };
  return response;
}

const controls = {
  'point_y_coordinate-slider': '实心点高度', 'gap_width-slider': '空缺宽度', 'input_x-slider': '输入值', 'num_dots-slider': '取点数量', 'x-position-slider': '观察点', 'breakpoint-slider': '分界点',
  'approach_speed-slider': '靠近速度', 'epsilon-slider': '观察范围', 'leftStart-slider': '左侧起点', 'rightStart-slider': '右侧起点',
  'x1-slider': '第一个点', 'x2-slider': '第二个点', 'h_value-slider': '水平间距', 'x0-slider': '切点位置',
  'inner_slope_k-slider': '内层斜率', 'x_pos-slider': '输入位置', 'partition_count-slider': '分割份数',
  'amplitude-slider': '振幅', 'frequency-slider': '频率', 'offset-slider': '偏移量'
};

function promptFor(event, last) {
  if (event.action === 'parameter') return inviteForParameter(event, last);
  if (event.step === 3) return { prompt: '你已经看完三步推理。要换一个条件，看看这个方法还能用吗？' };
}

function updatingLab(coach, offer) {
  return coach?.status === 'reflect' && coach.lab && offer.lab;
}

function classroomInvitation({ run, event, profile, mode }, last) {
  const offer = promptFor(event, last);
  if (offer?.lab) run.labObservation = { scene: event.scene, ...offer.lab };
  if (!offer || ['manual', 'off'].includes(mode) || profile?.evidence === 'repeat') return;
  // Refresh an open invitation in place. This is not a second intervention.
  if (updatingLab(run.coach, offer)) {
    Object.assign(run.coach, offer);
    event.activity += '（已更新对照）';
    return;
  }
  if (run.reflectionOffered || run.coach) return;
  run.reflectionOffered = true;
  const receipt = { status: 'reflect', focus: 'contrast', reason: 'MAIC_BOUNDARY' };
  run.coach = { ...receipt, ...offer };
  event.receipt = { ...receipt, steps: ['courseware', 'compare', 'invite'] };
}

function scenarioChanged(run, event) {
  run.scenarios ??= {};
  if (run.scenarios[event.scene] === event.scenario) return;
  for (const key of Object.keys(run.parameters)) if (key.startsWith(event.scene + '-')) delete run.parameters[key];
  run.scenarios[event.scene] = event.scenario;
  run.labObservation = null;
  run.courseLab = null;
  if (run.coach?.lab || run.coach?.activity?.id === 'courseware') {
    run.coach = null;
    run.notice = '实验情形已切换，之前的对照已收起。调整两次后，可以问我这两次有什么变化。';
  }
}

function recordParameter(run, event) {
  scenarioChanged(run, event);
  const prefix = event.scene + '-';
  const key = prefix + event.index;
  const previous = run.parameters[key];
  run.parameters[key] = event.value;
  const shown = event.control === 'h_value-slider' ? Number((10 ** event.value).toPrecision(6)) : event.value;
  event.activity = (controls[event.control] ?? '课件参数') + ' · ' + shown;
  return previous;
}

function onCourseware(input) {
  const { run, event } = input;
  run.stepsSeen ??= {};
  run.parameters ??= {};
  let last;
  if (event.action === 'scenario') {
    scenarioChanged(run, event);
    event.activity = '切换实验情形';
    return;
  }
  if (event.action === 'parameter') last = recordParameter(run, event);
  else {
    run.stepsSeen[event.scene] = event.step;
    event.activity = '展开推理 · 第 ' + event.step + ' 步';
  }
  classroomInvitation(input, last);
}

function answerChallenge({ run, unit, event, now }) {
  const correct = correctComparison(unit, event.response);
  event.correct = correct;
  if (event.action === 'challenge') {
    run.challengeResult = { correct, at: now, response: event.response };
    event.activity = '换条件挑战';
  } else {
    run.contrastPassed = correct;
    run.notice = correct ? '条件对比已完成。接下来，自己做一次预测。' : '再对照两行，找出变化和不变的量。';
    event.activity = '教师新增的条件对比';
  }
}

function changePage(run, event) {
  if (run.scene !== event.scene) run.labObservation = null;
  run.scene = event.scene;
  run.coursePage = 'lecture';
  run.coach = null;
  run.notice = null;
  event.activity = event.pageTitle;
}

export function studioEvent(input) {
  const { run, event, now } = input;
  switch (event.action) {
    case 'page':
      changePage(run, event);
      break;
    case 'explore':
      run.coursePage = 'explore';
      run.coach = null;
      run.notice = null;
      break;
    case 'scenario':
    case 'parameter':
    case 'reveal':
      onCourseware(input);
      break;
    case 'move':
      event.receipt = moveInstrument(input);
      break;
    case 'compare':
    case 'challenge':
      answerChallenge(input);
      break;
    case 'snooze':
      run.lastHelp = now;
      run.coach = null;
      run.quietTask = run.task;
      run.notice = '本题不再主动提醒。需要时可以手动提问。';
      break;
    default: return false;
  }
  return true;
}
