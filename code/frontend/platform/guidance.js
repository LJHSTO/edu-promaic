import { box, button, by, h, p, showDialog, tag, title } from './ui.js';
import { standaloneLab } from './player.js';
import { glyph } from './symbols.js';
import { graph } from './graph.js';

function labels(plan) {
  if (plan.kind === 'rows') return ['先读第一列输入', '把中间一列和左右分开看', '逐行核对这三列的读数'];
  if (plan.kind === 'courseware') return ['回到第一次调整', '应用第二次调整', '现在，把两次结果放在一起看'];
  return ['记住初始位置', '只改变一个参数', '对照前后两次读数'];
}

function display(run, plan) {
  if (plan.kind === 'courseware') return standaloneLab(run.slides[plan.scene], plan);
  const holder = box('guide-plot');
  const show = step => {
    if (plan.kind === 'graph') {
      const value = plan.pair[Math.min(1, step)];
      holder.replaceChildren(graph(plan.instrument, { static: true, value }));
    }
  };
  return { holder, show, dispose() {} };
}

function comparisonStep(plan, table, step) {
  if (!table) return;
  table.querySelectorAll('tr').forEach((row, i) => {
    for (const cell of row.cells) {
      const highlight = plan.kind === 'rows' ? cell.cellIndex === step + 1 : step === 2 ? i > 0 : i === step + 1;
      cell.classList.toggle('reading-now', highlight);
    }
  });
}

function presentPlan(run, comparison) {
  const plan = run.examplePlan;
  const prompts = labels(plan);
  const visual = display(run, plan);
  const table = plan.table && comparison(plan.table);
  const heading = title(prompts[0], 3);
  const indicator = tag('1 / 3');
  const idea = p(plan.prompt, 'notice');
  let step = 0;
  function draw(index) {
    step = index;
    indicator.textContent = (step + 1) + ' / 3';
    heading.textContent = prompts[step];
    visual.show(index);
    comparisonStep(plan, table, index);
    idea.hidden = step < 2;
    previous.disabled = !step;
    next.replaceChildren(step < 2 ? '看下一步' : '回去自己试', glyph('arrow', 16));
  }
  const previous = h('button', { class: 'secondary', type: 'button', onclick: () => draw(step - 1) }, '上一步');
  const next = h('button', { class: 'primary', type: 'button', onclick: () => {
    if (step === 2) by('modal').close();
    else draw(step + 1);
  } });
  const guide = box('guide-preview', box('row apart', heading, indicator), p(plan.setup, 'muted'),
    visual.holder, table, idea, box('row apart', h('small', {}, '演示使用副本，原题保持不变。'), box('row', previous, next)));
  showDialog('知点带你看一次', guide);
  by('modal').addEventListener('close', visual.dispose, { once: true });
  draw(0);
}

export function illustrate(run, act, comparison) {
  if (!run.examplePlan) return null;
  const open = async () => {
    await act({ action: 'illustrate' });
    if (run.examplePlan && by('coach')) presentPlan(run, comparison);
  };
  return button([glyph('play', 16), '让知点演示一次'], open, 'secondary wide');
}
