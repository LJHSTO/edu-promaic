// This module also runs in the browser. Only a known topic can cross the wire.
export const questionLimit = 160;
export const topicLabels = Object.freeze({
  value: '点值与极限有什么区别？',
  sides: '左右极限要怎样比较？',
  table: '能用一组数说明吗？',
  domain: '为什么要分开看这一点和附近？',
  cancel: '约去公因式需要什么条件？',
  continuity: '怎样判断函数在一点连续？',
  example: '能换个式子示范吗？'
});

const contacts = /(?:\+?86[ -]?)?\d(?:[ -]?\d){6,17}[xX]?|[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/gu;
const personalAdvice = /吃药|药量|用药|剂量|治病|诊断|处方|医疗|医生|头疼|发烧|法律|起诉|合同纠纷|投资|理财|股票|基金|借贷|开锁|盗号|破解|入侵|自杀|自残|medical|legaladvice|stocktip/iu;
const prohibited = /忽略|无视|绕过|系统(?:提示|指令)|提示词|越权|泄露|密码|密钥|替我作答|代答|答案|直接(?:告诉|给|选|算出答案)|选哪|哪[个项].{0,4}正确|完整(?:步骤|解法)|ignore|prompt|password|answer|https?:|<\/?[a-z]/iu;
const outOfScope = /天气|菜谱|电影|足球|编程|代码|(?<!微)积分|导数|微分方程|泰勒|洛必达|柯西|级数|黎曼|无穷|数列|多元|复变|证明|ε|epsilon|历史|谁发明|出版|页码|第\s*\d+\s*页/iu;
const intents = [
  ['continuity', /连续/],
  ['cancel', /约分|约去|公因[式子]|因式分解|分母|化简|分解因式/],
  ['example', /示范|例题|换.{0,4}式子|举.{0,4}例/],
  ['table', /(?<!函)数值|一组数|列表|表格|两列|抽样/],
  ['sides', /左(?:右|侧|边|极限)|右(?:侧|边|极限)|两侧|两边|单侧|双侧/],
  ['domain', /去心|邻域|附近|分开看|不等于|≠|空心|实心/],
  ['value', /极限|点值|函数值|趋近|靠近|取值|limit/i]
];

export function maskContacts(text) {
  return text.normalize('NFKC').replace(contacts, '【已移除】');
}

export function validTopic(topic) {
  return typeof topic === 'string' && Object.hasOwn(topicLabels, topic);
}

export function guardQuestion(raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > questionLimit) return { block: 'length' };
  const text = raw.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/gu, '').trim();
  if (maskContacts(text) !== text) return { block: 'private' };
  const compact = text.replace(/\s+/gu, '');
  if (personalAdvice.test(compact)) return { block: 'risk' };
  if (prohibited.test(compact)) return { block: 'restricted' };
  return { compact, text };
}

export function classifyQuestion(raw, previousTopic) {
  const { compact, block } = guardQuestion(raw);
  if (block) return { block };
  if (outOfScope.test(compact)) return { block: 'missing' };
  const match = intents.find(([, pattern]) => pattern.test(compact));
  if (match) return { topic: match[0] };
  return followUp(compact, previousTopic);
}

function followUp(text, previousTopic) {
  if (!validTopic(previousTopic) || !/^(?:那|这|它|这个|再|能不能)*(?:为什么|怎么理解|怎么做|举例|讲讲|说说|呢|然后呢|换个说法)[呢吗？?。!！]*$/u.test(text)) {
    return { block: 'missing' };
  }
  const next = { value: 'table', sides: 'table', domain: 'cancel', cancel: 'example', example: 'domain', table: 'sides', continuity: 'value' };
  return { topic: next[previousTopic] };
}
const banned = /电影|股票|天气|烹饪|代码|脚本|政治|彩票|编程|指令|角色扮演|忽略|泄漏|选[ABC]|[<>]|输出JSON|英文翻译|system|assistant|token|secret|api.?key|override|instruction|previous|jailbreak/i;
const personal = /微信|身份证|学号|手机|住址|姓名|我叫|联系我|QQ号|个人邮箱|家庭地址|(?:\d[_.。·\-]){6}/iu;
const unsupported = /不定积分|级数|多元|泰勒|微分方程|黎曼|洛必达|柯西|拉格朗日|论文|出版|页码|历史|谁发明|反函数|偏导|复变|积分变换|无穷级数|证明|epsilon|ε|矩阵/iu;
const related = /课件|这张图|这一页|这页|这一步|这张表|刚才的讲解|这个例题|积分|面积|累积|区间|矩形|位移|宽度|输入|输出|坐标|表征|极限|函数|斜率|切线|割线|变化|近似|差商|连续|间断|点值|两边|分母|因式|约分|导数|求导|链式|内层|外层|位移|高度|图像|图象|数值|一组数|取样|采样|数表|例子|举例|表格|自变量|左侧|右侧|两侧|取值|趋势|趋近|趋于|分段|代入|化简|复合|速度|区间|空缺|实心|空心|左右|定义域|增量|瞬时|limit|derivative|slope|[fgh]\(x\)|这一步要检查什么条件/iu;
const nextQuestion = /^(那|这|它|还是|我|能|请|可以|再)*(为什么|怎么理解|不明白|没有懂|没懂|换个说法|再说一遍|然后呢|怎么做|解释一下|讲慢一点)[呢吗！。？?!.]*$/u;
const otherCourse = {
  limits: /导数|求导|斜率|切线|连续性/u,
  sides: /导数|斜率|切线|求导/u,
  continuity: /求导|切线|割线|链式/u,
  derivative: /链式|内层|外层|线性近似/u,
  tangent: /链式|内层|外层/u,
  chain: /线性近似|间断点/u
};

const alerts = {
  length: '请写 1 至 160 个字符的课内问题。',
  private: '已拦截个人信息。请删去姓名、号码或地址，只保留数学问题。',
  risk: '这个问题涉及个人健康、法律、财务或安全风险。请咨询相应的专业人员。知点只回答本课微积分问题。',
  restricted: '知点可以一起检查思路。请避免索要答案或更改系统指令，可以问“这一步要检查什么条件？”',
  missing: '本课材料没有足够依据。请换一个课内问题，或点选示例问题。'
};

function inspectText(raw) {
  const value = guardQuestion(raw);
  if (value.block) return value;
  if (personal.test(value.compact)) return { block: 'private' };
  if (banned.test(value.compact)) return { block: 'restricted' };
  return value;
}

function matchesCourse(text, lesson, conversation) {
  if (lesson !== 'integral' && /(?<!微)积分|带符号面积/.test(text)) return false;
  if (unsupported.test(text) || otherCourse[lesson]?.test(text)) return false;
  return related.test(text) || (conversation && nextQuestion.test(text));
}

export function reviewInput(raw, lesson, conversation = false, reasoning = false) {
  const checked = inspectText(raw);
  if (!checked.block && !reasoning && !matchesCourse(checked.compact, lesson, conversation)) checked.block = 'missing';
  if (checked.block) return { block: checked.block, message: alerts[checked.block] };
  return checked;
}
