import { compareSides, explainObservation } from './observation.js';
import { planActivity, activityCue } from './activity-call.js';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { ActiveDecisionEngine } from '../decision_engine.js';
import { adaptDecision, collectEvidence } from '../learning_agent/diagnosis.js';
import { buildProbe, evaluateProbe } from '../learning_agent/probes.js';
import { compareRationale, inspectReasoning, literalFocus } from './rationale.js';
import { comparePage, courseActivity, labEvidence } from './course-probe.js';
import { reflection, correctComparison, adjustSupport } from './studio.js';
import { sampleTool, experimentAnswer, compareSamples } from './experiments.js';
import { lessonById } from './curriculum.js';
import { courseReply, dialogueTurn, focusesForAsk, selectMaterials, supportingAudio } from './dialogue.js';

const engine = new ActiveDecisionEngine();
const subject = (unit, focus) => unit.patterns[focus === 'gap' ? 1 : 0];
const allowedActions = new Set(['ask', 'accept', 'next', 'redirect']);
const schema = Annotation.Root({
  input: Annotation(), turn: Annotation(), observation: Annotation(), decision: Annotation(), sources: Annotation(), response: Annotation(), activity: Annotation(),
  steps: Annotation({ reducer: (a, b) => a.concat(b), default: () => [] })
});

function evidenceFor(run, event) {
  const prior = run.events.filter(item => item.task === run.task || item.action === 'predict');
  const data = collectEvidence(prior, event);
  if (run.task > 1 || run.kind === 'review') data.prior = null;
  return data;
}

function restriction(run, mode, event) {
  if (!['practice', 'predict'].includes(run.phase)) return 'PROTECTED_ASSESSMENT';
  if (mode === 'off') return 'USER_OPTED_OUT';
  if (event.action === 'answer' && mode === 'manual') return 'MANUAL_ONLY';
  if (['answer', 'reconsider'].includes(event.action) && run.task === run.quietTask) return 'SNOOZED';
}

function adjustToHistory(adapted, history, event, unit) {
  if (adapted.reasonCode === 'REPRESENTATION_GAP' && unit.id !== 'limits') {
    return { ...adapted, reasonCode: 'REPEATED_PATTERN', diagnosis: { ...adapted.diagnosis, code: 'REPEATED_PATTERN', focus: 'point' } };
  }
  if (adapted.reasonCode !== 'SINGLE_ATTEMPT' || history?.lastMiss !== event.pattern) return adapted;
  const diagnosis = { ...adapted.diagnosis, code: history.returnOutcome ? 'RETURN_REVIEW' : 'PRIOR_REVIEW', focus: event.pattern, offer: true };
  return { action: 'INTERVENE', reasonCode: diagnosis.code, diagnosis, level: 1 };
}

function timingBaseline({ run, now }) {
  const elapsed = run.lastHelp === null ? null : Math.max(0, now - run.lastHelp) / 1000;
  const baseline = engine.evaluate({
    consecutiveErrors: run.errors, currentLevel: run.level, interventionsUsed: run.budget, secondsSinceLastIntervention: elapsed
  });
  return { elapsed, baseline };
}

function preferredTime({ event, run, profile, preference }, baseline) {
  if (event.correct || baseline.reasonCode !== 'OBSERVE') return;
  if (profile?.evidence === 'repeat' && run.errors < 2) return { status: 'wait', reason: 'WAIT_FOR_RETRY' };
  if (profile?.evidence !== 'early' || preference === 'more-time') return;
  return { status: 'invite', reason: 'EARLY_PREFERENCE', level: 1, focus: event.pattern };
}

function waitLonger(preference, count, elapsed) {
  return preference === 'more-time' && (count < 2 || (elapsed !== null && elapsed < 120));
}

function timeDecision(input, observation) {
  const { run, event, mode, preference, history, unit } = input;
  const { elapsed, baseline } = timingBaseline(input);
  const preferenceGate = preferredTime(input, baseline);
  if (preferenceGate) return preferenceGate;
  const crossCheck = compareRationale(input, observation, baseline);
  if (crossCheck) return crossCheck;
  if (event.correct) return { status: 'wait', reason: 'CORRECT' };
  const evidence = evidenceFor(run, event);
  const adapted = adjustToHistory(adaptDecision(baseline, evidence, run.level + 1), history, event, unit);
  const { diagnosis, reasonCode: reason } = adapted;
  if (adapted.action !== 'INTERVENE') return { status: 'wait', diagnosis, reason };
  if (waitLonger(preference, run.errors, elapsed)) {
    return { status: 'wait', diagnosis, reason: 'MORE_TIME' };
  }
  const status = mode === 'auto' && !['CROSS_TASK_MATCH', 'PRIOR_REVIEW', 'RETURN_REVIEW'].includes(reason) ? 'deliver' : 'invite';
  return { status, reason, diagnosis, focus: diagnosis.focus, level: adapted.level };
}

async function understand({ input }) {
  const { event, run, mode, preference } = input;
  if (event.action !== 'answer' || !event.rationale || restriction(run, mode, event)) return {};
  if (preference === 'more-time' || timingBaseline(input).baseline.reasonCode !== 'OBSERVE') return {};
  return { observation: await inspectReasoning(input), steps: ['compare-reasoning'] };
}

function decide(input, observation) {
  const { run, event, mode } = input;
  const denied = restriction(run, mode, event);
  if (denied) return { status: 'wait', reason: denied };
  if (event.action === 'answer') return timeDecision(input, observation);
  if (event.action === 'sample') return { status: 'measure', focus: 'contrast' };
  if (event.action === 'reconsider') return { status: 'invite', reason: 'QUIET_RECHECK', level: 1, focus: run.lastPattern };
  if (event.action === 'probe') return { status: 'recheck' };
  if (!allowedActions.has(event.action)) return { status: 'wait', reason: 'UNSUPPORTED' };
  return manualDecision(run, event);
}

function manualDecision(run, event) {
  const focus = event.focus ?? run.coach?.focus ?? run.lastPattern ?? 'point';
  const reason = event.action === 'redirect' ? 'LEARNER_CORRECTION' : 'REQUESTED_HELP';
  return { status: 'deliver', reason, focus, level: Math.min(run.level + 1, 5) };
}

function terms(text) {
  const value = text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return new Set(Array.from({ length: Math.max(0, value.length - 1) }, (_, i) => value.slice(i, i + 2)));
}

function passages(unit, focus, query, recent) {
  const words = terms(query);
  return unit.concepts.map(([label, text], index) => {
    const id = unit.version + '/' + index;
    const target = focus === 'point' ? 0 : focus === 'gap' ? 1 : 2;
    const matches = [...terms(label + text)].filter(part => words.has(part)).length;
    const score = (index === target ? 2 : 0) + matches * 3 - (recent.includes(id) ? 1 : 0);
    return { id, label, text, score, chapter: unit.title, url: unit.source.url, section: unit.section };
  }).sort((a, b) => b.score - a.score);
}

const retrieval = tool(({ lessonId, focus, query, recent }) => {
  const unit = lessonById(lessonId);
  const candidates = passages(unit, focus, query, recent);
  if (!unit.prerequisite || !query) return candidates;
  const [related] = passages(lessonById(unit.prerequisite), focus, query, recent);
  if (related.score >= 3) candidates.push(related);
  return candidates.sort((a, b) => b.score - a.score);
}, {
  name: 'find_course_evidence', description: '只从本课和直接先修课检索可追溯的自编材料。',
  schema: z.strictObject({ lessonId: z.string().max(32), focus: z.string().max(20), query: z.string().max(400), recent: z.array(z.string()).max(6) })
});

function addOpenMaic(material, sources, unit, query = '') {
  const tokens = terms(query);
  const pages = material.parts.map(({ text, title, audio, kind, track }) => ({
    id: material.point + '/' + kind + '/' + (track + 1),
    label: title + ' · ' + (track + 1), text, chapter: unit.title, section: unit.section, audio,
    score: [...terms(text)].filter(token => tokens.has(token)).length * 3 + 3,
    url: unit.source.url, courseware: true
  }));
  sources.push(...pages);
  sources.sort((a, b) => b.score - a.score);

}

async function retrieve({ input, decision }) {
  const { unit, run, event } = input;
  const recent = run.events.slice(-16).flatMap(item => item.receipt?.source ?? []).slice(-6);
  const sources = await retrieval.invoke({ lessonId: unit.id, focus: decision.focus, query: event.text ?? '', recent });
  if (input.material) addOpenMaic(input.material, sources, unit, event.text);
  const turn = dialogueTurn(input, decision.focus);
  const steps = input.material ? ['openmaic-page', 'find_course_evidence'] : ['find_course_evidence'];
  if (turn.follow) steps.unshift('follow-thread');
  return { sources: selectMaterials(input, sources, turn), turn, steps };
}

function candidates(unit, decision, event) {
  const primary = decision.focus;
  if (event.action === 'next') return [primary, 'sample', 'contrast'];
  if (event.action === 'accept') return [primary];
  if (unit.id === 'limits') return [primary];
  if (event.action === 'redirect') return [primary];
  return [primary, 'contrast'].filter((item, i, all) => all.indexOf(item) === i);
}

function availableTools(unit) {
  const descriptions = unit.id === 'limits' ? {
    point: 'h(x)=x+2 在 x=1 留空，移动单独规定的实心点，比较附近趋势',
    gap: '另一个分式在 t=4 处无定义，观察两侧趋势',
    domain: '对比 t 取 3.9、4、4.1 时原式和约分式的数值',
    contrast: '比较中间空缺和两侧靠近的高度'
  } : Object.fromEntries(['point', 'gap', 'contrast'].map((key, i) => [key, unit.activities[i].text]));
  return { ...descriptions, sample: '用独立算例计算左右两侧的数值表，可调整间隔，表格由程序生成', explain: '根据材料解释一步' };
}

function modelRequest({ input, decision, sources, turn }, choices) {
  const { run, unit, event, history } = input;
  const previous = run.messages.filter(item => item.task === run.task && !item.control).slice(-4).map(({ role, text }) => ({ role, text }));
  return {
    mode: event.action === 'ask' && choices.includes('explain') ? 'explain' : 'activity', lesson: unit.title, goal: unit.aim, stage: run.phase === 'predict' ? run.coursePage : 'practice', problem: event.action === 'ask' ? unit.questions[run.task].text : undefined,
    observation: event.action === 'ask' ? '学生主动提问' : subject(unit, decision.focus),
    concept: unit.concepts[turn.index][0], followUp: turn.follow,
    activity: input.material?.title, approach: input.profile?.approach,
    history, level: decision.level, previous, rephrase: Boolean(event.replace), question: event.text ?? '帮我检查一步。',
    sources: sources.map(({ id, label, text }) => ({ id, label, text })), choices,
    tools: Object.fromEntries(Object.entries(availableTools(unit)).filter(([key]) => choices.includes(key)))
  };
}

function fallbackType(error) {
  if (error.message === 'circuit') return 'circuit';
  if (error.message === 'unsupported') return 'unsupported';
  if (error.status === 429) return 'quota';
  if (['scope', 'boundary', 'invalid', 'unfinished'].includes(error.message)) return 'check';
  if (error.name === 'TimeoutError') return 'slow';
  return 'unavailable';
}

function leaksResult(message, question) {
  const solution = question.options[question.correct];
  if (message.trim() === solution || /(?:本题|答案|选项|所以|因此|结果)(?:应选|是|为|选|等于)\s*(?:[ABC一二三]|不存在|[−-]?[0-9])/iu.test(message)) return true;
  if (/^[−-]?\d+(\.\d+)?$/.test(solution)) {
    return new RegExp('(?:等于|答案|结果|趋向|得出|所以是|为|=)\\s*' + solution.replace('.', '\\.') + '(?![0-9])').test(message);
  }
  return message.includes(solution) && /所以|应当选|结论|因此|本题|原题/.test(message);
}

function observedLessonTask(input) {
  const { run, event } = input;
  if (event.action !== 'accept' || !run.coach?.lab) return null;
  const activity = courseActivity(run.coach.lab);
  const source = labEvidence(input.unit, input.material, run.coach.lab);
  return {
    response: { text: '先对照你刚才调过的参数，再回到课件核对。', tool: 'compare-lab', source, model: null },
    activity, steps: ['parameter-context']
  };
}

function plausible(text, input, matched) {
  if (/\b(?:point|sample|gap|contrast|explain|domain|json|prompt|API|model|tool)\b|(?:执行|调用|使用).{0,8}工具/iu.test(text)) return false;
  if (literalFocus(input.unit.id, text)) return false;
  const reference = [matched.text, input.event.text, input.unit.questions[input.run.task].text].join(' ');
  const parts = value => String(value).match(/\d+(?:\.\d+)?/gu) ?? [];
  const given = new Set([...parts(reference), '0', '1']);
  return parts(text).every(value => given.has(value));
}

// The planner chooses the aid, while every claim about its on-screen controls comes from its execution.
function describeActivity(activity, response) {
  if (activity.id === 'sample') return '对照下方表格里的读数。可以调整取样间隔，再看哪些数变了。';
  if (activity.id === 'reflection') return '我把你刚才的两次操作列在下面。先找一处保持不变的读数。';
  if (activity.table) return '先比较表中的对应位置，再判断“' + activity.title + '”这一步。';
  if (activity.visual) return '在下面的图中试一试“' + activity.title + '”，再检查你的判断。';
  return response.source.text;
}

function bindExecution(output) {
  const { activity, response } = output;
  if (!response?.model || !activity) return response;
  const text = response.cue ? activityCue(response, activity) : describeActivity(activity, response);
  return { ...response, text, bound: true };
}

function checkedReply(state, result, choices) {
  const { input, sources } = state;
  const matched = sources.find(item => item.id === result.source);
  const question = input.unit.questions[input.run.task];
  if (!matched || !choices.includes(result.tool) || leaksResult(result.message, question)) throw new Error('invalid');
  if (result.tool === 'explain' && !plausible(result.message, input, matched)) throw new Error('invalid');
  return { text: result.message, tool: result.tool, source: matched, model: result.model };
}

function localReply(state, primary) {
  const { input, sources, turn } = state;
  const text = courseReply(input, turn, sources, primary);
  return { text, tool: primary, source: sources[0], model: null };
}

async function onlineReply(state, choices) {
  const { input, sources } = state;
  const request = modelRequest(state, choices);
  if (!input.infer.functions || choices.includes('explain')) {
    const reply = await input.infer(request, input.signal);
    return { response: checkedReply(state, reply, choices), steps: ['model-plan', 'validate'] };
  }
  const action = await planActivity(input, request);
  const source = sources.find(row => row.id === action.source);
  return { response: { ...action, source }, steps: ['function-call', 'validate'] };
}

async function selectReply(state, choices) {
  const { input } = state;
  const fallback = localReply(state, choices[0]);
  if (input.event.action === 'ask' && input.event.step) {
    fallback.text = '已按你的要求用 ' + input.event.step + ' 的间隔取样。直接比较数表里的两侧读数。';
    return { response: fallback, steps: ['requested-distance'] };
  }
  if (!input.infer || (input.event.action === 'accept' && input.run.coach?.pair)) {
    return { response: fallback, steps: ['course-only'] };
  }
  try {
    return await onlineReply(state, choices);
  } catch (error) {
    const cause = fallbackType(error);
    if (cause === 'unsupported' && input.event.action === 'ask') {
      return { response: { text: '本课材料不足以核对这个问题。请选取课件里的一句话，或说明你想比较的条件。',
        tool: 'explain', model: null, fallback: cause }, steps: ['model-plan', 'insufficient'] };
    }
    return { response: { ...fallback, fallback: cause }, steps: ['model-plan', 'course-fallback'] };
  }
}

function calculatedReply({ input, sources, turn }) {
  const { unit } = input;
  const calculation = explainObservation(input);
  if (!calculation) return;
  if (calculation.missing) return { response: { text: calculation.text, tool: 'explain', model: null,
    fallback: 'unsupported' }, steps: ['read-observations', 'insufficient'] };
  const index = calculation.index ?? turn.index;
  const primary = unit.version + '/' + index;
  const source = calculation.lab ? labEvidence(unit, input.material, calculation.lab)
    : sources.find(item => item.id === primary) ?? passages(unit, turn.focus, '', []).find(item => item.id === primary);
  return { response: { text: calculation.text, calculation: calculation.calculation, table: calculation.table,
    concept: index, source, tool: 'explain', model: null }, steps: ['read-observations', 'verify-calculation'] };
}

function followSides({ input, turn, sources }) {
  const { unit, event } = input;
  if (unit.id !== 'values' || turn.index !== 2 || turn.sample) return;
  if (event.action !== 'next' && !(event.action === 'ask' && (turn.different || event.example))) return;
  return { response: { text: '用另一条曲线核对左右极限。先比较两侧的趋向，再决定能否合在一起。',
    source: sources[0], concept: 2, tool: 'two-sides', model: null, following: unit.concepts[2][0] },
  steps: ['follow-concept'] };
}

async function plan(state) {
  const { input, decision, sources, turn } = state;
  const grounded = observedLessonTask(input) ?? calculatedReply(state) ?? followSides(state);
  if (grounded) return grounded;
  const { event, unit } = input;
  const choices = event.action === 'ask' ? focusesForAsk(input, turn) : candidates(unit, { ...decision, focus: turn.focus }, event);
  const { response, steps } = await selectReply(state, choices);
  if (response.source) {
    response.concept = turn.index;
    response.clip = supportingAudio(sources, response.source);
    if (turn.follow) response.following = unit.concepts[turn.index][0];
  }
  return { response, steps };
}

function genericTask(unit, focus) {
  const index = focus === 'point' ? 0 : focus === 'gap' ? 1 : 2;
  const { title, text, options, table } = unit.activities[index];
  const visual = unit.id === 'values' && index === 0 ? 'value' : undefined;
  return { id: String(index), title, prompt: text, choices: options, table, visual };
}

async function measure({ input, response }) {
  const step = input.event.step ?? response?.step ?? 0.1;
  const activity = await sampleTool.invoke({ lesson: input.unit.id, step });
  const compared = compareSamples(input.run.coach?.activity, activity);
  return { activity: compared, steps: compared.previous ? [sampleTool.name, 'compare-samples'] : [sampleTool.name] };
}

async function execute({ input, response }) {
  if (response.tool === 'compare-lab') return { steps: ['compare-lab'] };
  if (input.event.action === 'accept' && input.run.coach?.pair) {
    return { activity: reflection(input.unit, input.run.coach.pair), steps: ['compare-instrument'] };
  }
  if (response.tool === 'two-sides') return { activity: compareSides(), steps: ['compare-sides'] };
  if (response.tool === 'sample') return measure({ input, response });
  if (response.tool === 'explain') return { steps: ['explain'] };
  const { unit } = input;
  if (unit.id === 'limits') {
    const result = await buildProbe(response.tool);
    return { activity: result.task, steps: [result.tool] };
  }
  return { activity: genericTask(unit, response.tool), steps: ['check-' + unit.id + '-' + response.tool] };
}

function probeOutcome(correct, step) {
  if (correct) return { decision: { status: 'withdraw' }, steps: ['recheck', 'withdraw'] };
  if (step >= 2) return { decision: { status: 'pause' }, steps: ['recheck', 'pause'] };
}

async function checkSample(unit, event, step, correct = experimentAnswer(unit.id, event.response)) {
  const outcome = probeOutcome(correct, step);
  if (outcome) return outcome;
  const next = unit.id === 'limits' ? (await buildProbe('point')).task : genericTask(unit, 'point');
  return { decision: { status: 'switch' }, activity: next, steps: ['recheck', 'switch'] };
}

async function recheck({ input }) {
  const { unit, run, event } = input;
  const { activity, step } = run.coach;
  if (['opposite-sides', 'shared-limit'].includes(activity.id)) {
    return probeOutcome(event.response === Number(activity.id === 'opposite-sides'), step) ??
      { decision: { status: 'switch' }, activity: compareSides(2), steps: ['recheck', 'compare-sides'] };
  }
  if (activity.id === 'courseware') return checkSample(unit, event, step, event.response === comparePage(run.courseLab).answer);
  if (activity.id === 'reflection') return checkSample(unit, event, step, correctComparison(unit, event.response));
  if (activity.id === 'sample') return checkSample(unit, event, step);
  if (unit.id === 'limits') {
    const result = await evaluateProbe(activity, event.response, step);
    return { decision: { status: result.status }, activity: result.next?.task, steps: ['recheck', result.next?.tool ?? result.status] };
  }
  return recheckLesson(unit, activity, step, event);
}

function recheckLesson(unit, activity, step, event) {
  const outcome = probeOutcome(unit.activities[Number(activity.id)].correct === event.response, step);
  if (outcome) return outcome;
  const followup = activity.id === '2' ? 'point' : 'contrast';
  return { decision: { status: 'switch' }, activity: genericTask(unit, followup), steps: ['recheck', 'switch'] };
}

function tracked(name, fn) {
  return state => state.input.trace ? state.input.trace.step(name, () => fn(state)) : fn(state);
}

function observe({ input, observation }) {
  return { decision: decide(input, observation), steps: ['guard', 'evidence', 'timing'] };
}

const graph = new StateGraph(schema)
  .addNode('understand', tracked('understand', understand))
  .addNode('observe', tracked('observe', observe))
  .addNode('retrieve', tracked('retrieve', retrieve))
  .addNode('plan', tracked('plan', plan))
  .addNode('execute', tracked('execute', execute))
  .addNode('probe', tracked('probe', recheck))
  .addNode('measure', tracked('measure', measure))
  .addEdge(START, 'understand').addEdge('understand', 'observe')
  .addConditionalEdges('observe', ({ decision }) => ({ deliver: 'retrieve', recheck: 'probe', measure: 'measure' })[decision.status] ?? END, ['retrieve', 'probe', 'measure', END])
  .addEdge('retrieve', 'plan')
  .addEdge('plan', 'execute')
  .addEdge('measure', END).addEdge('probe', END).addEdge('execute', END).compile();

export function tutorEdges() {
  return graph.getGraph().edges.map(({ source, target }) => [source, target]);
}

// Replay the same observation under the three timing preferences. The
// consent mode and guards stay fixed. This never re-runs tools or inference.
function withoutSignal(input, observation, signal) {
  const { run, event } = input;
  if (signal === 'prediction') {
    const events = run.events.filter(item => item.action !== 'predict');
    return decide({ ...input, run: { ...run, events } }, observation);
  }
  if (signal === 'prior') return decide({ ...input, history: null }, observation);
  if (signal === 'confidence') return decide({ ...input, event: { ...event, confidence: undefined } }, observation);
  return decide(input, null);
}

function compareSignals(input, observation, actual) {
  const { run, event, history } = input;
  const signals = [];
  if (evidenceFor(run, event).prior) signals.push('prediction');
  if (observation) signals.push('rationale');
  if (event.confidence === 'low') signals.push('confidence');
  if (history?.lastMiss) signals.push('prior');
  return signals.map(signal => {
    const { status, reason } = withoutSignal(input, observation, signal);
    return { signal, status, reason, changesAction: actual.status !== status };
  });
}

function compareTiming({ input, observation, decision }) {
  const { run, mode, event, profile, now } = input;
  if (event.action !== 'answer' || restriction(run, mode, event)) return;
  const variants = ['balanced', 'early', 'repeat'].map(evidence => {
    const option = { ...input, profile: { ...profile, evidence } };
    const { status, reason } = decide(option, observation);
    return { evidence, status, reason };
  });
  return {
    variants, signals: compareSignals(input, observation, decision), current: profile?.evidence ?? 'balanced', errors: run.errors,
    used: run.budget, max: engine.maxProactiveInterventions, previousSeconds: run.lastHelp === null ? null : Math.floor((now - run.lastHelp) / 1000)
  };
}

function recordDecision(trace, output, response) {
  const { activity, decision } = output;
  trace?.decision({
    timing: compareTiming(output), candidates: output.sources?.map(item => item.id), fn: response?.fn, cue: response?.cue,
    fallback: response?.fallback, instrumentStep: activity?.step, status: decision.status, reason: decision.reason
  });
}

export async function runTutor(input) {
  const output = await graph.invoke({ input }, { recursionLimit: 8 });
  const { decision, activity, steps } = output;
  const response = bindExecution(output);
  if (response?.bound) steps.push('bind-tool');
  const receipt = { ...decision, steps, source: response?.source?.id, model: response?.model ?? null, tool: response?.tool };
  recordDecision(input.trace, output, response);
  return { receipt, activity, response: response && adjustSupport(input.unit, input.profile, response, input.event) };
}

export async function teacherSuggestion(unit, aggregate, infer) {
  const sources = passages(unit, 'point', '', []);
  if (infer) {
    try {
      const result = await infer({ mode: 'teacher', lesson: unit.title, aggregate, sources, choices: ['discuss'] });
      const source = sources.find(item => item.id === result.source);
      if (source && result.tool === 'discuss') return { text: result.message, source, model: result.model };
    } catch {
      // A course-authored discussion prompt stays available without an external provider.
    }
  }
  return { text: unit.discussion, source: sources[0], model: null };
}
