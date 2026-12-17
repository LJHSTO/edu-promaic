import { api, box, button, by, check, details, download, form, groupCode, h, input, label, p, selection, showDialog, submit, title } from './ui.js';
import { questionField, starterQuestions, validate } from './conversation.js';
import { citation } from './trace.js';
import { graph } from './graph.js';

const names = { login: '登录', student: '学生注册', teacher: '教师注册', recover: '找回账号' };
const modes = { auto: '按线索主动帮我', ask: '每次先问我', manual: '仅在我求助时回答', off: '暂停练习帮助' };
const goals = { course: '优先完成课堂任务', review: '优先复习到期的内容', independent: '多留时间独立尝试' };
const passwordHint = '10 至 128 个字符，包含字母和数字，避开账号。';
const pass = (name, auto) => input(name, { type: 'password', autocomplete: auto, minlength: 10, maxlength: 128 });
const code = (name, hint) => input(name, { placeholder: hint, autocomplete: 'off', maxlength: 64, spellcheck: 'false' });

export function privacy() {
  showDialog('你的学习记录',
    p('请使用自选账号，不用真名、学号或手机号。不要在提问、笔记和班级留言里写个人信息。'),
    title('谁可以看到', 3),
    p('你的个人进度、私聊和笔记只在自己的学习空间展示。加入班级后，任课教师可查看本班账号、作答选择、时间、干预原因、工具、反馈与独立题结果，并导出汇总。'),
    title('如何使用模型', 3),
    p('开启在线讲解后，系统将本题题干、课包片段、相关学习摘要、主动填写的解题思路、提问和本题最近四条对话交给 DeepSeek 推理。教师备课仅发送班级汇总和课程材料。账号、邀请码、笔记和教师留言不发给模型。'),
    p('停用在线讲解后，仍可使用课包和互动检查。关闭跨课记忆会停止依据旧记录推荐复习，已有记录继续保留。'),
    title('保存与管理', 3),
    p('学习内容在服务器加密保存，供你换设备继续。班级作答和反馈持续保留。自学记录可以在首页的学习记录里删除。对话在你撤回或清空前保留，选填思路只保留判断类别。连续两小时未操作会退出登录。用恢复码重设密码会退出所有旧设备。请妥善保管恢复码，在公用设备上用完请退出。'));
}

function inferenceOption(app, value, teacher) {
  if (!app.state.connected) return p('当前使用课程材料和互动检查。', 'muted');
  const scope = teacher ? '仅发送课包和班级汇总。' : '发送课内材料、学习摘要、选填思路和相关对话。';
  return check('启用 DeepSeek 在线讲解。' + scope, 'allowInference', value);
}

function loginFields(screen) {
  const titles = { student: '班级邀请码（选填）', teacher: '一次性开班码', recover: '账号恢复码' };
  if (screen === 'login') return null;
  if (screen === 'recover') return label(titles.recover, code('recovery', '注册或上次改密时保存的恢复码'));
  const invite = screen === 'student' ? input('code', { placeholder: '可以之后再加入', required: false, autocomplete: 'off', maxlength: 64 }) : code('code', '向课程管理员领取');
  return label(titles[screen], invite);
}

function accessForm(app, screen, changeTab) {
  const student = screen === 'student';
  const register = student || screen === 'teacher';
  const signin = screen === 'login';
  async function finish(data) {
    let result;
    if (register) result = await api('/register', { ...data, role: screen, allowInference: Boolean(data.allowInference) });
    else result = await api('/' + screen, data);
    await app.home();
    if (result.recovery) recoveryPanel(result.recovery, data.handle);
  }
  const action = { login: '进入学习空间  →', student: '创建学生账号  →', teacher: '创建教师账号  →', recover: '重设密码并登录' };
  return form(finish,
    label('账号', input('handle', { autocomplete: 'username', minlength: 4, maxlength: 32,
      placeholder: '字母开头，4 至 32 位', autocapitalize: 'none', spellcheck: 'false', pattern: '[a-zA-Z][A-Za-z0-9_.\\-]{3,31}' }),
    register && '使用昵称或自选编号，请勿填写真实姓名。'),
    loginFields(screen),
    label(screen === 'recover' ? '新密码' : '密码', pass('password', signin ? 'current-password' : 'new-password'), !signin && passwordHint),
    register && inferenceOption(app, false, !student),
    submit(action[screen], 'primary wide'),
    box('row apart', button(signin ? '忘记密码' : '已有账号？登录', () => changeTab(signin ? 'recover' : 'login'), 'plain'),
      button('隐私与记录', privacy, 'plain')));
}

function openCourse() {
  const hint = '点值和极限有什么区别？';
  const { prompt, count } = questionField(hint);
  const output = box('open-result');
  output.setAttribute('aria-live', 'polite');
  const warning = h('div', { class: 'question-alert', role: 'alert', hidden: true });
  const context = { messages: [], summary: { lesson: 'limits' } };
  const question = form(async data => {
    output.replaceChildren();
    if (!validate(data.text, context, warning)) return;
    warning.hidden = true;
    const response = await api('/course/question', data);
    output.replaceChildren(p(response.text), citation(response.source));
  }, starterQuestions('limits', prompt, hint), prompt, warning,
  box('row apart', count, submit('发送 ↑')), output);
  showDialog('先问知点 · 函数值与极限', p('这里可以直接查第一课的材料。每次只看当前问题，不保存对话。登录后可使用六节课、主动检查和学习记录。'), question);
}

export function landing(app) {
  const surface = box('signin');
  function tab(name) {
    const tabs = box('tabs', ...['login', 'student', 'teacher'].map(key =>
      button(names[key], () => tab(key), key === name ? 'active' : 'quiet', { 'aria-pressed': String(key === name) })));
    const heading = { login: '继续学习', student: '创建学生账号', teacher: '创建教师账号', recover: '重设密码' };
    surface.replaceChildren(tabs, title(heading[name]), accessForm(app, name, tab));
  }
  tab('login');
  return box('landing',
    box('front-visual',
      p('微积分  /  翻转课堂', 'kicker'),
      title('只改一个点，', 1), h('div', { class: 'hero-line' }, '极限会变吗？'),
      p('拖动滑块看看。知点会结合你的预测和下一步作答，决定何时帮你核对思路。', 'lead'),
      graph('point', { brief: true, className: 'landing-graph' }),
      button('直接问知点 · 免登录  ↗', openCourse, 'outline-light quick')
    ), surface);
}

function recoveryPanel(key, handle) {
  const formatted = groupCode(key);
  const save = () => download('知点-账号恢复码.txt', ['知点 ProMAIC', location.origin + location.pathname, '账号 ' + handle, '一次性恢复码 ' + formatted, '请离线妥善保管，切勿分享。'].join('\n'));
  showDialog('保存账号恢复码', p('忘记密码时用这串字符找回账号。它只在这里显示一次，请单独妥善保管。'),
    h('code', { class: 'recovery' }, formatted), box('row', button('下载恢复码', save), button('我已保存', () => by('modal').close(), 'secondary')));
}

function passwordForm(handle) {
  return form(async data => {
    const { recovery } = await api('/password', data);
    recoveryPanel(recovery, handle);
  }, h('input', { name: 'username', autocomplete: 'username', value: handle, hidden: true, disabled: true }),
  label('当前密码', pass('current', 'current-password')), label('新密码', pass('password', 'new-password'), passwordHint),
  submit('更新密码并退出其他设备', 'secondary'));
}

export function settings(app) {
  const { user, devices } = app.state;
  const teacher = user.role === 'teacher';
  const prefs = !teacher && [
    label('主动帮助', selection('mode', modes, user.mode), '自动模式会在跨题出现相同误选时先询问，反复卡住时直接提供检查。'),
    label('什么时候提醒', selection('pace', { normal: '正常间隔', 'more-time': '多等一会儿' }, user.pace), '多等一会儿时，至少错两次才提醒，两次提醒至少相隔两分钟。'),
    label('下一步安排', selection('goal', goals, user.goal)),
    check('允许跨课记忆，用以安排复习、联系先修课和调整提醒。', 'memory', user.memory)
  ];
  const save = async values => {
    await api('/settings', {
      mode: values.mode ?? user.mode, pace: values.pace ?? user.pace, goal: values.goal ?? user.goal,
      allowInference: Boolean(values.allowInference), memory: teacher || Boolean(values.memory)
    });
    by('modal').close();
    await app.refresh();
  };
  const reset = () => save({ mode: 'auto', pace: 'normal', goal: 'course', memory: true, allowInference: false });
  showDialog(teacher ? '账号设置' : '学伴设置', form(save, prefs, inferenceOption(app, user.allowInference, teacher),
    box('row', submit('保存设置'), !teacher && button('恢复默认设置', reset, 'secondary'))),
    details('账号与安全 · ' + devices + ' 个有效会话', passwordForm(user.handle), button('退出全部设备', () => app.logout(true), 'plain danger')),
    button('隐私与记录', privacy, 'plain'));
}
