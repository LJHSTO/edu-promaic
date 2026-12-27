import { h, box, button, p, notify, number } from './ui.js';
import { glyph } from './symbols.js';

const labels = { slide: '概念讲解', worked: '例题推理', simulation: '拖动实验', mindMap: '关系图' };
const origin = file => './maic/' + encodeURIComponent(file);
let stopPrevious = () => {};
let currentSpeaker;

export function citedVoice(audio, preload = 'none') {
  const track = currentSpeaker?.tracks.findIndex(row => row.file === audio) ?? -1;
  if (track < 0) return h('audio', { src: origin(audio), controls: true, preload, 'aria-label': '引用的课件讲解' });
  return button([glyph('play', 16), '定位并播放第 ' + (track + 1) + ' 段'], () => currentSpeaker.listen(track), 'secondary cue');
}

export function releasePlayer() {
  stopPrevious();
  currentSpeaker = null;
  stopPrevious = () => {};
}

function transcript(tracks, caption, listen) {
  const entries = tracks.map((track, index) => box('lecture-entry',
    button([glyph('play', 15), '听第 ' + (index + 1) + ' 段'], () => listen(index, true), 'plain'),
    p(track.text)));
  const panel = h('section', { class: 'lecture-text', 'aria-label': '本页讲稿', hidden: true }, entries);
  const control = button([glyph('text'), '讲稿'], () => {
    panel.hidden = !panel.hidden;
    caption.hidden = true;
    control.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) panel.scrollIntoView({ block: 'nearest' });
  }, 'quiet transcript-toggle', { 'aria-label': '阅读本页讲稿', 'aria-expanded': 'false' });
  const mark = current => entries.forEach((entry, i) => entry.setAttribute('aria-current', String(i === current)));
  return { panel, control, mark };
}

function narration(frame, scene, actions) {
  const tracks = scene.tracks ?? [];
  const caption = p('', 'narration-text');
  const reading = transcript(tracks, caption, listen);
  const voice = h('audio', { preload: 'none' });
  let index = 0, speed = 1, excerpt = false;
  const status = h('span', { class: 'time-label' });
  const play = button('播放讲解', toggle, 'player-play');
  const speeds = [1, 1.25, 1.5, 0.8];
  const rate = button('1×', () => {
    speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    voice.playbackRate = speed;
    rate.textContent = speed + '×';
    rate.setAttribute('aria-label', rate.textContent + ' · 切换播放速度');
  }, 'quiet', { 'aria-label': '1× · 切换播放速度' });
  const clock = n => Math.floor(n / 60) + ':' + number(Math.floor(n % 60));
  const seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': '本段播放进度' });
  function post(action) {
    if (scene.kind !== 'slide') return;
    const type = action ? 'cq:playback-effect' : 'cq:playback-clear';
    frame.contentWindow?.postMessage({ type, action, source: 'authored_playback' }, '*');
  }
  function progress() {
    const duration = voice.duration || 0;
    seek.value = duration ? Math.round(voice.currentTime / duration * 1000) : 0;
    status.textContent = (index + 1) + '/' + tracks.length + '　' + clock(voice.currentTime) + (duration ? ' / ' + clock(duration) : '');
  }
  function loadTrack(i) {
    index = i;
    voice.src = origin(tracks[index].file);
    voice.playbackRate = speed;
    caption.textContent = tracks[index].text;
    reading.mark(index);
    progress();
  }
  async function toggle() {
    if (!voice.paused) return voice.pause();
    try {
      await voice.play();
    } catch (error) {
      if (error.name !== 'AbortError') notify('讲解音频暂时无法播放，仍可查看文字讲解。', true);
    }
  }
  async function jump(i) {
    excerpt = false;
    const playing = !voice.paused;
    loadTrack(i);
    if (playing) await toggle();
  }
  voice.onplay = () => { play.replaceChildren(glyph('pause'), '暂停'); post(tracks[index].effect); };
  voice.onpause = () => { play.replaceChildren(glyph('play'), '播放讲解'); post(); };
  voice.ontimeupdate = progress;
  voice.onloadedmetadata = progress;
  voice.onended = () => {
    if (excerpt) { excerpt = false; return; }
    if (index + 1 < tracks.length) { loadTrack(index + 1); void toggle(); }
    else loadTrack(0);
  };
  seek.oninput = () => { if (voice.duration) voice.currentTime = voice.duration * Number(seek.value) / 1000; };
  const prev = button(glyph('previous'), () => jump((index + tracks.length - 1) % tracks.length), 'quiet', { 'aria-label': '上一段讲解' });
  const next = button(glyph('next'), () => jump((index + 1) % tracks.length), 'quiet', { 'aria-label': '下一段讲解' });
  caption.hidden = true;
  play.replaceChildren(glyph('play'), '播放讲解');
  async function listen(i, readingText = false) {
    voice.pause();
    loadTrack(i);
    excerpt = true;
    if (!readingText) {
      reading.panel.hidden = true;
      reading.control.setAttribute('aria-expanded', 'false');
      caption.hidden = false;
      frame.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    await toggle();
  }
  if (!actions.detached) currentSpeaker = { tracks, listen };
  if (tracks.length) loadTrack(actions.track ? actions.track - 1 : 0);
  if (actions.track) caption.hidden = false;
  const controls = tracks.length ? [box('narrator', voice, prev, play, next, seek, status, rate, reading.control), reading.panel] : null;
  return { controls, caption, stop: () => { voice.onended = null; voice.pause(); } };
}

async function loadCanvas(frame, scene, alive) {
  const res = await fetch(origin(scene.file), { credentials: 'same-origin' });
  if (!res.ok) throw new Error('课件加载失败。');
  const slide = await res.json();
  if (!alive()) return;
  const elementRefs = Object.fromEntries(slide.elements.map(item => [item.id, scene.point + '/' + item.id]));
  frame.contentWindow.postMessage({
    type: 'cq:openmaic-slide-load', slide, context: { unitId: scene.point, scope: 'presentation' }, elementRefs
  }, '*');
}

function selectedParameter(scene, data, callbacks) {
  const index = scene.ranges?.findIndex(row => row.id === data.control) ?? -1;
  if (index >= 0) callbacks.action('parameter', { index, value: data.value, scenario: data.scenario });
}

function selectText(data, callbacks) {
  const ref = data.contextRef;
  if (data.type === 'cq:context-picked') callbacks.completePick();
  callbacks.select?.(ref?.excerpt || ref?.label || data.text);
}

function connect(frame, scene, callbacks) {
  const expected = { slide: 'cq:openmaic-rendered', worked: 'cq:authored-lecture-ready' }[scene.kind] ?? 'promaic:activity-ready';
  let ended = false;
  const alive = () => !ended && frame.isConnected;
  const timeout = setTimeout(() => { if (alive()) callbacks.failed(); }, 13_000);
  function receive({ source, origin: sender, data }) {
    if (!alive() || source !== frame.contentWindow || sender !== 'null' || !data) return;
    if (data.type === expected) {
      clearTimeout(timeout);
      if (callbacks.position) frame.contentWindow.postMessage({ type: 'promaic:resume', ...callbacks.position }, '*');
      callbacks.ready();
      return;
    }
    forwardActivity(data);
  }
  function forwardActivity(data) {
    if (data.type === 'promaic:reading') return callbacks.reading?.(data);
    if (data.type === 'promaic:adjusting') return callbacks.adjusting?.();
    forward(data);
  }
  function switchScenario(data) {
    if (scene.kind === 'simulation' && Number.isInteger(data.scenario)) callbacks.action('scenario', { scenario: data.scenario });
  }
  function forward(data) {
    switch (data.type) {
      case 'cq:openmaic-ready': void loadCanvas(frame, scene, alive).catch(callbacks.failed); break;
      case 'cq:openmaic-render-error':
      case 'cq:authored-lecture-error': callbacks.failed(); break;
      case 'cq:authored-lecture-step': callbacks.action('reveal', { step: data.step }); break;
      case 'promaic:scenario': switchScenario(data); break;
      case 'promaic:parameter': selectedParameter(scene, data, callbacks); break;
      case 'cq:context-picked':
      case 'cq:text-selection': selectText(data, callbacks); break;
    }
  }
  window.addEventListener('message', receive);
  const layout = new ResizeObserver(entries => {
    const { width, height } = entries[0].contentRect;
    if (!alive() || width < 1 || height < 1) return;
    layout.disconnect();
    frame.src = origin(scene.kind === 'slide' ? 'frame.html' : scene.file);
  });
  layout.observe(frame);
  return () => {
    layout.disconnect();
    clearTimeout(timeout);
    window.removeEventListener('message', receive);
    ended = true;
  };
}

function frameSurface(scene, actions) {
  const frame = h('iframe', {
    class: 'maic-frame', title: 'OpenMAIC · ' + scene.title, sandbox: 'allow-scripts',
    allow: 'autoplay', referrerpolicy: 'no-referrer', 'data-kind': scene.kind
  });
  const state = box('frame-state', p('正在加载 OpenMAIC 课件…'));
  const holder = h('div', { class: 'maic-frame-holder', role: 'region', tabindex: 0,
    'aria-label': '课件画面 · ' + scene.title }, frame, state);
  const voice = narration(frame, scene, actions);
  const ready = () => {
    state.hidden = true;
    holder.dataset.ready = 'yes';
  };
  let close;
  const listeners = { action() {}, select() {}, completePick() {}, ...actions, ready, failed };
  function failed() {
    state.hidden = false;
    state.replaceChildren(p('这页课件没有加载完成。请检查网络后重试。'), button('重新加载课件', () => {
      close();
      state.replaceChildren(p('正在重新加载…'));
      close = connect(frame, scene, listeners);
    }, 'secondary'));
  }
  close = connect(frame, scene, listeners);
  const release = () => { close(); voice.stop(); };
  if (actions.detached) actions.detached(release);
  else stopPrevious = release;
  return { holder, voice, frame };
}

function enlarge(surface) {
  if (document.fullscreenElement) return document.exitFullscreen();
  if (surface.requestFullscreen) return surface.requestFullscreen();
  surface.classList.toggle('window-full');
}

function picker(frame) {
  const pick = h('button', { type: 'button', class: 'quiet pick-element', 'aria-pressed': 'false' }, '点选提问');
  function choose(active) {
    const type = active ? 'cq:context-pick-begin' : 'cq:context-pick-cancel';
    frame.contentWindow?.postMessage({ type }, '*');
    pick.setAttribute('aria-pressed', String(active));
    pick.textContent = active ? '取消点选' : '点选提问';
    if (active) notify('点击课件上的文字、公式或图形，即可带入问题。');
  }
  pick.onclick = () => choose(pick.getAttribute('aria-pressed') !== 'true');
  return { pick, complete: () => choose(false) };
}

export function player(pages, index, actions = {}) {
  if (!actions.detached) releasePlayer();
  const active = pages[index];
  const { holder, voice, frame } = frameSurface(active, { ...actions, completePick: () => choice.complete() });
  const choice = picker(frame);
  const sameKind = kind => pages.filter(row => row.kind === kind).length > 1;
  const tabs = box('maic-tabs', pages.map((item, i) => {
    const name = (sameKind(item.kind) ? item.point.slice(-1) + ' · ' : '') + labels[item.kind];
    return button(name, () => actions.change(i), i === index ? 'current' : 'quiet',
      { 'aria-pressed': String(i === index), title: item.title });
  }));
  const full = button(glyph('expand'), () => enlarge(surface), 'quiet', { 'aria-label': '全屏课件' });
  const zoomLabel = h('span', {}, '放大');
  const zoom = button([glyph('search', 17), zoomLabel], () => {
    const enlarged = holder.classList.toggle('enlarged');
    zoomLabel.textContent = enlarged ? '还原' : '放大';
    zoom.setAttribute('aria-pressed', String(enlarged));
  }, 'quiet zoom-page', { 'aria-label': '放大课件文字', 'aria-pressed': 'false' });
  const canPick = active.kind === 'slide' && actions.select;
  const info = box('maic-toolbar', tabs, box('row maic-actions', canPick && choice.pick, zoom, full));
  const footer = box('maic-footer', h('span', {}, 'OpenMAIC', h('small', {}, (index + 1) + ' / ' + pages.length)),
    box('row', index > 0 && button('上一页', () => actions.change(index - 1), 'plain'),
      index + 1 < pages.length && button('下一页', () => actions.change(index + 1), 'secondary'), actions.continue));
  const surface = h('section', { class: 'maic', 'aria-label': '互动课件' }, info, holder,
    voice.caption, voice.controls, footer);
  return surface;
}
export function trialFrame(scene, pair, dispose) {
  const parameters = Object.fromEntries(scene.ranges.map((field, i) => [field.id, pair[i]]));
  const { holder, frame } = frameSurface(scene, { detached: dispose, position: { parameters } });
  frame.title = '实验副本 · ' + scene.title;
  holder.inert = true;
  return holder;
}
export function replayPage(page, position) {
  releasePlayer();
  const { holder } = frameSurface(page, { position });
  holder.inert = true;
  return holder;
}
export function standaloneLab(page, plan) {
  const frame = h('iframe', { class: 'maic-frame guide-frame', title: '知点操作的课件副本',
    sandbox: 'allow-scripts', referrerpolicy: 'no-referrer', tabindex: -1 });
  const loading = box('frame-state', p('正在打开课件副本…'));
  const holder = box('maic-frame-holder', frame, loading);
  holder.inert = true;
  let current = 0;
  function show(index) {
    current = index;
    const parameters = { [plan.control]: plan.pair[Math.min(1, index)] };
    frame.contentWindow?.postMessage({ type: 'promaic:resume', scenario: plan.scenario, parameters }, '*');
  }
  const dispose = connect(frame, page, {
    ready() {
      loading.hidden = true;
      holder.dataset.ready = 'yes';
      show(current);
    },
    action() {},
    failed() { loading.replaceChildren(p('课件副本加载失败。可以先查看两次操作的记录。')); }
  });
  return { holder, show, dispose };
}
