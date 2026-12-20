import { api, box, button, by, date, details, h, notify, p, showDialog, tag, title } from './ui.js';
import { glyph } from './symbols.js';
import { monitor, watchPanel } from './watch.js';
import { comparison } from './coach.js';
import { citedVoice } from './player.js';
import { requestPlan } from './agent-stream.js';
import { failureLabel, planTimeline } from './spans.js';

const goals = {
  diagnose: ['厘清概念', '从易混的概念入手，请学生说出判断依据。'],
  experiment: ['动手比较', '改变一个条件，让学生比较两次操作的结果。'],
  transfer: ['换题迁移', '换一个情境，检查原来的判断是否仍然成立。']
};

function patternHint(data, patterns, attention) {
  if (attention.pending) return '知点已准备好开场问题和课件依据，等你审核。';
  if (attention.watch) return '同类误选已达到 ' + attention.watch.count + ' / ' + attention.watch.threshold + ' 人。';
  if (data.gap > data.point) return data.gap + ' 人出现过“' + patterns[1] + '”的误选。';
  if (data.point) return data.point + ' 人出现过“' + patterns[0] + '”的误选。';
  return data.started ? '本课已开始学习，可以准备一次换条件的追问。' : '从本课的 OpenMAIC 讲解中选择开场素材。';
}

export function promptForClass(app, { aggregate, patterns, basis, attention }) {
  const ready = basis || aggregate.gap || aggregate.point;
  const action = () => app.home({ ...app.selected, page: 'planning' });
  const name = attention.pending ? '有一份待审核的备课建议' : attention.watch ? '知点正在观察本课' : null;
  const hint = patternHint(aggregate, patterns, attention);
  return box('agent-banner', glyph('sparkle', 23), box('grow', h('strong', {}, name ?? (ready ? '建议下节课再核对一次' : '准备下节课')),
    p(name ? hint : basis ?? hint, 'muted')),
  button([name ? '查看进展' : '去备课', glyph('arrow', 15)], action, 'secondary'));
}

function classEvidence({ summary: a, basis, patterns, latest }, unit) {
  const signal = a.started ? '首轮 ' + a.started + ' 人开始 · ' + a.completed + ' 人完成 · ' + a.verified + ' 人独立题通过'
    : '尚无作答。将按教学目标和本课讲解准备。';
  const bars = [a.pointCount, a.gapCount].map((n, i) =>
    box('class-signal', box('row apart', p(patterns[i]), h('strong', {}, n + ' 人')),
      h('progress', { max: Math.max(1, a.started), value: n, 'aria-label': patterns[i] })));
  return box('card planning-facts', box('section-heading', title('备课依据'), tag('本班汇总')),
    p(signal, 'muted'), a.started ? bars : p(unit.aim), basis && p(basis, 'evidence-note'),
    latest?.stale && p('班情或课程有更新，请使用当前记录重新生成。', 'notice'));
}

function objective(value) {
  const options = Object.entries(goals).map(([key, [name, hint]]) =>
    h('label', { class: 'objective' },
      h('input', { type: 'radio', name: 'goal', value: key, checked: value === key }),
      box('grow', h('strong', {}, name), h('small', {}, hint))));
  return h('fieldset', { class: 'goal-pick' }, h('legend', {}, '这次想让学生做什么？'), options);
}

function intent(app, value, existing, confirm) {
  const online = app.state.connected && app.state.user.allowInference;
  const badge = online ? tag('DeepSeek 在线', 'green') : tag('使用课包');
  const choice = objective(value);
  const submit = () => confirm(choice.querySelector('input:checked').value);
  const label = existing ? '重新生成' : '生成备课建议';
  const scope = online ? '只发送统计和课程材料，每次最多调用模型 4 次。' : '按课程材料和班情在本地生成建议。';
  return box('card intent', box('row apart', title('备课目标'), badge), choice, box('plan-toolbar',
    box('grow', p(scope, 'muted'), !online && app.state.connected && button('设置在线备课', app.account, 'plain')),
    button([glyph('sparkle', 17), label], submit)));
}

function sourceView(plan) {
  const { source, candidates } = plan;
  const winner = candidates.findIndex(row => row.id === source.id);
  return box('clip-evidence', box('row apart', title('引用的讲解', 3), tag('OpenMAIC')),
    h('strong', {}, source.title + ' · 第 ' + source.id.split('/').at(-1) + ' 段'),
    p(source.text), citedVoice(source.audio, 'metadata'),
    details('检索到的 ' + candidates.length + ' 个片段', candidates.map((item, index) =>
      box('source-line', h('code', {}, item.id), index === winner && tag('已引用', 'green'), h('small', {}, 'BM25 ' + item.score))),
    p('按本课的中文双字词组检索。分数表示词项匹配程度。', 'muted')));
}

function diff(field, from, to) {
  const changed = from !== to;
  return box('change-line', h('small', {}, field), box('change-values',
    changed && h('span', {}, from), changed && glyph('arrow', 15), h('strong', {}, to),
    !changed && h('small', {}, '保持原样')));
}

function revisions({ latest, draft, published, labels }) {
  const { plan } = latest;
  const before = draft ?? published;
  const compare = v => v ? '加入条件对比' : '直接预测';
  return box('plan-diff', h('small', {}, draft ? '与未发布草稿相比' : '与已发布版本 v1.' + published.revision + ' 相比'),
    diff('起始页', labels[before.firstPage], labels[plan.firstPage]),
    diff('探索后', compare(before.compare), compare(plan.compare)),
    before.question && details('当前开场问题', p(before.question)));
}

function tableView({ activity }) {
  if (!activity) return null;
  const focus = activity.view === 'fixed' ? '不变的量' : '发生变化的量';
  return details('查看程序计算的对比表', comparison(activity.table),
    activity.columns?.length && p(focus + ' · ' + activity.columns.join('、'), 'muted') || null, p(activity.prompt));
}

function decisionButtons(app, data, review) {
  const { latest, draft } = data;
  if (latest.status === 'approved') return button(['检查草稿与发布版本', glyph('arrow', 16)], () => app.home({ ...app.selected, page: 'editor' }));
  if (latest.status === 'discarded') return p('这份建议已放弃。课程和草稿保持原样。', 'muted');
  const approve = () => {
    if (!draft) return review('approve');
    showDialog('替换当前草稿？', p('草稿里已有你的编辑。写入后，你可以在课程管理中继续修改再发布。'),
      revisions(data), box('row', button('保留原草稿', () => by('modal').close(), 'secondary'),
        button('确认替换草稿', () => { by('modal').close(); return review('approve'); })));
  };
  return box('plan-toolbar', !latest.stale && button('写入课程草稿', approve),
    button('放弃建议', () => review('discard'), 'secondary'), h('small', {}, '发布前学生看不到改动。'));
}

function resultCard(app, data, review) {
  const { latest: record } = data;
  const { plan, status, fallback, trace } = record;
  const badges = { pending: '待审核', approved: '已写入草稿', discarded: '已放弃' };
  const trigger = record.trigger;
  const focus = trigger && data.patterns[Number(trigger.focus === 'gap')];
  const notice = trigger && p('观察期间，' + trigger.count + ' 名学生出现“' + focus + '”的误选。知点已按这条线索自动备课。', 'evidence-note');
  const fallbackNote = fallback && fallback !== 'local' && p(failureLabel(fallback) + '，以下建议来自本课教案。', 'notice');
  return box('card proposal', box('section-heading', box('row', title('建议的开场问题'), tag(badges[status], status === 'approved' ? 'green' : '')),
    h('small', {}, goals[record.goal][0] + ' · ' + date(trace.at))),
  notice, fallbackNote, p(plan.question, 'proposed-question'),
  status === 'pending' && !record.stale && revisions(data), tableView(plan),
  record.stale && p('这份建议所依据的课程或班情有更新。请重新生成。', 'notice'),
  decisionButtons(app, data, review), sourceView(plan));
}

function stopControl(app, data, job, controller) {
  const button = h('button', { class: 'outline-light', type: 'button' }, '停止备课');
  button.onclick = async () => {
    button.disabled = true;
    try {
      const reply = await api('/teacher/plan/cancel', { ...data, job });
      if (reply.cancelled) controller.abort();
    } catch {
      controller.abort();
    }
  };
  app.abortPlan = () => controller.abort();
  return box('waiting', '正在准备课程…', button);
}

async function runPlan(app, root, request, onStep) {
  const controller = new AbortController();
  const { goal, ...data } = request;
  const stop = stopControl(app, { room: data.room, lesson: data.lesson }, data.job, controller);
  root.append(stop);
  try {
    return await requestPlan({ ...data, goal }, controller.signal, onStep);
  } catch (error) {
    if (root.isConnected) {
      const cancelled = controller.signal.aborted || error.message === '已停止本次备课。';
      notify(cancelled ? '已停止备课。' : (error.status ? error.message : '连接中断，已尝试重新读取建议。'), !cancelled);
      return api('/teacher/planning', { room: data.room, lesson: data.lesson });
    }
  } finally {
    app.abortPlan = null;
    stop.remove();
  }
}

export async function planner(app, unit, data) {
  let state = await api('/teacher/planning', data);
  let selected = state.latest?.goal ?? 'diagnose';
  const root = box('planning');
  let stopMonitor;
  async function reload(watch) {
    if (watch) state.watch = watch;
    else state = await api('/teacher/planning', data);
    draw();
  }
  async function saveWatch(values) {
    try {
      await api('/teacher/watch', { ...data, ...values });
    } finally {
      await reload();
    }
  }
  const generate = async goal => {
    selected = goal;
    const live = [];
    const show = box('live-plan');
    const step = row => {
      live[row.seq - 1] = row;
      show.replaceChildren(planTimeline(null, live));
    };
    root.replaceChildren(box('plan-work', box('card side-stack', title('正在准备「' + unit.title + '」'),
      p(goals[goal][1]), classEvidence(state, unit)), show));
    try {
      state = await runPlan(app, root, { ...data, goal, job: crypto.randomUUID() }, step) ?? state;
    } finally {
      draw();
    }
  };
  async function review(action) {
    try {
      state = await api('/teacher/plan/review', { ...data, job: state.latest.job, action });
      if (action === 'approve') notify('已写入草稿，请到课程管理检查后发布。');
    } catch (error) {
      if (error.status === 409) state = await api('/teacher/planning', data);
      throw error;
    } finally {
      draw();
    }
  }
  function draw() {
    const last = state.latest;
    stopMonitor?.();
    if (state.watch) stopMonitor = monitor(root, data, state.watch, reload);
    const watch = watchPanel(app, state, data, saveWatch);
    const scope = state.watch ? watch : intent(app, selected, last, generate);
    const facts = classEvidence(state, unit);
    const trace = last && planTimeline(last.trace, null, last.plan.model);
    const view = () => app.home({ ...data, page: 'operations' });
    const more = button(['查看智能体运行', glyph('arrow', 16)], view, 'plain');
    root.replaceChildren(box('plan-work',
      box('side-stack', state.watch && scope, last && resultCard(app, state, review), !state.watch && scope),
      box('side-stack', trace, facts, !state.watch && watch, more)));
  }
  draw();
  return root;
}
