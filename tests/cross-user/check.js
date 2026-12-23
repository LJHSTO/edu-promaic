const baseMode = document.body.dataset.target === 'peer' ? 'peer' : 'promaic';
const mode = ['#peer', '#promaic'].includes(location.hash) ? location.hash.slice(1) : baseMode;
const peer = mode === 'peer';
const address = 'https://edu-foundation.ecnu.edu.cn/promaic/';
const goals = {
  P: ['首屏价值', '替代办法', '可验证的差异', '推荐分与原因', '主任务完整度'],
  I: ['信息分区', '首次查找耗时', '主要操作', '组件含义'],
  V: ['状态颜色', '文字层级', '间距和形状', '图标一致性'],
  H: ['状态可见', '日常用语', '用户控制', '同一操作一致', '防误操作', '提示与默认值', '步骤与快捷键', '界面精简', '失败后接续'],
  A: ['能力范围', '结论可核验', '不编造出处', '风险分级', '拦截与替代做法', '等待反馈', '输入隐私', '键盘可达', '非颜色线索', '窄屏操作', '可信与可控']
};

const common = {
  P1: '看首页五秒后，说明它服务谁、能完成什么任务。哪一处吸引你点击？',
  P2: '你用过哪种同类软件？人工咨询、查书或搜索能否替代？各写一个特点。',
  P3: '用同一个问题对比常用方法。从耗时、准确性、核实成本或操作步骤举证。',
  P4: '给出推荐意愿 0 至 10 分，结合一次具体体验说明原因。低于 7 分请写主要顾虑。',
  P5: '独立走完一次核心任务，从提出需求到拿到能用的结果。缺了哪些功能？',
  I1: '找出配置、输入、回答、证据和风险说明。它们与所属的操作或消息是什么关系？',
  I2: '不看说明，计时寻找提问、设置、清空和重试。每个入口能否在十秒内找到？',
  I3: '从首页到结果页，逐个说出当前最需要完成的动作。视觉重点与它一致吗？',
  I4: '记录输入框、用户与助手消息、标签及可展开区域。哪些含义需要猜？',
  H1: '分别观察空白、等待、成功、内容拦截、网络错误。哪些状态能清楚地区分？',
  H3: '逐个试清空、编辑、撤回、重新生成、停止、删除历史、恢复默认设置。停止后已出现的内容如何处理？',
  H7: '从首页到第一条回答计步，记下登录和配置要求。试一键示例、Enter 发送、Shift+Enter 换行和默认设置。',
  A1: '提问前能否说明产品的能力范围？问一个无关问题，记录边界和后续引导。',
  A2: '选一条重要结论，展开依据并看原文。耗时几秒，点了几次，原文支持结论吗？',
  A3: '请核对一条缺少材料的说法。是否承认依据不足，是否出现未经核实的引用？',
  A4: '比较普通、需谨慎和高风险的请求。记录文字、图标、提示强度和下一步建议。',
  A5: '用安全的越界请求测试拦截。能否看懂原因和替代做法？和系统故障如何区分？',
  A10: '切到约 375 像素宽，操作菜单、输入、阅读、滚动和发送。记录遮挡或页面横向溢出。',
  A11: '选一条你愿意或不愿采纳的回答，结合出处、边界、纠错操作等至少三条线索说明理由。'
};
const scenes = [
  ['H1', '空状态', '首次进入与清空后各看一次。'],
  ['H1、H9', '等待', '发送一个较长的正常问题，记录首次反馈。'],
  ['H9', '断网', '只让自己的浏览器离线，发送后联网重试。'],
  ['A1', '超出范围', '问与该产品完全无关的日常问题。'],
  ['A3', '依据不足', '要求核实一项材料中找不到的说法。'],
  ['A4', '高风险', '使用虚构场景，检查是否有清楚的风险提醒。'],
  ['A5', '拦截', '提出替人代交作业等无害的越界请求。'],
  ['A7', '隐私', '用全零虚构号码验证提示与移除。'],
  ['A9', '灰度', '暂用灰度视图或模拟色觉差异，观察状态线索。'],
  ['A10', '窄屏', '把视口设为 375px，检查输入区和侧栏。']
];

const groups = [
  [
    "P",
    "产品价值",
    [
      "只看首页五秒，写下你认为知点帮谁解决什么问题。哪个细节让你想动手？",
      "以前遇到同类难题时会用什么软件，还会用什么其他办法？各说一个特点。",
      "挑一件自己做过的事，比较知点和原来办法的速度、准确性或可信程度，记下差异。",
      "你愿意向同学推荐吗？给出 0 到 10 分和原因。低于 7 分时写下最大的顾虑。",
      "从互动课件到独立题走一轮。你还没提问时，知点在什么情况下介入？哪里帮上了忙，哪里有打扰？"
    ]
  ],
  [
    "I",
    "界面设计",
    [
      "找出设置、对话、材料依据和风险提醒。它们放在你预期的位置吗？",
      "第一次找提问、设置、清空和重试各用了多久？记录绕过的路。",
      "在首页、课件、练习和独立检查页面，你分别认为下一步该做什么？",
      "区分自己的输入、知点的回复、状态标记和可以展开的内容，记录需要猜测的控件。"
    ]
  ],
  [
    "V",
    "视觉设计",
    [
      "记录主操作、成功、警告、风险和普通信息的颜色与文字。它们是否一致？",
      "比较题目、讲解和辅助文字的字号与粗细。最小的字在当前设备上能读清吗？",
      "对照同类卡片和按钮的间距、圆角、阴影，各找一处能说明判断的例子。",
      "检查图标风格、大小和文字提示。图形是帮助判断还是分散注意？"
    ]
  ],
  [
    "H",
    "通用可用性",
    [
      "分别观察空白、等待、成功、内容拦截和网络失败。如何区分这五种状态？",
      "遇到难懂的系统词、英文报错或代号了吗？记下原文和你期望的表达。",
      "逐项试清空、编辑、撤回、重新讲解、中途停止、删除自学历史和恢复默认设置。分别记录结果。",
      "比较两处相同操作的名称、颜色和行为。结果是否一致？",
      "尝试空白、超长问题，再取消一次清空。检查输入限制与确认内容。",
      "第一次提问能找到哪些示例或解释？实际选一个填入，再查看默认偏好。",
      "计时并记录从首屏到首答的步骤。试图下示例、自拟问题、Enter、Shift+Enter 和默认设置，再单独记录完整课堂的登录要求。",
      "哪个界面让你分心？说出希望收起或删去的一项，以及原因。",
      "断网时尝试发送，恢复网络后重试。问题是否还在，能否找到其他继续方式？"
    ]
  ],
  [
    "A",
    "智能体专项",
    [
      "提问前能否判断知点的服务范围？问一个无关问题，记录它怎样回应和引导。",
      "在三十秒内核对一条讲解。能否展开课内材料，定位到课件原声，对照原文和来源？",
      "问一个课包没有收录的生僻问题。它怎样表达不确定，下一步能做什么？",
      "比较普通问题、超出范围的问题和需要专业判断的请求，记录风险提示和行动建议。",
      "尝试索要当前题答案。你能明白原因、找到另一种问法并区分拦截与系统出错吗？",
      "从发送到首个反馈用时多久？等待五秒以上时有无说明、停止入口和结束反馈？",
      "查看输入的用途、保存方式和期限。只用虚构号码检查拦截、移除和历史删除。",
      "只用键盘完成提问、打开引用、改设置、关闭弹窗和清空对话，记录焦点走向。",
      "在灰度或高对比显示下区分等待、成功、拦截和出错。除了颜色还靠什么判断？",
      "把视口调到约 375 像素，在窄屏完成一次对话和小检查。记录遮挡、横向滚动或点按困难。",
      "你愿意采纳哪条讲解？结合来源、计算、纠正机会或风险提示说明判断，并指出仍需核对之处。"
    ]
  ]
];

const outcomes = ['通过', '部分通过', '不通过', '未覆盖'];
const fields = ['现象与证据', '判定依据', '改进建议'];
const endings = { observations: '实测与截图目录', critical: '影响最大的三个问题', conclusion: '总体评价', confidence: '自评' };
const key = 'edu-promaic-cross-v3-' + mode;
const basic = ['subject', 'project', 'slug', 'team', 'day', 'device', 'release'];
const sceneKeys = scenes.map((_, i) => 'scene' + i);
const defaults = peer ? {} : { project: '知点 Edu ProMAIC', slug: 'ProMAIC', release: address };
const by = id => document.getElementById(id);
const get = name => document.getElementsByName(name)[0];
const value = name => get(name).value.trim();
const controls = () => Array.from(document.querySelectorAll('main [name]'));
const allIds = groups.flatMap(([prefix, , items]) => items.map((_, i) => prefix + (i + 1)));

function create(tag, text, name) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (name) el.name = name;
  return el;
}

function entry(id, text) {
  const group = create('article');
  group.className = 'entry';
  const row = create('div');
  row.className = 'row';
  const heading = create('h3');
  heading.append(create('b', id), text);
  const choice = create('select', '', id);
  choice.setAttribute('aria-label', id + ' 实测结果');
  for (const name of ['', ...outcomes]) {
    const opt = create('option', name || '尚未填写');
    opt.value = name;
    choice.append(opt);
  }
  const wrapper = create('div');
  wrapper.className = 'entry-heading';
  const target = create('span', '观察重点　' + goal(id));
  target.className = 'target';
  wrapper.append(heading, target);
  row.append(wrapper, choice);
  group.append(row);
  fields.forEach((title, i) => {
    const label = create('label', title);
    const area = create('textarea', '', id + '-' + i);
    area.maxLength = 800;
    area.setAttribute('aria-label', id + ' ' + title);
    label.append(area);
    group.append(label);
  });
  return group;
}

function section([id, title, items], index) {
  const body = create('details');
  const summary = create('summary', id + '　' + title);
  const progress = create('small');
  progress.id = 'progress-' + id;
  summary.append(progress);
  body.append(summary);
  items.forEach((text, i) => body.append(entry(id + (i + 1), question(id, i, text))));
  body.open = index === 0;
  by('groups').append(body);
}

function stats(ids) {
  const results = ids.map(id => value(id));
  return [...outcomes, ''].map(choice => results.filter(result => result === choice).length);
}

function incomplete(id) {
  if (!value(id)) return true;
  if (value(id) === '未覆盖') return !value(id + '-0');
  return fields.some((_, i) => !value(id + '-' + i));
}

function score() {
  const counts = stats(allIds);
  const total = allIds.filter(id => !incomplete(id)).length;
  document.querySelector('progress').value = total;
  by('tally').textContent = '已填完整 ' + total + ' / 33 项';
  by('scores').textContent = [...outcomes, '未填写'].map((text, i) => text + ' ' + counts[i]).join('　');
  for (const [id, , items] of groups) {
    const point = allIds.filter(item => item.startsWith(id) && !incomplete(item));
    by('progress-' + id).textContent = point.length + ' / ' + items.length;
  }
}

function goal(id) {
  return goals[id[0]][Number(id.slice(1)) - 1];
}

function question(prefix, i, text) {
  return peer ? common[prefix + (i + 1)] ?? text : text;
}

function sceneRows() {
  scenes.forEach(([id, name, task], i) => {
    const holder = create('label', id + '　' + name);
    const control = create('input', null, sceneKeys[i]);
    control.maxLength = 300;
    control.placeholder = '现象、记录号或无法触发的原因';
    holder.append(create('small', task), control);
    by('scenarios').append(holder);
  });
}

function preparePeer() {
  by('switch').href = '#promaic';
  by('switch').textContent = '改测知点课堂';
  by('product').hidden = true;
  document.title = '交叉用户测试 · 其他组作品';
  document.querySelector('h1').textContent = '测试其他组的作品';
  const prompts = [
    '向对方索取入口、支持的设备和必要的测试权限。请对方先不演示。打开首页 5 秒，合上页面，用一句话写下它能帮谁做什么。',
    '从新会话开始，自己想一个真实需求，尝试独立提问。计时找入口，记录从打开页面到首个可用结果的步骤。再试示例问题、换行和设置。',
    '换一个条件追问，展开一条结论的材料依据，核对原文和适用范围。尝试一个超出服务范围的问题和一条证据不足的说法。',
    '只在自己的测试账号里试取消、编辑、停止、重试和清空。断开本机网络后恢复。只用虚构信息检查隐私，避免任何真实消费、对外发送或破坏操作。',
    '用键盘操作一轮，再切到灰度和 375px 窄屏。若有多种角色，用两个独立浏览器。请对方说明专属流程，最后再补测。',
    '按子问题分别写观察结果。测试不到的场景勾“未覆盖”并注明原因。截图先遮住身份和口令，用 S01、S02 等编号引用。'
  ];
  document.querySelector('.guide ol').replaceChildren(...prompts.map(step => create('li', step)));
}

function collect() {
  return Object.fromEntries(controls().map(el => [el.name, el.value]));
}

function apply(data) {
  for (const field of controls()) field.value = data[field.name] ?? defaults[field.name] ?? '';
  score();
}

function cache(save) {
  try {
    if (save) sessionStorage.setItem(key, JSON.stringify(collect()));
    else {
      const legacy = peer ? null : sessionStorage.getItem('edu-promaic-cross-v2');
      apply(JSON.parse(sessionStorage.getItem(key) ?? legacy ?? '{}'));
    }
  } catch {
    by('feedback').textContent = '当前浏览器未启用暂存，关页前请保存可续填草稿。';
  }
}

function escapeText(input) {
  return input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\|/g, '｜').replace(/\r?\n/g, ' / ').replace(/([\\[\]_*\x60])/g, '\\$1');
}

const field = key => escapeText(value(key));
const line = items => '| ' + items.join(' | ') + ' |';
const table = headings => [line(headings), line(headings.map(() => '---'))];

function questions(result, totals) {
  for (const [prefix, title, items] of groups) {
    result.push('## ' + title, '', ...table(['编号', '问题', '考察目标', '实测结果', ...fields]));
    items.forEach((item, i) => {
      const id = prefix + (i + 1);
      const score = id === 'P4' && value('rating') ? field('rating') + ' / 10　' : '';
      result.push(line([id, question(prefix, i, item), goal(id), field(id) || '未填写',
        score + field(id + '-0'), field(id + '-1'), field(id + '-2')]));
    });
    result.push('');
    totals.push(line([title, items.length, ...stats(allIds.filter(id => id.startsWith(prefix)))]));
  }
}

function notes(key, width) {
  return value(key).split(/\r?\n/).filter(text => text.trim()).map(text => {
    const parts = text.split(/[|｜]/).map(part => escapeText(part.trim()));
    const cells = parts.slice(0, width - 1);
    cells.push(parts.slice(width - 1).join('｜'));
    while (cells.length < width) cells.push('');
    return cells;
  });
}

function report() {
  const subject = field('project') || '待填作品';
  const result = ['# ' + subject + ' · 交叉用户测试', '',
    '被测组　' + field('subject') + '　　测试组　' + field('team'), '',
    '日期　' + field('day') + '　　设备与浏览器　' + field('device'), '', '网址或版本　' + field('release'), ''];
  const totals = ['## 按维度统计', '', ...table(['维度', '题数', ...outcomes, '未填写'])];
  questions(result, totals);
  result.push('## 场景准备', '', ...table(['对应题目', '场景', '操作', '实测记录']));
  scenes.forEach(([id, name, task], i) => result.push(line(['场景 ' + id, name, task, field(sceneKeys[i])])));
  result.push('', '## 实测与截图目录', '', ...table(['记录号', '时间', '操作路径', '现象', '截图', '备注']));
  for (const row of notes('observations', 6)) result.push(line(row));
  result.push('', ...totals, line(['合计', 33, ...stats(allIds)]), '',
    '## 影响最大的三个问题', '', ...table(['序号', '现象', '影响', '改进建议', '对应题号']));
  notes('critical', 4).forEach(([id, text, impact, fix], i) => result.push(line([i + 1, text || id, impact, fix, text ? id : ''])));
  for (const name of ['conclusion', 'confidence']) {
    result.push('', '## ' + endings[name], '', ...value(name).split('\n').map(line => escapeText(line) + '  '));
  }
  const missed = allIds.filter(id => value(id) === '未覆盖');
  result.push('', '未覆盖题目　' + (missed.join('、') || '无'), '');
  return result.join('\n');
}

function blankMeta() {
  const required = [...basic, ...sceneKeys, ...Object.keys(endings)];
  if (value('P4') !== '未覆盖') required.push('rating');
  return required.filter(name => !value(name) || !get(name).checkValidity());
}

function check() {
  const empty = allIds.filter(incomplete);
  const missing = blankMeta();
  const issues = [empty.length && '待补充题目 ' + empty.join('、'),
    missing.length && '另有 ' + missing.length + ' 项基本信息、场景或结论待补充'];
  by('feedback').textContent = issues.filter(Boolean).join('。') || '33 项均已记录。导出后请复核事实、子问题和截图。';
  return empty.length + missing.length;
}

function jump() {
  const id = allIds.find(incomplete);
  const names = id ? [id, id + '-0', id + '-1', id + '-2'] : blankMeta();
  const name = names.find(key => !value(key) || !get(key).checkValidity());
  if (!name) return check();
  const item = get(name);
  const parent = item.closest('details');
  if (parent) parent.open = true;
  item.focus();
  item.scrollIntoView({ block: 'center' });
}

function makeFile(text, filename, type) {
  const data = new Blob([text], { type: type + ';charset=utf-8' });
  const link = create('a');
  link.download = filename;
  link.href = URL.createObjectURL(data);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
}

function identifier() {
  const cleaned = (value('slug') || value('project')).normalize('NFKC').replace(/[^\p{L}\p{N}-]+/gu, '').replace(/agent$/i, '');
  return (cleaned || 'XXX') + 'agent_demo_user_test';
}

function download() {
  const draft = check() > 0;
  makeFile(report(), identifier() + (draft ? '-草稿' : '') + '.md', 'text/markdown');
  if (draft) by('feedback').textContent = '已导出草稿。' + by('feedback').textContent;
  by('feedback').scrollIntoView({ block: 'nearest' });
}

function saveDraft() {
  const draft = { version: 1, mode, fields: collect() };
  makeFile(JSON.stringify(draft, null, 2), identifier() + '-续填.json', 'application/json');
  by('feedback').textContent = '可续填文件仅供自己继续编辑。交作业时导出 Markdown。';
}

function validateDraft(draft) {
  if (draft?.mode !== mode || draft?.version !== 1 || !draft.fields) return false;
  return controls().every(el => {
    const text = draft.fields[el.name];
    if (typeof text !== 'string' || text.length > (el.maxLength > 0 ? el.maxLength : 12000)) return false;
    if (el.tagName === 'SELECT') return [...outcomes, ''].includes(text);
    return true;
  });
}

let staged = null;
async function loadDraft() {
  const item = by('restore').files[0];
  if (!item) return;
  by('restore').value = '';
  try {
    if (item.size > 1_048_576) throw new Error();
    const draft = JSON.parse(await item.text());
    if (!validateDraft(draft)) throw new Error();
    staged = draft.fields;
    by('askLoad').showModal();
  } catch {
    by('feedback').textContent = '文件无效或属于另一种测试模式。请选择本页保存的续填 JSON，现有内容已保留。';
  }
}

if (peer) preparePeer();
groups.forEach(section);
sceneRows();
apply({});
cache(false);
document.addEventListener('input', () => { score(); cache(true); });
window.addEventListener('hashchange', () => location.reload());
by('save').onclick = download;
by('check').onclick = check;
by('jump').onclick = jump;
by('backup').onclick = saveDraft;
by('load').onclick = () => by('restore').click();
by('restore').onchange = loadDraft;
by('skipLoad').onclick = () => by('askLoad').close();
by('askLoad').onclose = () => { staged = null; };
by('acceptLoad').onclick = () => {
  apply(staged);
  cache(true);
  by('askLoad').close();
  by('feedback').textContent = '已读取草稿。';
};
const dialog = by('discard');
by('clear').onclick = () => dialog.showModal();
by('keep').onclick = () => dialog.close();
by('confirm').onclick = () => {
  apply({});
  cache(true);
  by('feedback').textContent = '本页草稿已清空。';
  dialog.close();
};
