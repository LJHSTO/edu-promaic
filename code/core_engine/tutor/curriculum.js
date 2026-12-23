import { studioLessons } from './studio-lessons.js';
// Question keys stay on the server. Each wrong option is mapped to one observable pattern.
function question(text, answers, correct, primary, explanation) {
  const options = answers.split('|');
  if (options.length !== 3 || new Set(options).size !== 3 || correct === primary || !options[correct] || !options[primary]) {
    throw new Error('题目选项与误选标注不一致。');
  }
  return { text, options, correct, primary, explanation };
}

function activity(title, text, a, b, correct, table) {
  return { title, text, options: [a, b], correct, table };
}

const units = [
  {
    id: 'limits', title: '约分条件与极限', section: '2.2', slug: '2-2-the-limit-of-a-function',
    aim: '分母为零时，怎样判断附近的变化？', prerequisite: 'values',
    reading: '当 x ≠ 1 时，h(x) = x + 2。我们单独规定 h(1) = 5。先想象把实心点向下移，左右两段直线会发生什么变化？',
    instrument: 'point', patterns: ['把点值当成极限', '从原式的空缺推断极限不存在'],
    concepts: [
      ['点值和附近的趋势', '极限取决于目标点附近的函数行为。只改动目标点的取值，不会改变已有的极限。'],
      ['约分的前提', '相同因子不为零时才能约去它。目标点以外若两式相等，附近的趋势就一致。原分母为零时不能直接代入。'],
      ['数值比较', '在目标点两侧各取一列越来越近的数。有限次取样可以帮助发现趋势，证明时还要用函数关系。']
    ],
    questions: [
      question('只把 h(1) 从 5 改为 2，x 趋近 1 时的极限会怎样？', '跟着变成 2|仍然是 3|极限不存在', 1, 0, '两侧一直沿着 x + 2 靠近 3。'),
      question('当 x ≠ 5 时，f(x) = (x² − 6x + 5)/(x − 5)，另规定 f(5) = 1。x 趋近 5 时，f(x) 的极限是多少？', '1|4|极限不存在', 1, 0, '分子为 (x − 1)(x − 5)。在 x ≠ 5 的范围内化为 x − 1。'),
      question('当 x ≠ 2 时，p(x) = 3x − 1，另规定 p(2) = 9。x 趋近 2 时的极限是多少？', '5|极限不存在|9', 0, 2, '靠近 2 时按 3x − 1 计算，单独给出的 9 只对应那一点。'),
      question('当 x ≠ 3 时，g(x) = (x² − 9)/(x − 3)，另规定 g(3) = 7。x 趋近 3 时，g(x) 的极限是多少？', '7|极限不存在|6', 2, 0, '点外 g(x) = x + 3，两侧趋向 6。'),
      question('当 x ≠ −1 时，r(x) = (x² − 1)/(x + 1)，r(−1) = 8。x 趋近 −1 时的极限是多少？', '−2|8|极限不存在', 0, 1, '点外约分得到 x − 1，趋向 −2。'),
      question('当 x ≠ 4 时，v(x) = 2x + 3，v(4) = 0。x 趋近 4 时的极限是多少？', '0|11|极限不存在', 1, 0, '点外看直线 2x + 3，趋向 11。')
    ],
    discussion: '在同一张图上上下移动实心点，请学生分别指出点值和两侧趋向的高度。'
  },
  {
    id: 'sides', title: '左极限与右极限', section: '2.2', slug: '2-2-the-limit-of-a-function',
    aim: '判断分段函数在分界处是否具有双侧极限。', prerequisite: 'limits',
    reading: '同一个输入点附近，左侧和右侧可能遵循两条不同的规则。从左边追踪一条曲线，再从右边追踪另一条，比较它们靠近的高度。',
    instrument: 'sides', patterns: ['只看一侧趋势', '把两个单侧极限取平均'],
    concepts: [
      ['单侧极限', '从左侧趋近 a 时只考察 x < a 的部分。从右侧趋近时只考察 x > a 的部分。分界点本身的取值不参与这两个判断。'],
      ['双侧条件', '在能从两侧靠近的内点，有限的双侧极限存在，当且仅当两个有限单侧极限都存在并且相等。只知道一侧还不够。'],
      ['分段函数', '先确定分界点两边使用的表达式，再分别求趋势。两个不同高度的平均值不能代表任一侧的极限。']
    ],
    questions: [
      question('分界点左边趋向 2，右边趋向 4，双侧极限是多少？', '2|不存在|3', 1, 0, '两侧靠近的高度不同。'),
      question('x < 1 时 f(x) = x + 1，x ≥ 1 时 f(x) = 5 − x。x 趋近 1 时双侧极限是多少？', '3|2|不存在', 2, 1, '左侧趋向 2，右侧趋向 4。'),
      question('x < 0 时 q(x) = 2x + 3，x > 0 时 q(x) = 3 − x，q(0) = 9。怎样判断 0 处的双侧极限？','两侧都趋向 3，所以存在|只看左侧趋向 3 就能判定|按两个单侧极限的平均值判定',0,1,'两侧都趋向 3，单点的 9 不影响两侧。'),
      question('当 x < 2 时 f(x) = x²，当 x ≥ 2 时 f(x) = x + 6。x 趋近 2 时双侧极限是多少？','4|不存在|6',1,0,'左极限为 4，右极限为 8。'),
      question('当 x < 0 时 g(x) = 1 − x，当 x ≥ 0 时 g(x) = x − 1。x 趋近 0 时的双侧极限是多少？','0|1|不存在',2,1,'左侧趋向 1，右侧趋向 −1。'),
      question('x < 3 时 h(x) = x，x ≥ 3 时 h(x) = 2x + 1。x 趋近 3 时的双侧极限是多少？','不存在|5|3',0,2,'左右两侧分别趋向 3 与 7。')
    ],
    activities: [
      activity('补上另一侧','左边沿着 y = 1 靠近分界点。还缺哪条信息？','右边靠近的高度','左侧更多远处的点',0),
      activity('两侧能取平均吗？','两列数分别接近 1 和 5。平均值 3 是哪一列的趋势？','两列都是','两列都不是',1,[['距离','0.1','0.01','0.001'],['左侧',0.9,0.99,0.999],['右侧',5.1,5.01,5.001]]),
      activity('换成同一高度','左侧走向 7，右侧也走向 7，点上没有值。双侧极限存在吗？','存在','不存在',0)
    ],
    discussion: '给出左右两张数值表。请两列同学分别报告各自的趋势，再判断能否合成一个极限。'
  },
  {
    id: 'continuity', title: '连续性与补点', section: '2.4', slug: '2-4-continuity',
    aim: '找出连续性缺少的条件，判断能否只改一个点。', prerequisite: 'sides',
    reading: '先看函数在这一点有没有定义，再看双侧极限存不存在，最后比较这两个值。只改一个点能补上空缺，也可能无法消除跳跃。',
    instrument: 'continuity', patterns: ['有点值就判连续', '没有核对补点的条件'],
    concepts: [
      ['连续的三个条件','判断内点连续，要逐一核对点值有定义、极限存在，且二者相等。图像看起来连着时，也可以用两侧的表达式核实。'],
      ['可去间断','有限极限存在时，缺失或不匹配的点值可改为该极限，使函数连续。'],
      ['跳跃间断','跳跃间断的左右极限不相等，只改分界点的取值不能把两边接起来。可去间断的两侧则有共同的有限极限。']
    ],
    questions: [
      question('两侧都趋向 3，点值给成 5。该点怎样处理？','本来就连续|把点值改成 3|怎么改也不连续',1,0,'现有点值和极限不相等，调整为 3 即可。'),
      question('x ≠ 2 时 f(x) = (x² − 4)/(x − 2)，f(2) = 7。怎样让 f 在 2 处连续？','保留 7|无法只改一点|改成 4',2,0,'点外等于 x + 2，极限为 4。'),
      question('左极限为 1，右极限为 3，点值为 1。怎样补点使它连续？','保持点值就行|只改一点办不到|改成 2',1,0,'左右极限不相等。'),
      question('x ≠ 0 时 g(x) = 2x − 5，g(0) = 1。怎样让 g 在 0 处连续？','改成 −5|保持 1|无法补点',0,1,'两侧趋向 −5，需要让点值等于 −5。'),
      question('x ≠ 1 时 u(x) = (x³ − 1)/(x − 1)，u(1) = 6。连续时应怎样做？','保留 6|改为 3|无法补点',1,0,'点外为 x² + x + 1，极限为 3。'),
      question('左极限是 5，右极限是 7，点值已给成 5。怎样使函数连续？','保留 5|改成 6|只改一点办不到',2,0,'两侧趋势不同，不能只靠补点消除跳跃。')
    ],
    activities: [
      activity('比较点值和趋势','若极限为 8，点值为 0，连续性还缺什么？','点值与极限相等','已经有点值就行',0),
      activity('先看能不能补','左极限 2、右极限 7，补一个点会改变这两侧吗？','会','不会',1),
      activity('把条件逐项对齐','两侧都接近 9，点值却是 2。改哪一处能补上？','把点值设为 9','把点值改成 5.5',0,[['位置','左侧','点上','右侧'],['高度','趋向 9','2','趋向 9']])
    ],
    discussion: '并排画出空缺与跳跃，请学生判断哪一幅只改一个点就能连续。'
  }
];

units.push(
  {
    id: 'derivative', title: '从割线到导数', section: '3.1', slug: '3-1-defining-the-derivative',
    aim: '从平均变化率过渡到一点的瞬时变化率。', prerequisite: 'limits',
    reading: '在曲线上固定一个点，再选一个相邻点。两点连线的斜率是平均变化率。让水平距离趋近零，观察斜率是否靠近同一个数。',
    instrument: 'secant', patterns: ['把函数值当成斜率', '用一段的平均变化率代替导数'],
    concepts: [
      ['函数值与变化率','点的纵坐标表示函数值。斜率描述输出相对于输入的变化，量纲也可能不同。'],
      ['差商','从 a 到 a+h 的平均变化率就是割线的斜率，写成差商 [f(a+h)−f(a)]/h，先要求 h≠0。若 h 趋近 0 时差商有有限极限，这个极限就是导数。'],
      ['导数定义','导数是差商的极限。令 h 从两侧趋近 0。如果差商有同一有限极限，这个极限就是 f 在内点 a 处的导数。']
    ],
    questions: [
      question('图中 f(x)=x²，在 x=3 处，函数值为 9，h=1 时割线斜率为 7。切线斜率是多少？','9|7|6',2,0,'差商为 6+h，趋向 6。'),
      question('f(x)=x²。x=4 处的瞬时变化率是多少？','16|8|9',1,0,'差商为 8+h，趋向 8。'),
      question('s(t)=t²+5。t=1 时的瞬时速度是多少？','3|6|2',2,1,'常数在相减后抵消，差商为 2+h。'),
      question('p(x)=x²+1。p 在 x=5 处的导数是多少？','10|26|11',0,1,'差商为 10+h，趋向 10。'),
      question('q(x)=x²−2。q 在 x=6 处的导数是多少？','34|13|12',2,0,'差商为 12+h。'),
      question('a(t)=t²+3。t=2 时的瞬时变化率是多少？','5|4|7',1,2,'差商为 4+h。')
    ],
    activities: [
      activity('平移整条曲线','给函数每个值都加 8，割线两端一起抬高。斜率会变吗？','会','不会',1),
      activity('让间隔缩小','差商为 2+h。要观察瞬时变化率，哪一步更合适？','让 h 逐渐靠近 0','固定 h=1',0),
      activity('核对两侧的斜率','差商从两侧接近几？','趋向 4','趋向 0',0,[['h','−0.1','−0.01','0.01'],['差商','3.9','3.99','4.01']])
    ],
    discussion: '平移曲线再比较割线，分别请学生报告高度和斜率，说明哪些量会改变。'
  },
  {
    id: 'tangent', title: '切线与线性近似', section: '4.2', slug: '4-2-linear-approximations-and-differentials',
    aim: '用切点高度和斜率估计附近的函数值。', prerequisite: 'derivative',
    reading: '切线经过 (a, f(a))。沿水平方向移动一小段，纵向变化近似为斜率乘以这段距离。先算变化量，再加到原来的高度上。',
    instrument: 'tangent', patterns: ['把变化量当作新的函数值', '把坐标当作相对位移'],
    concepts: [
      ['切线的起点','切线经过切点 (a, f(a))，可以向两侧延伸，作图时从哪一端落笔都可以。线性近似以 f(a) 为起点，导数乘位移给出沿切线的变化量。'],
      ['相对位移','从 a 移到 x，水平位移 Δx = x−a。沿切线的高度变化是斜率乘 Δx。向左走时位移为负。'],
      ['局部近似','线性近似 L(x)=f(a)+f′(a)(x−a)。在可微点附近，线性式可以估计函数值。离切点越远，曲线的弯曲就越可能影响估计。']
    ],
    questions: [
      question('切点在 (2,4)，斜率 4。沿切线走到 x=2.1，高度是多少？','0.4|4.4|12.4',1,0,'位移 0.1，增量 0.4，起点高度为 4。'),
      question('f(3)=9，f′(3)=6。用切线估计 f(3.1)。','0.6|27.6|9.6',2,0,'从 9 出发，加上 6×0.1。'),
      question('g(2)=5，g′(2)=−2。用线性近似估计 g(1.9)。','5.2|0.2|1.2',0,1,'位移为 −0.1，增量为 0.2。'),
      question('p(4)=8，p′(4)=3。用切线估计 p(4.2)。','20.6|8.6|0.6',1,2,'起点高度 8，向右移动 0.2 时增加 0.6。'),
      question('v(5)=10，v′(5)=2。估计 v(4.9)。','−0.2|9.8|19.8',1,0,'位移为 −0.1，估计高度为 9.8。'),
      question('q(1)=7，q′(1)=4。估计 q(1.05)。','0.2|11.2|7.2',2,0,'在 7 的基础上增加 4×0.05。')
    ],
    activities: [
      activity('分清增量和高度','从高度 6 出发，又上升了 0.3。现在的高度是？','6.3','0.3',0),
      activity('从切点量起','从 x=8 向左移到 7.9。水平位移是多少？','7.9','−0.1',1),
      activity('回到切点检验','把位移改为 0，近似值应该回到哪里？','0','切点的函数值',1)
    ],
    discussion: '在切线上标出起点、水平位移和垂直增量，再让同学说清最后求的是哪个量。'
  },
  {
    id: 'chain', title: '复合函数求导', section: '3.6', slug: '3-6-the-chain-rule',
    aim: '分清内外层变化率，用链式法则求导。', prerequisite: 'derivative',
    reading: '输入 x 先变成 u，再由 u 变成 y。每一层都有一个局部变化率。把两层的作用连起来，才能从 x 的变化追到 y 的变化。',
    instrument: 'chain', patterns: ['只求外层导数', '把两层变化率相加'],
    concepts: [
      ['分层','先写 u=g(x)，再写 y=f(u)。外层求导时，代入的是当前 u 的值。'],
      ['链式法则','若内外层在相应位置可导，复合函数的导数为外层在内层值处的导数乘以内层导数。'],
      ['量纲核对','变化率 dy/du 与 du/dx 相乘得到 dy/dx。单位也要相乘，u 的单位在两项中一上一下，约去后留下 y 的单位除以 x 的单位。']
    ],
    questions: [
      question('每多 1 个 x，u 增加 3。每多 1 个 u，y 增加 4。每多 1 个 x，y 增加多少？','4|7|12',2,0,'两段放大倍数相乘。'),
      question('y=(3x+1)²。在 x=1 处的导数是多少？','8|24|11',1,0,'内层值为 4，外层导数为 8，内层导数为 3。'),
      question('y=(2x+1)³。在 x=1 处的导数是多少？','29|27|54',2,1,'外层导数为 27，还要乘以内层导数 2。'),
      question('y=(4x−1)²。在 x=1 处的导数是多少？','24|10|6',0,2,'外层导数为 6，内层导数为 4。'),
      question('y=(5x+2)²。在 x=0 处的导数是多少？','4|20|9',1,0,'外层导数为 4，内层导数为 5。'),
      question('y=(2x−1)²。在 x=2 处的导数是多少？','6|8|12',2,0,'内层为 3，外层导数为 6，再乘 2。')
    ],
    activities: [
      activity('还缺哪一层','若 u=7x，y=u²，求出 2u 后还缺什么？','u 对 x 的变化率','不缺了',0),
      activity('追踪两层放大','输入先变为 2 倍，再变为 5 倍。总共放大几倍？','7 倍','10 倍',1),
      activity('用单位检查','米/秒 与 千焦/米 怎么组合成 千焦/秒？','相乘','相加',0)
    ],
    discussion: '用两种单位标出两层变化率，请同学解释相乘后哪一项单位被消去。'
  }
);

const [functions, values, integral] = studioLessons(question, activity);
units.unshift(values, functions);
units.push(integral);

const modules = {
  functions: 1, values: 2, limits: 2, sides: 2, continuity: 2, derivative: 3, tangent: 3, chain: 3, integral: 4
};
const titles = ['函数与表征', '极限与连续', '导数与变化率', '积分与累积'];

export const lessons = units.map((unit, index) => ({
  ...unit, index, version: unit.id + '-v1',
  source: {
    label: 'OpenStax Calculus Vol. 1 §' + unit.section,
    url: 'https://openstax.org/books/calculus-volume-1/pages/' + unit.slug
  }
}));

export const catalog = lessons.map(({ id, title, aim, index, prerequisite, section, instrument }) => ({
  id, title, aim, index, prerequisite, section, instrument, unit: modules[id], module: titles[modules[id] - 1]
}));

export function lessonById(id) {
  return lessons.find(item => item.id === id);
}

export function patternFor(question, index) {
  if (question.correct === index) return 'stable';
  return question.primary === index ? 'point' : 'gap';
}
