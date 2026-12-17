import { api, box, button, by, logo, notify, p, perform } from './ui.js';
import { landing, privacy, settings } from './auth.js';
import { studentView } from './student.js';
import { teacherView, initTeacher } from './teacher.js';
import { stopping } from './conversation.js';
import { studyView } from './study.js';

const app = {
  state: {}, selected: {}, current: null, home, open, start, send, refresh,
  switch: options => perform(() => home(options)),
  settings: () => settings(app),
  logout: async all => {
    await api('/logout', { all });
    return signedOut();
  }
};

function shell() {
  const { user } = app.state;
  const actions = user ? [
    p((user.role === 'teacher' ? '教师' : '学生') + ' · ' + user.handle, 'account-name'),
    button(user.role === 'teacher' ? '账号设置' : '学伴设置', app.settings, 'quiet'),
    button('退出', () => app.logout(false), 'quiet')
  ] : [];
  const brand = user ? button(logo(), () => home(app.selected), 'brand-button', { 'aria-label': '知点 Edu ProMAIC 首页' }) : logo();
  by('header').replaceChildren(box('header-inner', brand, box('row', actions)));
  by('footer').replaceChildren(box('footer-inner', p('知点 ProMAIC  ·  微积分翻转课堂'), button('隐私与记录', privacy, 'plain')));
  document.body.classList.toggle('anonymous', !user);
}

async function render() {
  shell();
  const { user } = app.state;
  const main = by('content');
  if (!user) main.replaceChildren(landing(app));
  else if (user.role === 'teacher') {
    main.replaceChildren(await teacherView(app));
    initTeacher();
  } else main.replaceChildren(studentView(app));
  document.title = '知点 ProMAIC · ' + (user?.role === 'teacher' ? '我的班级' : '微积分学习空间');
}

function updateHash(value) {
  if (location.hash !== value) history.pushState(null, '', location.pathname + value);
}

function signedOut() {
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  app.state = { user: null, connected: app.state.connected };
  app.current = null;
  app.selected = {};
  history.replaceState(null, '', location.pathname);
  return render();
}

async function home(selected = {}) {
  app.current = null;
  app.selected = selected;
  app.state = await api('/state');
  updateHash('');
  await render();
  window.scrollTo(0, 0);
}

function show(run, selected) {
  app.current = run.summary.id;
  app.selected = { room: run.summary.room };
  updateHash('#learn/' + run.summary.id);
  document.title = run.title + ' · 知点 ProMAIC';
  by('content').replaceChildren(studyView(app, run, selected));
}

async function open(id) {
  const run = await api('/study/read', { run: id });
  show(run);
  window.scrollTo(0, 0);
}

async function start(lesson, room, reviewOf) {
  const run = await api('/study/start', { lesson, room, reviewOf });
  show(run);
  window.scrollTo(0, 0);
}

function refocus(next, action, changed) {
  if (changed) return window.scrollTo(0, 0);
  if (action === 'erase') return notify('对话已移除。');
  if (action === 'note') return notify('私人笔记已保存');
  const toCoach = next.coach && ['deliver', 'switch', 'invite'].includes(next.coach.status);
  const focus = toCoach ? by('coach') : document.querySelector('.question');
  if (!focus) return;
  const bounds = focus.getBoundingClientRect();
  if (bounds.top < -60 || bounds.top > window.innerHeight * 0.55) focus.scrollIntoView({ block: 'start' });
  if (toCoach) focus.focus({ preventScroll: true });
}

async function submitEvent(data) {
  const end = stopping(data);
  try {
    return await api('/study/submit', data);
  } catch (error) {
    if (error.message.startsWith('已停止')) return notify(error.message);
    if (error.status === 409) await refresh();
    throw error;
  } finally {
    end();
  }
}

async function send(run, event) {
  const { id, revision } = run.summary;
  const data = { run: id, revision, event, eventId: crypto.randomUUID() };
  const selected = document.querySelector('[name="choice"]:checked')?.value;
  const next = await submitEvent(data);
  if (!next || app.current !== id) return;
  if (next.summary.result || event.action === 'feedback') app.state = await api('/state');
  const changed = run.summary.task !== next.summary.task || run.summary.phase !== next.summary.phase;
  show(next, changed || event.action === 'answer' ? null : selected);
  refocus(next, event.action, changed);
}

async function refresh() {
  const state = await api('/state');
  app.state = state;
  if (!state.user) return signedOut();
  shell();
  const target = location.hash.match(/^#learn\/([\da-f-]{36})$/);
  if (target && state.user.role === 'student') {
    try {
      return await open(target[1]);
    } catch (error) {
      if (error.status !== 404) throw error;
      history.replaceState(null, '', location.pathname);
    }
  }
  app.current = null;
  await render();
}

function setup() {
  window.addEventListener('session-ended', signedOut);
  window.addEventListener('popstate', () => perform(refresh));
  window.addEventListener('pageshow', e => { if (e.persisted) void perform(refresh); });
  window.addEventListener('offline', () => notify('网络已断开。请恢复连接后再提交。', true));
  window.addEventListener('online', () => notify('网络已恢复，可以继续提交。'));
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('close', () => {
      if (dialog.contains(by('status'))) document.body.append(by('status'));
      if (dialog.id === 'modal') dialog.replaceChildren();
    });
  }
  return refresh().catch(() => {
    by('content').replaceChildren(box('page', p('学习空间暂时无法打开。请检查网络后重试。'), button('重新连接', refresh)));
  });
}
void setup();
