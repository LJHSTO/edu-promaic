// Fresh accounts in an isolated store. Operations, passwords and cookies stay in memory.
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { arch, cpus, platform } from 'node:os';
import assert from 'node:assert/strict';
import { createStore } from '../code/backend/platform/store.js';
import { createPlatformServer } from '../code/backend/platform/server.js';
import { isolatedPostgres } from '../tests/fixtures/postgres.js';

async function request(origin, route, body) {
  const start = performance.now();
  const response = await fetch(origin + '/api/' + route, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(18000)
  });
  await response.arrayBuffer();
  return { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0], ms: performance.now() - start };
}

async function measure(origin, route, people) {
  const results = await Promise.all(people.map(person => request(origin, route, person)));
  const sorted = results.map(item => item.ms).sort((a, b) => a - b);
  const quantile = q => +sorted[Math.ceil(sorted.length * q) - 1].toFixed(3);
  const counts = Object.create(null);
  for (const result of results) counts[result.status] = (counts[result.status] ?? 0) + 1;
  for (const [i, item] of results.entries()) {
    if (!item.cookie) continue;
    const state = await fetch(origin + '/api/state', { headers: { cookie: item.cookie } });
    assert.equal((await state.json()).user.handle, people[i].handle);
  }
  return { counts, p50: quantile(0.5), p95: quantile(0.95), max: quantile(1) };
}

const pg = process.env.PROMAIC_PG_TEST_FILE ? await isolatedPostgres() : null;
const store = pg?.store ?? createStore();
const server = createPlatformServer({ store });
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const users = Array.from({ length: 30 }, (_, i) => ({ handle: 'member_' + i, password: randomUUID() }));
  const registration = await measure(origin, 'register', users.map(user => ({ ...user, role: 'student', code: '' })));
  const login = await measure(origin, 'login', users);
  const host = { database: store.kind, os: platform(), arch: arch(), node: process.version, logicalCores: cpus().length };
  const integrity = await store.verify();
  console.log(JSON.stringify({ host, simultaneous: 30, registration, login, integrity }, null, 2));
  assert.ok(integrity && registration.counts[200] === 30 && login.counts[200] === 30);
} finally {
  await new Promise(resolve => server.close(resolve));
  await store.close();
  await pg?.dispose();
}
