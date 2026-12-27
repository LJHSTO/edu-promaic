import { chainLayout } from './openmaic-layout.js';
import { pairedAdapter } from './experiment-bridge.js';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, relative, dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

// Import teaching assets only. Do not start a second platform or import its accounts or records.
const base = resolve(process.argv[2] || '../calculus-quest-proactive');
const target = resolve('data/course-packs/openmaic');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const files = {};
const sections = {};
const selected = ['GH-01-K01', 'GH-01-K02', 'GH-02-K01', 'GH-02-K02', 'GH-02-K03',
  'GH-03-K01', 'GH-03-K02', 'GH-04-K03', 'GH-06-K01', 'GH-06-K02'];
const pack = new Map();
const active = new Map();
const release = '0dee278d62fcbfce9ee3480558e91ffa36d33b54';
const root = 'resources/open-maic/';
const assets = 'assets/openmaic-classroom/';
const allowed = /^(?:resources\/open-maic\/(?:GH-0[12346][^/]+|pro-supplements-r11|主动探索证据)\/|assets\/openmaic-classroom\/|lib\/(?:fonts\/|katex.min.css$)|app\/(?:shared\/(?:seeded-option-order|courseware-option-order)|main\/courseware-space-status)\.js$|data\/multi-scene-learning-route\.json$)/u;

function read(path, binary = false) {
  const file = relative(base, resolve(base, path)).replaceAll('\\', '/');
  assert.ok(allowed.test(file), '未列入课件清单 ' + file);
  const bytes = readFileSync(resolve(base, file));
  files[file] = digest(bytes);
  return binary ? bytes : bytes.toString('utf8');
}

function asset(key, raw, section = 'slides') {
  const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
  const hash = digest(bytes);
  if (active.has(hash)) return active.get(hash);
  if (!pack.has(section)) pack.set(section, { size: 0, chunks: [] });
  const group = pack.get(section);
  assert.match(key, /^[a-zA-Z0-9.-]+$/);
  const encoded = key.endsWith('.html') || key.endsWith('.json');
  const content = encoded ? gzipSync(bytes, { level: 9 }) : bytes;
  assert(!sections[key], key);
  sections[key] = { group: section, start: group.size, length: content.length, gzip: encoded, sha256: digest(content) };
  group.chunks.push(content);
  group.size += content.length;
  active.set(hash, key);
  return key;
}

function renderer() {
  const css = read('lib/katex.min.css').replace(/url\(fonts\/([\w.-]+)\)/g, (_, name) =>
    'url(data:font/woff2;base64,' + read('lib/fonts/' + name.replace(/\.(?:woff|ttf)$/, '.woff2'), true).toString('base64') + ')');
  const bundle = read(assets + 'renderer.js');
  const origin = JSON.parse(read(assets + 'provenance.json'));
  assert.equal(digest(bundle), origin.sha256);
  const styles = read(assets + 'renderer.css') + '\n' + css;
  const frame = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>OpenMAIC 讲解</title><style>' + styles + '\nhtml,body,#slide{background:white;width:100%;height:100%;margin:0;overflow:hidden;font-family:"PingFang SC","Microsoft YaHei",sans-serif}#slide .text{user-select:text}</style>'
    + '<body><div id="slide"></div><script>' + bundle.replace(/<\/script/gi, '<\\/script') + '</script></body></html>';
  asset('frame.html', frame, 'renderer');
  const notices = ['OpenMAIC-LICENSE', 'renderer.js.LEGAL.txt', '第三方许可证.txt'].map(file => read(assets + file));
  writeFileSync(resolve(target, 'NOTICE.txt'), notices.join('\n\n').replace(/[ \t]+$/gm, ''));
  return { version: origin.rendererVersion, upstream: origin.upstreamCommit, sha256: origin.sha256 };
}

function embedScripts(raw, path) {
  const dir = dirname(path);
  return raw.replace(/<script\b([^>]+)\bsrc="([^"]+)"([^>]*)><\/script>/gi, (all, before, ref) => {
    if (ref.startsWith('data:')) return all;
    assert(!ref.includes('://'));
    // Only sandboxed presentation dependencies. Research telemetry adapters are unnecessary.
    if (/free-exploration|native-task-observation/u.test(ref)) return '';
    const data = read(resolve(base, dir, ref.split('?')[0]));
    return '<script>' + data.replace(/<\/script/gi, '<\\/script') + '</script>';
  }).replace(/<link\b[^>]+href="([^"]+)"[^>]*>/gi, (all, ref) => {
    if (ref.startsWith('data:')) return all;
    return '<style>' + read(resolve(base, dir, ref)) + '</style>';
  });
}

// Record only a completed change on an authored range input, never arbitrary text or click streams.
const adapter = '<script>(' + function classWidget(){
  const { window, document } = globalThis;
  function announce(type, payload = {}) { window.parent.postMessage({ type, ...payload }, '*'); }
  const sliders = () => Array.from(document.querySelectorAll('input[type=range]')).filter(item => item.id);
  const scenarioButtons = () => Array.from(document.querySelectorAll('button[onclick^="setFunctionType("], .func-btn[data-func]'));
  function restore(data) {
    if (Number.isInteger(data.scenario)) scenarioButtons()[data.scenario]?.click();
    for (const slider of sliders()) {
      const value = data.parameters?.[slider.id];
      if (!Number.isFinite(value)) continue;
      slider.value = String(value);
      slider.dispatchEvent(new window.Event('input', { bubbles: true }));
    }
    const advance = document.getElementById('rv');
    const seen = document.querySelectorAll('.step.on').length;
    if (advance && data.steps <= 8) for (let i = seen; i < data.steps; i++) advance.click();
  }
  window.addEventListener('message', ({ data, source }) => {
    if (source === window.parent && data?.type === 'promaic:resume') restore(data);
  });
  function listen() {
    document.addEventListener('change', e => {
      if (!e.isTrusted || !e.target.matches('input[type=range]') || !e.target.id) return;
      const control = e.target.id;
      const value = Number(e.target.value);
      const scenario = scenarioButtons().findIndex(item => item.classList.contains('active'));
      if (Number.isFinite(value)) announce('promaic:parameter', { control, value, scenario: Math.max(0, scenario) });
    }, true);
    if (!document.getElementById('rv')) announce('promaic:activity-ready');
  }
  window.addEventListener('load', listen, { once: true });
}.toString() + ')()</script>';

// Only an explicit change of the teaching scenario invalidates the comparison.
const scenarioAdapter = '<script>(' + function scenarioWidget() {
  const { document, window } = globalThis;
  document.addEventListener('click', event => {
    if (!event.isTrusted) return;
    const options = [...document.querySelectorAll('button[onclick^="setFunctionType("], .func-btn[data-func]')];
    const scenario = options.indexOf(event.target.closest('button'));
    if (scenario < 0 || options[scenario].classList.contains('active')) return;
    window.setTimeout(() => {
      if (options[scenario].classList.contains('active')) {
        window.parent.postMessage({ type: 'promaic:scenario', scenario }, '*');
      }
    });
  }, true);
}.toString() + ')()</script>';

function instrument(source, point, simulation) {
  const paired = simulation && ['GH-03-K01', 'GH-04-K03'].includes(point);
  const scenarios = simulation && ['GH-02-K01', 'GH-02-K02'].includes(point);
  const active = paired ? pairedAdapter : adapter;
  return source.replace(/<\/body>/i, () => active + (scenarios ? scenarioAdapter : '') + '</body>');
}

function interaction(point, resource) {
  const path = 'resources/' + resource.root + '/' + resource.file;
  let raw = read(path);
  if (point.id === 'GH-04-K03' && resource.type === 'simulation') raw = chainLayout(raw);
  if (point.id === 'GH-03-K02' && resource.type === 'simulation') {
    // An iframe may report zero width during activation. A negative sample step never terminates.
    raw = raw.replace('function draw() {', 'function draw() { if (W <= MARGIN.left + MARGIN.right || H <= MARGIN.top + MARGIN.bottom) return;');
    raw = raw.replace(' / (gx * 2);', ' / Math.max(2, gx * 2);');
  }
  const source = embedScripts(raw, path).replace(/,url\(about:invalid\) format\("[^"]+"\)/g, '');
  const content = instrument(source, point.id, resource.type === 'simulation');
  const key = point.id + '-' + resource.type + '.html';
  const file = asset(key, content, 'lab-' + point.id.slice(3, 5));
  const ranges = [...raw.matchAll(/<input\b[^>]*type=["']range["'][^>]*>/gi)].map(([tag]) => {
    const attr = name => new RegExp('\\b' + name + '=["\\x27]([^"\\x27]+)').exec(tag)?.[1];
    return { id: attr('id')?.slice(0, 56), min: Number(attr('min') ?? 0), max: Number(attr('max') ?? 100) };
  });
  return { kind: resource.type, file, title: resource.title, point: point.id, ranges: ranges.filter(row => row.id) };
}

function tracks(actions, path, code) {
  const speech = [];
  let effect;
  for (const item of actions) {
    if (['spotlight', 'laser'].includes(item.type)) effect = { type: item.type, elementId: item.elementId };
    if (item.type !== 'speech' || !item.audioRef) continue;
    assert(/^audio\/[^/]+\.(?:mp3|m4a|wav)$/i.test(item.audioRef));
    const data = read(path + '/' + item.audioRef, true);
    const file = asset(digest(data).slice(0, 20) + '.' + item.audioRef.split('.').pop(), data, 'voice-' + code.slice(3, 5));
    speech.push({ text: item.text, file, effect });
    effect = undefined;
  }
  return speech;
}

function workedPage(source) {
  // A freshly attached sandbox can report 0 × 0 before its first layout. The canvas must be
  // remeasured after layout, and the ready message must describe a clickable control.
  const listener = "window.addEventListener('resize',fit);fit();";
  const marker = "parent.postMessage({type:'cq:authored-lecture-ready'";
  assert.ok(source.includes(listener) && source.includes(marker));
  const ready = "function reportWhenVisible(){var target=document.getElementById('rv');"
    + "if(!target||target.getBoundingClientRect().width<1){requestAnimationFrame(reportWhenVisible);return;}"
    + source.slice(source.indexOf(marker), source.indexOf(';', source.indexOf(marker)) + 1) + "}";
  const result = source.replace(listener, listener + "new ResizeObserver(fit).observe(document.documentElement);requestAnimationFrame(fit);")
    .replace(/parent\.postMessage\(\{type:'cq:authored-lecture-ready'[^;]+;/, 'requestAnimationFrame(reportWhenVisible);' + ready);
  return instrument(result);
}

function chapter(point, folder) {
  const { slide, id } = point;
  const path = 'resources/' + folder;
  const index = JSON.parse(read(path + '/index.json'));
  const scene = index.scenes.find(s => s.order === slide.sceneOrder && s.type === 'slide');
  assert.ok(scene, id);
  const original = slide.pages?.[0] ?? slide.canvas;
  assert(original?.elements?.length);
  const canvas = asset(id + '.json', JSON.stringify(original));
  const pages = [{ kind: 'slide', point: id, title: slide.title, file: canvas, tracks: tracks(scene.actions, path, id) }];
  for (const extra of slide.lecturePages ?? []) {
    const src = root + 'pro-supplements-r11/' + id + '.html';
    const narration = tracks(extra.teachingActions, root + 'pro-supplements-r11', id);
    pages.push({ kind: 'worked', point: id, title: extra.title, file: asset(id + '.html', workedPage(read(src))), tracks: narration });
  }
  for (const resource of point.resourceCandidates) {
    if (['simulation', 'mindMap'].includes(resource.type)) pages.push(interaction(point, resource));
  }
  return pages;
}

mkdirSync(target, { recursive: true });
const engine = renderer();
const route = JSON.parse(read('data/multi-scene-learning-route.json'));
const units = {};
for (const module of route.chapters.flatMap(item => item.modules)) {
  for (const point of module.knowledgePoints) {
    if (selected.includes(point.id)) units[point.id] = chapter(point, module.source.resourceRoot);
  }
}
assert.equal(Object.keys(units).length, selected.length);
for (const [name, data] of pack) writeFileSync(resolve(target, name + '.pack'), Buffer.concat(data.chunks));
const catalog = { source: 'https://github.com/LJHSTO/calculus-quest-experiment/tree/' + release, engine, units, sections, files };
writeFileSync(resolve(target, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
console.log('OpenMAIC', Object.keys(units).length, Object.values(units).flat().length, Object.keys(sections).length);
