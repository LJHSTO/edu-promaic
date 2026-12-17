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

function nextPanel(app) {
  const { plan, rooms, user } = app.state;
  const item = plan.recommendation;
  const name = rooms.find(row => row.id === item?.room)?.name ?? '自主学习';
  const review = Boolean(item?.run?.result);
  const progress = plan.completed;
  return box('hero dashboard-hero',
    box('hero-copy', p('知点建议  /  ' + (item ? name : '本轮已完成'), 'kicker'),
      title(item ? lessonTitle(app, item.lesson) : '六节课都完成了', 1),
      p(item ? item.reason : '可以回看独立题，或从课程列表里挑一课换题复习。', 'lead'),
      item && button(actionText(item, review) + '  →', () => go(app, item, review), 'lime')),
    box('hero-aside', p('已完成课程', 'kicker'), h('strong', {}, progress, h('small', {}, ' / 6')),
      h('progress', { value: progress, max: 6, 'aria-label': '已完成课程数' }),
      p(user.memory ? '待复习 ' + plan.review + ' 项' : '跨课记忆已关闭')));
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

function lessonCard(app, item) {
  const unit = app.state.catalog.find(row => row.id === item.lesson);
  const { run, active } = item;
  const ready = active && run?.result;
  const desc = subtitle(item, unit);
  return h('article', { class: 'lesson-row' },
    box('index', number(unit.index + 1)),
    box('grow', box('row', title(unit.title, 3), tag(statusText(run), run?.result?.firstPass ? 'green' : '')),
      p(unit.aim, 'muted'), h('small', {}, desc)),
    box('lesson-actions',
      ready && button('换题复习', () => go(app, item, true), 'plain'),
      (active || run?.result) && button(actionText(item, false), () => go(app, item, false), 'secondary')));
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
  return h('section', { class: 'card catalog' }, box('section-heading', title('我的课程'), button('＋ 加入班级', () => join(app), 'secondary')), choices, list);
}

function removeData(app) {
  const records = app.state.plan.items.filter(row => !row.room && row.run);
  const options = records.map(({ lesson, run }) =>
    h('option', { value: lesson }, lessonTitle(app, lesson) + ' · ' + (run.round + 1) + ' 轮'));
  const forget = async ({ lesson }) => {
    const { run } = records.find(row => row.lesson === lesson);
    await api('/study/personal/delete', { lesson, latest: run.id });
    by('modal').close();
    await app.home({ room: null });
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
  return box('card history', title('学习记录'), rows.length ? rows : p('完成一次预测后，就能在这里继续。', 'muted'),
    plan.runs.some(row => !row.room) && button('删除自主学习记录', () => removeData(app), 'plain danger'));
}

export function studentView(app) {
  const { user, connected } = app.state;
  const setting = user.mode === 'off' ? '练习帮助已暂停' : user.allowInference && connected ? '在线讲解已启用' : '使用课包讲解';
  return box('page dashboard', nextPanel(app), box('columns', classList(app),
    box('side-stack', recentComments(app),
      box('card compact', box('row', h('img', { src: './mark.svg', alt: '', width: 28 }), title('我的学伴')),
        p(setting, 'muted'), button('调整知点的帮助方式 →', app.settings, 'plain')),
      historyList(app))));
}
