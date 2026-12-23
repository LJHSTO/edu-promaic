import { box, h, p, tag, returnFocus } from './ui.js';
import { glyph } from './symbols.js';

function option(text, index) {
  return box('board-option', h('strong', {}, index ? '乙' : '甲'), p(text));
}

function answerKey(data) {
  const { exercise: item } = data;
  return box('board-key',
    box('row', tag((item.key ? '乙' : '甲') + '的判断成立', 'green'), h('strong', {}, '结论　' + item.answer)),
    p(item.explanation), box('board-extension', h('strong', {}, '追问'), p(data.extension)));
}

function controller(data, list, panel) {
  let shown = false;
  const action = h('button', { type: 'button', class: 'primary', 'aria-expanded': 'false' }, '揭晓并追问', glyph('arrow'));
  action.onclick = () => {
    shown = !shown;
    action.setAttribute('aria-expanded', String(shown));
    action.replaceChildren(shown ? '收起解析' : '揭晓并追问', glyph(shown ? 'hide' : 'arrow'));
    panel.replaceChildren(shown ? answerKey(data) : p(data.instruction));
    list.children[data.exercise.key].classList.toggle('confirmed', shown);
    if (shown) panel.scrollIntoView({ block: 'nearest' });
  };
  return action;
}

export function project(data) {
  const dialog = h('dialog', { class: 'project-screen', 'aria-labelledby': 'project-heading' });
  const exit = h('button', { type: 'button', class: 'secondary', onclick: () => dialog.close() }, glyph('close', 17), '结束投屏');
  const list = box('board-options', data.exercise.options.map(option));
  const notes = h('div', { class: 'board-notes', 'aria-live': 'polite' }, p(data.instruction));
  const top = box('row apart board-top', box('row', h('img', { src: './mark.svg', width: 37, height: 37, alt: '' }),
    h('strong', {}, '知点课堂'), h('span', {}, data.lesson)), exit);
  const main = box('board-main', box('row', tag('课堂辨析'), h('span', {}, '独立思考　 /　同桌讨论')),
    h('h1', { id: 'project-heading' }, data.title), p(data.exercise.text, 'board-stem'), list, notes,
    box('row apart board-tools', h('button', { class: 'plain', type: 'button', onclick: () => window.print() }, '打印当前页'),
      controller(data, list, notes)));
  dialog.append(top, main);
  document.body.append(dialog);
  returnFocus(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
}

export function boardButton(data) {
  if (!data) return null;
  return h('button', { type: 'button', class: 'primary', onclick: () => project(data) }, glyph('expand', 17), '课堂投屏');
}
