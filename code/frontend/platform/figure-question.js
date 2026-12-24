import { box, h, p } from './ui.js';
import { glyph } from './symbols.js';
import { enterToSend } from './conversation.js';
import { mathEntry } from './math-entry.js';
import { lessonQuestionLimit, scrubQuestion } from './guardrails.js';
import { figureAnswer, nearby } from './figure.js';

const help = '上下拖动橙色点，留意左右两列的读数。';
const labels = { length: '请检查字数', private: '隐私保护', risk: '风险提醒', restricted: '请换一种问法', missing: '超出本图范围' };
const action = (text, onclick, kind = 'plain') => h('button', { type: 'button', onclick, class: kind }, text);

function editor() {
  const field = h('textarea', { id: 'figure-input', rows: 1, autocomplete: 'off', spellcheck: 'false',
    autocorrect: 'off', autocapitalize: 'off', placeholder: '例如，为什么空心点在 2？',
    'aria-describedby': 'figure-privacy figure-keys', onkeydown: enterToSend });
  const send = h('button', { type: 'submit', class: 'primary', 'aria-label': '发送本图问题' }, '发送', glyph('arrow', 16));
  const clear = action('清空', () => { field.value = ''; field.dispatchEvent(new Event('input')); field.focus(); }, 'plain clear-local');
  function edit() {
    clear.hidden = !field.value;
    field.rows = field.value.includes('\n') || field.value.length > 22 ? 2 : 1;
  }
  edit();
  field.addEventListener('input', edit);
  const preset = question => action(question, () => {
    field.value = question;
    field.dispatchEvent(new Event('input'));
    field.focus();
  }, 'example-local');
  return { field, clear, send, preset };
}

function response(result, field, region) {
  const { block, text } = result;
  region.dataset.type = block ?? 'reply';
  region.dataset.level = result.level ?? 'info';
  const icon = block === 'risk' ? '⚠ ' : block ? 'ⓘ ' : '✓ ';
  const label = h('strong', {}, icon + (result.label ?? labels[block] ?? '按本图计算'));
  const remove = action('移除个人信息', () => {
    field.value = scrubQuestion(field.value);
    field.dispatchEvent(new Event('input'));
    field.focus();
    field.select();
  });
  region.replaceChildren(label, p(text, 'live-caption'));
  if (block === 'private') region.append(remove);
  region.hidden = false;
}

// No form field name, transcript, storage or network calls. Recompute using only what is visible.
export function figureControls(plot) {
  const slider = plot.querySelector('input');
  const { field, send, clear, preset } = editor();
  const { tools, notice } = mathEntry(field, 'figure-length');
  const result = h('div', { class: 'figure-answer', 'aria-live': 'polite', hidden: true });
  const readings = box('entry-readings');
  const caption = h('span', { class: 'figure-guide' }, help);
  let places = 2;
  function ask() {
    if (field.value.length > lessonQuestionLimit) return;
    if (!field.value.trim()) {
      field.focus();
      return response({ block: 'length', text: '请先写下本图问题，或点一个示例。' }, field, result);
    }
    response(figureAnswer(field.value, Number(slider.value), places), field, result);
  }
  function show() {
    const { xLeft, xRight, left, right } = nearby(places);
    const cell = (x, y) => box('reading-cell', h('small', {}, 'x = ' + x), h('b', {}, y));
    readings.replaceChildren(cell(xLeft, left), cell('1', slider.value), cell(xRight, right));
    if (!result.hidden) ask();
  }
  const zoom = action('再靠近一点呢？', () => {
    places = places === 2 ? 3 : 2;
    zoom.textContent = places === 3 ? '回到原来的间隔' : '再靠近一点呢？';
    caption.textContent = places === 3 ? '间隔缩小到 0.001，两侧读数都更靠近 2。' : help;
    show();
  });
  slider.addEventListener('input', () => {
    caption.textContent = slider.value === '2' ? '实心点和空心点重合了。' : '点值是 ' + slider.value + '，两侧的读数没有变。';
    show();
  });
  field.addEventListener('input', () => { result.hidden = true; result.replaceChildren(); });
  show();
  const prompt = box('figure-compose', field, clear, send);
  const form = h('form', { class: 'figure-ask', autocomplete: 'off', onsubmit: event => {
    event.preventDefault();
    ask();
    if (!result.hidden) result.scrollIntoView({ block: 'nearest' });
  } },
    box('row apart', h('label', { for: 'figure-input' }, glyph('sparkle', 17), '问问这张图'),
      h('small', { id: 'figure-privacy' }, '仅本机计算 · 不上传、不保存')),
    box('figure-examples', preset('为什么极限不变？'), preset('两侧读数怎么算？'), preset('这里连续吗？')),
    prompt, notice, tools, h('small', { id: 'figure-keys' }, 'Enter 发送，Shift+Enter 换行。'), result);
  return [readings, box('figure-actions', caption, zoom), form];
}
