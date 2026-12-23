import {
  byId, demoRoles, renderEntry, renderConsultation,
  confirmAction, clearDraft, setDraft, movePoint, bindQuestions, showPrivacy
} from './classroom-ui.js';
import { renderStudent, renderTeacher, renderHint, renderReplay } from './classroom-view.js';
import { moveProbe, bindPreview } from './proactive.js';
import { questionLimit, topicLabels } from './guardrails.js';

const apiBase = new URL('../api/classroom', import.meta.url).pathname;
const selectedClass = new URLSearchParams(location.search).get('class');

const prefix = apiBase.slice(0, -'/api/classroom'.length);
const storageScope = prefix + (selectedClass ? `.${encodeURIComponent(selectedClass)}` : '');
const storageKeys = {
  session: `edu-promaic.classroom.session${storageScope}`,
  start: `edu-promaic.classroom.start${storageScope}`
};
const state = {
  view: 'student',
  overview: null,
  teacher: null,
  session: null,
  sessionId: readStoredValue(storageKeys.session),
  startKey: readStoredValue(storageKeys.start),
  teacherSelection: null,
  filter: 'all',
  page: 1,
  collapsed: false,
  lastQuestion: '',
  failures: 0,
  controller: null,
  pendingEvent: null,
  busy: false,
  refreshQueued: false,
  retry: null
};

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readStoredValue(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storeValue(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // The in-page session still works when browser storage is restricted.
  }
}

function rememberSession(id) {
  state.sessionId = id;
  storeValue(storageKeys.session, id);
}

function rememberStartKey(key) {
  state.startKey = key;
  storeValue(storageKeys.start, key);
}

function apiFailureMessage(status, result) {
  if (typeof result?.error === 'string') return result.error;
  if (status === 401) return '请登录后重新打开课堂。';
  if (status === 403) return '当前账号无法访问该班级或入口。';
  return '课堂服务暂时无法处理请求，请重试。';
}

function endpoint(path, params) {
  const query = new URLSearchParams(params);
  if (selectedClass) query.set('class', selectedClass);
  return apiBase + path + (query.size ? '?' + query : '');
}

async function request(path, { method = 'GET', payload, headers, params } = {}) {
  const timeout = AbortSignal.timeout(8000);
  const signal = state.controller ? AbortSignal.any([timeout, state.controller.signal]) : timeout;
  const options = { method, headers, signal, cache: 'no-store', credentials: 'same-origin' };
  if (payload) {
    options.headers = { ...headers, 'Content-Type': 'application/json' };
    options.body = JSON.stringify(payload);
  }
  try {
    return await fetch(endpoint(path, params), options);
  } catch {
    if (state.controller?.signal.aborted) throw new ApiError(-1, '已停止等待。');
    if (timeout.aborted) throw new ApiError(0, '课堂响应超时。请重试以核对已保存的进度。');
    throw new ApiError(0, '连接中断，请检查网络后重试。');
  }
}

async function api(path = '', options) {
  const response = await request(path, options);
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.success !== true) {
    throw new ApiError(response.status, apiFailureMessage(response.status, result));
  }
  return result.data;
}

function sessionPath(id) {
  return `/sessions/${encodeURIComponent(id)}`;
}

function selectedChoice() {
  return document.querySelector('input[name="choice"]:checked')?.value;
}

function showError(message, retry = null) {
  state.retry = retry;
  byId('requestErrorText').textContent = message;
  byId('requestError').hidden = !message;
  byId('retryButton').hidden = !retry;
}

function updateControls() {
  const { busy, pendingEvent, session } = state;
  for (const id of ['quickStart', 'reloadClassroom', 'publishLesson', 'refreshTeacher', 'retryButton', 'resultFilter', 'exportTeacher']) {
    byId(id).disabled = busy;
  }
  byId('privacy').disabled = busy || !state.overview || Boolean(pendingEvent);
  byId('startSession').disabled = busy || Boolean(state.sessionId);
  const studentBusy = busy || Boolean(pendingEvent);
  for (const id of ['answerGroup', 'toggleHelp', 'newSession', 'acceptHint', 'deferHint', 'redirectHint', 'resetMode', 'helpMode']) {
    byId(id).disabled = studentBusy;
  }
  byId('submitAnswer').disabled = studentBusy || !selectedChoice();
  byId('requestHint').disabled = studentBusy || !session?.helpEnabled;
  updateQuestionControls(studentBusy);
  byId('prediction').disabled = busy;
  byId('answerForm').setAttribute('aria-busy', String(busy));
}

function updateQuestionControls(disabled) {
  for (const input of document.querySelectorAll('#consultPanel textarea, #consultPanel button, #probePanel button')) input.disabled = disabled;
  const text = byId('askInput').value;
  byId('askSubmit').disabled = disabled || !text.trim() || text.length > questionLimit;
}

function showWait() {
  const action = state.pendingEvent?.payload.action;
  const labels = { answer: '正在提交答案…', consult: '正在查找课包依据…', help: '正在准备线索…' };
  byId('loadingText').textContent = labels[action] ?? '正在同步课堂…';
  byId('cancelWait').hidden = !['help', 'redirect', 'consult'].includes(action);
  byId('notice').hidden = true;
  return setTimeout(() => {
    byId('loadingText').textContent = '仍在等待课堂响应，请勿重复提交。';
  }, 5000);
}

function notice(text) {
  byId('notice').hidden = false;
  byId('notice').textContent = text;
}

function taskFailure(error, retry) {
  state.failures++;
  const help = state.failures > 1 ? ' 若仍无法连接，请稍后重试，或请授课教师检查服务。' : '';
  showError((error instanceof ApiError ? error.message : '暂时无法加载课堂。请重试。') + help, retry);
  byId('requestError').scrollIntoView({ block: 'nearest' });
}

async function runTask(task, onError = () => task) {
  if (state.busy) return;
  const view = state.view;
  state.busy = true;
  state.controller = new AbortController();
  const waitTimer = showWait();
  showError('');
  render();
  try {
    await task();
    state.failures = 0;
  } catch (error) {
    const retry = onError(error);
    if (state.view === view) taskFailure(error, retry);
  } finally {
    clearTimeout(waitTimer);
    state.controller = null;
    state.busy = false;
    render();
    if (state.refreshQueued) refreshView();
  }
}

function render() {
  const teacherView = state.view === 'teacher';
  const loaded = teacherView ? state.teacher && state.overview : state.overview;
  byId('loadingMessage').hidden = !state.busy;
  if (state.overview) renderEntry(state.overview);
  byId('studentView').hidden = teacherView || !loaded;
  byId('teacherView').hidden = !teacherView || !loaded;
  if (loaded) {
    if (teacherView) renderTeacher(state);
    else renderStudent(state);
  }
  updateControls();
}

function forgetKey(value) {
  const key = storageKeys.session + '.remove';
  try {
    if (value === null) sessionStorage.removeItem(key);
    else if (value) sessionStorage.setItem(key, value);
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function detachSession() {
  state.session = null;
  state.pendingEvent = null;
  state.lastQuestion = '';
  state.collapsed = false;
  for (const input of byId('prediction').querySelectorAll('input')) input.checked = false;
  byId('pointSlider').value = 5;
  movePoint();
  clearDraft();
  renderConsultation(null);
  rememberSession(null);
  rememberStartKey(null);
  forgetKey(null);
}

async function loadStudent() {
  if (!state.overview.published || !state.sessionId) {
    if (!state.overview.published && state.sessionId) detachSession();
    return;
  }
  try {
    state.session = await api(sessionPath(state.sessionId));
    if (state.startKey) rememberStartKey(null);
  } catch (error) {
    if (error.status !== 404) throw error;
    detachSession();
    notice('上次记录已失效，可以开始新一轮预习。');
  }
}

async function loadTeacher() {
  const params = { status: state.filter, page: state.page };
  const data = await api('/teacher', { params });
  state.teacher = data;
  state.page = data.range.page;
  state.overview.published = data.published;
  if (state.focusReview && state.view === 'teacher') {
    state.focusReview = false;
    render();
    byId('replayPanel').scrollIntoView({ block: 'center' });
  }
}

async function loadView() {
  state.overview = await api();
  const { role } = state.overview;
  if (!demoRoles.has(role)) {
    state.view = role;
    navState();
  }
  if (state.view === 'teacher') await loadTeacher();
  else await loadStudent();
}

function refreshView() {
  state.refreshQueued = state.busy;
  if (state.busy) return;
  if (state.view === 'student' && state.pendingEvent) sendPendingEvent();
  else void runTask(loadView);
}

function navState() {
  for (const view of ['student', 'teacher']) {
    const link = byId(view + 'Link');
    if (view === state.view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function navigate() {
  const preferred = location.hash === '#teacher' ? 'teacher' : 'student';
  const role = state.overview?.role;
  const nextView = role && !demoRoles.has(role) ? role : preferred;
  if (nextView !== state.view) {
    showError('');
    clearDraft();
    state.lastQuestion = '';
    window.scrollTo(0, 0);
  }
  state.view = nextView;
  navState();
  refreshView();
}

async function publishLesson() {
  const overview = await api('/publish', { method: 'POST' });
  Object.assign(state.overview, overview);
  if (state.teacher) Object.assign(state.teacher, overview);
  render();
  if (state.view === 'teacher') {
    if (!byId('openStudent').hidden) byId('openStudent').focus();
    notice('课前任务已发布。');
  } else byId('readingTitle').focus();
}

async function startSession() {
  if (!state.startKey) rememberStartKey(crypto.randomUUID());
  const session = await api('/sessions', {
    method: 'POST', headers: { 'Idempotency-Key': state.startKey }
  });
  const prediction = document.querySelector('input[name="prediction"]:checked')?.value;
  if (prediction && session.revision === 0) {
    const payload = { eventId: state.startKey, action: 'predict', revision: 0, prediction };
    state.session = await api(sessionPath(session.id) + '/events', { method: 'POST', payload });
  } else state.session = session;
  if (state.overview.role === 'demo') forgetKey(state.startKey);
  rememberSession(session.id);
  rememberStartKey(null);
  render();
  if (state.view === 'student') byId('questionTitle').focus();
}

function updateAssistanceView(payload) {
  const { phase, consultation } = state.session;
  if (phase !== 'practice' || !state.session.helpEnabled) {
    state.lastQuestion = '';
    state.collapsed = false;
    clearDraft();
  } else if (payload.action === 'consult' && consultation) {
    state.lastQuestion = byId('askInput').value || topicLabels[payload.topic];
    clearDraft();
  } else if (payload.action === 'clear-consultation') {
    state.lastQuestion = '';
    clearDraft();
  }
  if (['help', 'redirect'].includes(payload.action)) state.collapsed = false;
}

function afterEvent(payload, previousPhase) {
  const { phase } = state.session;
  state.pendingEvent = null;
  updateAssistanceView(payload);
  if (state.view !== 'student') return;
  render();
  if (previousPhase !== phase) byId(phase === 'complete' ? 'resultTitle' : 'questionTitle').focus();
  else if (state.session.invitation) byId('invitation').scrollIntoView({ block: 'nearest' });
  else if (state.session.coaching?.task) byId('probeTitle').scrollIntoView({ block: 'nearest' });
  else if (payload.action === 'probe') byId('questionTitle').focus();
  else if (payload.action === 'consult') byId('courseAnswer').scrollIntoView({ block: 'nearest' });
  else if (payload.action === 'answer') byId('answerFeedback').scrollIntoView({ block: 'nearest' });
}

async function syncCancelled(path) {
  state.controller = new AbortController();
  byId('cancelWait').hidden = true;
  state.pendingEvent = null;
  state.session = await api(path);
  notice('已停止等待，并同步服务器已保存的进度。');
}

async function deliverEvent() {
  const { sessionId, payload } = state.pendingEvent;
  const path = sessionPath(sessionId);
  const previousPhase = state.session.phase;
  try {
    state.session = await api(path + '/events', { method: 'POST', payload });
  } catch (error) {
    if (error.status === -1) return syncCancelled(path);
    if (error.status !== 409) throw error;
    state.session = await api(path);
    updateAssistanceView({});
    state.pendingEvent = null;
    if (payload.revision === state.session.revision) throw error;
    throw new ApiError(409, '预习记录已更新。请查看当前进度后继续。');
  }
  afterEvent(payload, previousPhase);
}

function retryEvent(error) {
  if (error.status === 409) return null;
  if (error.status >= 400 && error.status < 500 && error.status !== 429) {
    state.pendingEvent = null;
    return error.status === 404 ? loadView : null;
  }
  return state.pendingEvent ? deliverEvent : loadView;
}

function sendPendingEvent() {
  void runTask(deliverEvent, retryEvent);
}

function sendEvent(action, params = {}) {
  if (state.busy || state.pendingEvent || !state.session) return;
  const { id, revision } = state.session;
  state.pendingEvent = { sessionId: id, payload: { eventId: crypto.randomUUID(), revision, action, ...params } };
  sendPendingEvent();
}

function selectRange(status, page) {
  if (state.busy) return;
  state.page = page;
  state.filter = status;
  state.teacherSelection = null;
  const previous = state.teacher.range;
  const apply = async () => {
    try {
      state.page = page;
      state.filter = status;
      await loadTeacher();
    } catch (error) {
      state.filter = previous.status;
      state.page = previous.page;
      throw error;
    }
  };
  void runTask(apply);
}

async function exportResults() {
  const response = await request('/teacher/export', { params: { status: state.teacher.range.status } });
  if (!response.ok || !response.headers.get('Content-Type')?.startsWith('text/csv')) {
    throw new ApiError(response.status, '无法下载当前记录。请确认课堂权限后重试。');
  }
  const file = await response.blob();
  const count = (await file.text()).trim().split('\r\n').length - 1;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'classroom-results.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  notice(`已生成 ${count} 条预习记录的 CSV，范围包含当前筛选的所有页。`);
}

async function forgetDemo() {
  await api(sessionPath(state.sessionId) + '/forget', {
    method: 'POST', headers: { 'Idempotency-Key': forgetKey() }
  });
  detachSession();
  state.teacher = null;
  if (state.view === 'teacher') await loadTeacher();
  notice('本轮记录已删除。');
}

async function forgetTrial() {
  const response = await request('/reset-trial', { method: 'POST' });
  if (response.status !== 204) throw new ApiError(response.status, '无法清除试用，请刷新页面核对。');
  detachSession();
  location.reload();
}

const onClick = (id, listener) => byId(id).addEventListener('click', listener);

byId('answerForm').addEventListener('change', updateControls);
byId('answerForm').addEventListener('submit', event => {
  event.preventDefault();
  const choice = selectedChoice();
  if (choice) sendEvent('answer', { choice });
});
onClick('probeChoices', event => {
  const button = event.target.closest('[data-response]');
  if (button) sendEvent('probe', { response: Number(button.dataset.response) });
});
onClick('probeMove', () => moveProbe(byId('probeMove').getAttribute('aria-pressed') !== 'true'));
onClick('dismissProbe', () => sendEvent('dismiss-probe'));
onClick('requestHint', () => sendEvent('help'));
onClick('toggleHelp', () => sendEvent('toggle-help'));
onClick('redirectHint', () => sendEvent('redirect', { focus: byId('redirectHint').dataset.focus }));
onClick('acceptHint', () => sendEvent('help'));
onClick('deferHint', () => sendEvent('defer'));
byId('helpMode').addEventListener('change', event => sendEvent('set-mode', { mode: event.target.value }));
onClick('resetMode', () => sendEvent('set-mode', { mode: 'auto' }));
onClick('collapseHint', () => {
  state.collapsed = !state.collapsed;
  renderHint(state.session.hint, state.collapsed);
});
onClick('cancelWait', () => state.controller?.abort());
onClick('startSession', () => void runTask(startSession));
onClick('publishLesson', () => void runTask(publishLesson));
onClick('quickStart', () => void runTask(publishLesson));
onClick('reloadClassroom', refreshView);
onClick('refreshTeacher', refreshView);
onClick('retryButton', () => {
  const task = state.retry;
  if (!task) return;
  if (task === deliverEvent) sendPendingEvent();
  else void runTask(task);
});
onClick('newSession', () => {
  confirmAction('开始新一轮预习？', '本轮结果会留在教师记录中。新一轮从阅读开始，提示设置恢复默认。', '开始新一轮', () => {
    detachSession();
    showError('');
    render();
    byId('readingTitle').focus();
  });
});
onClick('privacy', () => {
  const canForget = Boolean(state.session && state.overview.role === 'demo' && forgetKey());
  showPrivacy(state.overview, canForget);
});
onClick('closePrivacy', () => byId('privacyDialog').close());
onClick('forgetRound', () => {
  byId('privacyDialog').close();
  confirmAction('删除本轮记录？', '本轮作答和线索会从本机课堂及教师汇总中删除，已下载的文件不受影响。此操作无法撤销。', '确认删除', () => void runTask(forgetDemo));
});
onClick('forgetTrial', () => {
  byId('privacyDialog').close();
  confirmAction('清除本次试用？', '本浏览器的临时课堂、发布状态和所有预习记录将被删除，无法恢复。', '清除试用', () => void runTask(forgetTrial));
});
onClick('editQuestion', () => setDraft(state.lastQuestion || topicLabels[state.session.consultation.topic]));
onClick('clearQuestion', () => {
  confirmAction('清空当前问答？', '移除当前问题和课包回答。作答、求助主题和线索使用记录仍保留。', '清空问答', () => sendEvent('clear-consultation'));
});
bindPreview(api);
bindQuestions(() => state.session, topic => sendEvent('consult', { topic }));
byId('pointSlider').addEventListener('input', movePoint);
movePoint();
byId('resultFilter').addEventListener('change', event => selectRange(event.target.value, 1));
onClick('prevPage', () => selectRange(state.filter, state.page - 1));
onClick('nextPage', () => selectRange(state.filter, state.page + 1));
onClick('exportTeacher', () => void runTask(exportResults));
onClick('backToTeacher', () => {
  state.teacherSelection = state.session.id;
  state.focusReview = true;
  state.filter = 'all';
  state.page = 1;
});
onClick('recentSessions', event => {
  const button = event.target.closest('button[data-session]');
  if (!button) return;
  state.teacherSelection = button.dataset.session;
  renderReplay(state);
  byId('replayTitle').focus({ preventScroll: true });
  byId('replayPanel').scrollIntoView({ block: 'nearest' });
});
window.addEventListener('hashchange', () => {
  if (location.hash !== '#main') navigate();
});
navigate();
