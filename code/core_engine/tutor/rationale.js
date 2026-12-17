// Only a short-lived copy of the optional rationale reaches this classifier.
// Retain an observation code, never the wording or a grade from the model.
const affirmative = {
  functions: [/输入(?:就是|等于)输出/u, /(?:高度|输出)(?:就是|等于)斜率/u],
  integral: [/只看(?:矩形)?高度/u, /负(?:数|贡献|面积).{0,4}(?:按正|取绝对值)/u],
  limits: [
    /(?:只要?看|就看|直接用)(?:函数的?)?(?:点值|函数值|实心点)|(?:极限|点值)(?:永远|一定|就是|等于|=)+(?:该点的?)?(?:函数值|点值|极限)/u,
    /(?:分母为?零|没定义|无定义|有空缺|分母是0).{0,6}(?:没有极限|极限不存在)/u
  ],
  sides: [/只(?:看|算)(?:左|右)(?:侧|边|极限)/u, /(?:取|算|用)(?:两侧的?|左右的?)?平均/u],
  continuity: [/有(?:定义|点值).{0,4}(?:就|一定)连续/u, /(?:跳跃|两侧不同).{0,5}(?:取平均|可以补)/u],
  derivative: [/导数(?:就是|等于)(?:点值|函数值)/u, /(?:用|取)(?:一段|一秒|平均)(?:的)?(?:速度|变化率|斜率)/u],
  tangent: [/增量(?:就是|等于)(?:高度|函数值)/u, /(?:横坐标|坐标值)(?:就是|等于)(?:水平)?位移/u],
  chain: [/只(?:用|要|求|算).{0,3}外层/u, /(?:变化率|导数|内外层).{0,6}(?:相加|加起来)/u]
};
const qualified = /并非|不是|不能|不应|不用|不可以|不等于|不只|不光|不一定|而是|错|误|曾经|开始以为|[?？]/u;

export function literalFocus(id, text) {
  const value = text.replace(/\s/gu, '');
  if (qualified.test(value)) return null;
  const index = affirmative[id === 'values' ? 'limits' : id].findIndex(rule => rule.test(value));
  return ['point', 'gap'][index] ?? null;
}

function classificationRequest(unit, event) {
  const sources = unit.concepts.map(([label, text], i) => ({ id: unit.version + '/' + i, label, text }));
  return {
    mode: 'reasoning', lesson: unit.title, reasoning: event.rationale, sources,
    choices: ['unclear', 'point', 'gap', 'sound'],
    tools: { point: unit.patterns[0], gap: unit.patterns[1], sound: '思路与课包相符', unclear: '语义不明或其他情况' }
  };
}

function verifiedObservation(result, request) {
  if (!request.sources.some(source => source.id === result.source)) return null;
  if (!['point', 'gap'].includes(result.tool)) return null;
  if (result.message.length < 3 || !request.reasoning.includes(result.message)) return null;
  if (qualified.test(request.reasoning)) return null;
  return { focus: result.tool, model: result.model, source: result.source };
}

export async function inspectReasoning({ event, unit, infer, signal }) {
  const focus = literalFocus(unit.id, event.rationale);
  if (focus) return { focus, model: null, source: unit.version + '/' + (focus === 'point' ? 0 : 1) };
  if (!infer || qualified.test(event.rationale)) return null;
  const request = classificationRequest(unit, event);
  try {
    return verifiedObservation(await infer(request, signal), request);
  } catch {
    return null;
  }
}

function invitation(reason, focus, evidence) {
  return { status: 'invite', reason, focus, level: 1,
    diagnosis: { code: reason, focus, offer: true, evidence, baseline: 'SILENCE' } };
}

// A mismatch is a reason to ask once. It never cancels a correct answer or blocks progression.
export function compareRationale(input, observation, baseline) {
  const { event, preference } = input;
  if (baseline.reasonCode !== 'OBSERVE' || preference === 'more-time') return null;
  if (event.correct && observation) return invitation('RATIONALE_CONFLICT', observation.focus, observation);
  if (event.correct && event.confidence === 'low') return invitation('LOW_CONFIDENCE', 'contrast', { confidence: 'low' });
  if (observation && event.pattern === observation.focus) return invitation('RATIONALE_MATCH', observation.focus, observation);
  return null;
}
