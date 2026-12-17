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
      "从首页到第一条回复点了几次？试 Enter 发送、Shift+Enter 换行，记录登录及配置要求。",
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
const key = 'edu-promaic-cross-v2';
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
  row.append(heading, choice);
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
  items.forEach((text, i) => body.append(entry(id + (i + 1), text)));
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
  const total = 33 - counts[4];
  document.querySelector('progress').value = total;
  by('tally').textContent = '已记录 ' + total + ' / 33 项';
  by('scores').textContent = [...outcomes, '未填写'].map((text, i) => text + ' ' + counts[i]).join('　');
  for (const [id, , items] of groups) {
    const point = stats(allIds.filter(key => key.startsWith(id)));
    by('progress-' + id).textContent = (items.length - point[4]) + ' / ' + items.length;
  }
}

function storage(action) {
  try {
    if (action === 'save') {
      const state = Object.fromEntries(controls().map(el => [el.name, el.value]));
      sessionStorage.setItem(key, JSON.stringify(state));
    } else {
      const draft = JSON.parse(sessionStorage.getItem(key) || '{}');
      controls().forEach(el => { el.value = draft[el.name] ?? ''; });
    }
  } catch {
    by('feedback').textContent = '当前浏览器未启用暂存，请在关页前导出。';
  }
}

function escapeText(input) {
  return input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\|/g, '｜').replace(/\n/g, ' / ').replace(/([\\[\]_*\x60])/g,'\\$1');
}

function report() {
  const field = key => escapeText(value(key));
  const result = ['# 知点 ProMAIC 交叉用户测试', '', '测试组代号　' + field('team'), '', '日期　' + field('day') + '　设备与浏览器　' + field('device'),
    '', '[知点课堂](https://edu-foundation.ecnu.edu.cn/promaic/)', ''];
  const totals = ['## 按维度统计', '', '| 维度 | 通过 | 部分通过 | 不通过 | 未覆盖 | 未填写 |', '|---|---|---|---|---|---|'];
  for (const [prefix, title, items] of groups) {
    result.push('## ' + title, '', '| 编号 | 检查问题 | 实测结果 | 现象与证据 | 判定依据 | 改进建议 |', '|---|---|---|---|---|---|');
    items.forEach((question, n) => {
      const id = prefix + (n + 1);
      result.push('| ' + [id, question, field(id) || '未填写', ...fields.map((_, i) => field(id + '-' + i))].join(' | ') + ' |');
    });
    result.push('');
    totals.push('| ' + title + ' | ' + stats(allIds.filter(id => id.startsWith(prefix))).join(' | ') + ' |');
  }
  result.push(...totals, '| 总计 | ' + stats(allIds).join(' | ') + ' |', '');
  for (const [name, heading] of Object.entries(endings)) {
    result.push('## ' + heading, '', ...value(name).split('\n').map(line => escapeText(line) + '  '), '');
  }
  return result.join('\n');
}

function check() {
  const empty = allIds.filter(incomplete);
  const missing = ['team', 'device', 'day', ...Object.keys(endings)].filter(id => !value(id));
  const issues = [empty.length && '待补充题目 ' + empty.join('、'), missing.length && '另有 ' + missing.length + ' 项基本信息或结论空白'];
  by('feedback').textContent = issues.filter(Boolean).join('。') || '33 项均已记录，基本信息和结论完整。';
  return empty.length + missing.length;
}

function download() {
  const draft = check() > 0;
  const data = new Blob([report()], { type: 'text/markdown;charset=utf-8' });
  const link = create('a');
  link.download = 'ProMAICagent_demo_user_test' + (draft ? '-草稿' : '') + '.md';
  link.href = URL.createObjectURL(data);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
}

groups.forEach(section);
storage('read');
score();
document.addEventListener('input', () => { score(); storage('save'); });
by('save').onclick = download;
by('check').onclick = check;
const dialog = document.querySelector('dialog');
by('clear').onclick = () => dialog.showModal();
by('keep').onclick = () => dialog.close();
by('confirm').onclick = () => {
  controls().forEach(el => { el.value = ''; });
  storage('save');
  score();
  by('feedback').textContent = '本页草稿已清空。';
  dialog.close();
};
