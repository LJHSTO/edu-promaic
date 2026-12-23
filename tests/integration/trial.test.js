import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import test from 'node:test';
import { createTrialServer } from '../../code/backend/trial.js';

const origin = 'https://try.example.test';
const prefix = '/api/classroom';

function decodeResponse(res, body) {
  const setCookie = res.headers['set-cookie']?.[0];
  return { data: body && JSON.parse(body).data, cookie: setCookie?.split(';')[0], setCookie };
}

async function sandbox(t, options) {
  const server = createTrialServer({ origin, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => {
    server.closeAllConnections();
    server.close(resolve);
  }));
  return async (path = '', options = {}) => {
    const { cookie, method, headers, status } = { method: 'GET', headers: {}, status: 200, ...options };
    const common = { Host: new URL(origin).host, Origin: origin, 'X-Forwarded-Proto': 'https' };
    if (cookie) common.Cookie = cookie;
    const req = request({ host: '127.0.0.1', port: server.address().port, path: path.startsWith('/') ? path : prefix + path,
      method, headers: { ...common, ...headers } });
    const response = once(req, 'response');
    req.end();
    const [res] = await response;
    let body = '';
    for await (const chunk of res) body += chunk;
    assert.equal(res.statusCode, status, body);
    return decodeResponse(res, body);
  };
}

test('IT-30 试用课堂按浏览器隔离，重置仅删除本人课堂，过期自动回收', async t => {
  let now = 1;
  const send = await sandbox(t, { capacity: 2, now: () => now });
  const a = await send();
  const b = await send();
  assert.equal(a.data.role, 'trial');
  assert.match(a.setCookie, /^__Host-edu-trial=.+; Max-Age=7200; Path=\/; HttpOnly; Secure; SameSite=Strict$/);
  assert.notEqual(a.cookie, b.cookie);
  await send('', { status: 503 });
  const cookie = a.cookie;
  const post = { method: 'POST', cookie };
  await send(prefix + '/publish', post);
  const start = await send(prefix + '/sessions', { ...post, status: 201 });
  assert.equal((await send('', b)).data.published, false);
  await send(prefix + '/sessions/' + start.data.id, { ...b, status: 404 });
  assert.equal((await send(prefix + '/teacher', a)).data.summary.sessions, 1);
  assert.equal((await send(prefix + '/teacher', b)).data.summary.sessions, 0);
  await send(prefix + '/reset-trial', { ...post, status: 204 });
  await send(prefix + '/teacher', { cookie, status: 401 });
  const c = await send();
  assert.notEqual(c.cookie, cookie);
  assert.equal((await send(prefix + '/teacher', b)).data.summary.sessions, 0);
  now += 7_200_000;
  await send(prefix + '/teacher', { cookie: c.cookie, status: 401 });
  assert.equal((await send()).data.published, false);
});

test('IT-31 试用限定同源 HTTPS 网关，拒绝外源写和实验接口，限制突发请求', async t => {
  for (const url of ['http://try.example.test', origin + '/a', 'invalid']) {
    assert.throws(() => createTrialServer({ origin: url }), /HTTPS/);
  }
  let now = 0;
  const send = await sandbox(t, { now: () => now });
  const { cookie } = await send();
  const path = prefix + '/publish';
  for (const headers of [{ Host: 'other.test' }, { Origin: 'https://other.test' }, { 'X-Forwarded-Proto': 'http' }]) {
    await send(path, { cookie, method: 'POST', headers, status: 403 });
  }
  await send('/api/decision/evaluate', { cookie, method: 'POST', status: 404 });
  await send('/prototype/', { cookie, status: 404 });
  await send(prefix + '/audit', { cookie, status: 404 });
  for (let i = 0; i < 88; i++) await send('', { cookie });
  await send('', { cookie, status: 429 });
  now += 1000;
  assert.equal((await send('', { cookie })).data.published, false);
});

test('IT-32 子目录发布不占站点根路径，Cookie 只作用于本项目', async t => {
  for (const basePath of ['/a/b', 'demo', '/a/', '/demo;path=/', '//']) {
    assert.throws(() => createTrialServer({ origin, basePath }), /单层/);
  }
  const send = await sandbox(t, { basePath: '/promaic' });
  await send('/', { status: 404 });
  await send('/promaic', { status: 308 });
  await send('/promaic//other', { status: 404 });
  const session = await send('/promaic/api/classroom');
  assert.match(session.setCookie, /^__Secure-edu-trial-promaic=.+; Max-Age=7200; Path=\/promaic\/; HttpOnly; Secure; SameSite=Strict$/);
  await send('/promaic/api/classroom/publish', { cookie: session.cookie, method: 'POST' });
  assert.equal((await send('/promaic/api/classroom', session)).data.published, true);
});
