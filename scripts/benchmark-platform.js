// Ephemeral loopback port and isolated database. External inference stays disabled.
import { isolatedPostgres } from '../tests/fixtures/postgres.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { arch, cpus, platform, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { createPlatformServer } from '../code/backend/platform/server.js';
import { openPlatform } from '../code/backend/platform/store.js';
import { issueCodes } from '../code/backend/platform/accounts.js';
import { lessons } from '../code/core_engine/tutor/curriculum.js';

const size = 30;
const interval = process.argv.includes('--quick') ? 0 : 5000;
const base = '/promaic';

async function serve() {
  const pg = process.env.PROMAIC_PG_TEST_FILE ? await isolatedPostgres() : null;
  const store = pg?.store ?? openPlatform(workerData);
  const server = createPlatformServer({ store, base });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  parentPort.postMessage({ origin: 'http://127.0.0.1:' + server.address().port, code: (await issueCodes(store, 1))[0] });
  await once(parentPort, 'message');
  server.close();
  await once(server, 'close');
  const valid = await store.verify() && (!store.db || (await store.get('PRAGMA quick_check')).quick_check === 'ok');
  await store.close();
  await pg?.dispose();
  parentPort.postMessage(valid);
}

async function exchange(url, init, stage) {
  const start = performance.now();
  try {
    const response = await fetch(url, init);
    return { response, result: await response.json() };
  } catch (cause) {
    throw new Error('课堂请求未完成，动作 ' + stage + '，用时 ' + Math.round(performance.now() - start) + ' ms', { cause });
  }
}

async function session(origin, handle, code, role = 'student') {
  const headers = { 'content-type': 'application/json', origin };
  async function request(path, data) {
    const init = { method: data ? 'POST' : 'GET', headers, body: JSON.stringify(data), signal: AbortSignal.timeout(15_000) };
    const { response, result } = await exchange(origin + base + '/api/' + path, init, data?.event?.action ?? path);
    assert.equal(response.status, 200, path + ': ' + response.status + ' ' + (result.error ?? ''));
    if (path === 'register') headers.cookie = response.headers.get('set-cookie').split(';')[0];
    return result;
  }
  await request('register', { role, handle, code, password: randomUUID() + 'Z1' });
  return request;
}

async function enroll({ origin, code }) {
  const tutor = await session(origin, 'load_teacher', code, 'teacher');
  const { room } = await tutor('rooms/create', { name: '本机并发测试' });
  const invitation = (await tutor('state')).rooms[0].code;
  for (const lesson of lessons) await tutor('rooms/assign', { room, lesson: lesson.id, action: 'publish' });
  const students = [];
  for (let index = 0; index < size; index++) {
    const call = await session(origin, 'load_student_' + index, invitation);
    students.push({ call, group: index % 3 });
  }
  return { tutor, room, students };
}

function summary(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const p = pct => +sorted[Math.ceil(pct * sorted.length / 100) - 1].toFixed(3);
  return { requests: sorted.length, p50: p(50), p95: p(95), p99: p(99), max: p(100) };
}

function schedule(students) {
  const samples = new Map();
  const totals = [];
  const measurements = process.argv.includes('--samples') ? [] : undefined;
  const start = performance.now();
  let ticks = 0;
  async function batch(operation) {
    await delay(Math.max(0, start + ticks++ * interval - performance.now()));
    await Promise.all(students.map(async student => {
      const [path, data] = operation(student);
      const key = data?.event?.action ?? path;
      const before = performance.now();
      student.last = await student.call(path, data);
      const elapsed = performance.now() - before;
      if (!samples.has(key)) samples.set(key, []);
      samples.get(key).push(elapsed);
      totals.push(elapsed);
      measurements?.push([ticks, key, +(before - start).toFixed(3), +elapsed.toFixed(3)]);
      if (student.last.summary) student.run = student.last.summary;
    }));
  }
  async function finish() {
    assert.equal(ticks, 120);
    assert.equal(totals.length, size * ticks);
    await delay(Math.max(0, start + ticks * interval - performance.now()));
    return { intervalMs: interval, batches: ticks, seconds: +((performance.now() - start) / 1000).toFixed(3),
      allMs: summary(totals), byActionMs: Object.fromEntries([...samples].map(([action, times]) => [action, summary(times)])),
      http200: totals.length, fields: measurements && ['batch', 'operation', 'startMs', 'durationMs'], measurements };
  }
  return { batch, finish };
}

const read = ({ run }) => ['study/read', { run: run.id }];
const submit = (student, event) => ['study/submit', {
  run: student.run.id, revision: student.run.revision, eventId: randomUUID(), event
}];
const answer = (student, choice) => submit(student, { action: 'answer', choice });
function support(student) {
  if (student.group === 2) {
    assert.equal(student.last.coach, null);
    return read(student);
  }
  assert.equal(student.last.coach.status, 'invite');
  return submit(student, { action: student.group === 0 ? 'accept' : 'defer' });
}

async function study(batch, room, lesson) {
  const [predict, first, second, test] = lesson.questions;
  await batch(() => ['study/start', { room, lesson: lesson.id }]);
  await batch(s => submit(s, { action: 'page', scene: 1 }));
  await batch(s => submit(s, { action: 'explore' }));
  await batch(s => answer(s, s.group === 2 ? predict.correct : predict.primary));
  await batch(s => answer(s, first.primary));
  await batch(support);
  await batch(s => s.group === 0 ? submit(s, { action: 'probe', response: 0 }) : read(s));
  await batch(s => answer(s, first.correct));
  await batch(s => answer(s, second.correct));
  await batch(read);
  await batch(s => {
    assert.equal(s.run.phase, 'verification');
    assert.equal(s.last.coach, null);
    return answer(s, s.group === 1 ? test.primary : test.correct);
  });
  await batch(read);
  await batch(s => {
    assert.equal(s.run.phase, 'complete');
    assert.equal(s.run.result.firstPass, s.group !== 1);
    return ['state'];
  });
}

async function run(config) {
  const { tutor, room, students } = await enroll(config);
  const task = { room, lesson: lessons[0].id };
  await tutor('teacher/watch', { ...task, action: 'arm', threshold: 10, online: false });
  const { batch, finish } = schedule(students);
  for (const [i, lesson] of lessons.entries()) {
    if (i % 3 === 0) await batch(() => ['state']);
    await study(batch, room, lesson);
  }
  const stats = await finish();
  for (const lesson of lessons) {
    const { rows } = await tutor('teacher/overview', { room, lesson: lesson.id });
    assert.equal(rows.length, size);
    assert.equal(rows.filter(r => r.first.result.firstPass).length, size * 2 / 3);
  }
  // The fast run can finish before the worker's first poll.
  for (let i = 0; i < 20 && (await tutor('teacher/watch/status', task)).watch; i++) await delay(150);
  const agent = await tutor('teacher/operations', task);
  const plans = agent.rows.filter(row => row.trigger);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].trigger.count, 10);
  assert.equal(plans[0].status, 'pending');
  assert.equal(plans[0].calls.length, 0);
  return { students: size, lessons: lessons.length, inference: false, prepared: plans.length, ...stats };
}

async function benchmark() {
  const directory = mkdtempSync(join(tmpdir(), 'promaic-benchmark-'));
  const server = new Worker(new URL(import.meta.url), { workerData: directory });
  try {
    const [config] = await once(server, 'message');
    const result = await run(config);
    server.postMessage('end');
    const [integrity] = await once(server, 'message');
    assert.equal(integrity, true);
    const host = { database: process.env.PROMAIC_PG_TEST_FILE ? 'postgres' : 'sqlite', os: platform(), arch: arch(), node: process.version, logicalCores: cpus().length, memoryGiB: totalmem() / 2 ** 30 };
    console.log(JSON.stringify({ host, ...result, integrity }, null, 2));
  } finally {
    await server.terminate();
    rmSync(directory, { recursive: true, force: true });
  }
}

if (isMainThread) await benchmark();
else await serve();
