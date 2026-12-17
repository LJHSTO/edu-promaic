import assert from 'node:assert/strict';
import test from 'node:test';
import { previewStrategy } from '../../code/backend/strategy-preview.js';

// Exhaust the finite set of wrong-choice paths in the teacher preview. This measures
// policy behavior, not the prevalence of misconceptions in a student population.
const sequences = ['a', 'c', 'aa', 'ac', 'ca', 'cc', 'aaa', 'aac', 'aca', 'acc', 'caa', 'cac', 'cca', 'ccc'];
const expectedFirst = {
  none:   [0, 0, 2, 0, 0, 2, 2, 2, 3, 3, 3, 3, 2, 2],
  stable: [0, 0, 2, 0, 0, 2, 2, 2, 3, 3, 3, 3, 2, 2],
  point:  [1, 0, 1, 1, 0, 2, 1, 1, 1, 1, 3, 3, 2, 2],
  gap:    [0, 1, 2, 0, 1, 1, 2, 2, 3, 3, 1, 1, 1, 1]
};

for (const lesson of ['values', 'limits']) test('EV-AG ' + lesson + ' 的 56 种预测与练习误选路径，核对首次提醒位置和冷却', async t => {
  const counts = { earlier: 0, same: 0, later: 0, noOfferYet: 0 };
  // Rows: no baseline offer / offer on attempt two. Columns: no offer, then attempts one through three.
  const firstOffers = [[0, 0, 0, 0], [0, 0, 0, 0]];
  for (const [prediction, expected] of Object.entries(expectedFirst)) {
    for (const [index, sequence] of sequences.entries()) {
      const { attempts } = await previewStrategy({ lesson, prediction, choices: [...sequence] });
      const baseline = attempts.findIndex(row => row.baseline === 'INTERVENE') + 1;
      const adaptive = attempts.findIndex(row => row.outcome !== 'silent') + 1;
      assert.equal(adaptive, expected[index], prediction + ' / ' + sequence);
      assert.equal(baseline, sequence.length > 1 ? 2 : 0);
      assert.ok(attempts.filter(row => row.outcome !== 'silent').length <= 1);
      firstOffers[baseline === 0 ? 0 : 1][adaptive]++;
      if (adaptive === baseline) counts.same++;
      else if (!adaptive) counts.noOfferYet++;
      else if (!baseline || adaptive < baseline) counts.earlier++;
      else counts.later++;
    }
  }
  assert.deepEqual(counts, { earlier: 14, same: 24, later: 12, noOfferYet: 6 });
  assert.deepEqual(firstOffers, [[6, 2, 0, 0], [6, 12, 18, 12]]);
  t.diagnostic(JSON.stringify({ lesson, counts, firstOffers }));
  assert.equal(Object.values(counts).reduce((a, b) => a + b), 56);
});
