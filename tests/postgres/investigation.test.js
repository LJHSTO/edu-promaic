import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedPostgres } from '../fixtures/postgres.js';
import { testCourse } from '../fixtures/experiment-course.js';
import { oneStep } from '../fixtures/lab.js';

test('PG-X01 选路、改数与回执在 PostgreSQL 中一并提交，重开连接仍可恢复', {
  skip: !process.env.PROMAIC_PG_TEST_FILE
}, async () => {
  const instance = await isolatedPostgres();
  const { store } = instance;
  let reopened;
  try {
    const course = await testCourse({ store });
    const { id, set, send, act, lab, current } = await course.begin();
    await set(oneStep);
    await lab('labOpen');
    await lab('labChoose');
    const revision = current().summary.revision;
    const eventId = randomUUID();
    const event = { action: 'labSample', scene: 1, input: [1, 0] };
    const updated = await send(event, eventId, revision);
    const again = await send(event, eventId, revision);
    assert.deepEqual(updated, again);
    assert.equal(updated.experiment.trial.before, 1);
    assert.equal(updated.experiment.card.size, 2);
    await assert.rejects(act('labConsider', { scene: 1 }), { status: 409 });
    const restored = await (await course.again())('study/read', { run: id });
    assert.deepEqual(restored.experiment, updated.experiment);
    const report = await course.traces();
    assert.equal(report.rows.filter(row => row.reason === 'TRIAL_REVISED').length, 1);
    await store.close();
    reopened = await instance.open();
    const record = await reopened.get('SELECT revision,detail FROM runs WHERE id=?', id);
    const saved = reopened.open('run:' + id, record.detail);
    assert.equal(record.revision, revision + 1);
    assert.equal(saved.experiment.trial.after, 2);
    assert.equal(saved.events.filter(row => row.eventId === eventId).length, 1);
    const receipts = await reopened.get('SELECT COUNT(*) total FROM study_receipts WHERE run=?', id);
    assert.equal(Number(receipts.total), record.revision);
  } finally {
    await (reopened ?? store).close();
    await instance.dispose();
  }
});
