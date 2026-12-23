import { api, box, button, h, input, notify, p, returnFocus, selection, tag, title } from './ui.js';
import { glyph } from './symbols.js';
import { player } from './player.js';

const labels = { slide: '概念讲解', worked: '例题推理', simulation: '拖动实验', mindMap: '关系图' };
const icons = { slide: 'book', worked: 'note', simulation: 'settings', mindMap: 'grid' };
const reasons = {
  invited: '也可以先看课件',
  paused: '刚才的两步检查都没对上，换回课件看看',
  independent: '独立题之后，建议再看这一处',
  return: '根据回访结果，再核对一个条件'
};

export function protectedTask(run) {
  return run?.summary.phase === 'verification' || ['answer', 'why'].includes(run?.followUp?.stage);
}

function scope(app) {
  return app.active ? { run: app.active.summary.id } : {};
}

function rowsOf(chapters) {
  const grouped = new Map();
  for (const course of chapters) {
    course.pages.forEach((page, scene) => {
      let entry = grouped.get(page.file);
      if (!entry) {
        entry = { ...page, targets: [] };
        grouped.set(page.file, entry);
      }
      entry.targets.push({ course, scene });
    });
  }
  return [...grouped.values()];
}

function resourcePin(state, course, scene) {
  const page = course.pages[scene];
  const pinned = () => state.pins.has(page.file);
  const toggle = async () => {
    const saved = await api('/library/pin', { ...state.scope, lesson: course.id, scene, pinned: !pinned() });
    if (saved.pinned) state.pins.add(page.file);
    else state.pins.delete(page.file);
    update();
    notify(saved.pinned ? '已收藏到课程资料' : '已取消收藏');
  };
  const control = button('', toggle, 'quiet pin');
  function update() {
    control.setAttribute('aria-pressed', String(pinned()));
    control.replaceChildren(glyph('bookmark', 17), pinned() ? '已收藏' : '收藏');
  }
  update();
  return control;
}

function showPage(state, course, scene, cue = {}) {
  state.release();
  const change = index => showPage(state, course, index);
  const returnLabel = state.scope.run ? '回到学习' : '关闭资料';
  const goBack = button(returnLabel, () => state.dialog.close(), 'secondary');
  const pane = player(course.pages, scene, {
    track: cue.track, detached: release => { state.release = release; }, change, continue: goBack
  });
  state.content.replaceChildren(
    box('row apart', box('row', button([glyph('back', 16), '资料目录'], () => showList(state), 'plain'),
      title(course.title, 3)), resourcePin(state, course, scene)),
    ...(cue.prompt ? [box('material-hint', glyph('sparkle'), p(cue.prompt))] : []), pane);
  state.dialog.scrollTop = 0;
  state.content.querySelector('.maic-tabs .current')?.focus({ preventScroll: true });
}

function materialRow(state, row, target) {
  const { course, scene } = target;
  const duration = row.tracks?.length ? '　' + row.tracks.length + ' 段原声' : '';
  const pinned = state.pins.has(row.file);
  return button([box('material-icon ' + row.kind, glyph(icons[row.kind], 20)),
    box('grow', h('strong', {}, row.title), h('small', {}, course.title + '　/　' + labels[row.kind] + duration)),
    pinned && tag('已收藏'), glyph('arrow', 16)], () => showPage(state, course, scene), 'material-row quiet');
}

function resultsFor(state, query) {
  const text = query.q.toLowerCase().trim();
  return state.rows.flatMap(row => {
    if (query.type === 'pins' && !state.pins.has(row.file)) return [];
    if (!['all', 'pins', row.kind].includes(query.type)) return [];
    const target = row.targets.find(({ course }) => {
      if (query.course !== 'all' && course.id !== query.course) return false;
      return [row.title, labels[row.kind], course.title, ...row.tracks?.map(t => t.text) ?? []]
        .some(value => value.toLowerCase().includes(text));
    });
    return target ? [materialRow(state, row, target)] : [];
  });
}

function showList(state) {
  state.release();
  const query = state.query;
  const options = { all: '全部课节', ...Object.fromEntries(state.chapters.map(c => [c.id, c.title])) };
  const search = input('find', { required: false, type: 'search', placeholder: '搜索课件标题、概念或讲解原文',
    'aria-label': '搜索课件', value: query.q });
  const course = selection('material-course', options, query.course, { 'aria-label': '课节范围' });
  const type = selection('material-type', { all: '全部类型', pins: '我的收藏', ...labels }, query.type, { 'aria-label': '课件类型' });
  const list = box('library-index');
  const info = h('small', { role: 'status' });
  function update() {
    Object.assign(query, { course: course.value, type: type.value, q: search.value });
    const rows = resultsFor(state, query);
    info.textContent = rows.length + ' 份课件　·　只浏览资料，不改变练习进度';
    const empty = query.type === 'pins' ? '没有符合条件的收藏，打开课件后可点“收藏”。' : '没有匹配的课件。试试其他关键词或切到全部课节。';
    list.replaceChildren(...(rows.length ? rows : [p(empty, 'empty')]));
    list.scrollTop = 0;
  }
  search.oninput = course.onchange = type.onchange = update;
  state.content.replaceChildren(box('library-filters', search, course, type), info, list);
  update();
  search.focus();
}

export async function openLibrary(app, cue) {
  if (protectedTask(app.active)) return notify('独立作答结束后可以回看课件。');
  const target = scope(app);
  const { chapters, pins } = await api('/library', target);
  for (const audio of document.querySelectorAll('audio')) audio.pause();
  const dialog = h('dialog', { class: 'library-dialog', 'aria-labelledby': 'library-title' });
  const content = box('library-body');
  const state = { scope: target, chapters, pins: new Set(pins), rows: rowsOf(chapters), dialog, content,
    query: { q: '', type: 'all', course: cue?.lesson || 'all' }, release() {} };
  dialog.append(box('section-heading', h('h2', { id: 'library-title' }, '课程资料'),
    button([glyph('close', 17), '关闭'], () => dialog.close(), 'quiet')), content);
  dialog.addEventListener('close', () => {
    state.release();
    if (dialog.querySelector('#status')) document.body.append(dialog.querySelector('#status'));
    dialog.remove();
  }, { once: true });
  document.body.append(dialog);
  returnFocus(dialog);
  dialog.showModal();
  const course = chapters.find(item => item.id === cue?.lesson);
  if (course && Number.isInteger(cue.scene)) return showPage(state, course, cue.scene, cue);
  showList(state);
}

export function suggestedPage(app, run) {
  const item = run.recommendation;
  if (!item) return null;
  const play = () => openLibrary(app, item);
  const text = labels[item.kind] + (item.track ? ' · 第 ' + item.track + ' 段' : '');
  if (item.reason === 'invited') return button([glyph('book', 16), '先看' + text], play, 'plain suggested');
  return box('suggestion', h('strong', {}, reasons[item.reason]), p(item.prompt),
    button([glyph('book', 16), '打开' + text], play, 'secondary suggested'));
}
