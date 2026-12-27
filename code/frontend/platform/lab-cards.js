import { box, button, by, h, p, showDialog, title } from './ui.js';
import { trialFrame } from './player.js';
import { labEvent } from './lab-stream.js';
import { labSettings } from './lab-bar.js';

export const axisLabels = { k: 'k', x: 'x', center: '区间位置', left: '左端点', right: '右端点' };
const format = n => Number(n.toFixed(4));
const round = n => n.toFixed(2);
const condition = (lab, values) => lab.fields.map((s, i) => s + ' = ' + values[i]).join('，');
const copyLabel = text => h('small', { class: 'lab-overline' }, text);

function viewCopy(run) {
  const lab = run.experiment;
  const visits = [lab.rows.at(-1), ...lab.card.reveals];
  const stage = box('lab-preview');
  let cleanup;
  function visit(i) {
    cleanup?.();
    const { input } = visits[i];
    stage.replaceChildren(box('row', visits.map((_, j) => button(j === 0 ? '原图' : '第 ' + j + ' 步',
      () => visit(j), i === j ? 'primary' : 'secondary', { 'aria-pressed': i === j ? 'true' : 'false' }))),
    p(condition(lab, input)),
    trialFrame(run.slides[run.scene], input, release => { cleanup = release; }));
  }
  showDialog('在课件副本中核对', stage);
  const modal = by('modal');
  modal.classList.add('lab-copy');
  modal.addEventListener('close', () => {
    cleanup?.();
    modal.classList.remove('lab-copy');
  }, { once: true });
  visit(visits.length - 1);
}

function evidence(lab) {
  if (lab.goal.kind === 'target') {
    const [a, b] = lab.rows.at(-1).input;
    return '两点越靠越近，区间中心却停在 ' + format((a + b) / 2) + '。目标是 x = ' + lab.goal.target + '。';
  }
  const values = lab.rows.slice(-2).map(row => row.value).join('、');
  return lab.rules.map(name => '“' + name + '”').join('和') + '都能算出刚记下的 ' + values + '。';
}

function invitation(lab, send) {
  const displaced = lab.goal.kind === 'target';
  const prompt = displaced ? '保留宽度，换个位置试试？' : '这几种算法，怎么分得开？';
  return box('lab-suggest', copyLabel('知点想和你试一组数'), title(prompt, 3), p(evidence(lab)),
    box('row', button('一起试试', () => send('labOpen')), button('我自己试', () => send('labDismiss'), 'secondary')),
    button('这次实验先别提醒', () => send('labMute'), 'plain'));
}

function actionText(lab) {
  const { next } = lab.card;
  const index = { k: 0, x: 1, right: 1, left: 0 }[next.axis];
  if (next.axis === 'center') return '平移到 [' + next.input.join(', ') + ']，宽度不变。';
  return '保留 ' + lab.fields[1 - index] + ' = ' + next.input[1 - index] + '，把 ' + axisLabels[next.axis] + ' 调到 ' + next.input[index] + '。';
}

function prompt(lab) {
  if (lab.goal.kind === 'target') return '割线斜率会变吗？';
  if (lab.rules.length > 2) return '这些算法的结果还会全相同吗？';
  return { contrast: '两列读数还会重合吗？', isolate: '只改这个量，结果还会相同吗？',
    predict: '猜猜这两个结果还会相同吗？' }[lab.plan.approach];
}

function hint(lab, user) {
  const goal = lab.goal.kind;
  if (user.approach === 'worked') {
    return goal === 'target' || goal === 'rise' ? '试算一个例子。在 [0, 1] 上，割线斜率是 (1 − 0) ÷ (1 − 0) = 1。' :
      '先看一个例子。k = 1、x = 1 时，外层导数是 2，乘以内层导数 1 仍是 2。';
  }
  if (user.approach === 'steps') return '先分别算一遍，再对照最后一位。每步只改一个因素。';
  return lab.card.cursor ? '接着上一步的数继续。' : '在课件副本中试算，原图不动。';
}

function chooseInput(lab, send) {
  if (lab.goal.kind === 'target') return null;
  return button('我来选数', () => send('labChoose'), 'secondary');
}

function prediction(lab, user, send) {
  const { card } = lab;
  const choose = (answer, text, kind) => button(text, () => send('labPredict', { answer }), kind);
  const targets = lab.goal.kind === 'target';
  return box('lab-suggest',
    copyLabel('先预测 · 第 ' + (card.cursor + 1) + ' / ' + card.size + ' 步'), title(actionText(lab), 3),
    card.cursor === 0 && p(lab.rules.join('  /  '), 'lab-rule-names'),
    p(hint(lab, user), 'muted'), h('strong', {}, prompt(lab)),
    box('row', choose('same', targets ? '不变' : '相同', 'secondary'), choose('different', targets ? '会变' : '不同', 'secondary'),
      choose('unsure', '先看读数', 'plain')),
    box('row', chooseInput(lab, send), button('收起，自己试', () => send('labDismiss'), 'plain')));
}

function feedback(row) {
  const outcome = row.equal ? '读数仍然相同' : '读数分开了';
  if (row.predicted === 'unsure') return outcome;
  return (row.equal === (row.predicted === 'same') ? '和预测相符 · ' : '再看这一步 · ') + outcome;
}

function observation(lab, row, i) {
  return box('lab-finding', h('strong', {}, feedback(row)), h('small', {}, '第 ' + (i + 1) + ' 步　' + condition(lab, row.input)),
    h('dl', {}, lab.rules.map((name, j) => [h('dt', {}, name), h('dd', {}, round(row.readings[j]))])));
}

function conclusion(run) {
  const { goal, card, rules } = run.experiment;
  const row = card.reveals.at(-1);
  const [a, b] = row.input;
  if (goal.kind === 'target') {
    const mid = format((a + b) / 2);
    return '宽度相同，斜率却变了。对 y = x²，这条割线的斜率是两端横坐标之和。新区间的中心在 ' + mid + '。';
  }
  if (goal.kind === 'rise') return '两点的横向距离是 ' + format(b - a) + '。把纵向变化除以这段距离，才得到割线斜率。';
  const remain = row.readings.filter(x => x === row.readings[0]).length;
  const note = remain > 1 ? '仍有 ' + remain + ' 种算法算出同一个值，可以继续找一组数。' : '这次能区分' + (rules.length === 2 ? '两种算法' : '课件公式和其余算法') + '了。';
  return '外层导数 ' + format(2 * a * b) + ' 乘内层导数 ' + a + '，复合导数显示为 ' + round(row.readings[0]) + '。' + note;
}

function result(app, run, send) {
  const { card } = run.experiment;
  const more = card.after === 'more';
  const other = button('换组数再试', () => send('labHelp', { another: true }), more ? 'primary' : 'secondary');
  return box('lab-result', p(conclusion(run)),
    button('在课件副本中核对', () => viewCopy(run), 'plain'),
    box('row', button('回到原图', () => send('labDismiss'), more ? 'secondary' : 'primary'), card.after !== 'resume' && other),
    card.after !== 'resume' && box('row', chooseInput(run.experiment, send), button('改检验目标', () => labSettings(app, run), 'plain')));
}

function makeDecision(app, run, send) {
  const { proposed } = run.experiment;
  return box('lab-suggest', copyLabel('先核对算式'), title(proposed, 3),
    p('和你的想法一致吗？确认后用一张新表和复合导数对比。'),
    box('row', button('确认算式', () => send('labConfirm')), button('重新写', () => labSettings(app, run), 'plain')));
}

function trialMessage({ before, after, state, repeated }) {
  if (state === 'found') return repeated ? '你在原图复现了刚才的结果。' : '你选的这组数能区分算法。';
  if (!after) return '这一组仍然重合。';
  return before === after ? '这组数仍然重合。试试从这里再改一次。' :
    '这组数仍然重合。按当前画面重新试算，原来 ' + before + ' 步，现在要 ' + after + ' 步。';
}

function followStudent(trial, send) {
  if (trial.state === 'choose') return box('lab-suggest', title('换你来选一组数', 3),
    p('改一个或两个量，记下读数。知点会核对你选的这一组，必要时从新位置重新试算一次。'),
    button('结束对照', () => send('labDismiss'), 'plain'));
  return box('lab-finding', h('strong', {}, trialMessage(trial)),
    h('dl', {}, trial.names.map((name, i) => [h('dt', {}, name), h('dd', {}, round(trial.values[i]))])),
    trial.state === 'found' && button('完成对照', () => send('labDismiss'), 'plain'));
}

export function experimentCard(app, run) {
  const lab = run.experiment;
  const send = (action, data) => labEvent(app, run, action, data);
  if (lab.proposed) return makeDecision(app, run, send);
  const student = lab.trial && followStudent(lab.trial, send);
  if (!lab.card) return student || null;
  const { stage, reveals } = lab.card;
  return h('section', { class: 'lab-card', 'aria-label': '知点的对照实验', 'aria-live': 'polite', 'data-stage': stage },
    student, stage === 'invite' && invitation(lab, send),
    reveals.map((row, i) => observation(lab, row, i)),
    stage === 'predict' && prediction(lab, app.state.user, send),
    stage === 'result' && result(app, run, send));
}
