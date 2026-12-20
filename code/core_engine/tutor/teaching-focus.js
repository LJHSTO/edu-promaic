// Only the teacher's automatic watch binds a proposal to one misconception.
// Check that the question actually mentions the intended distinction. These
// are relevance checks, not grading rules and not a proof of mathematical truth.
const pairs = {
  functions: [
    [/输入|横坐标/, /输出|纵坐标|高度|函数值/, '选定一个输入后，应该在图上读哪个坐标作为输出？'],
    [/斜率|倾斜/, /函数值|高度|纵坐标|输出/, '把直线整体上移，斜率和同一个输入的函数值分别会怎样变化？']
  ],
  values: [
    [/实心|点值|点上|一点|单点|函数值/, /两侧|附近|趋近|极限|趋势/, '只移动实心点，两侧靠近的高度会改变吗？'],
    [/空心|空缺|擦|去掉|缺口|没有定义|无定义/, /两侧|附近|极限|趋势/, '擦掉图上的实心点后，怎样从两侧判断极限？']
  ],
  limits: [
    [/实心|点值|中央|中间|函数值|单点/, /附近|趋近|极限|两侧/, '只改中间一格的点值，两侧读数指向的极限会改变吗？'],
    [/分母|无定义|没有定义|空缺|约分/, /两侧|附近|极限|趋势|趋近/, '分母在一点为零，还能怎样检查这个点附近的趋势？']
  ],
  sides: [
    [/左|一侧|单侧/, /右|两侧|另一侧|双侧/, '知道左侧靠近的高度，还需要从右侧确认什么？'],
    [/平均|中点|中间值/, /极限|两侧|左右/, '两侧靠近不同的数，为什么不能直接取平均值作为极限？']
  ],
  continuity: [
    [/点值|有定义|取值|实心/, /连续|接上/, '图上已有实心点，还要核对哪些条件才能判断连续？'],
    [/补|改|移|跳跃/, /两侧|连续|趋向|靠近|极限/, '两侧趋向不同的高度，只改点值能让函数连续吗？']
  ],
  derivative: [
    [/斜率|导数|变化率/, /高度|点值|函数值|纵坐标/, '平移曲线后，切线斜率和切点高度会一起改变吗？'],
    [/平均|割线|区间|间隔/, /瞬时|趋近|缩小|切线|导数/, '怎样改变割线两端的间隔，才能观察瞬时变化率？']
  ],
  tangent: [
    [/变化量|增量|增高|增加/, /高度|起点|原来|函数值/, '从起点沿切线移动，怎样用高度增量求出新的高度？'],
    [/位移|移动|增量/, /坐标|起点|切点/, '切点右边一点的横坐标与从切点出发的位移有何区别？']
  ],
  chain: [
    [/外层|外函数/, /内层|内函数|中间/, '内层的变化率改变，为什么只看外层就不够了？'],
    [/相加|加法|加起来|之和|加还是乘|相乘|乘法/, /变化率|导数|两层|内外|内层|外层/, '两层变化率应该相加还是相乘，怎样用单位核对？']
  ],
  integral: [
    [/高度|速率|函数值/, /宽|时间|累积|面积|区间/, '两段的矩形高度相同，宽度不同，累积量相同吗？'],
    [/负|流出|反向|横轴下|后退/, /净|累积|位移|正|面积|符号|总量/, '把流出量也当作正贡献，算出的还是水量的净变化吗？']
  ]
};

const select = (lesson, focus) => pairs[lesson][Number(focus === 'gap')];

export function openingQuestion(lesson, focus) {
  return select(lesson, focus)[2];
}

export function coversFocus(lesson, focus, question) {
  const [first, second] = select(lesson, focus);
  return first.test(question) && second.test(question);
}
