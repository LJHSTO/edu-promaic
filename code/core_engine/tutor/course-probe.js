// The lesson supplies the mathematics. Only bounded, committed parameter values come from the player.
const clean = value => Number(value.toPrecision(6));
const sideCases = [
  ['可去间断', a => [2 * a, 2 * a], 0, '两边都按 2a 计算'],
  ['跳跃间断', a => [clean(a + 2), clean(a - 1)], 1, '左侧用 a + 2，右侧用 a − 1'],
  ['无穷间断', () => ['−∞', '+∞'], 1, '从左侧靠近时趋向负无穷，从右侧靠近时趋向正无穷'],
  ['连续函数', a => [clean(a + 1), clean(a + 1)], 0, '两边都用 a + 1']
];

export function sideRule(scenario) {
  return sideCases[scenario][3];
}

function sides(scenario, pair) {
  const [name, read, answer] = sideCases[scenario];
  const table = { header: ['分界点 a', '左侧趋向', '右侧趋向'], rows: pair.map(a => [a, ...read(a)]) };
  return { title: '分界点移动以后', setup: '你选择了“' + name + '”。按课件中的函数规则，分别从两侧靠近分界点。',
    table, prompt: '第二次调整后，两侧能否趋近同一个有限值？', choices: ['可以', '不可以'], answer };
}

function inputPosition(scenario, pair) {
  const [name, target, rule] = [
    ['(x² − 4) / (x − 2)', 2, x => x + 2],
    ['sin(x) / x', 0, x => Math.sin(x) / x],
    ['(√x − 2) / (x − 4)', 4, x => 1 / (Math.sqrt(x) + 2)]
  ][scenario];
  const row = x => [x, clean(Math.abs(x - target)), x === target || !Number.isFinite(rule(x)) ? '无定义' : clean(rule(x))];
  return { title: '先看输入，再比较函数值', setup: '课件中的规则为 f(x) = ' + name + '，目标位置是 ' + target + '。',
    table: { header: ['输入 x', '到目标的距离', 'f(x)'], rows: pair.map(row) },
    prompt: '在目标处不能直接代入，能据此判断极限不存在吗？', choices: ['能', '还要看目标两侧'], answer: 1 };
}

const prompts = {
  'input_x-slider': ['输入 x', '换两个输入，输出一定不同吗？', '一定不同', '可以相同', 1],
  'num_dots-slider': ['取点数', '多放几个点，点落在图像上的条件变了吗？', '依然要满足函数关系', '只看点的数量', 0],
  'point_y_coordinate-slider': ['实心点高度', '图中 x = 2 附近满足 y = x + 2。补到什么高度才能连续？', '任意高度', '4', 1],
  'gap_width-slider': ['空缺宽度', '只知道中心点的取值，可以判断它附近的趋势吗？', '还要看附近的规则', '可以', 0],
  'x1-slider': ['第一个点的位置', '在 y = x² 上，两个不同点的割线斜率要用什么量？', '两点纵坐标之差', '纵坐标之差除以横坐标之差', 1],
  'h_value-slider': ['间距 h', '把 h 缩小到接近 0，能在差商里直接令 h = 0 吗？', '可以', '分母会变成 0', 1],
  'x0-slider': ['切点横坐标', '想比较两个位置的瞬时变化率，该比较什么？', '切线斜率', '切点高度', 0],
  'inner_slope_k-slider': ['内层斜率 k', '内层是 kx，外层是平方。内层的变化率在链式法则里怎样参与？', '相加', '相乘', 1],
  'x_pos-slider': ['输入位置', '外层是平方，求外层变化率时应代入什么？', '内层的输出', '内层的斜率', 0],
  'partition_count-slider': ['分割份数', '区间长度不变，等分份数增加，每个小矩形怎样变化？', '宽度减小', '宽度增大', 0],
  'amplitude-slider': ['振幅', '要判断净流入量，需要看什么？', '最高时的流速', '流速曲线与横轴之间的带符号面积', 1],
  'frequency-slider': ['频率', '流速由正变负，已有的累积量会怎样变化？', '开始减少', '立刻清零', 0],
  'offset-slider': ['偏移量', '把整条流速曲线向上平移，同一段时间的总累积量会怎样变化？', '不变', '增加', 1],
  'epsilon-slider': ['距目标的距离', '两次靠近，左右读数仍相差一点，能直接断定左右极限不同吗？', '能', '还得看逼近趋势', 1]
};
prompts['x2-slider'] = ['第二个点的位置', ...prompts['x1-slider'].slice(1)];

export function comparePage({ control, scenario, pair }) {
  if (control === 'breakpoint-slider') return sides(scenario, pair);
  if (control === 'x-position-slider') return inputPosition(scenario, pair);
  const entry = prompts[control];
  if (!entry) return null;
  const [name, prompt, a, b, answer] = entry;
  const values = control === 'h_value-slider' ? pair.map(n => clean(10 ** n)) : pair;
  return { title: '对照两次调整', setup: name + ' 从 ' + values[0] + ' 变为 ' + values[1] + '。',
    prompt, choices: [a, b], answer };
}

export function inviteForParameter(event, last) {
  const { control, value, scenario } = event;
  if (last == null || last === value) return null;
  const lab = { control, scenario, pair: [last, value] };
  const activity = comparePage(lab);
  if (!activity) return null;
  const message = activity.table ? (control === 'breakpoint-slider' ? '分界点' : '观察点') + '从 ' + last + ' 移到了 ' + value + '。'
    : activity.setup;
  return { lab, prompt: message + '要一起看看这两次操作的结果吗？' };
}

export function labEvidence(unit, material, lab) {
  const { setup, table } = comparePage(lab);
  const rule = lab.control === 'breakpoint-slider' ? sideRule(lab.scenario) + '。' : '';
  const readings = table ? table.header[0] + ' 依次是 ' + lab.pair.join(' 和 ') + '。' : '';
  const point = material?.point ?? unit.version;
  return { id: point + '/simulation/' + lab.control + '/' + lab.scenario, label: '拖动实验 · 本轮两次调整',
    experiment: true, text: setup + readings + rule, chapter: unit.title, section: unit.section, url: unit.source.url };
}

export function courseActivity(lab) {
  const { title, setup, prompt, table, choices } = comparePage(lab);
  return { id: 'courseware', title, setup, prompt, table, choices };
}
