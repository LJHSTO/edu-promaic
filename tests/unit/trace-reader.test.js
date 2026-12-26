import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readRecords, statistics } from '../../code/frontend/platform/trace-reader.js';
import { sampleSource } from '../../scripts/trace-samples.js';
import samples from '../../code/frontend/platform/trace-samples.js';

const file = readFileSync(new URL('../../docs/software/media/engineering/runtime-85db29d.json', import.meta.url), 'utf8');
const { observations, summary } = JSON.parse(file);
const from = rows => readRecords(JSON.stringify({ rows }));

test('TR-01 十条分析样本可从联调记录重建，学生、自动和手动备课分别计量', () => {
  assert.equal(sampleSource(), readFileSync(new URL('../../code/frontend/platform/trace-samples.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n'));
  assert.deepEqual(samples.map(item => item.ms), [7.96, 2066.18, 5.51, 4.73, 1.24, 2447.62, 2037.01, 34.94, 8.32, 1801.41]);
  assert.deepEqual(samples.map(item => statistics([item]).tokens), [0, 729, 0, 0, 0, 1941, 2910, 0, 0, 3168]);
  assert.deepEqual(samples[0].timing.variants.map(item => item.status), ['invite', 'invite', 'wait']);
  assert.equal(samples[1].cue, 'predict');
  assert.equal(samples[0].timing.signals, undefined);
  assert.deepEqual(samples.slice(7, 9).map(row => [row.status, row.timing.signals[0].status]), [['wait', 'wait'], ['invite', 'wait']]);
  assert.deepEqual([samples[5], samples[9]].map(row => row.trigger), [1, 1]);
  assert.deepEqual(statistics(readRecords(file)), { calls: summary.calls, metered: summary.metered,
    tokens: summary.tokens, p95: summary.p95, fallbacks: summary.fallback });
});

test('TR-02 只取分析所需的字段，重算 P95、实际请求和部分用量，忽略导出汇总', () => {
  const base = { ms: 10, spans: [], calls: [], route: 'fallback', origin: 'teacher', episode: 'ignored', name: 'ignored' };
  const rows = Array.from({ length: 20 }, (_, index) => ({ ...base, ms: 20 - index }));
  const call = { ms: 2, result: 'timeout', attempted: true, extra: 'ignored' };
  rows[0].calls = [call, { ...call, result: 'quota', attempted: false }, { ...call, result: 'ok', usage: { input: 81, output: 60 } }];
  const result = readRecords(JSON.stringify({ rows, summary: { tokens: 1 }, requestId: 'ignored' }));
  assert.doesNotMatch(JSON.stringify(result), /ignored/);
  assert.deepEqual(statistics(result), { calls: 2, metered: 1, tokens: 141, p95: 19, fallbacks: 20 });
});

test('TR-03 拒绝空文件、越界时长、无效节点、异常计数和超长列表', () => {
  const row = observations[0];
  const invalid = [
    { ms: -1 }, { origin: 'unknown' }, { route: false }, { source: '<b>课堂</b>' }, { calls: [{}] },
    { spans: [{ ...row.spans[0], start: 5_000 }] }, { calls: [{ ...row.calls[0], usage: { input: -2, output: 0 } }] },
    { spans: Array(33).fill(row.spans[0]) }, { timing: { current: 'early', variants: [] } }
  ];
  const timing = samples[8].timing;
  const [cut] = timing.signals;
  for (const signals of [[cut, cut], [{ ...cut, signal: 'name' }], [{ signal: 'prediction' }], [null]]) {
    assert.throws(() => from([{ ...samples[8], timing: { ...timing, signals } }]));
  }
  assert.throws(() => from([{ ...samples[1], cue: 'free text' }]));
  const raw = { ...samples[8], timing: { ...timing, signals: [{ ...cut, description: 'ignored' }] } };
  assert.doesNotMatch(JSON.stringify(from([raw])), /ignored/);
  assert.throws(() => readRecords('{'));
  assert.throws(() => readRecords('{"rows": [ {"ms":1e500} ]}'));
  assert.throws(() => from([]));
  assert.throws(() => from(Array(101).fill(row)));
  for (const bad of invalid) assert.throws(() => from([{ ...row, ...bad }]));
  assert.equal(from(Array(100).fill(row)).length, 100);
});
