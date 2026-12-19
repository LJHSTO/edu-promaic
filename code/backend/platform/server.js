import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { sendMaterial } from './materials.js';
import { createService } from './service.js';
import { createInference } from './inference.js';
import { sessionLifetime, idleLimit } from './accounts.js';
import { AppError, openPlatform, requireThat } from './store.js';

const ui = new URL('../../frontend/', import.meta.url);
const scripts = ['app', 'ui', 'auth', 'student', 'teacher', 'study', 'graph', 'coach', 'trace', 'conversation',
  'symbols', 'workspace', 'player', 'preferences', 'editor', 'record', 'replay', 'guidance', 'return', 'teacher-return', 'library', 'drafts', 'discussion'];
const assets = new Map([
  ['/', 'platform/index.html'], ['/app.css', 'platform/app.css'], ['/studio.css', 'platform/studio.css'], ['/mark.svg', 'platform/mark.svg'], ['/course-cover.webp', 'platform/course-cover.webp'],
  ...['html', 'css', 'js'].map(ext => ['/check.' + ext, '../../tests/cross-user/check.' + ext]),
  ...scripts.map(name => ['/' + name + '.js', 'platform/' + name + '.js']),
  ['/proactive.js', 'proactive.js'], ['/classroom-ui.js', 'classroom-ui.js'],
  ['/guardrails.js', '../core_engine/learning_agent/guardrails.js']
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

async function api(req, res, route, options) {
  const { name, base, origin, invoke } = options;
  const method = route === '/state' ? 'GET' : 'POST';
  requireThat(req.method === method, '请求方式有误。', 405);
  const data = method === 'GET' ? {} : await readJson(req);
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  const result = await invoke(route, data, cookieValue(req, name), controller.signal);
  if (Object.hasOwn(result, 'token')) {
    const seconds = result.token ? sessionLifetime / 1000 : 0;
    res.setHeader('Set-Cookie', name + '=' + result.token + '; Path=' + base + '/; Max-Age=' + seconds
      + '; HttpOnly; SameSite=Lax' + (origin ? '; Secure' : ''));
    delete result.token;
  }
  send(res, 200, result);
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
  if (resource === '/api/health' && req.method === 'GET') return send(res, 200, { ready: true });
  if (resource.startsWith('/api/')) return api(req, res, resource.slice(4), options);
  requireThat(req.method === 'GET', '请求方式有误。', 405);
  if (resource.startsWith('/maic/')) return sendMaterial(req, res, resource.slice(6), options, cookieValue(req, options.name));
  return file(res, resource);
}

function clean(store, now) {
  store.run('DELETE FROM sessions WHERE expires<=? OR seen<=?', now, now - idleLimit);
  store.run('DELETE FROM limits WHERE expires<=?', now);
  store.run('DELETE FROM codes WHERE expires<=?', now);
}

function verifyAddress(base, origin) {
  if (base && !/^\/[a-z][\w-]{0,39}$/.test(base)) throw new Error('入口路径有误。');
  if (origin && (!origin.startsWith('https://') || new URL(origin).origin !== origin)) throw new Error('请配置 HTTPS 源。');
}

export function createPlatformServer({ store, infer, clock = Date.now, base = '', origin = '', daily } = {}) {
  verifyAddress(base, origin);
  const name = (origin ? '__Secure-' : '') + 'edu-session-' + (base.slice(1) || 'local');
  const invoke = createService({ store, infer, clock, daily });
  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, (req, res) => {
    headers(res);
    dispatch(req, res, { origin, base, name, invoke, store, clock }).catch(error => {
      if (res.destroyed) return;
      if (error instanceof AppError) send(res, error.status, { error: error.message });
      else {
        console.error('platform-error', res.getHeader('X-Request-Id'), error.name);
        send(res, 500, { error: '暂时无法处理，请稍后重试。' });
      }
    });
  });
  server.on('listening', () => {
    const interval = setInterval(() => clean(store, clock()), 300_000).unref();
    server.once('close', () => clearInterval(interval));
  });
  return server;
}

function validateConfig(env, origin, keyFile, port, daily) {
  if (env.NODE_ENV === 'production' && !(origin && keyFile && env.PROMAIC_DATA)) throw new Error('生产环境缺少入口、密钥或数据目录。');
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error('端口无效。');
  if (!Number.isSafeInteger(daily) || daily < 0) throw new Error('推理上限无效。');
}

export function configuration(env) {
  const origin = env.PROMAIC_ORIGIN || '';
  const base = env.PROMAIC_PATH || '';
  const directory = env.PROMAIC_DATA || resolve('output', 'platform');
  const daily = Number(env.PROMAIC_MODEL_DAILY ?? 600);
  const port = Number(env.PORT ?? 3000);
  const keyFile = env.PROMAIC_MASTER_FILE;
  validateConfig(env, origin, keyFile, port, daily);
  return { directory, keyFile, base, origin, port, daily };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = configuration(process.env);
  const store = openPlatform(config.directory, config.keyFile);
  const infer = createInference(process.env.PROMAIC_MODEL_FILE);
  const server = createPlatformServer({ ...config, infer, store });
  server.once('close', store.close);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
  server.listen(config.port, '127.0.0.1', () => {
    const url = config.origin || 'http://127.0.0.1:' + config.port;
    console.log('知点已启动 ' + url + config.base + '/');
  });
}
