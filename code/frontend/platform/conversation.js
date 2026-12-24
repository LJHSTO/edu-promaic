import { api, box, button, by, form, h, notify, p, showDialog, submit, title } from './ui.js';
import { openLibrary } from './library.js';
import { mathEntry, focusQuestion } from './math-entry.js';
import { pageQuestion } from './page-questions.js';
import { lessonQuestionLimit, scrubQuestion, reviewInput } from './guardrails.js';

function showReason(element, block, message, feedback = {}) {
  const label = feedback.label ?? {
    risk: '风险提醒', private: '隐私保护', restricted: '请换一种问法',
    length: '检查字数', missing: '本课暂未收录'
  }[block] ?? '发送失败';
  element.hidden = false;
  element.dataset.type = block;
  element.dataset.level = feedback.level ?? 'info';
  const icon = { missing: 'ⓘ', network: '↻', private: '◈', restricted: '⊘', length: 'ⓘ' }[block] ?? '⚠';
  element.replaceChildren(h('strong', {}, icon + ' ' + label), p(message));
  requestAnimationFrame(() => {
    if (element.isConnected && !element.hidden) element.scrollIntoView({ block: 'nearest' });
  });
}

function markInvalid(field, message) {
  field.setAttribute('aria-invalid', 'true');
  field.focus({ preventScroll: true });
  field.addEventListener('input', () => {
    message.hidden = true;
    if (field.value.length <= lessonQuestionLimit) field.removeAttribute('aria-invalid');
  }, { once: true });
}

export function validate(text, run, message, reasoning = false, app) {
  const result = reviewInput(text, run.summary.lesson, run.messages.length > 0, reasoning);
  if (!result.block) return true;
  showReason(message, result.block, result.message, result);
  const field = message.closest('form')?.querySelector(reasoning ? '[name=rationale]' : '[name=text]');
  if (field) markInvalid(field, message);
  if (!reasoning && field && ['restricted', 'missing'].includes(result.block)) {
    const suggestion = additional[run.summary.lesson][0];
    message.append(button('试问：' + suggestion, () => usePrompt(field, suggestion), 'secondary'));
  }
  offerRecovery(message, result, app, field);
  return false;
}

function offerRecovery(message, result, app, field) {
  if (result.relatedLesson && app) {
    const lesson = result.relatedLesson;
    message.append(button('查看相关课件', () => openLibrary(app, { lesson }), 'secondary'));
  }
  if (result.block === 'private' && field) {
    message.append(button('移除个人信息', () => {
      field.value = scrubQuestion(field.value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      notify('已在本机移除个人信息，请检查剩下的内容。未发送。');
      message.hidden = true;
      field.focus();
      field.select();
    }, 'secondary'));
  }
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
  ], button('清空本轮对话', () => eraseDialog(act, 'all'), 'quiet'));
}

export function enterToSend(e) {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  e.target.form.requestSubmit(e.target.form.querySelector('[type=submit]'));
}

async function deliver(run, act, text, replacing, local, error, app) {
  if (!text.trim()) {
    showReason(error, 'length', '请先写下问题，或选择一个示例。', { label: '还没有问题' });
    markInvalid(error.closest('form').elements.text, error);
    return;
  }
  if (text.length > lessonQuestionLimit) return focusQuestion(error.closest('form').elements.text);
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

function usePrompt(field, value) {
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.focus();
}

export function starterQuestions(run, prompt, hint) {
  const { lesson } = run.summary;
  const page = run.coursePage === 'lecture' && run.slides[run.scene];
  const current = page && pageQuestion(page, lesson);
  if (run.messages.length && !current) return null;
  const options = run.messages.length ? [current] : [current || hint, ...additional[lesson]];
  return box('starters', options.map(text =>
    button(text, () => usePrompt(prompt, text), 'quiet')));
}

export function questionField(hint) {
  const prompt = h('textarea', { name: 'text', rows: 2, 'aria-label': '向知点提问',
    'aria-describedby': 'question-feedback', placeholder: hint, onkeydown: enterToSend });
  prompt.addEventListener('input', () => {
    const issue = prompt.form?.querySelector('.question-alert');
    if (issue) issue.hidden = true;
  });
  return { prompt, ...mathEntry(prompt, 'question-length') };
}

function openReply() {
  const reply = document.querySelector('.companion > .messages > .reply, .beside > .messages > .reply');
  if (!reply) return;
  const source = reply.querySelector('summary');
  if (!source) reply.tabIndex = -1;
  (source ?? reply).focus({ preventScroll: true });
  reply.scrollIntoView({ block: 'nearest' });
}

export function composeQuestion(run, act, app, hint) {
  const { prompt, tools, notice } = questionField(hint);
  const message = h('div', { id: 'question-feedback', hidden: true, role: 'alert', class: 'question-alert' });
  const edit = box('row apart editing', h('small', {}, '正在编辑上一条提问'), button('取消编辑', () => {
    prompt.value = '';
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
    edit.hidden = true;
  }, 'plain'));
  edit.hidden = true;
  const send = local => deliver(run, act, prompt.value, !edit.hidden, local, message, app);
  const model = app.state.connected && app.state.user.allowInference;
  const jump = button('查看刚才的回答', openReply, 'plain jump-answer');
  jump.hidden = true;
  const actions = box('row aside-actions', model && button('仅查课包', () => send(true), 'plain'), submit('发送 ↑'));
  const compose = form(() => send(false), edit, tools, prompt, notice, message,
    box('row apart send-line', jump, actions));
  compose.dataset.pending = '知点正在查阅本课材料…';
  return box('ask', controls(run, act, prompt, edit),
    box('row apart', title('问知点', 3), button(model ? '在线讲解已开' : '课包讲解 · 设置', () => app.settings('ask'), 'plain', { 'data-settings': 'ask' })),
    starterQuestions(run, prompt, hint), compose,
    p('知点只讨论本课，不代答。请勿填写个人信息。Shift + Enter 换行。', 'muted'));
}

// A cancel can reach the server just before its matching submission. Never retry the question itself.
async function stopPending(id, waiting) {
  for (const delay of [0, 240, 680]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    if (!waiting.isConnected) return true;
    if ((await api('/study/cancel', id)).cancelled) return true;
  }
  return false;
}

export function stopping(data, online) {
  const { run, eventId, event } = data;
  if (!['ask', 'next', 'accept', 'redirect'].includes(event.action)) return () => {};
  const panel = event.action === 'ask' && document.querySelector('.ask .send-line');
  const note = p(online ? '正在准备在线讲解…' : '正在查找本课材料…');
  const stop = h('button', { type: 'button', class: 'secondary' }, '停止生成');
  const waiting = box('waiting', note, stop);
  waiting.setAttribute('role', 'status');
  if (panel) {
    panel.querySelector('.aside-actions').hidden = true;
    panel.append(waiting);
    requestAnimationFrame(() => {
      if (waiting.isConnected) waiting.scrollIntoView({ block: 'nearest' });
    });
  } else document.body.append(waiting);
  let requested = false;
  stop.onclick = async () => {
    requested = true;
    clearTimeout(slow);
    stop.disabled = true;
    note.textContent = '正在确认是否已停止…';
    try {
      if (!await stopPending({ run, eventId }, waiting)) {
        note.textContent = '仍在核对进度，可再试一次。';
        stop.disabled = false;
      }
    } catch {
      if (!waiting.isConnected) return;
      note.textContent = '未确认停止，请检查网络后重试。';
      stop.disabled = false;
    }
  };
  const slow = setTimeout(() => {
    note.textContent = online ? '在线讲解还在准备，你可以停止或等待课包接替。' : '还在等待课包回复。你可以停止，或检查网络后继续等待。';
  }, 5000);
  return saved => {
    if (panel) panel.querySelector('.aside-actions').hidden = false;
    clearTimeout(slow);
    waiting.remove();
    if (!requested || !saved) return;
    notify(event.action === 'ask' ? '回复已生成并保存。点“撤回”可以移除这条问答。' :
      '这一步已经完成。你可以收起引导，继续自己做。', false, 9000);
  };
}
