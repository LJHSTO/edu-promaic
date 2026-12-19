import { box, h } from './ui.js';

function svg(tag, attrs, text) {
  const result = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) result.setAttribute(key, value);
  if (text !== undefined) result.textContent = text;
  return result;
}

function plane(root, xMin, xMax, yMax) {
  const x = value => 26 + (value - xMin) / (xMax - xMin) * 382;
  const y = value => 202 - value / yMax * 180;
  const line = (a, b, c, d, kind = 'curve') => root.append(svg('line', {
    x1: x(a), y1: y(b), x2: x(c), y2: y(d), class: kind
  }));
  const dot = (a, b, type = 'filled') => root.append(svg('circle', { cx: x(a), cy: y(b), r: 6, class: type }));
  const text = (a, b, value, dx = 0, dy = 0, kind = '') =>
    root.append(svg('text', { x: x(a) + dx, y: y(b) + dy, class: kind }, value));
  const axis = Math.max(0, xMin);
  for (let i = Math.ceil(xMin); i <= xMax; i++) line(i, 0, i, yMax, 'gridline');
  for (let j = 1; j <= 6; j++) line(xMin, j * yMax / 6, xMax, j * yMax / 6, 'gridline');
  line(xMin, 0, xMax, 0, 'axis');
  line(axis, 0, axis, yMax, 'axis');
  text(xMax, 0, 'x', 4, 5);
  text(axis, yMax, 'y', -4, -7);
  return { x, y, line, dot, text };
}

function point(root, value) {
  const { line, dot, text } = plane(root, -1.5, 3.5, 6);
  line(1, 0, 1, 5.6, 'guide');
  line(-1.45, 0.55, 3.45, 5.45);
  line(0, 3, 1, 3, 'guide');
  dot(1, 3, 'hole');
  text(1, 0, '1', -4, 18);
  text(0, 3, '3', -20, 5);
  text(2.35, 4.35, 'y = x + 2', -7, 26, 'function');
  if (value != null) {
    dot(1, value);
    text(1, value, 'h(1) = ' + value, 14, value < 3 ? 10 : -8, 'focus');
  }
  return value === 3 ? '实心点和空心点现在重合。' : '实心点表示单独给出的取值。';
}

function hole(root) {
  const { line, dot, text } = plane(root, 0, 7.5, 12);
  line(4, 0, 4, 8, 'guide');
  line(0, 4, 7.5, 11.5);
  dot(4, 8, 'hole');
  text(4, 0, '4', -5, 18);
  text(4, 8, 't = 4 处没有定义', -138, -20);
  root.querySelectorAll('text')[0].textContent = 't';
  return '直线中间一个点没有定义。';
}

function sides(root, value) {
  const { line, dot, text } = plane(root, -1, 3.5, 6);
  line(1, 0, 1, 5.6, 'guide');
  line(-0.95, 0.05, 1, 2);
  line(1, value, 3.4, value - 1.2, 'second');
  dot(1, 2, 'hole');
  dot(1, value);
  text(1, 0, '1', -4, 18);
  text(1, 2, '左侧 → 2', -81, -15);
  text(1, value, '右侧 → ' + value, 13, -12, 'focus');
  return '左边趋向 2，右边趋向 ' + value + '。';
}

function rates(root, value, tangent) {
  const a = tangent ? 2 : 3;
  const h = value / 10;
  const b = a + h;
  const { x, y, line, dot, text } = plane(root, 0, 4.6, 21);
  const curve = Array.from({ length: 101 }, (_, i) => i * 0.045).map(i => x(i) + ',' + y(i * i));
  root.append(svg('polyline', { points: curve.join(' '), class: 'curve' }));
  const slope = tangent ? 4 : a + b;
  const anchor = a * a;
  const height = anchor + slope * h;
  line(a - anchor / slope, 0, 4.48, anchor + slope * (4.48 - a), 'second');
  line(b, 0, b, height, 'guide');
  dot(a, anchor, 'hole');
  dot(b, height);
  text(a, anchor, '(' + a + ', ' + anchor + ')', -63, -9);
  text(4.28, 18.32, 'y = x²', -72, -2, 'function');
  text(b, 0, b.toFixed(1), -9, 18, 'focus');
  if (tangent) return '位移 ' + h + '，切线高度 ' + height.toFixed(1) + '，曲线高度 ' + (b * b).toFixed(2) + '。';
  return h === 0 ? '两点重合，割线不再有定义。图中画出切线。' : 'h = ' + h + '，割线斜率为 ' + slope.toFixed(1) + '。';
}

function chain(root, value) {
  const values = [value, value * 3, value * 12];
  ['Δx', 'Δu', 'Δy'].forEach((name, i) => {
    const x = 68 + i * 150;
    root.append(svg('circle', { cx: x, cy: 111, r: 46, class: 'chain' }));
    root.append(svg('text', { x, y: 101, 'text-anchor': 'middle' }, name));
    root.append(svg('text', { x, y: 133, 'text-anchor': 'middle', class: 'number' }, values[i]));
    if (i < 2) root.append(svg('text', { x: x + 75, y: 116, 'text-anchor': 'middle', class: 'function' }, '× ' + (3 + i) + ' →'));
  });
  return '试着改变输入增量，观察两层如何接力。';
}

function singlePoint(root, value, check = false) {
  const { line, dot, text } = plane(root, 0, 2.08, 6);
  const limit = check ? 3 : 2;
  for (let i = 1; i <= 6; i++) text(0, i, i, -19, 5, i === limit ? 'function' : '');
  for (let i = 0; i <= 2; i++) text(i, 0, i, -4, 19);
  line(1, 0, 1, 6, 'guide');
  line(0, limit, 1, limit, 'guide');
  line(0, 1, 2, check ? 5 : 3);
  dot(1, limit, 'hole');
  dot(1, value, 'aura');
  dot(1, value);
  text(1, value, (check ? 'g' : 'f') + '(1) = ' + value, 17, value <= limit ? 20 : -5, 'focus');
  return value === limit ? '两点现在重合了。' : '橙点表示单独的取值，蓝线表示两侧的趋势。';
}

function byInput(root, value) {
  const { line, dot, text } = plane(root, 0, 5.5, 12);
  const height = value * 2 + 1;
  line(0, 1, 5.5, 12);
  line(value, 0, value, height, 'guide');
  line(0, height, value, height, 'guide');
  dot(value, height);
  text(value, 0, value, -4, 18);
  text(0, height, height, -21, 6);
  text(3, 4, 'f(x) = 2x + 1', -4, 12, 'function');
  return '输入 ' + value + '，对应的输出是 ' + height + '。';
}

function area(root, width) {
  const zero = 132, left = 30, middle = left + width * 43, right = middle + 86;
  const rect = (x, y, w, height, name) => svg('rect', { x, y, width: w, height, class: name });
  root.append(rect(left, 36, width * 43, 96, 'positive-area'), rect(middle, zero, 86, 64, 'negative-area'));
  root.append(svg('path', { d: 'M30 10V206 M18 132H410', class: 'axis' }));
  const label = (x, y, value) => root.append(svg('text', { x, y, 'text-anchor': 'middle' }, value));
  label(left / 2, 43, 3);
  label(left / 2, 196, '−2');
  label(left, 151, 0);
  label((left + middle) / 2, 90, '+' + (width * 3));
  label(middle, 151, width);
  label((middle + right) / 2, 170, '−4');
  label(right, 151, width + 2);
  return '正向宽度 ' + width + '，负向宽度固定为 2。';
}

function dragPoint(plot, slider, commit) {
  let dragging = false;
  function move(e) {
    if (!dragging) return;
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(plot.getScreenCTM().inverse());
    slider.value = String(Math.round((202 - point.y) / 30));
    slider.dispatchEvent(new Event('input'));
  }
  plot.addEventListener('pointerdown', e => {
    if (!e.target.closest('.filled, .aura')) return;
    dragging = true;
    plot.setPointerCapture(e.pointerId);
    move(e);
  });
  plot.addEventListener('pointermove', move);
  plot.addEventListener('lostpointercapture', () => {
    if (!dragging) return;
    dragging = false;
    commit();
  });
}

const plots = {
  function: ['改变输入 x', 1, 5, 3, byInput],
  area: ['调整正向区间的宽度', 1, 6, 2, area],
  value: ['移动实心点', 1, 5, 4, singlePoint],
  check: ['独立检查图像', 1, 5, 5, (root, value) => singlePoint(root, value, true)],
  point: ['移动实心点', 1, 5, 5, point],
  continuity: ['调整点值', 1, 5, 5, point],
  sides: ['调整右侧高度', 2, 5, 4, sides],
  secant: ['调整间距 h', -14, 14, 10, (root, value) => rates(root, value, false)],
  tangent: ['沿切线移动', -10, 10, 1, (root, value) => rates(root, value, true)],
  chain: ['改变输入增量', 1, 8, 1, chain],
  hole: ['图像只有一个空缺', 0, 1, 0, hole]
};

export function graph(kind, options = {}) {
  const [name, min, max, initial, draw] = plots[kind];
  const plot = svg('svg', { viewBox: '0 0 436 228', role: 'img', 'aria-label': name });
  const output = h('output', { 'aria-live': 'polite' });
  const slider = h('input', { type: 'range', 'aria-label': name, min, max, value: options.value ?? initial });
  const shown = h('b');
  function refresh() {
    const n = Number(slider.value);
    plot.replaceChildren();
    const text = draw(plot, n);
    const v = ['secant', 'tangent'].includes(kind) ? n / 10 : n;
    shown.textContent = v;
    output.textContent = text;
    slider.setAttribute('aria-valuetext', String(v));
    plot.setAttribute('aria-label', name + '，' + text);
  }
  slider.oninput = refresh;
  refresh();
  if (options.static) return box('plot static-plot', plot);
  let last = slider.value;
  function commit() {
    if (last === slider.value) return;
    last = slider.value;
    options.onChange?.(Number(last));
  }
  slider.onchange = commit;
  if (kind === 'value') {
    plot.classList.add('draggable');
    dragPoint(plot, slider, commit);
  }
  const control = kind !== 'hole' && h('label', { class: 'slider' }, name, slider, shown);
  return box('plot ' + (options.className ?? ''), plot, control, kind !== 'hole' && !options.brief && output);
}

export function chapterMark(index) {
  const plot = svg('svg', { viewBox: '0 0 110 64', 'aria-hidden': 'true', class: 'chapter-mark' });
  const path = (d, type = 'line') => plot.append(svg('path', { d, class: type }));
  const dot = (cx, cy, type = 'node') => plot.append(svg('circle', { cx, cy, r: 3.6, class: type }));
  if (index === 0) {
    path('M7 55C18 55 21 20 37 20S56 44 69 44S84 10 105 10');
    path('M37 20V57M69 44V57', 'guide');
    dot(37, 20); dot(69, 44);
  }
  if (index === 1) {
    path('M6 55Q56 42 104 6');
    path('M61 5V59M4 34H61', 'guide');
    dot(61, 34, 'open'); dot(61, 13);
  }
  if (index === 2) {
    path('M4 48Q56 67 100 5');
    path('M32 57L102 19', 'guide');
    dot(62, 41);
  }
  if (index === 3) {
    [41, 28, 18, 14, 16, 24, 36].forEach((y, i) => {
      plot.append(svg('rect', { x: 14 + 12 * i, y, height: 56 - y, width: 10, class: 'area-slice' }));
    });
    path('M4 54Q55 -22 105 49');
  }
  return plot;
}
