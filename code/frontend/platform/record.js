import { api, by, notify } from './ui.js';
import { stopping } from './conversation.js';

let pending = Promise.resolve();
let timer;
const passive = new Set(['move', 'reveal', 'parameter', 'reconsider']);

export function cancelIdle() {
  clearTimeout(timer);
}

function isIndependent(profile) {
  return ['off', 'manual'].includes(profile.mode) || profile.evidence === 'repeat'
    || profile.pace === 'more-time' || profile.goal === 'independent';
}

function mayPrompt(run) {
  return run.quietEligible && !run.coach && run.recentAttempt && !run.summary.pendingNext;
}

function activeStudent() {
  return !document.hidden && document.hasFocus() && !document.querySelector(
    'body[aria-busy], dialog[open], textarea:focus, input:focus, [name=choice]:checked, [name=confidence]:checked');
}

export function idleInvitation(app, run) {
  cancelIdle();
  if (!mayPrompt(run) || isIndependent(app.state.user)) return;
  const revision = run.summary.revision;
  timer = setTimeout(() => {
    if (app.active !== run || run.summary.revision !== revision || !activeStudent()) return;
    if (document.querySelector('input[name=rationale]')?.value) return;
    void app.observe(run, { action: 'reconsider' });
  }, 46_000);
}

export async function submitEvent(app, data) {
  const end = stopping(data);
  try {
    return await api('/study/submit', data);
  } catch (error) {
    if (error.message.startsWith('已停止')) return notify(error.message);
    if (error.status === 409) await app.refresh();
    throw error;
  } finally {
    end();
  }
}

export function enqueue(app, run, event, handler) {
  const saved = pending.then(async () => {
    if (run !== app.active) return;
    const { id, revision } = run.summary;
    const next = await submitEvent(app, { run: id, revision, event, eventId: crypto.randomUUID() });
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
      if (draft) write(field, draft);
    }
  };
}
