import { openLibrary, suggestedPage } from './library.js';
import { returnRoom, reviewCard } from './return.js';
import { box, by, details, button, form, h, input, label, link, p, requireEntry, submit, tag, title } from './ui.js';
import { eraseDialog, validate } from './conversation.js';
import { graph } from './graph.js';
import { companion, thread, nextToTask, comparison } from './coach.js';
import { decisionSummary } from './trace.js';

import { labNearby, updateExperiment } from './lab-panel.js';
import { labBar } from './lab-bar.js';
import { projectionButton, updateProjection } from './lab-projection.js';
import { bindLab } from './lab-stream.js';
import { player } from './player.js';
import { glyph } from './symbols.js';
import { stageOf, milestones } from './workspace.js';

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

function promptCard(app, run, act) {
  const active = ['auto', 'ask'].includes(app.state.user.mode);
  const { phase, task, round } = run.summary;
  const names = { predict: '记录预测，开始练习', practice: '提交作答', verification: '提交独立题' };
  const subtitle = { predict: '动手预测', practice: round ? '换题复习' : '课前练习  ' + task + ' / 2', verification: '独立作答  ·  只提交一次' };
  const warning = h('div', { hidden: true, class: 'question-alert', role: 'alert' });
  const content = form(data => {
    if (data.rationale && !validate(data.rationale, run, warning, true)) return;
    return act({ action: 'answer', choice: Number(data.choice), confidence: data.confidence ?? 'unsure', rationale: data.rationale || undefined });
  }, choices(run.question), phase === 'practice' && active && rationale(), warning, phase !== 'predict' && confidence(),
  run.notice && p(run.notice, 'notice'), submit(names[phase] + '  →', 'primary wide'));
  requireEntry(content, 'choice', '请先选择一个选项，再提交作答。');
  content.dataset.pending = '正在核对作答和本课线索…';
  return box('card question', box('section-heading', p(subtitle[phase], 'eyebrow'),
    run.summary.help && phase === 'practice' && tag('本轮用过帮助')),
  taskMedia(app, run, act), run.contrast ? compareTask(run, act) : content);
}

function privateNote(run, act) {
  const note = h('textarea', { rows: 3, name: 'text', maxlength: 480,
    'aria-label': '私人笔记', placeholder: '写下一步推理，或记下想在课上讨论的问题。' }, run.note);
  return details(run.note ? '我的笔记 · 已保存' : '写一条私人笔记',
    form(({ text }) => act({ action: 'note', text }), note, box('row apart', h('small', { 'data-note-status': '' }, '仅自己可见'), submit('保存笔记', 'secondary'))));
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
    button('返回我的课程', () => app.home(), 'outline-light'),
    button('重看本课课件', () => openLibrary(app, { lesson: summary.lesson }), 'outline-light'));
}

function resultHeader(app, run) {
  const { summary } = run;
  const { result } = summary;
  const label = '独立题  /  ' + (summary.round ? '第 ' + summary.round + ' 轮复习' : '首轮');
  const review = reviewCard(app, run);
  if (run.followUp?.result) {
    const original = result.firstPass ? '首次独立答对' : '首次作答未通过';
    return [review, box('hero outcome original-result', title(label + '　·　' + original, 3), nextAction(app, summary))];
  }
  const note = run.followUp?.assigned ? '老师已安排回访。你可以现在开始，也可以从复习计划里继续。' : result.plan;
  return [box('hero outcome', p(label, 'kicker'), title(result.firstPass ? '换一道题，你独立答对了。' : '独立题还有一步没想通。'),
    p(note, 'lead'), nextAction(app, summary)), review];
}

function resultView(app, run, act) {
  return box('review-stack', resultHeader(app, run),
    suggestedPage(app, run),
    box('columns', box('side-stack', extension(run, act), reviewRows(run)), box('side-stack',
      run.teacher && box('card', title('老师的留言'), p(run.teacher.text)),
      decisionSummary(run.log, run.patterns), box('card', privateNote(run, act),
        run.messages.length ? [thread(run.messages), button('清空本轮对话', () => eraseDialog(act, 'all'), 'plain danger')] : null))));
}

function activityChoices(task, act, action) {
  return box('probe-options', task.choices.map((text, response) =>
    button(text, () => act({ action, response }), 'secondary')));
}

function compareTask(run, act) {
  const task = run.contrast;
  return box('side-stack', tag('教师布置 · 条件对比'), comparison(task.table), p(task.prompt),
    run.notice && p(run.notice, 'notice'), activityChoices(task, act, 'compare'));
}

function extension(run, act) {
  const { challenge: task, challengeResult: result } = run;
  if (!task) return null;
  const answer = result && p(result.correct ? '这次判断正确。' : '请再看表里的两行，正确判断是“' + task.choices[1 - result.response] + '”。', 'notice');
  return box('card side-stack', box('section-heading', title('换个条件，再试一次'), tag('选做')),
    comparison(task.table), p(task.prompt), answer || activityChoices(task, act, 'challenge'));
}

function taskMedia(app, run, act) {
  const { phase, task, lesson, round } = run.summary;
  if (phase === 'predict') return [
    box('row apart', p(run.reading, 'reading grow'), button([glyph('book', 16), '回看课件'], () => act({ action: 'page', scene: run.scene }), 'secondary')),
    graph(run.instrument, { value: run.exploration.at(-1), onChange: value => app.observe(run, { action: 'move', value }) })
  ];
  if (lesson !== 'values' || round) return null;
  const check = phase === 'verification';
  return box('problem-figure', p(check ? 'g(x) = 2x + 1　 (x ≠ 1)　　 g(1) = 5' :
    'f(x) = x + 1　 (x ≠ 1)　　 f(1) = ' + (task === 1 ? 4 : 5), 'equation'),
  graph(check ? 'check' : 'value', { static: true, value: task === 1 ? 4 : 5 }));
}

function openNote(run, act) {
  const area = h('textarea', { name: 'text', rows: 8, maxlength: 480, 'aria-label': '私人笔记',
    placeholder: '写下一步推理，或记下想在课上讨论的问题。' }, run.note);
  return box('note-tab', title('我的笔记', 3), p('只对你可见，可在其他设备接续。', 'muted'),
    form(({ text }) => act({ action: 'note', text }), area, h('small', { 'data-note-status': '' }, '仅自己可见'), submit('保存笔记')));
}

let cleanupCue;

export function releaseCue() {
  cleanupCue?.();
  cleanupCue = null;
}

// A visible title does not guarantee either choice is usable. This check stays in the browser.
function reachable(control, cue) {
  const rect = control.getBoundingClientRect();
  if (control.disabled || !rect.width || !rect.height) return false;
  const stack = document.elementsFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
  const front = stack.find(element => !cue.contains(element));
  return Boolean(front && control.contains(front));
}

function watchChoices(target, cue) {
  const choices = [...target.querySelectorAll('button')];
  const refresh = () => {
    if (!cue.isConnected) return;
    cue.hidden = choices.every(control => reachable(control, cue));
  };
  const visibility = new IntersectionObserver(refresh, { threshold: [0, 0.5, 1] });
  for (const control of choices) visibility.observe(control);
  const overlays = new MutationObserver(refresh);
  overlays.observe(by('modal'), { attributeFilter: ['open'] });
  overlays.observe(document.body, { attributeFilter: ['class', 'aria-busy'] });
  return () => { visibility.disconnect(); overlays.disconnect(); };
}

function invitationCue(run, content, choose, nearby) {
  releaseCue();
  if (!['invite', 'reflect'].includes(run.coach?.status)) return null;
  const target = (nearby ?? content).querySelector('.invitation');
  if (!target) return null;
  target.tabIndex = -1;
  target.setAttribute('role', 'group');
  target.setAttribute('aria-label', '知点的帮助邀请');
  const open = () => {
    if (!nearby) choose('coach');
    target.scrollIntoView({ block: 'center' });
    target.focus({ preventScroll: true });
  };
  const cue = button([glyph('sparkle'), '知点想和你核对一步', glyph('arrow', 16)], open, 'primary invitation-cue');
  cue.hidden = true;
  cleanupCue = watchChoices(target, cue);
  return cue;
}

function sideTools(app, run, act, anchor, selected, nearby) {
  const content = box('study-pane');
  const tabs = box('pane-tabs');
  const tools = [
    ['coach', '知点', () => companion(app, run, act)],
    ['notebook', '笔记', () => openNote(run, act)],
    ['prefs', '帮助偏好', app.settings]
  ];
  const choose = id => {
    if (id === 'prefs') return app.settings();
    content.dataset.tab = id;
    for (const child of content.children) child.hidden = child.dataset.pane !== id;
    for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.dataset.pane === id));
  };
  for (const [id, name, render] of tools) {
    tabs.append(button(name, () => choose(id), 'quiet', { 'data-pane': id }));
    if (id === 'prefs') continue;
    const panel = render();
    panel.dataset.pane = id;
    content.append(panel);
  }
  choose(selected === 'notebook' ? 'notebook' : 'coach');
  const cue = invitationCue(run, content, choose, nearby);
  anchor.replaceChildren(...(cue ? [cue] : []));
  if (cue) tabs.dataset.invited = 'yes';
  return box('card studio-side', tabs, content);
}

export function updatePanel(app, run) {
  const previous = document.querySelector('.studio-side');
  const tab = previous.querySelector('.study-pane').dataset.tab;
  previous.replaceWith(sideTools(app, run, event => app.send(run, event), by('invite-anchor'), tab));
  updateExperiment(app, run);
  updateProjection(app, run);
  const notice = by('studio-message');
  if (notice) {
    notice.textContent = run.notice ?? '';
    notice.hidden = !run.notice;
  }
}

function position(run) {
  const { scene, parameters, scenarios, stepsSeen, slides } = run;
  const entries = (slides[scene].ranges ?? []).map(({ id }, i) => [id, parameters[scene + '-' + i]]);
  return { steps: stepsSeen[scene], parameters: Object.fromEntries(entries), scenario: scenarios[scene] };
}

function lessonPlayer(app, run, act) {
  const select = text => {
    const field = document.querySelector('[aria-label="向知点提问"]');
    if (!text || !field) return;
    const math = String(text).slice(0, 100).replaceAll('<', '小于').replaceAll('>', '大于');
    const note = '这页里“' + math + '”是什么意思？';
    if (field.value && field.value !== field.dataset.quoted) return;
    field.dataset.quoted = note;
    field.value = note;
    document.querySelector('.pane-tabs [data-pane="coach"]')?.click();
    field.focus();
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  return player(run.slides, run.scene, {
    ...bindLab(app, run), position: position(run),
    action: (action, signal) => app.observe(run, { action, scene: run.scene, ...signal }),
    change: scene => act({ action: 'page', scene }),
    select: app.state.user.mode === 'off' ? undefined : select,
    continue: button(['开始图形探索', glyph('arrow', 16)], () => act({ action: 'explore' }))
  });
}

function lecture(app, run, act) {
  const course = lessonPlayer(app, run, act);
  if (!run.experiment) return course;
  return box('lab-work', labBar(app, run), h('div', { id: 'lab-near' }, labNearby(app, run)), course);
}

function activeView(app, run, act, anchor) {
  const teaching = stageOf(run) === 0;
  const independent = run.summary.phase === 'verification';
  const question = () => run.summary.pendingNext ? nextCard(run, act) : promptCard(app, run, act);
  const pane = teaching ? lecture(app, run, act) : question();
  const nearby = nextToTask(app, run, act);
  const right = independent ? box('card studio-side', companion(app, run, act)) : sideTools(app, run, act, anchor, 'coach', nearby);
  const notice = h('p', { class: 'notice', id: 'studio-message', hidden: !run.notice }, run.notice);
  return box('classroom studio-grid',
    box('side-stack workarea', run.edition.question && !independent && box('teacher-brief', h('strong', {}, '老师的问题'), p(run.edition.question)),
      pane, nearby, teaching && notice), right);
}

function jumpToCoach(app, phase, returning) {
  if (returning || !['predict', 'practice'].includes(phase) || app.state.user.mode === 'off') return null;
  return button('跳到助教', () => {
    document.querySelector('.pane-tabs [data-pane="coach"]').click();
    const target = document.querySelector('.beside .invitation') ?? by('coach');
    target.scrollIntoView({ block: 'start' });
    target.focus({ preventScroll: true });
  }, 'secondary jump-coach');
}

export function studyView(app, run) {
  const { room, round, phase } = run.summary;
  const name = app.state.rooms.find(row => row.id === room)?.name ?? '自主学习';
  const act = event => app.send(run, event);
  const step = stageOf(run);
  const returning = ['answer', 'why'].includes(run.followUp?.stage);
  const current = returning ? '独立回访' : step === 0 ? run.aim : milestones[step];
  const anchor = h('div', { id: 'invite-anchor', 'aria-live': 'polite' });
  const top = box('course-top',
    box('grow', box('row', button([glyph('back', 15), '我的课程'], () => app.home({ room }), 'plain'),
      h('small', {}, name, '  /  ', run.title, round ? '  /  复习' : '')), title(current, 1)),
    anchor, projectionButton(app, run), jumpToCoach(app, phase, returning), tag('课程 v1.' + run.edition.revision));
  if (returning) return box('page study', top, returnRoom(app, run));
  return box('page study', top, phase === 'complete' ? resultView(app, run, act) : activeView(app, run, act, anchor));
}
