import { box, h } from './ui.js';
import { lessonQuestionLimit } from './guardrails.js';

const symbols = [
  ['lim', '极限', 'lim '], ['→', '趋向'], ['≠', '不等于'], ['∫', '积分'],
  ['Δ', '增量'], ['x²', '平方', '^2'], ['√', '平方根', '√()']
];

function power(value, selected) {
  if (value !== '^2' || !selected) return value;
  return (selected.length > 1 ? '(' + selected + ')' : selected) + '^2';
}

function insert(field, value) {
  const { selectionStart: start, selectionEnd: end } = field;
  const wrap = value === '√()';
  const selected = field.value.slice(start, end);
  const next = wrap ? '√(' + selected + ')' : power(value, selected);
  if (field.value.length - (end - start) + next.length > lessonQuestionLimit) return false;
  field.setRangeText(next, start, end, 'end');
  if (wrap && !selected) field.setSelectionRange(start + 2, start + 2);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

export function mathEntry(field, id) {
  const notice = h('small', { id, role: 'status', class: 'length-notice', hidden: true });
  const count = h('small', { class: 'question-count' });
  const limit = lessonQuestionLimit;
  field.setAttribute('aria-describedby', [field.getAttribute('aria-describedby'), id].filter(Boolean).join(' '));
  const update = () => {
    const n = field.value.length;
    count.textContent = n + ' / ' + limit;
    count.dataset.full = String(n >= limit);
    notice.hidden = n < limit;
    notice.textContent = n > limit ? '超出 ' + (n - limit) + ' 字，已保留全文。请删减后再发送。'
      : n === limit ? '已达字数上限。' : '';
    if (n > limit) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  };
  field.addEventListener('input', update);
  update();
  const toolbar = h('div', { class: 'formula-keys', role: 'group', 'aria-label': '插入数学符号' },
    symbols.map(([symbol, name, value = symbol]) => h('button', {
      type: 'button', class: 'quiet', title: name, 'aria-label': '插入' + name + ' ' + symbol,
      onclick: () => {
        if (!insert(field, value)) {
          notice.textContent = '剩余字数不足，请先缩短问题。';
          notice.hidden = false;
        }
        field.focus({ preventScroll: true });
      }
    }, symbol)));
  return { tools: box('math-tools', toolbar, count), notice };
}

export function focusQuestion(field) {
  if (!field) return;
  field.focus({ preventScroll: true });
  field.closest('form')?.scrollIntoView({ block: 'nearest' });
}
