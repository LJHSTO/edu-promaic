import { clearDrafts } from './drafts.js';
import { revisionPlan, nextCheck } from './return.js';
import { glyph } from './symbols.js';
import { chapterMark, graph } from './graph.js';
import { preferences } from './preferences.js';
import { api, box, button, by, date, emptyStudy, form, h, input, label, number, requireEntry, p, showDialog, stages, submit, tag, title } from './ui.js';

function join(app) {
  const panel = form(async data => {
    const result = await api('/rooms/join', data);
    by('modal').close();
    await app.home({ room: result.room });
  }, label('班级邀请码', input('code', { placeholder: '输入老师发来的邀请码', maxlength: 64, autocomplete: 'off' }),
    '加入后，任课老师可以看到你在这个班的作答和提示记录。自主学习记录仍然归你自己。'), submit('加入班级'));
  showDialog('加入班级', requireEntry(panel, 'code', '请先填写老师发给你的班级邀请码。'));
}

export function statusText(run) {
  if (!run) return '未开始';
  if (['answer', 'why'].includes(run.check?.stage)) return '回访中';
  if (!run.result && !run.attempted) return run.questions ? '已提问 · 未作答' : '未作答';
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
  if (['answer', 'why'].includes(item.run.check?.stage)) return '继续回访';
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

function askAboutLesson(app, unit, item) {
  if (app.state.user.mode === 'off' || ['verification', 'complete'].includes(item.run?.phase)) {
    return button('查看课程目标', () => target(unit, item), 'secondary');
  }
  return button([glyph('sparkle', 16), '向知点提问'], async () => {
    await go(app, item, false);
    const field = document.querySelector('.ask textarea');
    if (!field) return;
    field.focus({ preventScroll: true });
    by('coach').scrollIntoView({ block: 'center' });
    field.closest('.ask').scrollIntoView({ block: 'center' });
  }, 'secondary', { pending: '正在打开本节课…' });
}

function shouldReview(run) {
  return Boolean(run?.result) && !['answer', 'why'].includes(run.check?.stage);
}

function returningTo(item, check) {
  return check && item?.run?.id === check.dataset.review;
}

function nextPanel(app, check) {
  const { plan, rooms, catalog } = app.state;
  const item = plan.recommendation;
  if (returningTo(item, check)) return null;
  if (!item) return box('card', title('已完成全部课节'), p('可以回看独立题，或从课程列表选一节换题复习。'));
  const unit = catalog.find(row => row.id === item.lesson);
  const room = rooms.find(row => row.id === item.room);
  const review = shouldReview(item.run);
  const status = recommendedLabel(item, room);
  const text = item.run || room ? item.reason : '先看课件做个预测。需要核对时，知点会结合你前后两次的选择来问你。';
  return box('feature-grid', box('card featured',
    box('feature-copy', box('row', tag(status), h('small', {}, '第 ' + unit.unit + ' 单元 · ' + (room?.name ?? '自主学习'))),
      title(unit.title), p(unit.aim), p(text, 'muted'),
      box('row', button([item.run ? actionText(item, review) : '进入学习', glyph('arrow', 17)], () => go(app, item, review), check ? 'secondary' : 'primary'),
        askAboutLesson(app, unit, item))),
    graph(unit.instrument, { static: true })), routeList(unit));
}

const units = [
  ['y = f(x)', '对照公式、数表和图像'],
  ['lim', '观察一个点附近的趋势'],
  ['dy / dx', '从割线走向瞬时变化率'],
  ['∫ f(x) dx', '把一小段一小段的变化加起来']
];

function modules(app) {
  const completed = new Set(app.state.plan.runs.filter(run => run.result).map(run => run.lesson));
  const groups = units.map(([formula, intro], index) => {
    const chapters = app.state.catalog.filter(row => row.unit === index + 1);
    const open = () => {
      const list = chapters.map(unit => {
        const item = app.state.plan.items.find(row => row.lesson === unit.id && !row.room);
        return lessonCard(app, item, true);
      });
      showDialog(chapters[0].module, p('自主学习 · ' + chapters.length + ' 节', 'muted'), box('lessons', list));
    };
    const finished = chapters.filter(unit => completed.has(unit.id)).length;
    const mark = index === 1 ? [formula, h('sub', {}, 'x → a')] : formula;
    return button([
      box('row apart chapter-art', h('span', { class: 'formula' }, mark), chapterMark(index)),
      h('strong', {}, chapters[0].module), h('span', { class: 'module-note' }, intro),
      box('row apart', h('small', {}, '已学 ' + finished + ' / ' + chapters.length + ' 节'), glyph('arrow', 16))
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
  const ready = active && shouldReview(run);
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
    clearDrafts(app.state.plan.runs.filter(item => !item.room && item.lesson === lesson).map(item => item.id));
    by('modal').close();
    await app.home({ room: null, page: 'history' });
  };
  showDialog('删除自主学习记录', p('将永久删除所选课程的自主学习进度、复习记录、私人笔记和对话。班级记录不受影响。'),
    form(forget, h('select', { name: 'lesson', 'aria-label': '选择要删除记录的课程' }, options),
      box('row', button('取消', () => by('modal').close(), 'secondary', { autofocus: true }),
        submit('确认永久删除', 'plain danger'))));
}

function progressFor(app) {
  const { plan, catalog } = app.state;
  const ready = plan.reviews.filter(row => row.suggest || row.ongoing).length;
  const active = plan.items.filter(row => row.active && row.run?.attempted && !row.run.result).length;
  return box('course-progress', h('span', {}, '已学 ', h('b', {}, plan.completed), ' / ' + catalog.length + ' 节'),
    h('progress', { max: catalog.length, value: plan.completed, 'aria-label': '课节完成进度' }),
    active > 0 && h('span', {}, active + ' 节进行中'),
    ready > 0 && h('span', {}, ready + ' 项待回访'));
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
    cards.length ? cards : emptyStudy(app, '还没有笔记', '学习时可以在“笔记”页签记下你的想法。'));
}

function labLink(app, lesson, name, kind) {
  const item = app.state.plan.items.find(row => row.lesson === lesson && !row.room);
  if (!item || (item.run && item.run.phase !== 'predict' && !shouldReview(item.run))) return null;
  const enter = async () => {
    if (shouldReview(item.run)) return app.start(lesson, null, item.run.id, true);
    await go(app, item, false);
    const run = app.active;
    if (run?.summary.phase === 'predict' && !run.experiment) {
      await app.send(run, { action: 'page', scene: 1 });
    }
  };
  const label = shouldReview(item.run) ? '复习 · ' + name : name;
  return button([label, glyph('arrow', 15)], enter, kind);
}

function activities(app) {
  const first = labLink(app, 'chain', '复合函数实验', 'primary');
  const second = labLink(app, 'derivative', '割线实验', 'secondary');
  if (!first && !second) return null;
  return h('section', { class: 'lab-entry', 'aria-label': '自主实验' },
    box('grow', box('row', glyph('sparkle', 17), title('和知点做实验', 2)),
      p('拖动课件，记下读数。试着找一组能把两种算法分开的数。')),
    box('row', first, second));
}

export function studentView(app) {
  if (app.selected.page === 'reviews') return revisionPlan(app);
  if (app.selected.page === 'prefs') return preferences(app);
  if (app.selected.page === 'notes') return notebook(app);
  if (app.selected.page === 'history') return historyList(app);
  const check = nextCheck(app);
  return box('page dashboard',
    box('section-heading', box('grow', title('微积分学习计划', 1), progressFor(app)),
      button([glyph('plus', 16), '加入班级'], () => join(app), 'secondary')),
    check, nextPanel(app, check), activities(app), recentComments(app), modules(app), classList(app));
}
