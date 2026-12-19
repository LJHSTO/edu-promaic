// Unsubmitted text is held only in this page, scoped to an account and learning record.
const drafts = new Map();
const types = new Map([['私人笔记', 'note'], ['向知点提问', 'question']]);

function updateLabel(field, changed) {
  const badge = field.form?.querySelector('[data-note-status]');
  if (badge) badge.textContent = changed ? '本页草稿 · 保存后才能换设备继续' : '仅自己可见';
}

function discard(id, type) {
  const data = drafts.get(id);
  if (!data) return;
  delete data[type];
  if (!data.question && !data.note) drafts.delete(id);
}

function capture(app, element) {
  const run = app.active;
  if (!run || !element.matches('#content textarea')) return;
  const type = types.get(element.getAttribute('aria-label'));
  if (!type) return;
  const { id, task } = run.summary;
  const empty = type === 'note' ? element.value === run.note : !element.value;
  updateLabel(element, !empty);
  if (empty) return discard(id, type);
  const draft = drafts.get(id) ?? {};
  const editing = Boolean(element.form?.querySelector('.editing:not([hidden])'));
  draft[type] = { value: element.value, task, editing, owner: app.state.user.handle };
  drafts.set(id, draft);
}

export function listenDrafts(app) {
  document.addEventListener('input', event => capture(app, event.target));
}

export function clearDrafts(ids) {
  if (!ids) drafts.clear();
  else for (const id of ids) drafts.delete(id);
}

export function acceptDraft(run, event) {
  const { id } = run.summary;
  const type = { ask: 'question', note: 'note' }[event.action];
  if (event.action === 'erase') discard(id, 'question');
  if (type && drafts.get(id)?.[type]?.value.trim() === event.text.trim()) discard(id, type);
}

function applyField(app, field, draft) {
  if (!draft || draft.owner !== app.state.user.handle) return;
  const bar = field.form?.querySelector('.editing');
  if (bar && draft.editing && app.active.messages.at(-2)?.role === 'student') bar.hidden = false;
  field.value = draft.value;
  field.dispatchEvent(new Event('input'));
  updateLabel(field, true);
}

export function restoreText(app) {
  const { id, task } = app.active.summary;
  const data = drafts.get(id);
  if (!data) return;
  if (data.question?.task !== task) discard(id, 'question');
  for (const field of document.querySelectorAll('#content textarea')) {
    const type = types.get(field.getAttribute('aria-label'));
    if (type) applyField(app, field, data[type]);
  }
}
