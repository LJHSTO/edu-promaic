import { glyph } from './symbols.js';
import { graph } from './graph.js';
import { preferences } from './preferences.js';
import { api, box, button, by, date, form, h, input, label, number, p, showDialog, stages, submit, tag, title } from './ui.js';

function join(app) {
  showDialog('加入班级', form(async data => {
    const result = await api('/rooms/join', data);
    by('modal').close();
    await app.home({ room: result.room });
  }, label('班级邀请码', input('code', { placeholder: '输入老师发来的邀请码', maxlength: 64, autocomplete: 'off' }),
    '加入后，任课老师可以看到你在这个班的作答和提示记录。自主学习记录仍然归你自己。'), submit('加入班级')));
}

export function statusText(run) {
  if (!run) return '未开始';
  if (!run.result) return stages[run.phase];
  return run.result.firstPass ? '独立题通过' : '待巩固';
}

function go(app, item, review) {
  const { lesson, room, run } = item;
  if (run && !review) return app.open(run.id);
  return app.start(lesson, room, review ? run.id : undefined);
}

function actionText(item, review) {
  if (!item.run) return '开始学习';
  if (!item.run.result) return '继续学习';
  return review ? '换题复习' : '查看回顾';
}

function lessonTitle(app, id) {
  return app.state.catalog.find(item => item.id === id).title;
}

function routeList(unit) {
  const steps = [['理解概念', unit.id === 'values' ? '区分单点取值与附近趋势' : '读课件，听分段讲解'],
    ['动手探索', unit.id === 'values' ? '移动一个点，对比两侧读数' : '改变条件，比较两次观察'],
    ['独立检查', '换一组条件，独立作答']];
  return box('card route-list', title('本节学习路线'), steps.map(([heading, text], index) =>
    box('route-item', h('span', {}, index + 1), box('grow', title(heading, 3), p(text, 'muted')))));
}

function target(unit, item) {
  showDialog(unit.title, tag('第 ' + unit.unit + ' 单元 · ' + unit.module), title('课程目标', 3), p(unit.aim),
    p(item.reason, 'muted'), routeList(unit));
}

function recommendedLabel(item, room) {
  if (item.run?.result) return '建议复习';
  if (item.run) return '继续学习';
  return room ? '班级任务' : '推荐学习';
}

function nextPanel(app) {
  const { plan, rooms, catalog } = app.state;
  const item = plan.recommendation;
  if (!item) return box('card', title('已完成全部课节'), p('可以回看独立题，或从课程列表选一节换题复习。'));
  const unit = catalog.find(row => row.id === item.lesson);
  const room = rooms.find(row => row.id === item.room);
  const review = Boolean(item.run?.result);
  const status = recommendedLabel(item, room);
  const text = item.run || room ? item.reason : '听讲解，动手改变条件，再独立判断。';
  return box('feature-grid', box('card featured',
    box('feature-copy', box('row', tag(status), h('small', {}, '第 ' + unit.unit + ' 单元 · ' + (room?.name ?? '自主学习'))),
      title(unit.title), p(unit.aim), p(text, 'muted'),
      box('row', button([item.run ? actionText(item, review) : '进入学习', glyph('arrow', 17)], () => go(app, item, review)),
        button('查看课程目标', () => target(unit, item), 'secondary'))),
    graph(unit.instrument, { static: true })), routeList(unit));
}

const units = [
  ['y = f(x)', '对照公式、数表和图像'],
  ['lim', '观察一个点附近的趋势'],
  ['dy / dx', '从割线走向瞬时变化率'],
  ['∫ f(x) dx', '把一小段一小段的变化加起来']
];

function modules(app) {
  const groups = units.map(([formula, intro], index) => {
    const chapters = app.state.catalog.filter(row => row.unit === index + 1);
    const open = () => {
      const list = chapters.map(unit => {
        const item = app.state.plan.items.find(row => row.lesson === unit.id && !row.room);
        return lessonCard(app, item, true);
      });
      showDialog(chapters[0].module, p('自主学习 · ' + chapters.length + ' 节', 'muted'), box('lessons', list));
    };
    const mark = index === 1 ? [formula, h('sub', {}, 'x → a')] : formula;
    return button([
      box('row apart', h('span', { class: 'formula' }, mark), h('small', {}, number(index + 1))),
      h('strong', {}, chapters[0].module), h('span', { class: 'module-note' }, intro),
      box('row', '打开课程', glyph('external', 16))
    ], open, 'module card');
  });
  return h('section', { class: 'units' }, box('section-heading', title('探索微积分'), h('small', {}, '4 个单元 · ' + app.state.catalog.length + ' 节课')),
    box('module-list', groups));
}

function recentComments(app) {
  const recent = app.state.plan.runs.filter(item => item.teacher).sort((a, b) => b.teacher.updated - a.teacher.updated);
  if (!recent.length) return null;
  return box('card comments', title('老师的留言'), recent.slice(0, 3).map(item =>
    box('comment', box('row apart', button(lessonTitle(app, item.lesson) + '  →', () => app.open(item.id), 'plain'),
      h('small', {}, date(item.teacher.updated))), p(item.teacher.text))));
}

function subtitle(item, unit) {
  if (!item.active) return '任务已截止';
  const label = item.due ? date(item.due) + ' 截止' : unit.module;
  return label + (item.run?.round ? ' · 第 ' + item.run.round + ' 轮复习' : '');
}

function lessonStatus(run) {
  return tag(statusText(run), run?.result?.firstPass ? 'green' : '');
}

function lessonCard(app, item, modal = false) {
  const launch = review => {
    if (modal) by('modal').close();
    return go(app, item, review);
  };
  const unit = app.state.catalog.find(row => row.id === item.lesson);
  const { run, active } = item;
  const ready = active && run?.result;
  const desc = subtitle(item, unit);
  return h('article', { class: 'lesson-row' },
    box('index', number(unit.index + 1)),
    box('grow', box('row', title(unit.title, 3), lessonStatus(run)),
      p(unit.aim, 'muted'), h('small', {}, desc)),
    box('lesson-actions',
      ready && button('换题复习', () => launch(true), 'plain'),
      (active || run?.result) && button(actionText(item, false), () => launch(false), 'secondary')));
}

function classList(app) {
  const { rooms, plan } = app.state;
  const list = box('lessons');
  const choices = box('switcher');
  const options = rooms.map(({ id, name }) => [id, name]);
  options.push([null, '自主学习']);
  function pick(room) {
    app.selected.room = room;
    choices.replaceChildren(...options.map(([id, name]) =>
      button(name, () => pick(id), room === id ? 'active' : 'quiet', { 'aria-pressed': String(room === id) })));
    const lessons = plan.items.filter(item => item.room === room);
    list.replaceChildren(...lessons.map(item => lessonCard(app, item)));
    if (!lessons.length) list.append(p('老师还没有布置任务。可以先切到自主学习。', 'empty'));
  }
  const selected = app.selected.room;
  pick(options.some(([id]) => id === selected) ? selected : options[0][0]);
  return h('section', { class: 'card catalog' }, title('课节列表'), choices, list);
}

function removeData(app) {
  const records = app.state.plan.items.filter(row => !row.room && row.run);
  const options = records.map(({ lesson, run }) =>
    h('option', { value: lesson }, lessonTitle(app, lesson) + ' · ' + (run.round + 1) + ' 轮'));
  const forget = async ({ lesson }) => {
    const { run } = records.find(row => row.lesson === lesson);
    await api('/study/personal/delete', { lesson, latest: run.id });
    by('modal').close();
    await app.home({ room: null, page: 'history' });
  };
  showDialog('删除自主学习记录', p('将永久删除所选课程的自主学习进度、复习记录、私人笔记和对话。班级记录不受影响。'),
    form(forget, h('select', { name: 'lesson', 'aria-label': '选择要删除记录的课程' }, options),
      box('row', button('取消', () => by('modal').close(), 'secondary', { autofocus: true }),
        submit('确认永久删除', 'plain danger'))));
}

function historyList(app) {
  const { plan, rooms } = app.state;
  const rows = plan.runs.map(run => {
    const scope = rooms.find(room => room.id === run.room)?.name ?? '自主学习';
    return button([box('grow', h('strong', {}, lessonTitle(app, run.lesson)), h('small', {}, scope + ' · ' + date(run.updated))),
      tag(statusText(run)), h('span', {}, '→')], () => app.open(run.id), 'history-row');
  });
  return box('page records', title('学习记录', 1), box('card history', rows.length ? rows : p('完成一次预测后，就能在这里继续。', 'muted'),
    plan.runs.some(row => !row.room) && button('删除自主学习记录', () => removeData(app), 'plain danger')));
}

async function notebook(app) {
  const { notes } = await api('/study/notes', {});
  const cards = notes.map(note => box('card journal',
    box('section-heading', title(lessonTitle(app, note.lesson)), h('small', {}, date(note.updated))),
    p(note.text), button(['回到课程', glyph('arrow')], () => app.open(note.id), 'plain')));
  return box('page records', title('我的笔记', 1), p('仅你可见。独立检查期间会暂时收起这一轮笔记。', 'muted'),
    cards.length ? cards : box('card', p('还没有笔记。学习时可以在“笔记”页签记下你的想法。'),
      button('打开我的课程', () => app.home(), 'plain')));
}

export function studentView(app) {
  if (app.selected.page === 'prefs') return preferences(app);
  if (app.selected.page === 'notes') return notebook(app);
  if (app.selected.page === 'history') return historyList(app);
  const { plan, user } = app.state;
  const heading = plan.completed ? '今天，从上次的进度继续。' : '今天，理解一个新概念。';
  const info = plan.completed ? '已完成 ' + plan.completed + ' 节' + (user.memory ? ' · 待复习 ' + plan.review + ' 节' : '') :
    '在 OpenMAIC 课件里动手探索，和知点一起核对思路。';
  return box('page dashboard',
    box('section-heading', box('grow', title(heading, 1), p(info, 'muted')),
      button([glyph('plus', 16), '加入班级'], () => join(app), 'secondary')),
    nextPanel(app), recentComments(app), modules(app), classList(app));
}
