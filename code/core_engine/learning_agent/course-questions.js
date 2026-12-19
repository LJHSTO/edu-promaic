import { pointContrast } from './contrast.js';
import { courseVersion, focusConceptId, expandKnowledge, lookupKnowledge } from './knowledge.js';
import { expandConceptTool, searchPassagesTool, contrastTool } from './tools.js';
import { validTopic } from './guardrails.js';

const topics = {
  value: ['区分点值', 'limit-versus-value', 2],
  sides: ['左右极限', 'two-sided-criterion', 2],
  table: ['数值表', 'nearby-table', 3],
  domain: ['去心邻域', 'punctured-neighborhood', 3],
  cancel: ['约去公因式', 'factor-and-cancel', 4],
  continuity: ['连续条件', 'continuity-criteria', 2],
  example: ['类比例子', 'nearby-equivalence-example', 5]
};

export function checkedContrast(value) {
  const expected = pointContrast({ pointValue: 3 });
  return JSON.stringify(value) === JSON.stringify(expected) ? expected : null;
}

async function findPassage(topic, trace, tools) {
  const [query, key, level] = topics[topic];
  const scope = { courseVersion, conceptId: focusConceptId };
  trace.tools.push(tools.expand.name);
  const graph = await tools.expand.invoke(scope);
  const allowed = expandKnowledge(scope).map(item => item.conceptId)
    .filter(id => graph.some(item => item.conceptId === id));
  trace.tools.push(tools.search.name);
  const matches = await tools.search.invoke({ ...scope, relatedConceptIds: allowed, query, maxLevel: level, limit: 3 });
  const trusted = lookupKnowledge({ id: courseVersion + '/' + key, courseVersion });
  if (!trusted || trusted.level !== level || ![focusConceptId, ...allowed].includes(trusted.conceptId)) return null;
  return matches.some(item => item?.id === trusted.id && item.text === trusted.text) ? trusted : null;
}

const courseTools = { expand: expandConceptTool, search: searchPassagesTool, contrast: contrastTool };

export async function answerCourseQuestion({ topic, phase, helpEnabled }, tools = courseTools) {
  const trace = { outcome: 'blocked', reason: 'QUESTION_RESTRICTED', tools: [], sourceIds: [], steps: ['guard'] };
  if (phase !== 'practice' || !helpEnabled || !validTopic(topic)) return { answer: null, trace };
  try {
    const passage = await findPassage(topic, trace, tools);
    if (passage) {
      const answer = { topic, text: passage.text, citation: passage.citation };
      if (topic === 'table') {
        trace.tools.push(tools.contrast.name);
        answer.example = checkedContrast(await tools.contrast.invoke({ pointValue: 3 }));
      }
      trace.steps.push('concept-graph', 'retrieve', 'validate');
      trace.outcome = 'grounded';
      trace.reason = 'COURSE_QUESTION';
      trace.sourceIds.push(passage.id);
      return { answer, trace };
    }
    trace.reason = 'NO_APPROVED_PASSAGE';
  } catch {
    trace.reason = 'KNOWLEDGE_UNAVAILABLE';
  }
  return { answer: null, trace };
}
