import { api, box, button, by, form, h, notify, p, showDialog, submit, title } from './ui.js';
import { openLibrary } from './library.js';
import { scrubQuestion, reviewInput } from './guardrails.js';

function showReason(element, block, message) {
  const label = {
    risk: '风险提醒', private: '隐私保护', restricted: '请换一种问法',
    length: '检查字数', missing: '本课暂未收录'
  }[block] ?? '发送失败';
  element.hidden = false;
  element.dataset.type = block;
  const icon = { missing: 'ⓘ', network: '↻', private: '◈', restricted: '⊘', length: 'ⓘ' }[block] ?? '⚠';
  element.replaceChildren(h('strong', {}, icon + ' ' + label), p(message));
  requestAnimationFrame(() => {
    if (element.isConnected && !element.hidden) element.scrollIntoView({ block: 'nearest' });
  });
}

export function validate(text, run, message, reasoning = false, app) {
  const result = reviewInput(text, run.summary.lesson, run.messages.length > 0, reasoning);
  if (!result.block) return true;
  showReason(message, result.block, result.message);
  if (result.relatedLesson && app) {
    const lesson = result.relatedLesson;
    message.append(button('查看相关课件', () => openLibrary(app, { lesson }), 'secondary'));
  }
  if (result.block === 'private') {
    const field = message.closest('form')?.querySelector(reasoning ? '[name=rationale]' : '[name=text]');
    if (field) message.append(button('移除个人信息', () => {
      field.value = scrubQuestion(field.value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      notify('已在本机移除个人信息，请检查剩下的内容。未发送。');
      message.hidden = true;
      field.focus();
    }, 'secondary'));
  }
  return false;
}

export function eraseDialog(act, scope) {
  const last = scope === 'last';
  const name = last ? '撤回上一条提问' : '清空本轮对话';
  showDialog(name, p(last ? '将同时删除上一条提问和回复。已经提交的作答不变。' :
    '将清除本轮所有问答并收起引导，其他设备同步生效。作答、帮助次数和教师留言保留。'),
  box('row', button('取消', () => by('modal').close(), 'secondary', { autofocus: true }),
    button('确认' + name, async () => {
      by('modal').close();
      await act({ action: 'erase', scope });
    }, 'plain danger')));
}

function controls(run, act, prompt, edit) {
  if (!run.messages.length) return null;
  const last = run.messages.at(-2);
  const pair = last?.role === 'student' && run.messages.at(-1).role === 'tutor';
  function revise() {
    edit.hidden = false;
    prompt.value = last.text;
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
    prompt.focus();
  }
  return box('conversation-actions', pair && [
    button('编辑', revise, 'quiet'), button('重新讲解', () => act({ action: 'ask', text: last.text, replace: true }), 'quiet'),
    button('撤回', () => eraseDialog(act, 'last'), 'quiet')
  ], button('清空对话', () => eraseDialog(act, 'all'), 'quiet'));
}

export function enterToSend(e) {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  e.target.form.requestSubmit(e.target.form.querySelector('[type=submit]'));
}

async function deliver(run, act, text, replacing, local, error, app) {
  if (!validate(text, run, error, false, app)) return;
  error.hidden = true;
  try {
    await act({ action: 'ask', text, replace: replacing, local });
  } catch (err) {
    if (err.status && err.status < 500) throw err;
    showReason(error, 'network', err.message);
    error.append(p('问题还在本页。联网后重试，会先核对是否已经保存。仍未连上时，可以先用当前页面的课件，稍后再发。'));
    error.append(button('重试发送', () => deliver(run, act, text, replacing, local, error, app), 'secondary'));
  }
}

const additional = {
  values: ['只改点值会改变两侧趋势吗？', '用一组数说明空心点和实心点'],
  functions: ['输入和输出在图像上怎么看？', '能用表格对照一下吗？'],
  integral: ['横轴下方的面积怎么算？', '能举例说明累积量吗？'],
  limits: ['为什么分母为零不能直接代入？', '换个例子比较两侧的数值'],
  sides: ['两侧高度能取平均吗？', '用一张表格说明可以吗？'],
  continuity: ['能补上跳跃间断吗？', '换个例子比较点值和趋势'],
  derivative: ['函数值和变化率有何区别？', '能换个差商的例子吗？'],
  tangent: ['增量要加回哪里？', '用例子说明线性近似'],
  chain: ['求导时外层代入什么？', '能举例说明两层变化率吗？']
};

export function starterQuestions(lesson, prompt, hint) {
  return box('starters', [...additional[lesson], hint].map(text =>
    button(text, () => {
      prompt.value = text;
      prompt.dispatchEvent(new Event('input', { bubbles: true }));
      prompt.focus();
    }, 'quiet')));
}

export function questionField(hint) {
  const prompt = h('textarea', { name: 'text', required: true, rows: 2, maxlength: 160, 'aria-label': '向知点提问',
    placeholder: hint, onkeydown: enterToSend });
  const count = h('small', { 'aria-live': 'off' }, '0 / 160');
  prompt.addEventListener('input', () => {
    count.textContent = prompt.value.length + ' / 160' + (prompt.value.length >= 160 ? ' · 已达上限' : '');
    const issue = prompt.form?.querySelector('.question-alert');
    if (issue) issue.hidden = true;
  });
  return { prompt, count };
}

export function composeQuestion(run, act, app, hint) {
  const { prompt, count } = questionField(hint);
  const message = h('div', { hidden: true, role: 'alert', class: 'question-alert' });
  const edit = box('row apart editing', h('small', {}, '正在编辑上一条提问'), button('取消编辑', () => {
    prompt.value = '';
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
    edit.hidden = true;
  }, 'plain'));
  edit.hidden = true;
  const send = local => deliver(run, act, prompt.value, !edit.hidden, local, message, app);
  const model = app.state.connected && app.state.user.allowInference;
  const compose = form(() => send(false), edit, prompt, message,
    box('row apart', count,
      model && button('仅查课包', () => send(true), 'plain'), submit('发送 ↑')));
  compose.dataset.pending = '知点正在查阅本课材料…';
  return box('ask', controls(run, act, prompt, edit),
    box('row apart', title('问知点', 3), button(model ? '在线讲解已开' : '课包讲解 · 设置', () => app.settings('ask'), 'plain', { 'data-settings': 'ask' })),
    !run.messages.length && starterQuestions(run.summary.lesson, prompt, hint), compose,
    p('知点只讨论本课，不代答。请勿填写个人信息。Shift + Enter 换行。', 'muted'));
}

export function stopping(data, online) {
  const { run, eventId, event } = data;
  if (!['ask', 'next', 'accept', 'redirect'].includes(event.action)) return () => {};
  const note = p('知点正在查阅课包…');
  const stop = h('button', { type: 'button', class: 'secondary' }, '停止');
  const waiting = box('waiting', note, stop);
  waiting.setAttribute('role', 'status');
  let requested = false;
  stop.onclick = async () => {
    requested = true;
    clearTimeout(slow);
    stop.disabled = true;
    note.textContent = '正在确认是否已停止…';
    try {
      const { cancelled } = await api('/study/cancel', { run, eventId });
      if (!cancelled) note.textContent = '正在核对已保存的进度…';
    } catch {
      if (!waiting.isConnected) return;
      note.textContent = '未确认停止，请检查网络后重试。';
      stop.disabled = false;
    }
  };
  const delay = setTimeout(() => document.body.append(waiting), 320);
  const slow = setTimeout(() => {
    note.textContent = online ? '在线讲解还在准备，你可以停止或等待课包接替。' : '还在等待课包回复。你可以停止，或检查网络后继续等待。';
  }, 5000);
  return saved => {
    clearTimeout(delay);
    clearTimeout(slow);
    waiting.remove();
    if (!requested || !saved) return;
    notify(event.action === 'ask' ? '回复已生成并保存。点“撤回”可以移除这条问答。' :
      '这一步已经完成。你可以收起引导，继续自己做。', false, 9000);
  };
}
