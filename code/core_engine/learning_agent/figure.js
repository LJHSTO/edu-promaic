import { comparesReadings, helpIntent, pointChallenge, reviewInput } from './guardrails.js';

// This local tool only knows the function drawn on the entrance page.
export function nearby(places) {
  const precision = places === 3 ? 3 : 2;
  const step = 10 ** -precision;
  const asText = n => n.toFixed(precision);
  return { xLeft: asText(1 - step), xRight: asText(1 + step), left: asText(2 - step), right: asText(2 + step) };
}

const missing = {
  block: 'missing', text: '这里只能核对图上的函数。可以问“实心点表示什么？”或“把点移到 2 时连续吗？”'
};

function atPoint(question, point) {
  const match = question.match(/(?:f\(|x(?:=|等于|取))([+-]?\d+(?:\.\d+)?)/i);
  if (!match || /极限|lim|→|连续|趋|靠近|附近|两侧|移动|间断|变成|改为/u.test(question)) return;
  const x = Number(match[1]);
  if (x === 1) return 'f(1) 现在是 ' + point + '，读图上橙色实心点的高度。x + 1 只用于 x ≠ 1 的位置。';
  if (x < 0 || x > 2) return;
  return 'x = ' + x + ' 在实心点之外，代入 x + 1，得到 f(' + x + ') = ' + Number((x + 1).toFixed(8)) + '。';
}

function limit(point) {
  return 'f(1) 现在是 ' + point + '。只要 x 还没到 1，左右两边都用 x + 1。x 越接近 1，函数值就越接近 2。改变中间一点不改变这个极限。';
}

function continuity(point) {
  return point === 2 ? '此时 f(1) = 2，和两侧极限相等，所以在 x = 1 处连续。'
    : '此时 f(1) = ' + point + '，两侧极限是 2。两者不同，所以 x = 1 是可去间断点。把实心点移到 2，函数就连续了。';
}

function nearbyText(places) {
  const { xLeft, xRight, left, right } = nearby(places);
  return '左边取 x = ' + xLeft + '，得到 ' + left + '。右边取 x = ' + xRight + '，得到 ' + right +
    '。两侧都按 x + 1 计算，所以左极限和右极限都是 2。';
}

function compareReadings(places) {
  const { left, right } = nearby(places);
  const gap = places === 3 ? '0.002' : '0.02';
  return '当前左边是 ' + left + '，右边是 ' + right + '，相差 ' + gap +
    '。取样点还没到 1，所以读数不同。把间隔缩小十倍，差也缩小十倍。两边都在靠近 2。';
}

function whyPoint(question, point, places) {
  const number = pointChallenge(question);
  if (number === null) return;
  const detail = number === 2 ? '如果问两侧极限，2 是对的。' :
    number === point ? number + ' 是 x = 1 时的函数值。' : '当前图的两侧极限是 2。';
  const { left, right } = nearby(places);
  return detail + '看 x ≠ 1 的蓝线，左右读数是 ' + left + ' 和 ' + right +
    '，都在靠近 2。实心点给出 f(1) = ' + point + '，只改它不会改变极限。';
}

function pointText(value) {
  return '橙色实心点给出 f(1) = ' + value + '。蓝线两侧在靠近高度 2。' +
    (value === 2 ? '两个点正好重合。' : '蓝色空心点表示直线在这里空出的位置。');
}

function respond(question, point, places) {
  if (helpIntent(question) === 'intro' || /怎么用|能问|如何操作/.test(question)) {
    return '拖动橙点可以改变 f(1)。我能用图上的式子解释点值、两侧读数和连续性。';
  }
  const move = question.match(/(?:移到|调到|改成|改为|变成|移至|设为|f\(1\)=)([1-5])(?![.\d])/iu);
  const value = move ? Number(move[1]) : point;
  const prefix = move ? '假设把点值设为 ' + value + '。' : '';
  if (/没有定义|没定义|无定义|去掉|删掉|拿掉|挖掉/.test(question)) return '若去掉实心点，f(1) 就没有定义。两侧仍按 x + 1 趋近 2，因此极限仍存在，但函数在这里不连续。';
  if (/连续|间断|重合|补点|补上|空缺/.test(question)) return prefix + continuity(value);
  return trend(question, value, places, prefix);
}

function trend(question, value, places, prefix) {
  if (comparesReadings(question) && !/连续|移动|极限不同|极限不等/u.test(question)) return compareReadings(places);
  if (/靠近|读数|表格|数表|左边|右边|左右|两边|两侧|单侧|左极限|右极限|间隔|小数/.test(question)) return nearbyText(places);
  if (/极限|趋向|趋近|lim|x→1|移动|变化|改变|会变|不变|改一|改成/.test(question)) return prefix + limit(value);
  if (/实心|空心|橙点|橙色|蓝色|蓝线|点值|函数值|小圆|圆点|这张图|取值|f\(1\)/.test(question)) {
    return prefix + pointText(value);
  }
}

function unsupported(question) {
  if (/导数|积分|∫|定理|证明|天气|股票|新闻|正弦|sin|cos|级数|矩阵|x[2²^]|f\(x\)=|方程|洛必达|历史|来源|页码|无穷|复合函数|数列/u.test(question)) return true;
  const approach = question.match(/x(?:→|趋向|趋近于?|趋于|接近|靠近|到)([+-]?\d+(?:\.\d+)?)/);
  if (approach && Number(approach[1]) !== 1) return true;
  const position = question.match(/x(?:=|等于|取)([+-]?\d+(?:\.\d+)?)/);
  if (position && Number(position[1]) !== 1 && /连续|极限|lim|间断/.test(question)) return true;
  const move = question.match(/(?:f\(1\)=|移到|调到|改成|改为|变成|移至|设为)([+-]?\d+(?:\.\d+)?)/);
  return move && !/^[1-5]$/.test(move[1]);
}

export function figureAnswer(raw, point, places) {
  const result = reviewInput(raw, 'values', false, true);
  if (result.block === 'restricted' && /天气|菜谱|电影|足球|编程|烹饪|彩票|翻译/.test(raw)) return missing;
  if (result.block) return { block: result.block, text: result.message, label: result.label, level: result.level };
  const question = result.compact.toLowerCase();
  if (unsupported(question)) return missing;
  const body = whyPoint(question, point, places) ?? atPoint(question, point) ?? respond(question, point, places);
  return body ? { text: body } : missing;
}
