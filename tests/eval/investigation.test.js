import test from 'node:test';
import assert from 'node:assert/strict';
import { outerGrid, formulaGrid } from './investigation-grid.js';

test('EV-X01 全量复算固定外层猜想的第二次读数，专用代数判断与通用求解打平', async () => {
  const { total, depths, stats } = await outerGrid();
  assert.equal(total, 6049);
  assert.deepEqual(depths, [5880, 168, 1]);
  assert.deepEqual(stats.outerOnly, stats.agent);
  assert.equal(stats.oneMove.fn, 1);
  assert.equal(stats.always.fp, 5880);
});

test('EV-X02 枚举 100 种算式写法，按整个网格上的读数去重并独立核验建议及保留', async () => {
  const { total, combinations, unique, depths, stats } = await formulaGrid();
  assert.deepEqual([combinations, unique, total], [100, 61, 121]);
  assert.deepEqual(depths, [61, 60, 0]);
  assert.deepEqual(stats.agent, stats.oneMove);
  assert.deepEqual(stats.agent, { tp: 60, fp: 0, fn: 0, tn: 61 });
  assert.equal(stats.outerOnly.fn, 52);
});
