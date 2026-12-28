import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { expireWatches } from './watch.js';
import { sendMaterial } from './materials.js';
import { authPolicy } from './identity.js';
import { createService, methodFor } from './service.js';
import { createInference } from './inference.js';
import { sessionLifetime, idleLimit, day } from './accounts.js';
import { AppError, requireThat } from './store.js';
import { openConfigured } from './postgres.js';

const ui = new URL('../../frontend/', import.meta.url);
const scripts = ['app', 'ui', 'auth', 'security', 'student', 'teacher', 'study', 'graph', 'coach', 'trace', 'conversation',
  'symbols', 'workspace', 'player', 'preferences', 'editor', 'record', 'replay', 'guidance', 'return', 'teacher-return', 'library', 'drafts', 'discussion', 'planning', 'operations', 'agent-stream', 'spans', 'watch', 'agent-flow',
  'lab-projection', 'lab-traces', 'lab-proof', 'lab-bar', 'lab-cards', 'lab-panel', 'lab-stream', 'trace-reader', 'trace-samples', 'trace-view', 'figure-question', 'math-entry', 'page-questions'];
const assets = new Map([
  ['/', 'platform/index.html'], ['/trace.html', 'platform/trace.html'], ['/trace.css', 'platform/trace.css'],
  ['/app.css', 'platform/app.css'], ['/lab.css', 'platform/lab.css'], ['/studio.css', 'platform/studio.css'], ['/agent.css', 'platform/agent.css'], ['/mark.svg', 'platform/mark.svg'], ['/course-cover.webp', 'platform/course-cover.webp'],
  ...['html', 'css', 'js'].map(ext => ['/check.' + ext, '../../tests/cross-user/check.' + ext]),
  ...scripts.map(name => ['/' + name + '.js', 'platform/' + name + '.js']),
  ['/experiment-space.js', '../core_engine/tutor/experiment-space.js'], ['/experiment-search.js', '../core_engine/tutor/experiment-search.js'],
  ['/proactive.js', 'proactive.js'], ['/classroom-ui.js', 'classroom-ui.js'],
  ['/figure.js', '../core_engine/learning_agent/figure.js'], ['/guardrails.js', '../core_engine/learning_agent/guardrails.js']
]);
const types = { webp: 'image/webp', css: 'text/css', html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml' };
const local = new Set(['127.0.0.1', '::ffff:127.0.0.1', '::1']);

function headers(res) {
  res.setHeader('X-Request-Id', randomUUID());
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Content-Security-Policy', "default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
}

function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

async function readJson(req) {
  requireThat(/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? ''), '需要 JSON 请求。', 415);
  const parts = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    requireThat(bytes <= 16_384, '提交内容过长。', 413);
    parts.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new AppError(400, '提交内容格式有误。');
  }
}

function cookieValue(req, name) {
  const pairs = (req.headers.cookie ?? '').split(';').map(pair => pair.trim().split('=')).filter(([key]) => key === name);
  return pairs.length === 1 ? pairs[0][1] : null;
}

function guard(req, origin) {
  requireThat(local.has(req.socket.remoteAddress), '请使用课程入口访问。', 403);
  const host = req.headers.host;
  const port = req.socket.localPort;
  const development = [ '127.0.0.1:' + port, 'localhost:' + port ];
  if (origin) {
    requireThat(host === new URL(origin).host && req.headers['x-forwarded-proto'] === 'https', '课程入口有误。', 403);
  } else {
    requireThat(development.includes(host), '仅允许从本机访问。', 403);
  }
  if (req.method !== 'GET') {
    requireThat(req.headers.origin === (origin || 'http://' + host), '请在当前课程页面提交。', 403);
  }
}

async function file(res, path) {
  const relative = assets.get(path);
  requireThat(relative, '未找到这个页面。', 404);
  const bytes = await readFile(new URL(relative, ui));
  const type = types[relative.split('.').at(-1)];
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  res.end(bytes);
}

function streamWriter(res) {
  return (type, value) => {
    if (res.destroyed) return;
    if (!res.headersSent) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no'
      });
    }
    res.write('event: ' + type + '\ndata: ' + JSON.stringify(value) + '\n\n');
  };
}

async function api(req, res, route, options) {
  const { name, base, origin, invoke } = options;
  const method = methodFor(route);
  requireThat(req.method === method, '请求方式有误。', 405);
  const data = method === 'GET' ? {} : await readJson(req);
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  const streaming = route === '/teacher/plan/generate' && req.headers.accept === 'text/event-stream';
  const requestId = res.getHeader('X-Request-Id');
  const progress = streaming ? event => streamWriter(res)('step', event) : undefined;
  const result = await invoke(route, data, cookieValue(req, name), controller.signal, { requestId, progress });
  if (streaming) {
    streamWriter(res)('result', result);
    return res.end();
  }
  if (Object.hasOwn(result, 'token')) {
    const seconds = result.token ? sessionLifetime / 1000 : 0;
    res.setHeader('Set-Cookie', name + '=' + result.token + '; Path=' + base + '/; Max-Age=' + seconds
      + '; HttpOnly; SameSite=Lax' + (origin ? '; Secure' : ''));
    delete result.token;
  }
  send(res, 200, result);
}

async function readiness(res, store) {
  try {
    const key = await store.get("SELECT value FROM settings WHERE id='check'");
    const ready = key?.value === store.digest('check', 'v1');
    send(res, ready ? 200 : 503, { ready });
  } catch {
    send(res, 503, { ready: false });
  }
}

function probe(req, res, resource, store) {
  requireThat(req.method === 'GET', '请求方式有误。', 405);
  if (resource === '/api/ready') return readiness(res, store);
  return send(res, 200, { ready: true });
}

async function dispatch(req, res, options) {
  const { base, origin } = options;
  guard(req, origin);
  const path = req.url.split('?')[0];
  if (path === base && req.method === 'GET') {
    res.writeHead(308, { Location: base + '/' });
    return res.end();
  }
  requireThat(path.startsWith(base + '/'), '课程地址有误。', 404);
  const resource = path.slice(base.length);
  if (['/api/health', '/api/ready'].includes(resource)) return probe(req, res, resource, options.store);
  if (resource.startsWith('/api/')) return api(req, res, resource.slice(4), options);
  requireThat(req.method === 'GET', '请求方式有误。', 405);
  if (resource.startsWith('/maic/')) return sendMaterial(req, res, resource.slice(6), options, cookieValue(req, options.name));
  return file(res, resource);
}

async function clean(store, now) {
  await expireWatches(store, now);
  await store.run('DELETE FROM sessions WHERE expires<=? OR seen<=?', now, now - idleLimit);
  await store.run('DELETE FROM limits WHERE expires<=?', now);
  await store.run('DELETE FROM codes WHERE expires<=?', now);
  await store.run('DELETE FROM agent_traces WHERE created<=?', now - 30 * day);
  await store.run('DELETE FROM lesson_plans WHERE created<=?', now - 30 * day);
}

function verifyAddress(base, origin) {
  if (base && !/^\/[a-z][\w-]{0,39}$/.test(base)) throw new Error('入口路径有误。');
  if (origin && (!origin.startsWith('https://') || new URL(origin).origin !== origin)) throw new Error('请配置 HTTPS 源。');
}

function failure(res, error) {
  if (res.destroyed) return;
  const known = error instanceof AppError;
  if (!known) console.error('platform-error', res.getHeader('X-Request-Id'), error.name);
  const status = known ? error.status : 500;
  const value = { error: known ? error.message : '暂时无法处理，请稍后重试。' };
  if (!res.headersSent) return send(res, status, value);
  streamWriter(res)('failed', { ...value, status });
  res.end();
}

export function createPlatformServer({ store, infer, clock = Date.now, base = '', origin = '', daily, policy } = {}) {
  verifyAddress(base, origin);
  const name = (origin ? '__Secure-' : '') + 'edu-session-' + (base.slice(1) || 'local');
  const invoke = createService({ store, infer, clock, daily, policy });
  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, (req, res) => {
    headers(res);
    dispatch(req, res, { origin, base, name, invoke, store, clock, policy }).catch(error => failure(res, error));
  });
  server.on('listening', () => {
    startWorker(server, invoke);
    const interval = setInterval(() => clean(store, clock()).catch(error => console.error('classroom-cleanup', error.name)), 300_000).unref();
    server.once('close', () => clearInterval(interval));
  });
  return server;
}

function startWorker(server, invoke) {
  const controller = new AbortController();
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await invoke.drain(controller.signal);
    } catch (error) {
      console.error('plan-worker', error.name);
    } finally {
      busy = false;
    }
  }, 1500).unref();
  server.once('close', () => {
    clearInterval(timer);
    controller.abort();
  });
}

function validateConfig(env, origin, keyFile, port, daily) {
  if (env.NODE_ENV === 'production' && !(origin && keyFile && env.PROMAIC_DATA)) throw new Error('生产环境缺少入口、密钥或数据目录。');
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error('端口无效。');
  if (!Number.isSafeInteger(daily) || daily < 0) throw new Error('推理上限无效。');
}

function pgSettings(file, master) {
  if (file !== undefined && !file?.trim()) throw new Error('数据库配置文件路径为空。');
  if (file && !master) throw new Error('PostgreSQL 需要显式提供主密钥文件。');
  return file;
}

export function configuration(env) {
  const origin = env.PROMAIC_ORIGIN || '';
  const base = env.PROMAIC_PATH || '';
  const directory = env.PROMAIC_DATA || resolve('output', 'platform');
  const daily = Number(env.PROMAIC_MODEL_DAILY ?? 600);
  const port = Number(env.PORT ?? 3000);
  const keyFile = env.PROMAIC_MASTER_FILE;
  validateConfig(env, origin, keyFile, port, daily);
  const pgFile = pgSettings(env.PROMAIC_PG_FILE, keyFile);
  const policy = authPolicy(env.PROMAIC_AUTH_POLICY);
  return { directory, keyFile, pgFile, base, origin, port, daily, policy };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = configuration(process.env);
  const store = await openConfigured(config);
  const infer = createInference(process.env.PROMAIC_MODEL_FILE);
  const server = createPlatformServer({ ...config, infer, store });
  server.once('close', () => { void store.close(); });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
  server.listen(config.port, '127.0.0.1', () => {
    const url = config.origin || 'http://127.0.0.1:' + config.port;
    console.log('知点已启动 ' + url + config.base + '/ · ' + store.kind);
  });
}
