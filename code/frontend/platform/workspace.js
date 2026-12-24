import { openLibrary, protectedTask } from './library.js';
import { box, button, by, h, input, logo, p, showDialog, tag } from './ui.js';
import { privacy, welcomeLinks } from './auth.js';
import { glyph } from './symbols.js';

const student = [
  ['home', 'grid', '我的课程'], ['reviews', 'clock', '复习计划'], ['notes', 'note', '我的笔记'], ['history', 'chart', '学习记录'], ['prefs', 'settings', '帮助偏好']
];
const teacher = [
  ['home', 'chart', '学习概览'], ['replay', 'play', '过程回放'],
  ['planning', 'sparkle', '智能备课'], ['editor', 'book', '课程管理'], ['operations', 'nodes', '智能体运行'], ['account', 'settings', '账号设置']
];
export const milestones = ['概念与讲解', '图形探索', '解释与练习', '独立检查', '学习回顾'];

export function stageOf(run) {
  if (!run) return -1;
  const later = { practice: 2, verification: 3, complete: 4 };
  return later[run.summary.phase] ?? (run.coursePage === 'lecture' ? 0 : 1);
}

function courseRail(app, run) {
  const { catalog, plan } = app.state;
  const id = run?.summary.lesson ?? plan?.recommendation?.lesson ?? app.selected.lesson;
  const unit = catalog.find(row => row.id === id);
  if (!unit) return null;
  if (app.state.user.role === 'teacher') {
    const selected = app.state.rooms.find(room => room.id === app.selected.room);
    if (!selected) return null;
    return box('rail-course', p('当前课节'), h('strong', {}, unit.title), h('p', { class: 'current-room' }, selected.name));
  }
  const stage = stageOf(run);
  const timeline = h('ol', { class: 'rail-steps' }, milestones.map((text, i) =>
    h('li', { class: i < stage ? 'finished' : '', 'aria-current': i === stage ? 'step' : null },
      i < stage ? glyph('check', 14) : h('span'), text)));
  return box('rail-course', p('当前课程'), h('strong', {}, unit.title), timeline);
}

function openPanel(app, id) {
  document.body.classList.remove('menu-open');
  if (id === 'account') return app.account();
  if (id === 'prefs' && app.current) return app.settings();
  return app.home({ ...app.selected, page: id });
}

function sidebar(app, run, menu, active) {
  const { user } = app.state;
  const teaching = user.role === 'teacher';
  const home = () => openPanel(app, 'home');
  const navigation = menu.map(([id, icon, name]) =>
    button([glyph(icon, 19), name], () => openPanel(app, id), 'rail-item', { 'aria-current': active === id ? 'page' : null }));
  return h('nav', { class: 'rail', 'aria-label': '工作台', id: 'workspace-nav' },
    button(logo(), home, 'brand-button', { 'aria-label': '知点 Edu ProMAIC 首页' }),
    box('rail-scroll', p(teaching ? '教师空间' : '个人学习空间', 'rail-caption'), navigation, courseRail(app, run)),
    box('rail-foot', button([h('span', { class: 'profile-letter' }, teaching ? '师' : '学'), teaching ? '教师账号' : '学生账号'], app.account, 'rail-item'),
      button([glyph('leave', 17), '退出'], () => app.logout(false), 'rail-item exit')));
}

function browse(app, search) {
  const list = box('catalog-hit-list');
  const query = input('query', { type: 'search', required: false, placeholder: '输入课程、单元或关键词', 'aria-label': '搜索课程', autocomplete: 'off' });
  const { catalog, user, plan } = app.state;
  function visit(id) {
    by('modal').close();
    if (user.role === 'teacher') return app.home({ ...app.selected, lesson: id, page: 'editor' });
    const items = plan.items.filter(item => item.lesson === id && item.active);
    const chosen = items.find(item => item.room === app.selected.room) ?? items[0];
    return app.start(id, chosen.room);
  }
  function update() {
    const needle = query.value.trim().toLowerCase();
    const results = catalog.filter(item => [item.title, item.aim, item.module].join(' ').toLowerCase().includes(needle));
    list.replaceChildren(...results.map(item => button([
      box('grow', h('strong', {}, item.title), h('small', {}, item.aim)), tag('单元 ' + item.unit), glyph('arrow')
    ], () => visit(item.id), 'history-row')));
    if (!results.length) list.append(p('没有匹配的课节，试试“极限”或“导数”。', 'empty'));
  }
  query.oninput = update;
  update();
  showDialog(search ? '搜索课程' : '课程资料', query, list);
  if (search) query.focus();
}

function mobileNav() {
  const buttonNode = h('button', { type: 'button', class: 'quiet menu-button', 'aria-label': '展开导航',
    'aria-controls': 'workspace-nav', 'aria-expanded': 'false' }, glyph('menu', 22));
  const shade = h('button', { class: 'mobile-shade', 'aria-label': '收起导航', type: 'button' });
  const toggle = () => {
    const open = document.body.classList.toggle('menu-open');
    buttonNode.setAttribute('aria-expanded', String(open));
    if (open) by('workspace-nav').querySelector('button').focus();
    else buttonNode.focus();
  };
  buttonNode.onclick = shade.onclick = toggle;
  return { buttonNode, shade };
}

function headerBar(app, name, teaching) {
  const { buttonNode, shade } = mobileNav();
  const { user } = app.state;
  const protectedNow = protectedTask(app.active);
  return box('desk-bar', shade, buttonNode,
    box('crumbs', glyph('book', 19), h('span', {}, teaching ? '教学工作台' : '学习工作台'), h('i', {}, '/'), h('strong', {}, name)),
    box('desk-tools', !protectedNow && button(glyph('search', 18), () => browse(app, true), 'quiet', { 'aria-label': '搜索课程' }),
      !protectedNow && button([glyph('book', 17), h('span', {}, '课程资料')], () => openLibrary(app), 'quiet resources', { 'aria-label': '课程资料' }),
      button([h('span', { class: 'handle' }, user.handle), h('span', { class: 'profile-letter' }, teaching ? '师' : '学')],
        app.account, 'profile-button quiet', { title: '管理我的账号' })));
}

export function shell(app, run) {
  const { user } = app.state;
  document.body.classList.toggle('anonymous', !user);
  document.body.classList.remove('menu-open');
  by('footer').replaceChildren(box('footer-inner', p('知点 Edu ProMAIC  ·  微积分翻转课堂'), button('隐私与记录', privacy, 'plain')));
  if (!user || user.security.restricted) return by('header').replaceChildren(box('header-inner', logo(), welcomeLinks()));
  const teaching = user.role === 'teacher';
  const menu = teaching ? teacher : student;
  const active = app.selected.page ?? 'home';
  const label = run?.title ?? menu.find(([id]) => id === active)?.[2] ?? menu[0][2];
  by('header').replaceChildren(sidebar(app, run, menu, active), headerBar(app, label, teaching));
}
