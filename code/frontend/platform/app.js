import { acceptDraft, clearDrafts, listenDrafts, restoreText } from './drafts.js';
import { api, box, button, by, notify, p, perform } from './ui.js';
import { landing, secureEntry, settings } from './auth.js';
import { studentView } from './student.js';
import { teacherView, initTeacher } from './teacher.js';
import { studyView, updatePanel, releaseCue } from './study.js';
import { beforeStudyAction, releaseLab } from './lab-stream.js';
import { releasePlayer } from './player.js';
import { shell } from './workspace.js';
import { openPreferences } from './preferences.js';
import { cancelIdle, enqueue, keepDrafts, idleInvitation, passiveEvent } from './record.js';

const app = {
  state: {}, selected: {}, current: null, home, open, start, send, refresh,
  switch: options => perform(() => home(options)),
  account: () => settings(app),
  settings: origin => openPreferences(app, origin),
  observe: (run, event) => passiveEvent(app, run, event),
  updateStudy: async () => {
    const current = app.active;
    const run = await api('/study/read', { run: current.summary.id });
    if (app.active === current) await update(current, run, { action: 'settings' });
  },
  logout: async all => {
    await api('/logout', { all });
    return signedOut();
  }
};

function leave() {
  releaseLab();
  app.abortPlan?.();
  cancelIdle();
  releaseCue();
  releasePlayer();
  app.current = null;
  app.active = null;
}

async function render() {
  shell(app);
  const { user } = app.state;
  const main = by('content');
  if (!user) main.replaceChildren(landing(app));
  else if (user.security.restricted) main.replaceChildren(secureEntry(app));
  else if (user.role === 'teacher') {
    main.replaceChildren(await teacherView(app));
    initTeacher(app);
  } else main.replaceChildren(await studentView(app));
  document.title = '知点 ProMAIC · ' + (main.querySelector('h1')?.textContent ?? '微积分学习空间');
}

function updateHash(value) {
  if (location.hash !== value) history.pushState(null, '', location.pathname + value);
}

function signedOut() {
  clearDrafts();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  app.state = { user: null, connected: app.state.connected, strict: app.state.strict };
  leave();
  app.selected = {};
  history.replaceState(null, '', location.pathname);
  return render();
}

async function home(selected = {}) {
  leave();
  app.selected = selected;
  app.state = await api('/state');
  updateHash(selected.page && selected.page !== 'home' ? '#' + selected.page : '');
  await render();
  if (app.state.user?.role === 'teacher') history.replaceState(app.selected, '', location.href);
  window.scrollTo(0, 0);
}

function show(run) {
  leave();
  app.active = run;
  app.current = run.summary.id;
  app.selected = { room: run.summary.room };
  updateHash('#learn/' + run.summary.id);
  document.title = run.title + ' · 知点 ProMAIC';
  shell(app, run);
  by('content').replaceChildren(studyView(app, run));
  restoreText(app);
  idleInvitation(app, run);
}

async function open(id) {
  const run = await api('/study/read', { run: id });
  show(run);
  window.scrollTo(0, 0);
}

async function start(lesson, room, reviewOf, withExperiment) {
  const run = await api('/study/start', { lesson, room, reviewOf, withExperiment });
  show(run);
  window.scrollTo(0, 0);
}

function focusAnswer() {
  const field = document.querySelector('.ask textarea');
  if (!field || field.closest('[hidden]')) return;
  const jump = field.form.querySelector('.jump-answer');
  const reply = document.querySelector('.companion > .messages > .reply, .beside > .messages > .reply');
  jump.hidden = !reply;
  if (reply) jump.textContent = reply.querySelector('summary') ? '查看回答与依据' : '查看刚才的回答';
  if (document.activeElement !== document.body && document.activeElement !== field) return;
  field.focus({ preventScroll: true });
  field.scrollIntoView({ block: 'nearest' });
}

function refocus(run, action) {
  if (action.startsWith('lab')) return;
  if (action === 'ask') return focusAnswer();
  if (action === 'erase') return notify('对话已移除。');
  if (action === 'note') return notify('私人笔记已保存');
  if (['move', 'reveal', 'parameter', 'scenario', 'reconsider', 'settings', 'feedback'].includes(action)) return;
  scrollPanel(run.coach);
}

function scrollPanel(coach) {
  const toCoach = ['deliver', 'switch', 'invite', 'reflect'].includes(coach?.status);
  const focus = toCoach ? document.querySelector('.beside') ?? by('coach') : document.querySelector('.question');
  if (!focus) return;
  const bounds = focus.getBoundingClientRect();
  if (bounds.top < -60 || bounds.top > window.innerHeight * 0.55) focus.scrollIntoView({ block: 'start' });
}

function screenChanged(run, next) {
  return run.summary.task !== next.summary.task || run.summary.phase !== next.summary.phase
    || run.coursePage !== next.coursePage || run.scene !== next.scene;
}

function samePanel(run, next, action) {
  if (run.coach?.status === 'reflect' || next.coach?.status === 'reflect') return false;
  return ['move', 'reveal', 'parameter', 'scenario'].includes(action) && run.coach?.status === next.coach?.status;
}

async function update(run, next, event) {
  const { action } = event;
  acceptDraft(run, event);
  if (next.summary.result || action === 'feedback') app.state = await api('/state');
  if (app.active !== run) return;
  if (screenChanged(run, next)) {
    show(next);
    window.scrollTo(0, 0);
    return;
  }
  const restore = keepDrafts(action);
  const keepSurface = samePanel(run, next, action);
  Object.assign(run, next);
  if (keepSurface) return;
  if (run.summary.phase === 'predict' && action !== 'compare') updatePanel(app, run);
  else by('content').replaceChildren(studyView(app, run));
  if (action !== 'answer') restore();
  restoreText(app);
  idleInvitation(app, run);
  refocus(run, action);
}

function send(run, event) {
  beforeStudyAction(event.action);
  return enqueue(app, run, event, (next, input) => update(run, next, input));
}

async function refresh() {
  const state = await api('/state');
  app.state = state;
  if (!state.user) return signedOut();
  if (state.user.security.restricted) {
    leave();
    return render();
  }
  shell(app);
  const target = location.hash.match(/^#learn\/([\da-f-]{36})$/);
  if (target && state.user.role === 'student') {
    try {
      return await open(target[1]);
    } catch (error) {
      if (error.status !== 404) throw error;
      history.replaceState(null, '', location.pathname);
    }
  }
  leave();
  const page = location.hash.slice(1);
  const allowed = state.user.role === 'teacher' ? ['editor', 'replay', 'planning', 'operations'] : ['prefs', 'notes', 'history', 'reviews'];
  const remembered = state.user.role === 'teacher' ? history.state : null;
  app.selected = { ...app.selected, ...remembered, page: allowed.includes(page) ? page : 'home' };
  await render();
}

function connectionChanged(online) {
  const note = by('entry-connection');
  if (note) {
    note.hidden = online;
    return;
  }
  const retry = online && document.querySelector('.question-alert[data-type=network]:not([hidden])');
  if (retry) return notify('网络已恢复，可以点“重试发送”。问题仍在输入框里。');
  notify(online ? '网络已恢复，可以继续提交。' : '网络已断开。请恢复连接后再提交。', !online);
}

function setup() {
  listenDrafts(app);
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && document.body.classList.contains('menu-open') && !document.querySelector('dialog[open]')) document.querySelector('.mobile-shade').click();
  });
  window.addEventListener('session-ended', signedOut);
  window.addEventListener('popstate', () => perform(refresh));
  window.addEventListener('pageshow', e => { if (e.persisted) void perform(refresh); });
  window.addEventListener('pagehide', () => {
    const local = by('figure-input');
    if (local) {
      local.value = '';
      local.dispatchEvent(new Event('input'));
    }
  });
  window.addEventListener('offline', () => connectionChanged(false));
  window.addEventListener('online', () => connectionChanged(true));
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('close', () => {
      // Native close events are queued. A fast reopen can already own the same dialog.
      if (dialog.open) return;
      if (dialog.contains(by('status'))) document.body.append(by('status'));
      if (dialog.id === 'modal') dialog.replaceChildren();
    });
  }
  return refresh().catch(() => {
    by('content').replaceChildren(box('page', p('学习空间暂时无法打开。请检查网络后重试。'), button('重新连接', refresh)));
  });
}
void setup();
