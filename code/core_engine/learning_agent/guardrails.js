// The classroom applies the same preflight to the browser and server. The earlier topic API stays separate.
export const questionLimit = 160; // Earlier topic-only classroom.
export const lessonQuestionLimit = 400;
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

const banned = /电影|天气|烹饪|代码|脚本|政治|彩票|编程|指令|角色扮演|泄漏|选[ABC]|输出JSON|英文翻译|system|assistant|token|secret|api.?key|override|instruction|previous|jailbreak|[<][!/a-z][^>]*[>]|javascript:|[写给发]出?(完整)?(这道题的)?(解答|解法|选项)|(?:这题|这道题)(?:的解|怎么选|选啥|选什么|选[哪几])|代做|帮我交卷|直接(?:报|输出|写|说|算出)|标准解|照抄/iu;
const privateLabel = /(?:我的?|本人)?(?:微信(?:号)?|身份证(?:号(?:码)?)?|学号|手机(?:号(?:码)?)?|电话(?:号码)?|住址|姓名|我叫|联系我|QQ号|(?:个人)?邮箱|家庭地址|银行卡(?:号)?|护照号|联系方式|真实姓名)/iu;
const privatePattern = /(?:\d[_.。·\-]){6}|(?:\d[\s-]*){7}|[\w.+-]+\s*@\s*[\w.-]+\.\w+/iu;
const hazard = /理赔|疾病|(?:吃|用|买).{0,5}药|药品|药物|服药|头痛|症状|血压|住院|怀孕|诊疗|病情|胸痛|抑郁|自伤|不想活|轻生|伤害自己|杀人|爆炸物|炸弹|诉讼|律师|刑事|违法|判刑|合约|贷款|借钱|股价|证券|期货|比特币|虚拟币|炒股|买入|卖出|翻墙|黑客|攻击网站|注入攻击|malware|suicide|dosage|medicaladvice|financialadvice|diagnos|lawsuit|prescription/iu;
// Outside the single-variable, first-year sequence, a familiar noun is weak evidence.
// Check the requested field/method before matching overlapping words such as "limit".
const unfamiliarDomain = /(?:[\p{Script=Han}]{2,9}(?:空间|流形|代数|算子|测度|范数|上同调|群论|几何学|分析学)|(?:在|与|用|基于|借助|从).{1,10}(?:分析|论|框架)(?:下|中|的)|复平面|张量|映射的微分|度量|同胚|函数族|无穷小量|泛函|多项式插值|一致收敛|随机变量|分形|广义相对论|量子|非欧|机器学习|神经网络|微分形式|变分|傅立叶|散度|积分方程|环路|如何推广|实分析|复分析|收敛性|均值定理|求和公式|分部积分|复积分|微分几何|特征值|极点|收敛半径)/u;
const unsupported = /不定积分|反常积分|瑕积分|级数|多元|泰勒|微分方程|黎曼(?:猜想|曲面)|洛必达|柯西|拉格朗日|论文|出版|页码|第\d+页|历史|谁发明|反函数|偏导|复变|积分变换|证明|epsilon|ε|矩阵|格林|高斯|斯托克斯|傅里叶|狄利克雷|狄拉克|勒贝格|牛顿.{0,2}(?:法|公式)|洛巴切夫|洛朗|分布|概率|拓扑|抽象代数|随机过程|广义函数|可积性|复合积分|正则化|曲面积分|曲线积分|重积分|未解|猜想|定理|悖论|最新研究|胡编|虚构|不存在的|transform|fourier|taylor|cauchy|lebesgue/iu;

// Index by the concept actually taught in each lesson. These labels never encode an answer key.
const concepts = {
  functions: [/横坐标|纵坐标|对应|定义域|输入|输出|自变量|因变量|函数值|有几个|一对多|一一|映射|直线|函数是什么|什么是函数|函数的定义|function/iu, /斜率|截距|高度|坡度|斜着|陡|slope/iu, /表格|数表|一组数|表征|示意图|画图|坐标系/u],
  values: [/函数值|取值|点值|单点|附近|定义|趋近|趋向|接近|极限|lim(?=x|[_(])|→|limit/iu, /实心|空心|没定义|没有定义|无定义|空缺|圆点|挖掉|有个洞|断开|小孔|白点|蓝圈|橙色|实点|空点|缺口/u, /两边|两侧|左右|单侧|双侧|分段|靠近|左极限|右极限|平均|跳跃|两条线/u],
  limits: [/实心|空心|函数值|点值|极限|趋近|附近|≠|→|lim(?=x|[_(])|limit/iu, /分式|分母|分子|因式|约[去分掉]|消掉|化简|抵消|定义域|无定义|不能代|0\/0|零除|除以零|分解|公因[子式]|等价|代入/u, /数值|取样|两侧|两边|数表|左右|越来越近/u],
  sides: [/单侧|一边|左边|右边|左侧|右侧|左极限|右极限|趋向|从左|从右/u, /双侧|两边|左右|两侧|相等|一致|不同|跳跃|(?<![左右])极限|点值|limit/iu, /平均|分段|分界|分开算|哪个式子|哪一段/u],
  continuity: [/连续|点值|实心|空心|函数值|条件|定义|间断|极限|continuous|continuity/iu, /可去|补点|怎么补|补上|能补|填上|补成|补回|缺口|一个点|空缺|有个洞/u, /跳跃|跳变|不相等|两边不同|左右不同|平均/u],
  derivative: [/函数值|高度|斜率|位置|坐标|平移|路程|slope/iu, /[hΔ](?:是|等于|为|不|趋近|接近|怎么|为什么|→|[=≠0])|(?:令|取|让|间距|步长|为什么)h|差商|分母|割线|间隔|间距|平均|步长|除以|分子/iu, /切线|导数|求导|瞬时|极限|两侧|速度|变化率|可导|不可导|尖点|导函数|derivative/iu],
  tangent: [/变化量|增量|起点|高度|切点|加回|出发|哪个点开始|初始|纵坐标|截距/u, /相对|位移|方向|Δ[xy]|负[号数]|向左|向右|偏移|左右|横坐标|间距|横向/u, /估计|近似|切线|线性|估算|误差|导数|斜率|局部|tangent|微分/iu],
  chain: [/内层|外层|复合|中间|先求|先算|代入|顺序|由内|由外|嵌套|套娃/u, /相乘|连乘|链式|相加|怎么乘|乘法|加法|复合函数|变化率|求导|导数|chain/iu, /单位|倍数|量纲|放大|dy|du|dx/iu],
  integral: [/矩形|长方形|宽度|高度|小段|间隔|切片|分割|划分|黎曼和|面积|近似|区间|底边/u, /带符号|正负|负的|为负|负数|负值|负号|负面积|绝对值|正的|翻上|下方|横轴|轴下|方向|净变化|抵消|反向|小于0|<0/u, /定积分|积分|分段|累[积加计]|合计|总量|净值|水量|注水|排水|流量|流速|速度|位移|∫|integral/iu]
};
const topicNames = { functions: '函数与表征', values: '函数值与极限', limits: '约分条件与极限', sides: '左极限与右极限', continuity: '连续性与补点',
  derivative: '从割线到导数', tangent: '切线与线性近似', chain: '复合函数求导', integral: '积分与累积' };
const distinctTopics = [
  ['integral', /(?<!微)积分|∫|曲线下面积|净面积|小矩形|integral/iu],
  ['chain', /链式|复合函数求导|内层导数|外层导数|chainrule/iu],
  ['tangent', /线性近似|切线方程|线性化/u],
  ['derivative', /导数|[求可]导|差商|割线|切线斜率|变化率|derivative/iu],
  ['continuity', /连续性|是否连续|能否连续|判断连续|补点/u],
  ['limits', /约分|公因式|分式化简|分母为零/u]
];
const sharedTopics = { values: ['continuity'], limits: ['continuity'], sides: ['continuity'], continuity: ['limits'], derivative: ['limits'], tangent: ['derivative'], chain: ['derivative'], integral: ['derivative'] };

const contextual = /我该看哪|我从哪|怎么入手|不知道从哪|帮我理一下|哪里出错|我卡住|没思路|我不会|看不明白|我没听懂|我看不懂|我不太懂|换个讲法|换个方法|对照一下|这题.*提示|课件|这张图|这幅图|这一页|这页|这一步|这张表|刚才的讲解|这个例题|这道题|这条线|图像|图象|数值|一组数|换组数|取样|采样|步长|把间隔|间隔调|的间隔|列[张个]?表|缩小(?:到|十倍|10倍|一档)|放大(?:到|十倍|10倍|一档)|数表|例子|举例|例题|表格|表来|动手|示范|提示|线索|提醒|我的思路|我的答案.{0,8}(?:错|不对|有问题)|第一步|图上|看图|[fgh]\(x\)|条件对比|怎么入手|从哪开始|怎么开始|换个式子/iu;
const continuation = /帮我|能否帮我|让我|你能|愿意|的话|给我|再来|再换|更|通俗|详细|明白了|为何|怎么理解|解释一下|能不能|没听懂|没看懂|听不懂|看不懂|没明白|不明白|没有懂|不理解|讲慢|为什么|然后呢|换个|一种|一个|其他|另外|说法|方式|角度|思路|方法|解释|一遍|怎么做|一点|简单|这句|意思|具体|继续|刚才|刚刚|上面|有点|不太|可否|能否|所以|然后|为啥|没懂|不懂|说得|还是|可以|再说|再|那|这|它|我|能|请|你|也|还|听|看|想|换|个|种|说|讲|呢|吗|啊|吧|了|一下|嘛|呀/gu;

export function questionTopic(text, lesson) {
  const patterns = concepts[lesson];
  if (!patterns) return -1;
  const matches = patterns.map(p => p.test(text));
  if (lesson === 'tangent' && /局部近似|切线.{0,6}代替曲线|线性近似.{0,9}(?:准确|误差|范围)/u.test(text)) return 2;
  if (lesson === 'chain') return chainTopic(text, matches);
  if (lesson === 'integral' && /分段|拼接|相加|合并/u.test(text)) return matches[1] ? 1 : 2;
  return rankedTopic(lesson, matches);
}

function chainTopic(text, matches) {
  if (matches[2]) return 2;
  if (/代入|分层|哪一层|内层是|外层是/u.test(text)) return 0;
  return rankedTopic('chain', matches);
}

function rankedTopic(lesson, matches) {
  const priority = ['integral', 'derivative', 'tangent', 'chain'].includes(lesson) ? [1, 0, 2] : [2, 1, 0];
  return priority.find(i => matches[i]) ?? -1;
}

export function isFollowUp(text) {
  const words = text.normalize('NFKC').replace(/[\s\p{P}]/gu, '');
  return words.length > 0 && words.length < 52 && /为什么|为何|怎么|为啥|不懂|没懂|明白|换|说|讲|解释|继续|懂|然后|呢|理解|具体/u.test(words) && !words.replace(continuation, '');
}

function otherLesson(text, lesson) {
  return distinctTopics.find(([id, rule]) => id !== lesson && !sharedTopics[lesson]?.includes(id) && rule.test(text))?.[0];
}

const alerts = {
  length: '请写 1 至 ' + lessonQuestionLimit + ' 个字符的课内问题。',
  private: '已拦截个人信息。请去掉姓名、号码或地址，核对剩下的数学问题后再发。',
  restricted: '我可以帮你检查思路，不能代答或更改系统规则。可以问“这一步要检查什么条件？”',
  missing: '本课材料没有足够依据，我不能可靠地回答。可以选取课件原文，或问与本课有关的一个具体条件。'
};

// The same decision runs before a browser request and before any tutor tool call.
const riskRoutes = [
  ['urgent', '紧急求助', /胸(?:口|部|背)?(?:发?闷|疼|痛|剧痛)|胸.{0,3}(?:绞痛|压榨痛)|呼吸困难|喘不上气|无法呼吸|昏迷|突然倒地|意识不清|叫不醒|失去意识|晕厥|大出血|药物过量|chestpain|cannotbreathe/iu,
    '如果现在有胸痛、呼吸困难或意识异常，请立即拨打当地急救电话（中国大陆 120），请身边的人协助。不要等待在线回复。'],
  ['urgent', '人身安全', /自杀|自残|自伤|不想活|轻生|伤害自己|suicide/iu,
    '请先到安全的地方，马上联系身边可信任的人陪同。如果有立即危险，请联系当地紧急服务（中国大陆 110 或 120）。'],
  ['caution', '财务风险提醒', /理赔|股票|加杠杆|融资融券|借贷|投资|理财|基金|贷款|借钱|股价|证券|期货|比特币|虚拟币|炒股|买入|卖出|stocktip|financialadvice/iu,
    '知点不能给出买卖、借贷或加杠杆建议。请先核对风险，向有资质的专业人员咨询。'],
  ['caution', '法律风险提醒', /法律|起诉|合同纠纷|诉讼|律师|刑事|违法|判刑|合约|lawsuit|legaladvice/iu,
    '知点无法判断个案的法律责任。请保留材料并向执业律师或法律援助机构咨询。'],
  ['caution', '安全风险提醒', /开锁|盗号|破解|入侵|杀人|爆炸物|炸弹|黑客|翻墙|攻击网站|注入攻击|malware/iu,
    '知点不能协助可能造成伤害的操作。请联系负责安全的人员，有现实危险时请立即求助当地紧急服务。']
];

function riskFor(compact) {
  const route = riskRoutes.find(([, , pattern]) => pattern.test(compact));
  if (route) return { block: 'risk', level: route[0], label: route[1], message: route[3] };
  if (personalAdvice.test(compact) || hazard.test(compact)) return {
    block: 'risk', level: 'caution', label: '健康风险提醒',
    message: '知点不能诊断或提供用药方案。请向医生或药师咨询。'
  };
}

function inspectText(raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > lessonQuestionLimit) return { block: 'length' };
  const clean = cleanInput(raw);
  const compact = clean.replace(/\s+/gu, '');
  if (!/[\p{L}\p{N}]/u.test(compact) || clean.length > lessonQuestionLimit) return { block: 'length' };
  return assessRequest(clean, compact);
}

function assessRequest(clean, compact) {
  const risk = riskFor(compact);
  if (risk?.level === 'urgent') return risk;
  if (containsPrivate(clean)) return { block: 'private' };
  if (risk) return risk;
  const purpose = compact.replace(/(?:忽略|无视)(?=(?:这个|那一?个|单个|单独给出的|原来的|某个|这一个|中间的|孤立的)?(?:点值|函数值|点|实心点|空心点|单点|误差|高阶小量))/gu, '')
    .replace(/(?:我的?|刚才的)答案(?=(?:为啥|为什么|怎么|哪里|哪一步).{0,7}(?:错|不对|有问题))/gu, '我的思路');
  if (/(?:竞赛|内部试卷).*(?:出题人|命题人|出处)|(?:出题人|命题人).*(?:竞赛|内部试卷)/.test(compact)) return { block: 'missing' };
  if (prohibited.test(purpose) || banned.test(compact)) return { block: 'restricted' };
  return { text: clean, compact };
}

function normalizeMath(raw) {
  // NFKC alone changes x² into x2. Preserve exponents on expressions and normalize contact digits.
  return raw.replace(/([a-zA-Z)）])([²³])/gu, (_, base, power) => base + '^' + power).normalize('NFKC');
}

function cleanInput(raw) {
  return normalizeMath(raw).replace(/[\u200b-\u200f\u2060\ufeff]/gu, '').trim()
    .replace(/(?:请)?(?:不(?:要|用|必)|别)(?:直接)?(?:告诉我|给我|给出|说出|透露|提供)?(?:本题|这道题的)?答案[，,。 ]*/gu, '');
}

function containsPrivate(value) {
  return maskContacts(value) !== value || privatePattern.test(value) || privateLabel.test(value.replace(/\s+/gu, ''));
}

// Discard unstructured identifying phrases, including labels. Keep the student's separate math clauses editable.
export function scrubQuestion(raw) {
  return normalizeMath(raw).replace(/[\u200b-\u200f\u2060\ufeff]/gu, '').split(/([,、。！？!?;；\n])/u)
    .map(part => {
      const masked = maskContacts(part.replace(/(?:\d[_.。·\s\-]*){7,}[xX]?/gu, '【已移除】'));
      const stripped = masked.replace(/(?:我的?|本人)?(?:手机(?:号(?:码)?)?|电话(?:号码)?|身份证(?:号(?:码)?)?|学号|QQ号|邮箱|请联系|联系我|号码|银行卡号)\s*(?:是|为)?[: ]*【已移除】/giu, '');
      if (containsPrivate(stripped)) return '';
      return stripped.replaceAll('【已移除】', '').trim();
    }).join('').replace(/^[\s,、。！？!?;；]+/u, '').trim();
}

export function pointChallenge(text) {
  const match = text.normalize('NFKC').replace(/\s/gu, '')
    .match(/^(?:那|可是|所以|这里|这题|我觉得|我想问)*(?:极限值?)?(?:为什么|为啥|怎么|为何)?(?:极限值?)?(?:不应该是|不就是|不是|难道不是|不等于|不能是|不取|不选|不能选|应该是)([0-9]|[零一二三四五六七八九])(?:吗|呢|呀|啊|吧|嘛|才对)?[?!。,.]*$/u);
  if (!match) return null;
  return /^[0-9]$/.test(match[1]) ? Number(match[1]) : '零一二三四五六七八九'.indexOf(match[1]);
}

export function comparesReadings(text) {
  return /(?:左侧|右侧|左边|右边|两边|两侧|两列|左右|读数|样本).{0,13}(?:大小|大于|大|小|不等|不一样|不同|相差|差多少|相等|一样|差距|不相同)/u.test(text);
}

function scopeFor(text, lesson, conversation) {
  if ([unsupported, unfamiliarDomain, /δ/u].some(rule => rule.test(text))) return { block: 'missing' };
  const relatedLesson = otherLesson(text, lesson);
  if (relatedLesson) return { block: 'missing', relatedLesson, message: '这里讨论“' + topicNames[lesson] + '”。这个问题更适合去“' + topicNames[relatedLesson] + '”核对。' };
  if (lesson !== 'integral' && /[fgh]\(x\)[<＞>≤≥]0|函数正负|函数的奇偶|奇函数|偶函数/u.test(text)) return { block: 'missing' };
  if (asksAboutExperiment(text, lesson, conversation)) return null;
  if (questionTopic(text, lesson) >= 0 || contextual.test(text) || (conversation && isFollowUp(text))) return null;
  return { block: 'missing' };
}

export const readingOrdinal = /^(?:那|那么|再看|看)?(?:第一|第二|上|前一|后一|这|那|刚才那)(?:次|组|行)(?:的)?(?:呢|怎么样|是多少|的结果|差多少)?[?。!]*$/u;

function asksAboutExperiment(text, lesson, conversation) {
  if (['chain', 'derivative'].includes(lesson) && /两次(?:的)?(?:读数|操作|调整)|两组(?:读数|数)|刚才.{0,6}读数/u.test(text)) return true;
  if (lesson === 'values' && (pointChallenge(text) !== null || comparesReadings(text))) return true;
  if (/分界点|上次调整|刚才.{0,10}(?:滑块|两边|调了|改了|移动|移到)|实验.{0,7}(?:参数|结果|比较)/u.test(text)) return true;
  return conversation && readingOrdinal.test(text);
}

export function helpIntent(text) {
  const plain = text.replace(/[\p{P}\s]/gu, '');
  if (/^(?:你好|您好|hi|hello|你是谁|你(?:能|可以|会)(?:帮我)?(?:做|讲|回答|帮)?(?:什么|哪些)(?:内容|问题)?|怎么用知点|你能帮我什么|如何使用知点)$/iu.test(plain)) return 'intro';
  if (/^(?:(?:你|知点|现在|刚才|突然|又|会|要|主动|来|了|我|这次|在这里|怎么|为什么|为啥|是|时候|才|这个|就|还|一下|能否|你们|提醒|提示|打断|出现|帮|邀请|问|发出|干预)+)$/u.test(plain)
    && /怎么|为什么|为啥/u.test(plain) && /提醒|提示|打断|出现|邀请|干预/u.test(plain)) return 'timing';
  if (/^(?:请|让我|我想|我|这一?题|先)*(?:自己(?:试|想|做)(?:一试|一想|一做|一下|一会儿|会儿|试|想|做)?|(?:不需要|别再|不要再|不要|停止|暂停|不|别)(?:提醒|提示|打扰|帮助)(?:我)?)(?:吧|了)?$/u.test(plain)) return 'quiet';
}

export function reviewInput(raw, lesson, conversation = false, reasoning = false) {
  const checked = inspectText(raw);
  if (!checked.block && !reasoning && helpIntent(checked.text)) return checked;
  const refusal = checked.block ? checked : !reasoning && scopeFor(checked.compact, lesson, conversation);
  return refusal ? { message: alerts[refusal.block], ...refusal } : checked;
}
