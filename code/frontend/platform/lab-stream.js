import { api, by, notify } from './ui.js';

let current;
let inflight;
const same = (a, b) => a && b && a.every((n, i) => n === b[i]);
const inputs = () => [...document.querySelectorAll('#lab-bar input[type=number]')];
const frame = () => document.querySelector('.maic .maic-frame')?.contentWindow;
const send = message => frame()?.postMessage(message, '*');

function status(text) {
  const badge = by('lab-status');
  if (badge) badge.textContent = text;
}

function cancelPlanning() {
  const process = inflight;
  if (!process || process.stopping) return;
  process.stopping = true;
  const cancel = async () => {
    if (process !== inflight) return;
    try {
      const response = await api('/study/cancel', process.id);
      if (!response.cancelled && process.retry-- > 0) setTimeout(cancel, 200);
    } catch { status('正在核对最新读数…'); }
  };
  void cancel();
}

export function planningRequest({ event, eventId, run }) {
  if (event.action !== 'labConsider') return () => {};
  const request = { id: { run, eventId }, retry: 2 };
  inflight = request;
  status('知点正在试算…');
  return () => {
    if (inflight === request) inflight = null;
    if (current?.run.summary.id === run && !current.dirty) status('已记下');
  };
}

export function releaseLab() {
  cancelPlanning();
  clearTimeout(current?.timer);
  clearTimeout(current?.capture);
  current?.pending?.reject(new Error('已离开实验。'));
  current = null;
}

export function bindLab(app, run) {
  if (!run.experiment) return {};
  current = { app, run, automatic: true, version: 0 };
  return { reading: handleReading, adjusting: adjust };
}

export function labEvent(app, run, action, fields = {}) {
  return app.send(run, { action, scene: run.scene, ...fields });
}

export function captureMode(enabled) {
  current.automatic = enabled;
  if (!enabled) clearTimeout(current.capture);
}

function adjust() {
  if (!current) return;
  current.version++;
  current.dirty = true;
  document.querySelector('.study')?.setAttribute('data-adjusting', '');
  clearTimeout(current.timer);
  clearTimeout(current.capture);
  cancelPlanning();
  status('画面已改变');
}

function validPair() {
  const fields = inputs();
  if (fields.length !== 2 || fields.some(field => !field.validity.valid)) return null;
  const pair = fields.map(field => field.valueAsNumber);
  return current.run.summary.lesson !== 'derivative' || pair[1] - pair[0] >= 0.14999 ? pair : null;
}

export function editPosition() {
  if (!current) return;
  adjust();
  current.typed = true;
  const pair = validPair();
  if (!pair) return;
  const scene = current.run.slides[current.run.scene];
  const parameters = Object.fromEntries(scene.ranges.map((row, i) => [row.id, pair[i]]));
  send({ type: 'promaic:resume', parameters });
  status('按回车记下');
}

function measure(input) {
  if (!document.querySelector('.maic [data-ready=yes]')) throw new Error('请等课件加载完成。');
  const state = current;
  return new Promise((resolve, reject) => {
    const token = crypto.randomUUID();
    const timer = setTimeout(() => {
      state.pending = null;
      reject(new Error('暂时没有读到课件数值，请重新加载这页课件。'));
    }, 2200);
    state.pending = { token, reject, accept: pair => { clearTimeout(timer); state.pending = null; resolve(pair); } };
    send({ type: 'promaic:measure', input, token });
  });
}

async function save(pair) {
  const state = current;
  if (!state) return;
  const { app, run, version } = state;
  if (!same(pair, run.experiment.rows.at(-1)?.input)) {
    status('记数中…');
    await labEvent(app, run, 'labSample', { input: pair });
  } else status('与上次相同');
  if (state !== current || version !== state.version) return;
  state.dirty = false;
  document.querySelector('.study')?.removeAttribute('data-adjusting');
  considerLab(app, run, true);
}

function handleReading({ input, gesture, token }) {
  if (!current || !Array.isArray(input) || input.length !== 2 || !input.every(Number.isFinite)) return;
  if (!gesture && (!current.pending || token !== current.pending.token)) return;
  inputs().forEach((control, i) => { control.value = input[i]; });
  current.typed = false;
  if (!gesture) return current.pending.accept(input);
  adjust();
  if (!current.automatic) return status('尚未记下');
  status('停下后记数');
  current.capture = setTimeout(() => { void save(input).catch(error => notify(error.message, true)); }, 950);
}

export async function saveReading() {
  if (!current) return;
  const input = current.typed ? validPair() : undefined;
  if (input === null) throw new Error('请检查输入范围。割线右端要比左端至少大 0.15。');
  clearTimeout(current.capture);
  const pair = await measure(input);
  if (input && !same(pair, input)) throw new Error('课件调整了这组数，请确认后再记下。');
  await save(pair);
}

function available() {
  if (document.hidden || !document.hasFocus()) return false;
  if (document.querySelector('body[aria-busy], dialog[open], .menu-open, .study-pane[data-tab=notebook]')) return false;
  if (document.activeElement?.matches('textarea, [contenteditable=true]')) return false;
  const rect = document.querySelector('.maic')?.getBoundingClientRect();
  return rect && rect.bottom > 0 && rect.top < innerHeight;
}

export function considerLab(app, run, recorded = false) {
  if (!current || current.run !== run) return;
  clearTimeout(current.timer);
  if (!run.experiment.pending || !recorded) return;
  const { revision } = run.summary;
  const state = current;
  const start = performance.now();
  function whenReady() {
    if (state !== current || state.dirty || revision !== run.summary.revision || app.active !== run) return;
    if (performance.now() - start > 10000) return;
    if (!available()) {
      state.timer = setTimeout(whenReady, 450);
      return;
    }
    void labEvent(app, run, 'labConsider').catch(error => {
      if (error.status !== 409) notify(error.message, true);
    });
  }
  state.timer = setTimeout(whenReady, 1150);
}

export function beforeStudyAction(action) {
  if (!current || action === 'labConsider') return;
  clearTimeout(current.timer);
  cancelPlanning();
  if (!['labSample', 'note'].includes(action)) clearTimeout(current.capture);
  if (['labTarget', 'labCompose', 'labRule', 'labConfirm'].includes(action)) {
    document.querySelector('.study')?.removeAttribute('data-adjusting');
  }
}
