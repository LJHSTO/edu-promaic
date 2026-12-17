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
