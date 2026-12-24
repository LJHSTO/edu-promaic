import { isFollowUp, questionTopic } from '../learning_agent/guardrails.js';

// The three entries in each row are aligned with the lesson's three authored concepts.
// The first prompt checks understanding. The second gives a new context for a follow-up.
const prompts = {
  functions: [
    ['固定一个横坐标后，沿哪条方向能找到输出？', '把一个输入交给同一条规则，只会得到一个输出。不同输入可以得到同一个输出，例如平方函数在 1 和 −1 处取值相同。'],
    ['把整条直线上移一格，斜率会跟着变吗？', '比较 y = 2x 和 y = 2x + 7。它们每向右走一格都升高两格，但同一个横坐标处的高度不同。'],
    ['选同一个输入，核对表里的数和图上的高度。', '在 y = 2x + 3 里取 x = 1。数表的一列是 1 和 5，在坐标系中就对应点 (1, 5)。']
  ],
  values: [
    ['把实心点遮住，左右两段线还朝原来的高度靠近吗？', '想象在一条直线上只挪动一个点。不管离它多近，只要还没到这个点，代入的仍是原来的式子。'],
    ['如果把实心点擦掉，图上哪两段线还能帮你判断趋势？', '假设一段直线在某处留了一个洞。把洞补在原高度，或在别的高度画一个实心点，洞两侧的直线都没动。'],
    ['左右两侧如果趋向不同的高度，取平均能让两条线碰到一起吗？', '左侧始终靠近 6，右侧始终靠近 8。取平均得到的 7 并非任何一侧的趋向，两侧没有共同极限。']
  ],
  limits: [
    ['先盖住单独给出的点值，附近还可以用哪个式子？', '把只在一个位置生效的规则单独写一行，再把点外的规则写一行。求附近的趋势时先读点外那行。'],
    ['约去因子时，必须先排除哪个输入？', '看 (t² − 16)/(t − 4)。在 t ≠ 4 时可以化成 t + 4。到了 4，原式分母为零，化简式却有定义。'],
    ['分别从左右取两个更近的数，两列靠近的是同一个高度吗？', '可以比较 0.9 和 1.1，再比较 0.99 和 1.01。取样是在找趋势，最后还要用点外的关系核对。']
  ],
  sides: [
    ['先标出分界点。左边和右边各用哪段规则？', '如果分界点是 3，2.99 走左侧那段，3.01 走右侧那段。恰好等于 3 的点单独记录。'],
    ['只知道左边的趋势，还缺哪条信息？', '两条线可以都靠近同一个空心点，也可以分别靠近两个高度。先看每侧是否趋向一个有限值，再把两个值放在一起比。'],
    ['左右各自趋向哪个数？取平均后还能代表任何一侧吗？', '一边的高度始终是 1，另一边始终是 9。中间的 5 从未成为任何一边的趋势。']
  ],
  continuity: [
    ['依次检查有没有点值、有没有共同极限、两者是否相等。', '在一条完整直线上单独挪走一个实心点，点值和极限都可能存在，却未必相等。'],
    ['补点前，能先找到一个两侧共同靠近的高度吗？', '一条线只缺一个点时，先看两段线是否都向同一个洞口靠近。若是，就把点补到那个高度。'],
    ['如果左右高度不同，挪中间的一点能改变哪一侧的趋势？', '一段曲线从左靠近 3，从右靠近 7。改变分界点上的取值，两段曲线各自的走向仍然不变。']
  ],
  derivative: [
    ['把曲线整体上移一格，切线的斜率会跟着变吗？', '把路程画成随时间变化的曲线。图上一点的高度以米为单位，斜率则是每秒多少米。'],
    ['让 h 越来越小，和直接把 h 写成 0，分母有什么不同？', '若 q(x) = x²，差商的分子 (a+h)² − a² 含有因子 h。只有 h ≠ 0 时才能约去它，再让 h 趋近 0。'],
    ['让间距从正、负两个方向缩小，差商会靠近同一个值吗？', '一段时间的平均速度取决于两端。把一端固定，另一端逐步靠近，才有机会看出固定时刻的瞬时速度。']
  ],
  tangent: [
    ['斜率乘位移算出了高度的变化。还差哪个起始量？', '从海拔 120 米的地方上升 8 米，8 米是高度变化。要描述新的海拔，还得用起点的高度。'],
    ['把切点的横坐标放在减号的哪一边，才能让向左移动得到负位移？', '从 5 走到 4.8，水平位移是 4.8 − 5。终点坐标是正数，位移却为负。'],
    ['把位移改成 0，估计值能回到切点的高度吗？', '在切点附近，切线和曲线共享起点和一阶变化率。离切点较远时，弯曲造成的差距可能变大。']
  ],
  chain: [
    ['先给内层起一个名字。外层函数的输入是什么？', '把 y = (3x + 7)² 写成 u = 3x + 7 和 y = u²。外层接受的是 u，先别把它和 x 混在一起。'],
    ['写出两层变化率，想想输入的一点变化会被放大几次。', '输入每增加一份，中间量增加三份。每份中间量又带来四份输出。试着把两个放大倍数串起来。'],
    ['把两段变化率的单位连起来，哪个中间单位能消掉？', '每箱装几瓶乘每瓶多少升，就得到每箱多少升。把两段变化率相加，单位无法这样消掉。']
  ],
  integral: [
    ['只知道流速，不知道持续多久，能确定这一段流过多少水吗？', '流速恒为每分钟 5 升，持续 1 分钟和持续 3 分钟，矩形一样高，宽度却不同。'],
    ['横轴下方这段代表流入还是流出？先给它标上符号。', '水箱先流入 8 升，再流出 3 升。看净增加量时，流出要减去。若算水管一共流过多少水，才把两个量的大小相加。'],
    ['在哪些位置规则或方向发生变化？从那里分段再相加。', '把前一段看成水箱已有的增量。后一段的负贡献从已有增量中扣除，不能把前面的结果清零。']
  ]
};

const representation = /(?:换|不同|其他).{0,6}(?:例|说法|角度|讲法|方式|方法|解释)|举例|换.{0,3}式子|没懂|没看懂|没听懂|不懂|没明白|不明白|不理解|能.{0,3}具体/u;
const measurement = /换一组|换组数据|表格|数表|一组数|换组数|取样|采样|(?<!函)数值|缩小间隔|一张表|列个表|表来|列表/u;
const pointer = /这页|这一页|课件|讲解中|这张图|这个例题|这张表|原文/u;

function priorTurn(run) {
  return run.messages.findLast(item => item.task === run.task && item.role === 'tutor' && !item.control);
}

function focusFor(id, index) {
  if (id === 'limits' && index === 1) return 'domain';
  return ['point', 'gap', 'contrast'][index];
}

function conceptFor(unit, focus) {
  if (unit.id === 'derivative' && focus === 'gap') return 2;
  if (['gap', 'domain'].includes(focus)) return 1;
  return focus === 'point' ? 0 : 2;
}

function movingPoint(text) {
  return /(?:只|单独|仅|把)?(?:改|改变|移动|挪动|调整|换掉).{0,6}(?:点值|单点|实心点|函数值)|(?:点值|实心点).{0,6}(?:改|动|移)/u.test(text)
    && !/左右.{0,5}不同|趋向不同|两侧.{0,5}不同|不相等|跳跃|取平均/u.test(text);
}

function askedConcept(input, text, follow, last, focus) {
  if (input.unit.id === 'values' && movingPoint(text)) return 0;
  const topic = questionTopic(text.replace(/\s/gu, ''), input.unit.id);
  if (topic >= 0) return topic;
  if (last?.concept != null && (follow || measurement.test(text) || representation.test(text))) return last.concept;
  return conceptFor(input.unit, focus);
}

export function dialogueTurn(input, focus) {
  const { unit, event, run } = input;
  const text = event.text ?? '';
  const last = priorTurn(run);
  const follow = Boolean(last && (isFollowUp(text) || event.action === 'next'));
  const index = askedConcept(input, text, follow, last, focus);
  const different = Boolean(input.alternate || follow || representation.test(text));
  const sample = event.step != null || measurement.test(text);
  const method = (event.action === 'ask' || (follow && event.action === 'next')) ? focusFor(unit.id, index) : focus;
  return { index, different, sample, follow, pointer: pointer.test(text), focus: method };
}

// For the point/limit example lexical overlap alone favors a counterexample.
// Prefer the track that covers the actual mathematical condition on this page.
function relevantTrack(text, turn) {
  if (turn.pointer && /第.{1,3}段/u.test(text)) return;
  if (/两边不同|两侧不|左右不同|跳跃|不相等|两侧的极限不同|取平均/u.test(text) || turn.index === 2) return 3;
  return /0[.．]99|1[.．]01|取样|读数/u.test(text) ? 1 : 2;
}

function matchingClip(sources, { unit, event, material }, turn) {
  if (unit.id === 'values' && material?.kind === 'worked') {
    const track = relevantTrack(event.text ?? '', turn);
    const candidate = sources.find(item => item.courseware && item.id.endsWith('/worked/' + track));
    if (candidate) return { ...candidate, aligned: true };
  }
  return sources.find(row => row.courseware && row.score > 3);
}

export function selectMaterials(input, sources, turn) {
  const { unit, event } = input;
  const index = turn.index;
  const primary = unit.version + '/' + index;
  const isQuote = turn.pointer && event.action === 'ask';
  const concept = sources.find(row => row.id === primary);
  const clip = matchingClip(sources, input, turn);
  const other = sources.filter(row => row.id !== clip?.id);
  const prioritized = [isQuote ? clip : concept, concept, clip, ...other];
  return [...new Set(prioritized.filter(Boolean))].slice(0, 4);
}

export function courseReply(input, turn, sources, tool) {
  const { unit, event } = input;
  const primary = sources[0];
  if (event.action !== 'ask') return primary.text;
  const [prompt, example] = prompts[unit.id][turn.index];
  const concept = unit.concepts[turn.index][1];
  if (tool === 'sample') return concept + ' 在下面的数表里试一试。';
  if (turn.different && priorTurn(input.run)?.text?.includes(example)) return '换成一个可以自己试的小检查。' + prompt;
  if (turn.different || event.example) return example + (/[？?]$/u.test(example) ? '' : ' ' + prompt);
  return concept + ' ' + prompt;
}

export function supportingAudio(sources, source) {
  if (source.courseware) return null;
  const clip = sources.find(row => row.courseware);
  return clip?.score >= 6 || clip?.aligned ? clip : null;
}

export function focusesForAsk(input, turn) {
  if (turn.sample) return ['sample'];
  if (!turn.different && !input.event.example) return ['explain'];
  if (turn.follow && !representation.test(input.event.text)) {
    const previous = priorTurn(input.run);
    if (previous?.following) return ['sample', turn.focus];
    return ['explain', turn.focus];
  }
  const previous = priorTurn(input.run);
  if (previous?.tool === turn.focus) return ['sample', 'explain'];
  return [turn.focus, 'sample', 'explain'];
}
