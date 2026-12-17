import { box, details, button, form, h, input, label, link, number, p, stages, submit, tag, title } from './ui.js';
import { eraseDialog, validate } from './conversation.js';
import { graph } from './graph.js';
import { companion, thread } from './coach.js';
import { trace } from './trace.js';

function stepper(summary) {
  const current = summary.phase;
  const list = summary.round ? ['practice', 'verification', 'complete'] : Object.keys(stages);
  return h('ol', { class: 'steps', 'aria-label': '学习进度' }, list.map((key, i) => {
    const done = list.indexOf(current) > i;
    return h('li', { class: done ? 'done' : '', 'aria-current': current === key ? 'step' : null },
      h('span', {}, done ? '✓' : i + 1), stages[key]);
  }));
}

function mathText(text) {
  const match = /\(([^()]+)\)\s*\/\s*\(([^()]+)\)/u.exec(text);
  if (!match) return text;
  const fraction = h('span', { class: 'fraction', role: 'math', 'aria-label': match[1] + ' 除以 ' + match[2] },
    h('span', {}, match[1]), h('span', {}, match[2]));
  return [text.slice(0, match.index), fraction, text.slice(match.index + match[0].length)];
}

function choices(question) {
  return h('fieldset', { class: 'choices' }, h('legend', {}, mathText(question.text)),
    question.options.map((text, i) => h('label', { class: 'option' },
      h('input', { name: 'choice', type: 'radio', value: i, required: true }),
      h('span', { class: 'letter', 'aria-hidden': true }, 'ABC'[i]), h('span', {}, text))));
}

function confidence() {
  return h('fieldset', { class: 'confidence' }, h('legend', {}, '把握程度（选填）'),
    [['high', '有把握'], ['low', '不太确定']].map(([value, text]) =>
      h('label', {}, h('input', { type: 'radio', name: 'confidence', value }), h('span', {}, text))));
}

function rationale() {
  return label('我的思路（选填）', input('rationale', { maxlength: 120, required: false, autocomplete: 'off', placeholder: '用一句话说说为什么选它' }),
    '知点只用它核对思路，不保存原话。请勿填写个人信息。');
}

function nextCard(run, act) {
  return box('card question', tag('本题已答对', 'green'), title(mathText(run.question.text), 3),
    p('你的正确作答已经保留。可以继续下一题，也可以先试试知点的小检查。'),
    button('继续下一题 →', () => act({ action: 'continue' })));
}

function promptCard(run, act, selected, active) {
  const { phase, task, round } = run.summary;
  const names = { predict: '记录预测，开始练习', practice: '提交作答', verification: '提交独立题' };
  const subtitle = { predict: '动手预测', practice: round ? '换题复习' : '课前练习  ' + task + ' / 2', verification: '独立作答  ·  只提交一次' };
  const warning = h('div', { hidden: true, class: 'question-alert', role: 'alert' });
  const content = form(data => {
    if (data.rationale && !validate(data.rationale, run, warning, true)) return;
    return act({ action: 'answer', choice: Number(data.choice), confidence: data.confidence ?? 'unsure', rationale: data.rationale || undefined });
  }, choices(run.question), phase === 'practice' && active && rationale(), warning, phase !== 'predict' && confidence(),
  run.notice && p(run.notice, 'notice'), submit(names[phase] + '  →', 'primary wide'));
  content.dataset.pending = '正在核对作答和本课线索…';
  if (selected != null) content.querySelectorAll('[name=choice]')[selected].checked = true;
  return box('card question', box('section-heading', p(subtitle[phase], 'eyebrow'),
    run.summary.help && phase === 'practice' && tag('本轮用过帮助')),
  phase === 'predict' && [p(run.reading, 'reading'), graph(run.instrument)], content);
}

function privateNote(run, act) {
  const note = h('textarea', { rows: 3, name: 'text', maxlength: 480,
    'aria-label': '私人笔记', placeholder: '写下一步推理，或记下想在课上讨论的问题。' }, run.note);
  return details(run.note ? '我的笔记 · 已保存' : '写一条私人笔记',
    form(({ text }) => act({ action: 'note', text }), note, box('row apart', h('small', {}, '仅自己可见'), submit('保存笔记', 'secondary'))));
}

function reviewRows(run) {
  return h('section', { class: 'card solutions' }, title('题目回顾'),
    run.review.map(item => box('solution', tag(item.correct ? '首次答对' : '首次未答对', item.correct ? 'green' : ''),
      h('strong', {}, mathText(item.text)), p('首次选择 ' + item.first + '  ·  正确选项 ' + item.answer), p(item.explanation, 'muted'))),
    link(run.source.label, run.source.url));
}

function nextAction(app, summary) {
  const same = app.state.plan.items.find(item => item.room === summary.room && item.lesson === summary.lesson);
  const review = same?.active && same.run?.id === summary.id;
  return box('row', review && button('换题复习', () => app.start(summary.lesson, summary.room, summary.id), 'lime'),
    button('返回我的课程', () => app.home(), 'outline-light'));
}

function resultView(app, run, act) {
  const { summary } = run;
  const { result } = summary;
  return box('review-stack',
    box('hero outcome', p('独立题  /  ' + (summary.round ? '第 ' + summary.round + ' 轮复习' : '首轮'), 'kicker'),
      title(result.firstPass ? '换一道题，你独立答对了。' : '独立题还有一步没想通。'),
      p(result.plan, 'lead'), nextAction(app, summary)),
    box('columns', reviewRows(run), box('side-stack',
      run.teacher && box('card', title('老师的留言'), p(run.teacher.text)),
      box('card', trace(run.log, run.patterns)), box('card', privateNote(run, act),
        run.messages.length ? [thread(run.messages), button('清空本轮对话', () => eraseDialog(act, 'all'), 'plain danger')] : null))));
}

function activeView(app, run, act, selected) {
  return box('columns classroom',
    box('side-stack', run.summary.pendingNext ? nextCard(run, act) : promptCard(run, act, selected, ['auto', 'ask'].includes(app.state.user.mode)),
      run.summary.phase !== 'verification' && box('card compact', privateNote(run, act))),
    companion(app, run, act));
}

export function studyView(app, run, selected) {
  const { lesson, room, round, phase } = run.summary;
  const unit = app.state.catalog.find(row => row.id === lesson);
  const name = app.state.rooms.find(row => row.id === room)?.name ?? '自主学习';
  const act = event => app.send(run, event);
  const top = box('course-top',
    box('grow', box('row', button('← 我的课程', () => app.home({ room }), 'plain'), h('small', {}, name, '  /  ', number(unit.index + 1), round ? '  /  复习' : '')),
      title(unit.title, 1)), stepper(run.summary));
  return box('page study', top, phase === 'complete' ? resultView(app, run, act) : activeView(app, run, act, selected));
}
