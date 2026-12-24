import { planner, promptForClass } from './planning.js';
import { operationsView } from './operations.js';
import { checkLabel, returnRecord, teacherReturns } from './teacher-return.js';
import { api, box, button, by, date, details, download, form, h, input, label, notify, number, p, selection, showDialog, submit, tag, title } from './ui.js';
import { playback } from './replay.js';
import { releasePlayer } from './player.js';
import { editorView } from './editor.js';
import { glyph } from './symbols.js';
import { bindPreview } from './proactive.js';
import { citation, trace } from './trace.js';
import { statusText } from './student.js';

function createRoom(app) {
  showDialog('新建班级', form(async data => {
    const { room } = await api('/rooms/create', data);
    by('modal').close();
    await app.home({ room });
  }, label('班级名称', input('name', { placeholder: '例如 微积分 1 班', minlength: 2, maxlength: 40 })), submit('创建班级')));
}

function classInvite(app, room) {
  async function change(action) {
    await api('/rooms/invite', { room: room.id, action });
    by('modal').close();
    await app.home(app.selected);
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      notify('已复制班级邀请码');
    } catch {
      notify('请选中邀请码后复制。', true);
    }
  };
  showDialog('班级邀请码', p(room.name), room.code && h('code', { class: 'recovery' }, room.code),
    p('学生注册时填写邀请码，已有账号也可以在“我的课程”加入。重置后旧码失效，已经入班的学生不受影响。'),
    box('row', room.code && button('复制邀请码', copy), button('生成新码', () => change('rotate'), 'secondary'),
      room.code && button('停用邀请码', () => change('disable'), 'plain danger')));
}

function assign(app, room, unit, task) {
  const selected = { room: room.id, lesson: unit.id };
  const execute = async (action, due = null) => {
    await api('/rooms/assign', { ...selected, action, due });
    by('modal').close();
    await app.home(selected);
    notify(action === 'close' ? '已停止接收新的作答。' : '课程任务已发布。');
  };
  const schedule = input('due', { type: 'datetime-local', required: false });
  if (task?.due && task.due > app.state.now) {
    const d = new Date(task.due);
    schedule.value = new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  }
  showDialog('布置「' + unit.title + '」', p(room.name + ' · ' + unit.aim),
    form(({ due }) => execute('publish', due ? new Date(due).getTime() : null),
      label('截止时间（选填）', schedule, '按当前设备的本地时间设置。留空即可持续开放。'),
      box('row', submit(task && !task.closed ? '更新任务' : '发布任务'),
        task && !task.closed && button('结束任务', () => execute('close'), 'secondary'))),
    p('结束后保留已有记录。重新开放时，学生可以继续原进度。', 'muted'));
}

function taskStatus(task, now) {
  if (!task) return '未发布';
  if (task.closed || (task.due && task.due <= now)) return '已截止';
  return task.due ? date(task.due) + ' 截止' : '进行中';
}

function teacherHeader(app, room) {
  const choices = Object.fromEntries(app.state.rooms.map(item => [item.id, item.name]));
  const choose = selection('room', choices, room?.id, { 'aria-label': '当前班级', onchange: e => app.switch({ room: e.target.value, page: app.selected.page }) });
  if (room && ['planning', 'operations'].includes(app.selected.page)) return agentHeading(app, choose);
  const label = { replay: '过程回放', editor: '课程管理' }[app.selected.page] ?? '我的班级';
  return box('teacher-heading', box('grow', title(label, 1),
    room && box('row', choose, tag(room.size + ' 人', 'green'))),
  box('row', room && button('班级邀请码', () => classInvite(app, room), 'secondary'),
    h('button', { type: 'button', class: 'secondary', id: 'openPreview' }, '预演知点的判断'),
    button('＋ 新建班级', () => createRoom(app))));
}

function agentHeading(app, choose) {
  const options = Object.fromEntries(app.state.catalog.map(unit => [unit.id, unit.title]));
  const lesson = selection('lesson', options, app.selected.lesson, {
    'aria-label': '当前课节', onchange: e => app.switch({ ...app.selected, lesson: e.target.value })
  });
  const planning = app.selected.page === 'planning';
  return box('agent-heading', title(planning ? '智能备课' : '智能体运行', 1), box('row', choose, lesson,
    button(glyph('sync', 18), () => app.home(app.selected), 'secondary', { 'aria-label': '刷新当前课节' })));
}

function tasks(app, room, unit) {
  return box('card task-menu', title('课程任务'), app.state.catalog.map(item => {
    const task = room.assignments.find(row => row.lesson === item.id);
    return button([box('row', h('small', {}, number(item.index + 1)), h('strong', {}, item.title)),
      h('small', {}, taskStatus(task, app.state.now))], () => app.home({ room: room.id, lesson: item.id, page: app.selected.page }),
    'task-item' + (unit.id === item.id ? ' current' : ''), { 'aria-pressed': String(unit.id === item.id) });
  }));
}

let previewSelections;

function compareSelections(lesson, log) {
  if (!['limits', 'values'].includes(lesson)) return null;
  const prediction = log.find(event => event.action === 'predict')?.pattern;
  const attempts = log.filter(row => row.action === 'answer' && row.task === 1 && !row.correct);
  if (!prediction || !attempts.length) return null;
  const choices = attempts.slice(0, 3).map(row => row.pattern === 'point' ? 'a' : 'c');
  return button('用这组选择做对照 ↗', () => previewSelections(prediction, choices), 'secondary');
}

async function review(row, latest, reload, app) {
  releasePlayer();
  const run = latest.id;
  const data = await api('/teacher/review', { run });
  const text = h('textarea', { name: 'text', 'aria-label': '给学生的反馈', rows: 3, required: true, maxlength: 240,
    placeholder: '写一条具体的建议，学生可以在首页看到。' }, data.comment);
  const choose = selection('round', Object.fromEntries(row.rounds.map(item =>
    [item.id, item.round ? '复习 ' + item.round : '首轮学习'])), run,
  { 'aria-label': '查看轮次', onchange: e => reload(row.rounds.find(item => item.id === e.target.value)) });
  const edit = () => {
    by('modal').close();
    return app.home({ ...app.selected, page: 'editor' });
  };
  showDialog(data.handle + ' · ' + data.title, box('row apart', box('row', tag('课程 v1.' + data.revision), choose),
    button(['调整课程活动', glyph('arrow', 15)], edit, 'plain')),
    returnRecord(data.followUp), playback(data), compareSelections(latest.lesson, data.log),
    details('展开全部判断记录 · ' + data.log.length + ' 步', trace(data.log, data.patterns)),
    form(async ({ text }) => {
      await api('/teacher/comment', { run, text });
      notify('已保存，学生可以在学习空间看到。');
    }, title('给学生的反馈', 3), text, submit('保存反馈')));
}

const inNeed = row => row.first?.result?.firstPass === false || row.first?.paused;
const needsReason = row => row.latest?.check?.result?.judgement === 'reason';

function roster(rows, app) {
  const list = box('roster');
  function student(row) {
    const open = run => review(row, run, open, app);
    const first = row.first;
    const last = row.latest;
    return box('student-row', h('strong', {}, row.handle),
      box('grow', p(statusText(first)), checkLabel(first?.check), h('small', {}, first ? '主动 ' + first.proactive + ' 次 · 求助 ' + first.questions + ' 次' : '尚无作答')),
      box('latest-round', last?.round ? [statusText(last), checkLabel(last.check)] : '—'),
      first ? button('回看', () => open(last?.check?.result ? last : first), 'secondary') : h('span', {}, '—'));
  }
  function show(filter) {
    const shown = rows.filter(row => {
      if (filter === 'need') return inNeed(row);
      if (filter === 'reason') return needsReason(row);
      if (filter === 'proactive') return row.first?.proactive;
      return filter === 'all' || !row.first?.result;
    });
    list.replaceChildren(...shown.map(student));
    if (!shown.length) list.append(p('当前没有符合条件的记录。', 'muted'));
  }
  show('all');
  const filters = { all: '所有学生', need: '独立题未过或检查暂停', proactive: '收到主动提醒', reason: '回访结论对，理由不符', waiting: '未完成' };
  return box('card', box('section-heading', title('学生进度'),
    selection('filter', filters, 'all', { 'aria-label': '筛选学生', onchange: e => show(e.target.value) })),
  box('student-row heading', ['账号', '首轮学习', '最近复习', '记录'].map(name => h('span', {}, name))), list);
}

function exportControl(app, data) {
  return app.state.user.security.clearance >= 2
    ? button('导出 CSV', () => exportResults(data), 'secondary') : h('small', {}, '本账号仅可查看');
}

async function exportResults(data) {
  const { heading, rows } = await api('/teacher/export', data);
  const lines = [heading, ...rows].map(row => row.map(cell => '"' + String(cell).replaceAll('"', '""') + '"').join(','));
  download('知点-' + data.lesson + '-班级进度.csv', '\ufeff' + lines.join('\r\n'), 'text/csv');
}

function metrics(aggregate) {
  const a = aggregate;
  const values = [['已作答', a.attempted, a.enrolled], ['已完成', a.completed, a.enrolled],
    ['独立题通过', a.verified, a.completed], ['已复习', a.reviewed, a.enrolled]];
  return box('metrics', values.map(([name, n, total]) => box('metric', p(name), h('strong', {}, n, h('small', {}, ' / ' + total)))));
}

function outreach(a, patterns) {
  const stages = [['主动发起', a.outreach], ['先询问', a.invited], ['接受或纠正', a.accepted], ['换工具', a.switched], ['核对后退出', a.withdrawn]];
  const group = a.outreachCompleted ? '收到主动提醒并完成独立题的 ' + a.outreachCompleted + ' 人中，' + a.outreachPassed + ' 人首次答对。' : '还没有收到主动提醒并完成独立题的学生。';
  return box('card', title('知点在哪里介入'), box('agent-metrics', stages.map(([text, count]) =>
    box('metric', h('strong', {}, count), p(text)))),
  p(group, 'muted'), details('查看误选和统计口径',
    p(patterns[0] + '  ·  ' + a.point + ' 人'), p(patterns[1] + '  ·  ' + a.gap + ' 人'),
    p('已打开课节 ' + a.started + ' 人，其中 ' + a.attempted + ' 人已提交预测或作答。只查看课件、提问不计作答。'),
    p('按首轮人数分别计数。同一人可以出现两种误选。主动发起包括询问和直接帮助，学生自己提问单独统计。换工具和退出也包括学生主动求助后的小检查。'),
    p('学生自己提问 ' + a.questions + ' 人 · 纠正判断 ' + a.redirected + ' 人 · 暂缓 ' + a.deferred + ' 人 · 暂停检查 ' + a.paused + ' 人。')));
}

function suggestions(data, overview, app) {
  const answer = box('discussion', p(overview.prompt));
  const generate = async () => {
    const result = await api('/teacher/discussion', data);
    answer.replaceChildren(p(result.text), tag(result.model ?? '课包建议'), citation(result.source));
  };
  const ready = app.state.connected && app.state.user.allowInference;
  return box('card preparation', box('section-heading', title('下节课怎么开场'),
    ready ? button('根据班情生成', generate, 'secondary', { pending: '正在结合班级汇总备课…' }) :
      button('开启在线备课', app.settings, 'plain')), answer);
}

function emptyClassroom(app) {
  return box('hero outcome', p('教师工作台', 'kicker'), title('先建一个班，再选第一课'),
    p('把邀请码发给学生后，可以在这里查看他们怎样作答、知点何时介入，以及独立题的完成情况。', 'lead'),
    button('创建第一个班级', () => createRoom(app), 'lime'));
}

async function board(app, room) {
  const { catalog } = app.state;
  const selected = app.selected.lesson ?? room.assignments[0]?.lesson;
  const unit = catalog.find(item => item.id === selected) ?? catalog[0];
  const task = room.assignments.find(item => item.lesson === unit.id);
  const data = { room: room.id, lesson: unit.id };
  const { page } = app.selected;
  app.selected = { ...data, page };
  if (page === 'planning') return planner(app, unit, data);
  if (page === 'operations') return operationsView(app, unit, data);
  if (page === 'editor') return editorView(app, unit, room);
  return overviewPanel(app, { unit, task, room, data, page });
}

async function overviewPanel(app, { unit, task, room, data, page }) {
  const { now } = app.state;
  const action = () => assign(app, room, unit, task);
  const top = box('card', box('section-heading', box('grow', title(unit.title), p(taskStatus(task, now), 'muted')),
    box('row', task && button('刷新', () => app.home(app.selected), 'quiet'),
      button([glyph('book'), '编辑课程'], () => app.home({ ...data, page: 'editor' }), 'secondary'),
      task && exportControl(app, data),
      button(task ? '管理任务' : '发布任务', action))),
  !task && p(unit.aim + '发布后学生就可以开始。', 'muted'));
  const overview = await api('/teacher/overview', data);
  if (page === 'replay') return replay(app, room, unit, overview);
  top.append(metrics(overview.aggregate), promptForClass(app, overview));
  const check = task && teacherReturns(app, data, overview, taskStatus(task, now) !== '已截止');
  const analysis = outreach(overview.aggregate, overview.patterns);
  return box('teacher-columns', tasks(app, room, unit), box('side-stack', top,
    check, task && [insight(app, overview), analysis], room.size > 0 && roster(overview.rows, app), task && suggestions(data, overview, app)));
}

export async function teacherView(app) {
  const { rooms } = app.state;
  const room = rooms.find(item => item.id === app.selected.room) ?? rooms[0];
  const body = room ? await board(app, room) : emptyClassroom(app);
  return box('page teacher', teacherHeader(app, room), body);
}

export function initTeacher(app) {
  if (!by('openPreview')) return;
  const lesson = app.selected.lesson === 'limits' ? 'limits' : 'values';
  previewSelections = bindPreview((path, options) => api(path, options.payload), lesson);
}
function insight(app, { aggregate: a, patterns }) {
  const values = [a.point, a.gap];
  const rows = patterns.map((name, i) =>
    box('pattern', box('row apart', h('span', {}, name), h('strong', {}, values[i] + ' 人')),
      h('progress', { value: values[i], max: Math.max(1, a.started), 'aria-label': name + '的人数' })));
  const see = () => app.home({ ...app.selected, page: 'replay' });
  return box('card side-stack', box('section-heading', title('学生在哪一步卡住了'), button(['查看过程', glyph('arrow', 16)], see, 'plain')),
    box('patterns', rows), p('首轮有 ' + (a.changed ?? 0) + ' 人调整过参数，' + (a.classroom ?? 0) + ' 人收到课件对照邀请。每类误选按学生去重。', 'muted'));
}

function replay(app, room, unit, overview) {
  const a = overview.aggregate;
  const opened = a.started > 0;
  const course = box('card', box('section-heading', title(unit.title),
    button('按回放调整课程', () => app.home({ ...app.selected, page: 'editor' }), 'secondary')),
  p(opened ? '选一位学生，回看作答、课件操作、知点的介入依据和独立检查。' : '学生打开班级任务后，这里会出现学习记录。', 'muted'));
  return box('teacher-columns', tasks(app, room, unit), box('side-stack', course, opened && roster(overview.rows, app), insight(app, overview)));
}
