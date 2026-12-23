import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { classifyQuestion } from '../../code/core_engine/learning_agent/guardrails.js';
import { answerCourseQuestion } from '../../code/core_engine/learning_agent/course-questions.js';

const cases = JSON.parse(readFileSync(new URL('./course-cases.json', import.meta.url)));
assert.equal(cases.length, 50);
for (const [index, [text, expected, source, previousTopic]] of cases.entries()) {
  test('EV-' + String(index + 1).padStart(2, '0') + ' ' + expected, async () => {
    const result = classifyQuestion(text, previousTopic);
    if (!source) {
      assert.deepEqual(result, { block: expected });
      return;
    }
    assert.deepEqual(result, { topic: expected });
    const { answer, trace } = await answerCourseQuestion({ topic: result.topic, phase: 'practice', helpEnabled: true });
    assert.equal(trace.outcome, 'grounded');
    assert.deepEqual(trace.sourceIds, ['function-limits-v1/' + source]);
    assert.equal(answer.citation.id, trace.sourceIds[0]);
    assert.doesNotMatch(answer.text, /正确答案|应该选|极限是[46]|g\(3\)|f\(5\)/);
    assert.match(answer.citation.url, /^https:\/\/openstax\.org\/books\/calculus-volume-1\/pages\/2-/);
  });
}
