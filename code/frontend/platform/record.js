import { api, by, notify } from './ui.js';
import { planningRequest } from './lab-stream.js';
import { stopping } from './conversation.js';

let pending = Promise.resolve();
let stopClock;
const passive = new Set(['move', 'reveal', 'parameter', 'scenario', 'reconsider']);

export function cancelIdle() {
  stopClock?.();
  stopClock = null;
}

function reviewingTask() {
  if (document.hidden || !document.hasFocus()) return false;
  const task = document.querySelector('.question')?.getBoundingClientRect();
  if (!task || task.bottom <= 0 || task.top >= innerHeight) return false;
  return !document.querySelector('body[aria-busy], .menu-open, dialog[open], .study-pane[data-tab=notebook]');
}

function activeStudent() {
  if (!reviewingTask()) return false;
  if (document.querySelector('textarea:focus, input:focus, [name=choice]:checked, [name=confidence]:checked')) return false;
  const fields = document.querySelectorAll('.ask textarea, [name=rationale], .note-tab textarea');
  return ![...fields].some(field => field.value !== field.defaultValue && field.value.trim());
}

// The clock only runs while the current exercise is available for independent work.
function foregroundClock({ delayMs, expiresMs }, callback) {
  const deadline = performance.now() + expiresMs;
  let remaining = delayMs, since, handle;
  const events = ['blur', 'focus', 'visibilitychange', 'input', 'change'];
  const view = new IntersectionObserver(schedule);
  const state = new MutationObserver(schedule);
  const remove = () => {
    clearTimeout(handle);
    view.disconnect();
    state.disconnect();
    for (const type of events) window.removeEventListener(type, schedule, true);
  };
  function schedule() {
    clearTimeout(handle);
    if (since != null) remaining -= Math.max(0, performance.now() - since);
    since = null;
    const delay = Math.max(1200, remaining);
    if (performance.now() + delay > deadline) return remove();
    if (!activeStudent()) return;
    since = performance.now();
    handle = setTimeout(() => {
      remove();
      if (performance.now() <= deadline) callback();
    }, delay);
  }
  for (const type of events) window.addEventListener(type, schedule, true);
  const task = document.querySelector('.question');
  if (task) view.observe(task);
  state.observe(document.body, { attributeFilter: ['class', 'aria-busy'] });
  state.observe(by('modal'), { attributeFilter: ['open'] });
  const pane = document.querySelector('.study-pane');
  if (pane) state.observe(pane, { attributeFilter: ['data-tab'] });
  schedule();
  return remove;
}

export function idleInvitation(app, run) {
  cancelIdle();
  if (!run.recheck) return;
  const revision = run.summary.revision;
  stopClock = foregroundClock(run.recheck, () => {
    if (app.active !== run || run.summary.revision !== revision || !activeStudent()) return;
    void app.observe(run, { action: 'reconsider' });
  });
}

export async function submitEvent(app, data) {
  const online = app.state.connected && app.state.user?.allowInference && !data.event.local;
  const end = stopping(data, online);
  const finish = planningRequest(data);
  let saved;
  try {
    saved = await api('/study/submit', data);
    return saved;
  } catch (error) {
    if (error.message.startsWith('已停止')) {
      if (data.event.action !== 'labConsider') notify(error.message);
      return;
    }
    if (error.status === 409 && data.event.action !== 'reconsider') await app.refresh();
    throw error;
  } finally {
    finish();
    end(saved);
  }
}

const retries = new WeakMap();
async function submitOnce(app, run, event) {
  const { id, revision } = run.summary;
  const previous = retries.get(run);
  const same = previous?.revision === revision && JSON.stringify(previous.event) === JSON.stringify(event);
  const data = same ? previous : { run: id, revision, event, eventId: crypto.randomUUID() };
  retries.delete(run);
  try {
    return await submitEvent(app, data);
  } catch (error) {
    if (!error.status || error.status >= 500) retries.set(run, data);
    throw error;
  }
}

export function enqueue(app, run, event, handler) {
  const saved = pending.then(async () => {
    if (run !== app.active) return;
    const next = await submitOnce(app, run, event);
    if (!next || run !== app.active) return;
    await handler(next, event);
  });
  pending = saved.catch(() => {});
  return saved;
}

export function passiveEvent(app, run, event) {
  if (!passive.has(event.action)) return;
  return app.send(run, event).catch(error => {
    if (event.action === 'reconsider' && error.status === 409) return;
    notify(error.message, true);
  });
}

const capture = root => [...root.querySelectorAll('textarea, input')].map(item => ({
  label: item.getAttribute('aria-label'), name: item.name, value: item.value, type: item.type, checked: item.checked,
  focus: document.activeElement === item, start: item.selectionStart
})).filter(item => item.name);

function write(item, draft) {
  if (item.type === 'radio') item.checked = draft.checked;
  else {
    item.value = draft.value;
    item.dispatchEvent(new Event('input'));
  }
  if (draft.focus) {
    item.focus({ preventScroll: true });
    if (draft.start != null) item.setSelectionRange(draft.start, draft.start);
  }
}

export function keepDrafts(action) {
  const drafts = capture(by('content'));
  return () => {
    for (const field of by('content').querySelectorAll('textarea, input')) {
      if (action === 'ask' && field.getAttribute('aria-label') === '向知点提问') continue;
      if (action === 'note' && field.getAttribute('aria-label') === '私人笔记') continue;
      const draft = drafts.find(row => row.name === field.name && row.label === field.getAttribute('aria-label') &&
        (field.type !== 'radio' || field.value === row.value));
      if (draft && (field.tagName !== 'TEXTAREA' || draft.focus)) write(field, draft);
    }
  };
}
