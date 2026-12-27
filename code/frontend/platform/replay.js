import { box, button, by, h, number, p, tag, title } from './ui.js';
import { actionName, landmarks, reason, resultText } from './trace.js';
import { releasePlayer, replayPage } from './player.js';
import { graph } from './graph.js';
import { comparison } from './coach.js';
import { glyph } from './symbols.js';

const outcomes = {
  dismiss: '收起', snooze: '暂停提醒', wait: '先等待', reflect: '邀请对照', invite: '先询问', deliver: '给出引导', pause: '暂时停下',
  withdraw: '退出引导', switch: '换个方法', measure: '计算数表'
};
const showFor = { value: 'value', graph: 'point', hole: 'hole' };

function sceneAt(data, index) {
  const page = data.pages[data.log[index].scene];
  if (!page) return null;
  const parameters = {};
  let steps = 0, scenario = 0;
  for (const item of data.log.slice(0, index + 1)) {
    if (item.scene !== data.log[index].scene) continue;
    if (item.action === 'reveal') steps = item.step;
    if (item.pair) page.ranges.forEach((field, i) => { parameters[field.id] = item.pair[i]; });
    if (item.action !== 'parameter') continue;
    if (scenario !== item.scenario) for (const key of Object.keys(parameters)) delete parameters[key];
    scenario = item.scenario;
    parameters[item.control] = item.value;
  }
  return replayPage(page, { parameters, scenario, steps });
}

function figure(data, index) {
  const event = data.log[index];
  if (event.scene != null) return sceneAt(data, index);
  if (event.action === 'move') return graph(data.instrument, { static: true, value: event.value });
  if (event.support?.table) return comparison(event.support.table);
  const plot = showFor[event.support?.visual];
  if (plot) return graph(plot, { static: true });
  return lessonFigure(data.lesson, event);
}

function lessonFigure(lesson, event) {
  if (lesson === 'values' && event.task < 4) {
    if (event.task === 3) return graph('check', { static: true });
    return graph('value', { static: true, value: event.task === 2 ? 5 : 4 });
  }
  return null;
}

function decision(event, data) {
  const receipt = event.receipt;
  if (!receipt || !outcomes[receipt.status]) return null;
  const text = reason(receipt, data.patterns);
  const label = event.phase === 'verification' ? '独立检查' : outcomes[receipt.status];
  return box('record-decision', h('strong', {}, '知点 · ' + label), text && p(text),
    event.support && p(event.support.prompt), event.next && p('下一步 · ' + event.next));
}

function stamp(log, i) {
  const seconds = Math.max(0, Math.floor((log[i].at - log[0].at) / 1000));
  return number(Math.floor(seconds / 60)) + ':' + number(seconds % 60);
}

function renderStage(data, index) {
  const event = data.log[index];
  const text = resultText(event);
  const heading = event.activity ?? event.pageTitle ?? event.text;
  const mark = event.phase === 'verification' ? '首次作答' : '第 ' + (index + 1) + ' 步';
  return [box('row apart', title(actionName(event), 3), tag(mark)),
    heading && p(heading, 'record-prompt'), figure(data, index), text && p(text, 'highlight'), decision(event, data)].filter(Boolean);
}

function jumps(log, go) {
  const marks = landmarks(log);
  if (!marks.length) return null;
  return box('row record-jumps', h('small', {}, '定位到'),
    marks.map(({ name, index }) => button(name, () => go(index), 'jump')));
}

function keyEvent(data) {
  const target = data.log.findIndex(row => ['switch', 'invite'].includes(row.receipt?.status));
  return Math.max(0, target);
}

export function playback(data) {
  const { log } = data;
  if (!log.length) return p('学生已进入课程，还没有提交操作。', 'muted');
  let cursor = keyEvent(data);
  const stage = box('record-stage');
  const shortcuts = jumps(log, select);
  const events = box('record-events');
  const count = h('small');
  let interval;
  function pause() {
    clearInterval(interval);
    interval = null;
    play.replaceChildren(glyph('play', 16), '连续回放');
  }
  function select(index, auto = false) {
    if (!auto) pause();
    releasePlayer();
    events.children[cursor].removeAttribute('aria-current');
    cursor = index;
    const active = events.children[cursor];
    active.setAttribute('aria-current', 'step');
    count.textContent = (index + 1) + ' / ' + log.length;
    const marker = landmarks(log).find(item => item.index === cursor);
    for (const anchor of shortcuts?.querySelectorAll('button') ?? []) {
      if (anchor.textContent === marker?.name) anchor.setAttribute('aria-current', 'step');
      else anchor.removeAttribute('aria-current');
    }
    prev.disabled = !cursor;
    next.disabled = cursor === log.length - 1;
    stage.replaceChildren(...renderStage(data, cursor));
    requestAnimationFrame(() => { events.scrollTop = active.offsetTop - events.clientHeight / 3; });
  }
  function toggle() {
    if (interval) return pause();
    if (cursor === log.length - 1) select(0);
    play.replaceChildren(glyph('pause', 16), '暂停回放');
    interval = setInterval(() => {
      if (!stage.isConnected || cursor === log.length - 1) return pause();
      select(cursor + 1, true);
    }, 3200);
  }
  const prev = h('button', { type: 'button', class: 'secondary', onclick: () => select(Math.max(0, cursor - 1)) }, '上一步');
  const next = h('button', { type: 'button', class: 'secondary', onclick: () => select(Math.min(log.length - 1, cursor + 1)) }, '下一步');
  const play = h('button', { class: 'primary', type: 'button', onclick: toggle });
  events.append(...log.map((item, i) => button([h('small', {}, stamp(log, i)), box('grow',
    h('strong', {}, actionName(item)), h('small', {}, item.selected ?? item.activity ?? outcomes[item.receipt?.status] ?? '查看记录'))
  ], () => select(i), 'record-item')));
  by('modal').addEventListener('close', () => {
    pause();
    if (stage.isConnected) releasePlayer();
  }, { once: true, capture: true });
  select(cursor);
  return box('playback', box('section-heading', title('会话时间线', 3), box('row', count, prev, play, next)),
    shortcuts, box('record-grid', events, stage));
}
