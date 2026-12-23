import { api, box, button, check, date, form, h, label, notify, p, selection, submit, tag, title } from './ui.js';
import { comparison } from './coach.js';
import { graph } from './graph.js';
import { player, releasePlayer } from './player.js';
import { glyph } from './symbols.js';

const submitted = data => ({
  compare: Boolean(data.compare), firstPage: Number(data.firstPage), question: data.question
});

function testComparison(course, unit) {
  const { contrast, solution } = course;
  const output = p('选择一个答案，预览学生会收到的反馈。', 'muted');
  const choose = i => {
    output.textContent = i === solution ? '条件对比已完成。接下来，自己做一次预测。' : '再对照两行，找出变化和不变的量。';
  };
  return box('card side-stack', title('条件对比'), graph(unit.instrument, { value: unit.instrument === 'value' ? 5 : undefined }),
    comparison(contrast.table), p(contrast.prompt), box('probe-options', contrast.choices.map((text, i) =>
      button(text, () => choose(i), 'secondary'))), output);
}

function preview(course, unit) {
  const frame = box('side-stack');
  const issue = box('teacher-brief');
  let tab = 'lecture';
  const tabs = box('pane-tabs');
  const show = (mode, index) => {
    tab = mode;
    releasePlayer();
    const play = () => player(course.pages, index, { change: i => show('lecture', i) });
    frame.replaceChildren(mode === 'compare' ? testComparison(course, unit) : play());
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.tab === mode));
  };
  tabs.append(button('OpenMAIC 课件', () => show('lecture', current.firstPage), 'quiet', { 'data-tab': 'lecture' }),
    button('条件对比', () => show('compare'), 'quiet', { 'data-tab': 'compare' }));
  let current;
  function update(next) {
    issue.hidden = !next.question;
    issue.replaceChildren(h('strong', {}, '老师的问题'), p(next.question));
    if (!current || next.firstPage !== current.firstPage) show('lecture', next.firstPage);
    else if (next.compare !== current.compare) show(next.compare ? 'compare' : 'lecture', next.firstPage);
    current = next;
    tabs.lastChild.hidden = !next.compare;
    if (!next.compare && tab === 'compare') show('lecture', next.firstPage);
  }
  const element = box('side-stack preview-stage', box('row apart', title('学生视角预览'), tabs), issue, frame);
  return { update, element };
}

function courseSelect(app, unit) {
  const { catalog } = app.state;
  const options = Object.fromEntries(catalog.map(item => [item.id, item.title]));
  return selection('resource', options, unit.id, { 'aria-label': '编辑课程', onchange: e => app.switch({ ...app.selected, lesson: e.target.value }) });
}

function author(app, unit, course, view) {
  const { room, lesson } = app.selected;
  const { published, draft, pages } = course;
  const data = draft ?? published;
  const options = Object.fromEntries(pages.map((item, i) => [String(i), (i + 1) + '. ' + item.title]));
  const first = selection('firstPage', options, String(data.firstPage));
  const question = h('textarea', { name: 'question', rows: 3, maxlength: 140, placeholder: unit.aim }, data.question);
  const include = check('图形探索后增加一次条件对比', 'compare', data.compare);
  const badge = p(draft ? '草稿已保存 · ' + date(draft.updated) : '当前已发布 v1.' + published.revision, 'muted');
  const read = () => submitted(Object.fromEntries(new FormData(editor)));
  const save = async action => {
    const payload = { room, lesson, revision: published.revision, version: course.version, action, ...read() };
    const result = await api('/teacher/design', payload);
    course.version = result.version;
    if (action === 'save') {
      badge.textContent = '草稿已保存 · ' + date(result.draft.updated);
      return notify('已保存到你的课程草稿。');
    }
    await app.home(app.selected);
    notify('已发布 v1.' + result.published.revision + '，新开始的学习会使用这一版。');
  };
  const editor = form(() => save('publish'), label('选择课节', courseSelect(app, unit)), badge, label('先打开哪一页', first),
    label('课前思考题（选填）', question), include, p('学生完成对比后，再提交自己的预测。', 'muted'),
    box('row', button('保存草稿', () => save('save'), 'secondary'), submit(['发布 v1.' + (published.revision + 1), glyph('arrow', 16)])),
    p('发布时保留已开始的课节、原有作答和截止时间。', 'muted'));
  editor.oninput = () => {
    view.update(read());
    badge.textContent = '草稿有改动，切换课节前请保存。';
  };
  view.update(data);
  return editor;
}

export async function editorView(app, unit, room) {
  const course = await api('/teacher/editor', { room: room.id, lesson: unit.id });
  const view = preview(course, unit);
  const editing = author(app, unit, course, view);
  const task = room.assignments.find(row => row.lesson === unit.id);
  const inactive = task && (task.closed || (task.due && task.due <= app.state.now));
  return box('editor-layout',
    box('card side-stack', box('row apart', title('课程活动'), tag('v1.' + course.published.revision, 'green')),
      inactive && p('这节课已截止。发布新版后，仍需在学习概览里重新开放任务。', 'notice'), editing),
    view.element);
}
