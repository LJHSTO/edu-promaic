export const by = id => document.getElementById(id);
export const number = n => String(n).padStart(2, '0');
export const date = time => new Intl.DateTimeFormat('zh-CN',
  { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(time);
export const stages = { predict: '动手预测', practice: '课前练习', verification: '独立作答', complete: '学习回顾' };

function set(node, attrs) {
  for (const [name, value] of Object.entries(attrs)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name === 'class') node.className = value;
    else if (value !== false && value != null) node.setAttribute(name, value === true ? '' : value);
  }
}

export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  set(node, attrs);
  node.append(...children.flat(Infinity).filter(item => item != null && item !== false));
  return node;
}

export const box = (kind, ...items) => h('div', { class: kind }, items);
export const p = (text, kind = '') => h('p', { class: kind }, text);
export const tag = (text, kind = '') => h('span', { class: 'tag ' + kind }, text);
export const title = (text, level = 2) => h('h' + level, {}, text);
export const label = (text, control, hint) => h('label', { class: 'field' }, h('span', {}, text), control, hint && h('small', {}, hint));
export const check = (text, name, value) => h('label', { class: 'check' }, h('input', { type: 'checkbox', name, checked: value }), h('span', {}, text));
export const input = (name, attrs = {}) => h('input', { name, required: true, ...attrs });
export const link = (text, href) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text + ' ↗');
export const details = (text, ...content) => h('details', {}, h('summary', {}, text), content);
export const groupCode = code => code.match(/.{1,4}/g).join('-');

export function selection(name, options, value, attrs = {}) {
  return h('select', { name, ...attrs }, Object.entries(options).map(([key, text]) =>
    h('option', { value: key, selected: key === value }, text)));
}

export function logo() {
  return box('brand', h('img', { src: './mark.svg', alt: '', width: 38, height: 38 }),
    h('span', {}, '知点'), h('span', { class: 'wordmark' }, 'Edu ProMAIC'));
}

export function showDialog(name, ...items) {
  const dialog = by('modal');
  document.body.append(by('status'));
  dialog.replaceChildren(box('section-heading', h('h2', { id: 'dialogTitle' }, name), button('关闭', () => dialog.close(), 'quiet')),
    ...items.flat(Infinity).filter(Boolean));
  if (!dialog.open) { returnFocus(dialog); dialog.showModal(); }
}

let timer;
export function notify(message, error = false, duration = 3500) {
  clearTimeout(timer);
  const status = by('status');
  const dialog = document.querySelector('dialog[open]');
  (dialog ?? document.body).append(status);
  status.dataset.kind = error ? 'error' : duration ? 'done' : 'wait';
  status.className = error ? 'error' : '';
  status.textContent = message;
  status.hidden = false;
  if (duration) timer = setTimeout(() => { status.hidden = true; }, duration);
}

let working = false;
let trigger;

export function returnFocus(dialog) {
  const control = trigger || document.activeElement;
  dialog.addEventListener('close', () => {
    if (control?.isConnected && !control.disabled && !document.querySelector('dialog[open]')) control.focus({ preventScroll: true });
  }, { once: true });
}
export async function perform(callback, control, pending) {
  if (working) return;
  working = true;
  const was = control?.disabled;
  trigger = control;
  if (control) control.disabled = true;
  document.body.setAttribute('aria-busy', 'true');
  const indicator = setTimeout(() => {
    if (!document.querySelector('.waiting')) notify(pending ?? '正在保存…', false, 0);
  }, 550);
  try {
    await callback();
  } catch (error) {
    notify(error.message, true, 5500);
  } finally {
    working = false;
    clearTimeout(indicator);
    if (control) control.disabled = was;
    trigger = null;
    document.body.removeAttribute('aria-busy');
    const status = by('status');
    if (status && status.textContent === (pending ?? '正在保存…')) status.hidden = true;
  }
}

export function button(text, callback, kind = 'primary', attrs = {}) {
  const { pending, ...options } = attrs;
  return h('button', { type: 'button', class: kind, ...options,
    onclick: e => perform(callback, e.currentTarget, pending) }, text);
}

export function form(callback, ...items) {
  return h('form', { onsubmit: event => {
    event.preventDefault();
    const element = event.currentTarget;
    const data = Object.fromEntries(new FormData(element));
    void perform(() => callback(data, element), event.submitter, element.dataset.pending);
  } }, items);
}

// Native validation bubbles are easy to miss in an embedded panel. Keep the reason by the control.
export function requireEntry(container, name, instruction) {
  const fields = [...container.querySelectorAll('[name="' + name + '"]')];
  const warning = h('p', { hidden: true, class: 'field-warning', id: 'required-' + name, role: 'alert' }, instruction);
  container.querySelector('[type=submit]').before(warning);
  function clear() {
    warning.hidden = true;
    fields.forEach(field => field.removeAttribute('aria-invalid'));
  }
  fields.forEach(field => {
    field.setAttribute('aria-describedby', warning.id);
    field.addEventListener('input', clear);
  });
  function warn(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    warning.hidden = false;
    fields.forEach(field => field.setAttribute('aria-invalid', 'true'));
    fields[0].focus({ preventScroll: true });
    warning.scrollIntoView({ block: 'nearest' });
  }
  // A radio group emits one invalid event per input.
  container.addEventListener('invalid', e => {
    if (fields.includes(e.target) && e.target.validity.valueMissing) warn(e);
  }, true);
  container.addEventListener('submit', e => {
    if (!String(new FormData(container).get(name) ?? '').trim()) warn(e);
  }, true);
  return container;
}

export function emptyStudy(app, headline, description) {
  return box('card empty-study', title(headline), p(description, 'muted'),
    button('打开我的课程', () => app.home(), 'secondary'));
}

export const submit = (text, kind = 'primary') => h('button', { type: 'submit', class: kind }, text);

export async function api(path, payload) {
  const options = payload ? { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json' } } : {};
  let response;
  try {
    response = await fetch('./api' + path, { ...options, signal: AbortSignal.timeout(24_000), credentials: 'same-origin', redirect: 'error' });
  } catch {
    throw new Error('连接中断，请检查网络后重试。已提交的进度会保留。');
  }
  const data = await response.json().catch(() => null);
  if (!data) throw new Error('未收到完整回复，请检查网络后重试。');
  if (!response.ok) {
    const error = new Error(data.error ?? '提交失败，请刷新后重试。');
    error.status = response.status;
    if (error.status === 401 && !['/login', '/recover'].includes(path)) window.dispatchEvent(new Event('session-ended'));
    throw error;
  }
  return data;
}

export function download(name, content, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }));
  const a = h('a', { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
