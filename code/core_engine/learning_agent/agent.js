import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { expandConceptTool, searchPassagesTool, contrastTool } from './tools.js';
import { adaptDecision } from './diagnosis.js';
import { buildProbe, evaluateProbe } from './probes.js';
import { checkedContrast } from './course-questions.js';
import { expandKnowledge, focusConceptId, lookupKnowledge } from './knowledge.js';

const stateSchema = Annotation.Root({
  input: Annotation(),
  steps: Annotation({ reducer: (history, events) => [...history, ...events], default: () => [] }),
  tools: Annotation({ reducer: (history, events) => [...history, ...events], default: () => [] }),
  reason: Annotation(),
  policyReason: Annotation(),
  diagnosis: Annotation(),
  activity: Annotation(),
  level: Annotation(),
  neighbors: Annotation(),
  conceptScope: Annotation(),
  passages: Annotation(),
  candidate: Annotation(),
  selectedPassage: Annotation(),
  hint: Annotation(),
  outcome: Annotation()
});

function checkGuard({ input }) {
  const { phase, helpEnabled } = input;
  let reason = null;
  if (phase !== 'practice') reason = 'PROTECTED_ASSESSMENT';
  else if (!helpEnabled) reason = 'USER_OPTED_OUT';
  return { steps: ['guard'], reason, outcome: reason ? 'blocked' : 'pending' };
}

function assess({ input }, engine) {
  const baseline = engine.evaluate(input.decisionContext);
  const decision = input.evidence
    ? adaptDecision(baseline, input.evidence, input.decisionContext.currentLevel + 1) : baseline;
  return {
    steps: input.evidence ? ['assess', 'policy'] : ['policy'],
    diagnosis: decision.diagnosis ?? input.acceptedPlan ?? null, level: decision.level,
    policyReason: decision.reasonCode, outcome: decision.action === 'INTERVENE' ? 'pending' : 'silent'
  };
}

function decide({ input, diagnosis }) {
  if (input.decisionContext.requestedHelp) return { outcome: 'pending' };
  if (input.mode === 'manual') return { outcome: 'silent', reason: 'MANUAL_ONLY' };
  if (input.awaitingConsent) return { outcome: 'silent', reason: 'AWAITING_CONSENT' };
  if (input.mode === 'ask' || diagnosis?.code === 'CROSS_TASK_MATCH') return { outcome: 'invited' };
  return { outcome: 'pending' };
}

async function planActivity({ diagnosis }) {
  try {
    const { task, tool } = await buildProbe(diagnosis.focus);
    return { steps: ['plan-activity'], tools: [tool], activity: { task, step: 1, status: 'check' } };
  } catch {
    return { steps: ['plan-activity'], reason: 'ACTIVITY_UNAVAILABLE' };
  }
}

async function recheck({ input }) {
  const { task, choice, step } = input.probe;
  const { status, correct, next } = await evaluateProbe(task, choice, step);
  return {
    steps: ['recheck', status], outcome: status, reason: correct ? 'PROBE_CONFIRMED' : 'PROBE_MISSED',
    tools: next ? [next.tool] : [],
    activity: { status, task: next?.task ?? null, step: step + 1, correct }
  };
}

function guardRoute(state) {
  if (state.outcome !== 'pending') return END;
  return state.input.probe ? 'recheck' : 'assess';
}

function deliveryRoute(state) {
  if (state.outcome !== 'grounded') return 'fallback';
  return state.diagnosis?.offer ? 'plan-activity' : END;
}

const teachingQueries = {
  1: '观察依据 自我解释',
  2: '区分点值 附近趋势',
  3: '取值条件 去心邻域',
  4: '因式分解 约去公因式',
  5: '类比例子 类似例题'
};

function queryFor({ memory, evidence, acceptedPlan }, level) {
  const pattern = acceptedPlan?.focus ?? evidence?.latest;
  if (level === 1 && ['gap', 'domain'].includes(pattern)) return '空缺判断 分母为零的推断';
  const focus = memory.misconception ? '区分点值' : '左右趋势';
  return `${teachingQueries[level]} ${focus}`;
}

async function expand({ input }, expandConcept) {
  try {
    const request = { courseVersion: input.courseVersion, conceptId: focusConceptId };
    const related = await expandConcept.invoke(request);
    if (!Array.isArray(related)) throw new TypeError('无效的图谱结果。');
    const selected = new Set(related.map(neighbor => neighbor?.conceptId));
    const neighbors = expandKnowledge(request).filter(({ conceptId }) => selected.has(conceptId));
    return { steps: ['memory', 'concept-graph'], tools: [expandConcept.name], neighbors };
  } catch {
    return { steps: ['memory', 'concept-graph'], tools: [expandConcept.name], reason: 'CONCEPT_GRAPH_UNAVAILABLE' };
  }
}

async function retrieve({ input, level, neighbors }, search, broad = false) {
  const related = broad ? neighbors.slice(0, 1) : neighbors;
  const query = broad ? related[0].label : queryFor(input, level);
  const relatedConceptIds = related.map(({ conceptId }) => conceptId);
  const conceptScope = [focusConceptId, ...relatedConceptIds];
  const steps = [broad ? 'retrieve-related' : 'retrieve'];
  try {
    const passages = await search.invoke({
      query, conceptId: focusConceptId, relatedConceptIds, courseVersion: input.courseVersion, maxLevel: level, limit: 4
    });
    if (!Array.isArray(passages)) throw new TypeError('无效的检索结果。');
    return { steps, tools: [search.name], passages, conceptScope, reason: null };
  } catch {
    return { steps, tools: [search.name], reason: 'KNOWLEDGE_UNAVAILABLE' };
  }
}

function choosePassage(passages, seenSourceIds) {
  return passages.find(passage => !seenSourceIds.includes(passage.citation.id)) ?? passages[0];
}

function approvedPassage(passage, { input, level, conceptScope }, trustPassage) {
  if (typeof passage?.id !== 'string') return null;
  const approved = trustPassage({ id: passage.id, courseVersion: input.courseVersion });
  if (!approved || approved.level > level || approved.text !== passage.text) return null;
  return conceptScope.includes(approved.conceptId) ? approved : null;
}

async function selectPassage(state, planner, trustPassage) {
  const { input, level, passages } = state;
  const { seenSourceIds } = input.memory;
  const usable = passages.map(passage => approvedPassage(passage, state, trustPassage)).filter(Boolean);
  const unseen = usable.filter(passage => !seenSourceIds.includes(passage.citation.id));
  const selectedPassage = choosePassage(usable, seenSourceIds) ?? null;
  if (!planner || unseen.length < 2) return { selectedPassage };
  try {
    const id = await planner({ level, passages: unseen });
    const selected = unseen.find(passage => passage.id === id);
    if (selected) return { steps: ['model-rank'], selectedPassage: selected };
  } catch {
    return { steps: ['model-rank', 'rank-locally'], selectedPassage };
  }
  return { steps: ['model-rank', 'rank-locally'], selectedPassage };
}

async function prepareCandidate({ selectedPassage: passage, level }, contrast) {
  if (!passage || level < 4) return { steps: ['compose'], candidate: { passage, example: null } };
  try {
    const example = checkedContrast(await contrast.invoke({ pointValue: 3 }));
    return { steps: ['compose'], tools: [contrast.name], candidate: { passage, example } };
  } catch {
    return { steps: ['compose'], tools: [contrast.name], candidate: { passage, example: null } };
  }
}

function validateCandidate(state, trustPassage) {
  const { candidate, level } = state;
  const { passage, example } = candidate;
  const approved = approvedPassage(passage, state, trustPassage);
  if (!approved) {
    return { steps: ['validate'], reason: 'CITATION_REJECTED', outcome: 'pending' };
  }
  return {
    steps: ['validate'], outcome: 'grounded',
    hint: {
      level, text: approved.text, source: approved.citation,
      citations: [approved.citation], excerpt: approved.text, example
    }
  };
}

function fallback({ level, reason }, approvedFallback) {
  return {
    steps: ['fallback'], outcome: 'fallback', reason: reason ?? 'NO_APPROVED_PASSAGE',
    hint: approvedFallback(level)
  };
}

function afterRetrieve({ passages, neighbors }) {
  if (passages?.length) return 'rank';
  return neighbors.length ? 'retrieve-related' : 'fallback';
}

function makeGraph({ engine, approvedFallback, tools, trustPassage, planner }) {
  return new StateGraph(stateSchema)
    .addNode('guard', checkGuard)
    .addNode('assess', state => assess(state, engine))
    .addNode('policy', decide)
    .addNode('recheck', recheck)
    .addNode('plan-activity', planActivity)
    .addNode('concept-graph', state => expand(state, tools.expand))
    .addNode('retrieve', state => retrieve(state, tools.search))
    .addNode('retrieve-related', state => retrieve(state, tools.search, true))
    .addNode('rank', state => selectPassage(state, planner, trustPassage))
    .addNode('compose', state => prepareCandidate(state, tools.contrast))
    .addNode('validate', state => validateCandidate(state, trustPassage))
    .addNode('fallback', state => fallback(state, approvedFallback))
    .addEdge(START, 'guard')
    .addConditionalEdges('guard', guardRoute)
    .addEdge('recheck', END)
    .addConditionalEdges('assess', state => state.outcome === 'pending' ? 'policy' : END)
    .addConditionalEdges('policy', state => state.outcome === 'pending' ? 'concept-graph' : END)
    .addConditionalEdges('concept-graph', state => state.neighbors ? 'retrieve' : 'fallback')
    .addConditionalEdges('retrieve', afterRetrieve)
    .addConditionalEdges('retrieve-related', state => state.passages?.length ? 'rank' : 'fallback')
    .addEdge('rank', 'compose')
    .addEdge('compose', 'validate')
    .addConditionalEdges('validate', deliveryRoute)
    .addEdge('plan-activity', END)
    .addEdge('fallback', END)
    .compile();
}

const liveTools = { expand: expandConceptTool, search: searchPassagesTool, contrast: contrastTool };

function citedSources(hint, activity) {
  const sources = hint?.citations?.map(item => item.id) ?? [];
  if (activity?.task) sources.push(activity.task.citation.id);
  return [...new Set(sources)];
}

export function createLearningAgent({ engine, approvedFallback, tools = liveTools, trustPassage = lookupKnowledge, planner }) {
  const graph = makeGraph({ engine, approvedFallback, tools, trustPassage, planner });
  return async input => {
    const { hint, steps, tools, outcome, reason, policyReason, diagnosis, activity } =
      await graph.invoke({ input }, { recursionLimit: 16 });
    const sourceIds = citedSources(hint, activity);
    return {
      hint: hint ?? null, activity: activity ?? null,
      trace: {
        outcome, steps, tools, sourceIds, diagnosis: diagnosis ?? null, reason: reason ?? policyReason, policyReason: policyReason ?? null,
        memory: { pointValueErrors: input.memory.pointValueErrors, avoidedSources: input.memory.seenSourceIds.length }
      }
    };
  };
}
