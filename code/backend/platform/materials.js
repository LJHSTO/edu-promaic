import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { sessionAccount } from './accounts.js';
import { requireThat } from './store.js';

const root = new URL('../../../data/course-packs/openmaic/', import.meta.url);
const book = JSON.parse(readFileSync(new URL('catalog.json', root), 'utf8'));
const resources = {
  functions: ['01-K01', '01-K02'], values: ['02-K02'], limits: ['02-K01'],
  sides: ['02-K02'], continuity: ['02-K03'], derivative: ['03-K01'],
  tangent: ['03-K02'], chain: ['04-K03'], integral: ['06-K01', '06-K02']
};
const media = new Map();
const contentType = { html: 'text/html; charset=utf-8', json: 'application/json', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4' };

export function courseware(lesson) {
  const pages = resources[lesson].flatMap(key => book.units['GH-' + key]);
  if (lesson === 'values') [pages[0], pages[1]] = [pages[1], pages[0]];
  return pages;
}

export function courseContext(run) {
  const pages = courseware(run.lesson);
  const scene = pages[run.scene ?? 0];
  if (!scene) return null;
  const { point, title, kind } = scene;
  const pagesInScope = scene.tracks?.length ? [scene] : pages.filter(item => item.point === point && item.tracks);
  const parts = pagesInScope.flatMap(page => page.tracks.map(({ text, file }, index) => ({
    text, audio: file, kind: page.kind, track: index, title: page.title
  })));
  return { point, title, kind, parts, version: book.source };
}

function readPart(name) {
  requireThat(Object.hasOwn(book.sections, name), '课件资源不存在。', 404);
  const { group, start, length, sha256, gzip } = book.sections[name];
  requireThat(/^[a-z0-9-]+$/.test(group), '课件清单有误。', 500);
  if (!media.has(group)) media.set(group, readFileSync(new URL(group + '.pack', root)));
  const bytes = media.get(group).subarray(start, start + length);
  requireThat(createHash('sha256').update(bytes).digest('hex') === sha256, '课件完整性校验失败。', 503);
  return { bytes, gzip, type: name.split('.').at(-1) };
}

function selectRange(range, size) {
  if (!range) return { first: 0, last: size - 1 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || !(match[1] || match[2])) return null;
  const first = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const last = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return first <= last && first < size ? { first, last } : null;
}

function sendAudio(req, res, bytes) {
  const range = req.headers.range;
  const size = bytes.length;
  const clip = selectRange(range, size);
  res.setHeader('Accept-Ranges', 'bytes');
  if (!clip) {
    res.writeHead(416, { 'Content-Range': 'bytes */' + size });
    return res.end();
  }
  const { first, last } = clip;
  if (range) res.setHeader('Content-Range', 'bytes ' + first + '-' + last + '/' + size);
  res.writeHead(range ? 206 : 200, { 'Content-Length': last - first + 1 });
  return res.end(bytes.subarray(first, last + 1));
}

export async function sendMaterial(req, res, name, { store, clock, policy }, token) {
  const user = await sessionAccount(store, token, clock(), policy);
  requireThat(user, '请登录后使用课件。', 401);
  requireThat(!user.security.restricted, '请先完成账号安全设置。', 403);
  const { bytes, type, gzip } = readPart(name);
  res.setHeader('Content-Type', contentType[type]);
  res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
  if (type === 'html') {
    // OpenMAIC exports use inline scripts and styles. Only this opaque-origin document has those permissions.
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; frame-ancestors 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'");
  }
  if (!gzip) return sendAudio(req, res, bytes);
  res.writeHead(200, { 'Content-Encoding': 'gzip', 'Content-Length': bytes.length });
  res.end(bytes);
}
