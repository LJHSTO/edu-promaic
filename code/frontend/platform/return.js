import { api, box, button, date, form, h, notify, p, submit, tag, title } from './ui.js';
import { glyph } from './symbols.js';

const label = {
  missed: '上次独立题没有答对，换个条件再判断一次。',
  unsure: '上次选对了，但有一步还没把握。试着自己说明理由。',
  assisted: '上次练习用过帮助或改过答案。这次换一道题，独立检查。',
  independent: '隔一段时间再看，能否用相同的方法解释另一个例子？'
};
const headline = {
  both: '结论和理由都对了', reason: '结论选对了，理由还要核对',
  calculation: '理由选对了，再查一次计算', retry: '先核对条件，再重新判断'
};
const nextSteps = {
  both: '两步结果保存在这一轮。下次复习建议在两天后。',
  reason: '回到题目里的条件，想想这条理由能不能解释你选的结果。',
  calculation: '你找到了可以使用的规则，再把数字和方向代进去核对一次。',
  retry: '从下方解析中找出决定结果的条件，可以再换一道题巩固。'
};

const pending = new WeakMap();
function requestFor(target, action, choice) {
  const { id, check } = target;
  const previous = pending.get(check);
  if (previous && previous.action === action && previous.choice === choice) return previous;
  const data = { run: id, eventId: crypto.randomUUID(), revision: check.revision, action, choice };
  pending.set(check, data);
  return data;
}

async function proceed(app, target, action, choice) {
  try {
    await api('/study/return', requestFor(target, action, choice));
  } catch (error) {
    if (error.status === 409) await app.refresh();
    throw error;
  }
  pending.delete(target.check);
  if (action === 'later') {
    await app.refresh();
    notify('已推迟一天。想提前做，随时打开复习计划。');
    return;
  }
  if (app.current !== target.id) return app.open(target.id);
  await app.refresh();
  window.scrollTo(0, 0);
  document.querySelector('.return-room h2, .return-result h2')?.focus({ preventScroll: true });
}

function invitation(app, target, small = false) {
  const { check, id } = target;
  const started = ['answer', 'why'].includes(check.stage);
  const open = started ? () => app.open(id) : () => proceed(app, target, 'start');
  const later = !started && check.due <= app.state.now && target.suggest !== false;
  return box('row return-actions',
    button([started ? '继续回访' : '开始回访', glyph('arrow', 15)], open, small ? 'secondary' : 'primary'),
    later && button('明天再提醒', () => proceed(app, target, 'later'), 'plain'));
}

function introduction(check) {
  if (check.stage === 'why') return '结论已保存。还差一步，请选出能支持它的理由。';
  if (check.stage === 'answer') return '已经开始，继续完成这次独立判断。';
  return label[check.evidence];
}

function report(check) {
  const { result, report: data } = check;
  const style = result.judgement === 'both' ? 'green' : 'orange';
  const detail = (name, row, ok) => box('return-mark', box('row', tag(name + (ok ? '正确' : '需核对'), ok ? 'green' : 'orange')),
    p('你选了 ' + row.selected), !ok && p('对照 ' + row.expected, 'expected'));
  return box('card return-result', box('row', tag('独立回访', style), h('small', {}, date(check.completed))),
    h('h2', { tabindex: -1 }, headline[result.judgement]), p(data.text),
    box('return-marks', detail('结论', data.answer, result.correct), detail('理由', data.reason, result.justified)),
    box('return-explain', h('strong', {}, '核对这一步'), p(data.explanation), p(nextSteps[result.judgement], 'muted')));
}

function scopeOpen(app, summary) {
  return app.state.plan.items.some(item => item.lesson === summary.lesson && item.room === summary.room && item.active);
}

function availableToStart(app, summary, check) {
  const latest = app.state.plan.items.some(item => item.run?.id === summary.id && item.active);
  return latest || (check.assigned && scopeOpen(app, summary));
}

export function reviewCard(app, run) {
  const { followUp: check, summary } = run;
  if (!check) return null;
  if (check.stage === 'done') return report(check);
  if (!availableToStart(app, summary, check)) return null;
  const announced = check.assigned ? '老师的回访' : '独立回访';
  const due = check.due > app.state.now;
  const explain = app.state.user.memory || check.assigned;
  return box('card return-card', box('row', tag(announced), h('small', {}, '两步 · 约 1 分钟')),
    title('换个条件，还能说清为什么吗？'), p(explain ? introduction(check) : '先选结论，再独立判断理由。'),
    explain && due && h('small', {}, '建议 ' + date(check.due) + ' 再试，也可以现在开始。'),
    invitation(app, { id: summary.id, check, suggest: explain }));
}

function chooseStep(run, act) {
  const { options, stage } = run.followUp;
  const legend = stage === 'answer' ? '你的结论是' : '哪条理由最能支持这个判断？';
  const fields = h('fieldset', { class: 'return-options' }, h('legend', {}, legend),
    options.map((option, index) => h('label', { class: 'return-option' },
      h('input', { type: 'radio', name: 'choice', value: index, required: true }),
      h('span', { class: 'letter', 'aria-hidden': true }, 'ABC'[index]), h('span', {}, option))));
  return form(data => act(Number(data.choice)), fields,
    submit(stage === 'answer' ? '保存结论，继续选理由' : '提交理由，查看解析'));
}

export function returnRoom(app, run) {
  const check = run.followUp;
  const target = { id: run.summary.id, check };
  const answer = check.stage === 'answer';
  const active = scopeOpen(app, run.summary);
  const send = choice => proceed(app, target, check.stage, choice);
  const step = answer ? '1 / 2' : '2 / 2';
  return box('return-room card',
    box('row apart', tag('独立回访　' + step), h('small', {}, '提交两步后一起核对')),
    h('progress', { value: answer ? 1 : 2, max: 2, 'aria-label': '回访步骤 ' + step }),
    h('h2', { tabindex: -1 }, answer ? '先独立判断一个新情形' : '再说说你这样选的理由'),
    p(check.text, 'return-stem'),
    !answer && box('return-choice', h('small', {}, '已保存的结论'), h('strong', {}, check.selected)),
    active ? chooseStep(run, send) : p('这项任务已经截止。老师重新开放后，可以从这一步继续。'),
    box('row apart', h('small', {}, '回访不改写原来的独立题首答。'),
      button('返回我的课程', () => app.home({ room: run.summary.room }), 'plain')));
}

function description(app, target) {
  const { rooms, catalog } = app.state;
  const course = catalog.find(x => x.id === target.lesson).title;
  const room = rooms.find(x => x.id === target.room)?.name ?? '自主学习';
  return box('grow', box('row', title(course, 3), tag(target.check.assigned ? '老师的回访' : '自主回访')),
    h('small', {}, room + ' · ' + (target.round ? '第 ' + target.round + ' 轮复习' : '首轮学习')));
}

export function nextCheck(app) {
  const rows = app.state.plan.reviews ?? [];
  const first = rows.find(target => target.suggest || target.ongoing);
  if (!first) return null;
  return h('div', { class: 'card return-strip', 'data-review': first.id }, box('return-icon', glyph('reset', 21)),
    box('grow', description(app, first), p(introduction(first.check))), invitation(app, first));
}

function planRow(app, target) {
  const { check } = target;
  const result = check.result;
  const dateLine = result ? '完成于 ' + date(check.completed) : '建议 ' + date(check.due) + ' 回访';
  const headlineText = result ? headline[result.judgement] : introduction(check);
  return box('return-item', box('grow', description(app, target), p(headlineText), h('small', {}, dateLine)),
    result ? button('查看回访解析', () => app.open(target.id), 'secondary') : invitation(app, target, true));
}

export function revisionPlan(app) {
  const list = app.state.plan.reviews ?? [];
  const ready = list.filter(item => item.ongoing || item.suggest);
  const later = list.filter(item => !item.ongoing && !item.suggest && !item.check.result);
  const done = list.filter(item => item.check.result);
  const group = (label, rows) => rows.length ? box('card return-group', title(label + ' · ' + rows.length),
    rows.map(item => planRow(app, item))) : null;
  return box('page records return-list', title('复习计划', 1), p('换个条件，先选结论再选理由。每轮回访都和原来的独立题分开记录。', 'muted'),
    !app.state.user.memory && p('已关闭跨课记忆。这里保留老师安排的回访和已经开始的题目。', 'highlight'),
    !list.length && box('card return-card', title('还没有待回访的课节'), p('完成独立检查后，可以在回顾里换一道题试试。'),
      button('打开我的课程', () => app.home(), 'secondary')),
    group('接着学', ready), group('接下来', later), group('已经核对', done));
}
