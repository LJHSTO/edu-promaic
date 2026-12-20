import { glyph } from './symbols.js';
import { graph } from './graph.js';
import { api, box, button, by, check, details, download, form, groupCode, h, input, label, p, showDialog, submit, title } from './ui.js';

const names = { login: '登录', student: '学生注册', teacher: '教师注册', recover: '找回账号' };
const passwordHint = '10 至 128 个字符，包含字母和数字，避开账号。';
function pass(name, auto) {
  const field = input(name, { type: 'password', placeholder: auto === 'current-password' ? '请输入密码' : '设置新密码',
    autocomplete: auto, minlength: 10, maxlength: 128 });
  const toggle = h('button', { type: 'button', class: 'quiet reveal-password', 'aria-label': '显示密码' }, glyph('view', 18));
  toggle.onclick = () => {
    const show = field.type === 'password';
    field.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
    toggle.replaceChildren(glyph(show ? 'hide' : 'view', 18));
  };
  return box('password-entry', field, toggle);
}
const code = (name, hint) => input(name, { placeholder: hint, autocomplete: 'off', maxlength: 64, spellcheck: 'false' });

export function privacy() {
  showDialog('你的学习记录',
    p('请使用自选账号，不用真名、学号或手机号。不要在提问、笔记和班级留言里写个人信息。'),
    title('谁可以看到', 3),
    p('你的个人进度、私聊和笔记只在自己的学习空间展示。加入班级后，任课教师可查看本班账号、作答选择、时间、干预原因、工具、反馈、独立题结果及已完成回访的两项选择，并导出汇总。投屏只展示一道新例题。教师还能查看本班最近 30 天的智能体运行记录，包括执行步骤、课件编号、耗时和模型用量。运行记录不含私聊与笔记。'),
    title('如何使用模型', 3),
    p('开启在线讲解后，系统将本题题干、课包片段、相关学习摘要、主动填写的解题思路、提问和本题最近四条对话交给 DeepSeek 推理。教师备课仅发送班级汇总和课程材料。账号、邀请码、笔记和教师留言不发给模型。'),
    p('在线讲解每个账号每分钟最多 6 次，自学和班级分别为每天 6 次和 36 次。停用或达到使用上限后，仍可使用课包和互动检查。每轮模型调用单独计次，一次在线备课最多调用 4 次。直接调整取样间隔不占在线次数。关闭跨课记忆会停止依据旧记录推荐复习，已有记录继续保留。'),
    title('保存与管理', 3),
    p('学习内容在服务器加密保存，供你换设备继续。班级作答、回访与反馈持续保留。收藏默认仅本人可见，取消收藏后从个人资料库移除。自学记录可以在首页的学习记录里删除。对话在你撤回或清空前保留，选填思路只保留判断类别。连续两小时未操作会退出登录。用恢复码重设密码会退出所有旧设备。请妥善保管恢复码，在公用设备上用完请退出。'));
}

export function inferenceOption(app, value, teacher) {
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
      placeholder: register ? '字母开头，4 至 32 位' : '请输入账号', autocapitalize: 'none', spellcheck: 'false', pattern: '[a-zA-Z][A-Za-z0-9_.\\-]{3,31}' }),
    register && '使用昵称或自选编号，请勿填写真实姓名。'),
    loginFields(screen),
    label(screen === 'recover' ? '新密码' : '密码', pass('password', signin ? 'current-password' : 'new-password'), !signin && passwordHint),
    register && inferenceOption(app, false, !student),
    submit(action[screen], 'primary wide'),
    box('row apart', button(signin ? '忘记密码' : '已有账号？登录', () => changeTab(signin ? 'recover' : 'login'), 'plain'),
      button('隐私与记录', privacy, 'plain')));
}

export function landing(app) {
  const surface = box('signin');
  function tab(name) {
    const tabs = box('tabs', ...['login', 'student', 'teacher'].map(key =>
      button(names[key], () => tab(key), key === name ? 'active' : 'quiet', { 'aria-pressed': String(key === name) })));
    const heading = { login: '进入微积分课堂', student: '创建学生账号', teacher: '创建教师账号', recover: '重设密码' };
    const intro = { login: '知点对照你的预测和作答，发现疑点时先问你。', student: '加入老师的班级，或从自主学习开始。', teacher: '凭一次性开班码注册，创建和管理班级。', recover: '输入账号和注册时保存的恢复码。' };
    surface.replaceChildren(title(heading[name], 1), p(intro[name], 'access-description'), tabs, accessForm(app, name, tab));
  }
  tab('login');
  return box('landing', surface, introduction());
}

export function welcomeLinks() {
  const guide = h('a', { class: 'analysis-link', href: './trace.html#architecture' }, h('span', {}, '智能体'), '工作原理');
  const film = h('a', { class: 'film-link', target: '_blank', rel: 'noopener noreferrer',
    href: 'https://edu-foundation.ecnu.edu.cn/promaic/intro.mp4?v=2', title: '在新标签页观看产品介绍' },
  glyph('play', 16), '产品介绍', h('span', {}, '02:20'));
  return h('nav', { class: 'entry-links', 'aria-label': '了解知点' }, guide, film);
}

function exploreLimit(plot, readout, caption) {
  const left = h('b', {}, '1.99'), right = h('b', {}, '2.01');
  const l = h('small', {}, 'x = 0.99'), r = h('small', {}, 'x = 1.01');
  const cell = (name, data) => box('reading-cell', name, data);
  function closer() {
    const fine = left.textContent === '1.99';
    const places = fine ? 3 : 2;
    const step = 10 ** -places;
    l.textContent = 'x = ' + (1 - step).toFixed(places);
    r.textContent = 'x = ' + (1 + step).toFixed(places);
    left.textContent = (2 - step).toFixed(places);
    right.textContent = (2 + step).toFixed(places);
    zoom.textContent = fine ? '回到原来的间隔' : '再靠近一点呢？';
    caption.textContent = '两侧按 x + 1 计算，得到 ' + left.textContent + ' 和 ' + right.textContent + '。中间的点值仍是 ' + readout.textContent + '。';
  }
  const zoom = button('再靠近一点呢？', closer, 'plain');
  const why = button('为什么极限不变？', () => {
    const value = plot.querySelector('input').value;
    caption.textContent = 'f(1) 现在是 ' + value + '。只要 x 还没到 1，左右两边都用 x + 1。x 越接近 1，函数值就越接近 2。';
  }, 'plain');
  return [box('entry-readings', cell(l, left), cell(h('small', {}, 'x = 1'), readout), cell(r, right)),
    box('row figure-actions', zoom, why)];
}

function introduction() {
  const readout = h('b', {}, '4');
  const caption = h('p', { class: 'live-caption', 'aria-live': 'polite' }, '试着上下拖动橙色点，留意它左右的读数。');
  const plot = graph('value', { brief: true, className: 'welcome-plot' });
  const slider = plot.querySelector('input');
  slider.addEventListener('input', () => {
    readout.textContent = slider.value;
    caption.textContent = slider.value === '2' ? '这个位置上，点值恰好和两侧趋近的高度相同。'
      : '点值现在是 ' + slider.value + '。左右两列没有变，两侧仍趋近 2。';
  });
  return h('section', { class: 'entry-lesson', 'aria-label': '函数值与极限互动图' },
    box('aside-heading', h('span', {}, '微积分'), h('i'), '函数值与极限'),
    title('只改一个点，极限会变吗？'),
    box('entry-demo', box('row apart', h('span', { class: 'equation' }, 'f(x) = x + 1　 (x ≠ 1)'), h('small', {}, '从两侧靠近 1')),
      plot, exploreLimit(plot, readout, caption)),
    box('row entry-caption', glyph('sparkle', 20), caption));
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
  const save = async values => {
    await api('/settings', { mode: user.mode, goal: user.goal, pace: user.pace, memory: user.memory,
      allowInference: Boolean(values.allowInference) });
    by('modal').close();
    await app.refresh();
  };
  showDialog('账号设置', p(user.handle + ' · ' + (teacher ? '教师' : '学生')),
    teacher && form(save, inferenceOption(app, user.allowInference, true), submit('保存设置')),
    !teacher && button('帮助偏好', () => { by('modal').close(); return app.settings(); }, 'secondary'),
    details('账号与安全 · ' + devices + ' 个有效会话', passwordForm(user.handle), button('退出全部设备', () => app.logout(true), 'plain danger')),
    box('row apart', button('隐私与记录', privacy, 'plain'), button('退出当前账号', () => app.logout(false), 'plain danger')));
}
