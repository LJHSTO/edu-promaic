import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequestListener } from './server.js';
import { createLearningAgent } from '../core_engine/learning_agent/agent.js';
import { ActiveDecisionEngine } from '../core_engine/index.js';
import { hintAt } from './classroom-content.js';

const ttlSeconds = 7200;
const localAddresses = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function reject(res, status, error) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ success: false, error }));
}

function trialKey(req, cookieName) {
  const values = (req.headers.cookie ?? '').split(';').map(item => item.trim())
    .filter(item => item.startsWith(cookieName + '='));
  return values.length === 1 ? values[0].slice(cookieName.length + 1) : null;
}

function setCookie(res, value, seconds, { cookieName, basePath }) {
  res.setHeader('Set-Cookie', `${cookieName}=${value}; Max-Age=${seconds}; Path=${basePath}/; HttpOnly; Secure; SameSite=Strict`);
}

function originHost(origin) {
  const url = URL.canParse(origin) ? new URL(origin) : null;
  if (url?.protocol !== 'https:' || origin !== url.origin) throw new Error('试用入口须配置完整的 HTTPS 源。');
  return url.host;
}

function fromGateway(req, host, origin) {
  return localAddresses.has(req.socket.remoteAddress) && req.headers.host === host
    && req.headers['x-forwarded-proto'] === 'https'
    && (req.method === 'GET' || req.headers.origin === origin);
}

function requestPath(req) {
  try {
    return new URL(req.url, 'http://localhost').pathname;
  } catch {
    return null;
  }
}

function stripPrefix(req, res, basePath) {
  if (req.url.split('?')[0] === basePath && req.method === 'GET') {
    res.writeHead(308, { Location: basePath + '/', 'Cache-Control': 'no-store' });
    res.end();
    return false;
  }
  if (!req.url.startsWith(basePath + '/') || req.url.startsWith(basePath + '//')) {
    reject(res, 404, '未找到该试用路径。');
    return false;
  }
  req.url = req.url.slice(basePath.length);
  return true;
}

// One short-lived in-memory classroom per browser. No institution, disk or model credentials.
export function createTrialServer({ origin, basePath = '', now = Date.now, capacity = 100 } = {}) {
  if (basePath !== '' && !/^\/[a-z][a-z0-9_-]{0,39}$/.test(basePath)) throw new Error('试用路径须为单层目录。');
  const cookieName = basePath ? '__Secure-edu-trial-' + basePath.slice(1) : '__Host-edu-trial';
  const cookieSettings = { cookieName, basePath };
  const host = originHost(origin);
  const rooms = new Map();
  const engine = new ActiveDecisionEngine();
  const agent = createLearningAgent({ engine, approvedFallback: hintAt });
  const listener = () => createRequestListener({ trialOrigin: origin, basePath, engine, agent });
  const assets = listener();

  function removeExpired() {
    const time = now();
    for (const [key, item] of rooms) if (item.expiry <= time) rooms.delete(key);
  }

  function openTrial(res) {
    if (rooms.size >= capacity) return;
    const key = randomBytes(32).toString('base64url');
    const context = { handle: listener(), expiry: now() + ttlSeconds * 1000, tokens: 90, refill: now() };
    setCookie(res, key, ttlSeconds, cookieSettings);
    rooms.set(key, context);
    return context;
  }

  function classroomRequest(req, res, path) {
    removeExpired();
    const key = trialKey(req, cookieName);
    let room = rooms.get(key);
    if (!room) {
      if (req.method !== 'GET' || path !== '/api/classroom') {
        return reject(res, 401, '试用已结束或浏览器未接受 Cookie。请允许本站 Cookie 后刷新。');
      }
      room = openTrial(res);
      if (!room) return reject(res, 503, '试用名额暂时已满，请稍后再试。');
    }
    if (req.method === 'POST' && path === '/api/classroom/reset-trial') {
      rooms.delete(key);
      setCookie(res, '', 0, cookieSettings);
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      return res.end();
    }
    const time = now();
    room.tokens = Math.min(90, room.tokens + Math.max(0, time - room.refill) / 1000);
    room.refill = time;
    if (room.tokens < 1) {
      res.setHeader('Retry-After', '1');
      return reject(res, 429, '操作较快，请稍等一秒再试。');
    }
    room.tokens--;
    room.handle(req, res);
  }

  const server = createServer({ requestTimeout: 10000, headersTimeout: 8000 }, (req, res) => {
    if (!fromGateway(req, host, origin)) return reject(res, 403, '请从指定的 HTTPS 试用站点访问。');
    if (basePath && !stripPrefix(req, res, basePath)) return;
    const path = requestPath(req);
    if (!path) return reject(res, 400, '页面地址无效。');
    if (path === '/api/classroom' || path.startsWith('/api/classroom/')) return classroomRequest(req, res, path);
    assets(req, res);
  });
  server.on('listening', () => {
    const cleanup = setInterval(removeExpired, 60_000).unref();
    server.once('close', () => clearInterval(cleanup));
  });
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const port = Number(process.env.PORT ?? 3100);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('试用端口无效。');
  const server = createTrialServer({ origin: process.env.CLASSROOM_TRIAL_ORIGIN, basePath: process.env.CLASSROOM_TRIAL_PATH });
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close());
  server.listen(port, '127.0.0.1', () => console.log('知点试用服务已就绪，等待本机 HTTPS 网关。'));
}
