import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const theme = readFileSync(new URL('./openmaic-chain.css', import.meta.url), 'utf8');

function patch(html, pattern, text) {
  assert(pattern.test(html), 'The pinned OpenMAIC widget has changed. Check adapter anchors: ' + pattern);
  return html.replace(pattern, () => text);
}

// Only the composite-function simulation uses this compact layout. Keep its
// original slider callbacks, drawing routines and equations. Put the formula
// below the graph and build a legend matching the three visible curves.
export function chainLayout(raw) {
  let page = patch(raw, /<script id="openmaic-courseware-layout-runtime-v52">[\s\S]*?<\/script>/, '');
  page = patch(page, /<\/head>/, '<style>' + theme + '</style></head>');
  page = patch(page, /<div class="header">[\s\S]*?<\/div>/,
    '<div class="header"><span>内层 g(x) = kx</span><span>复合 f(g(x)) = (kx)²</span><span>切线</span></div>');
  page = patch(page, /<div class="hud-overlay"[\s\S]*?<div class="result-panel"/,
    '<div id="hud-overlay"><span id="pos-display"></span><span id="fval-display"></span></div></div><div class="result-panel"');
  page = patch(page, /<div class="keyboard-hint"[\s\S]*?<\/div>\s*<\/div>/, '');
  page = patch(page, /链式倍率<\/span>/, '复合导数</span>');
  page = patch(page, /<span class="name">外层导数值/, '<span class="name">外层导数');
  page = patch(page, /const PADDING = \{ top: 80, right: 30, bottom: 70, left: 50 \};/,
    'const PADDING = { top: 34, right: 18, bottom: 24, left: 24 };');
  page = patch(page, /\/\/ y range: -5 to 20\s*return area\.y [^\n]+;/,
    'const tick = gridStep(); return area.y + (5 - val / tick) * area.h / 6;');
  page = patch(page, /function drawGrid\(area\) \{/,
    'function gridStep() { return Math.max(2, Math.ceil(fg(state.x_pos, state.inner_slope_k) / 4)); }\nfunction drawGrid(area) {');
  page = patch(page, /for \(let y = -4; y <= 20; y \+= 2\)/,
    'for (let y = -gridStep(); y <= 5 * gridStep(); y += gridStep())');
  page = patch(page, /for \(let y = -4; y <= 20; y \+= 4\)/,
    'for (let y = -gridStep(); y <= 5 * gridStep(); y += gridStep())');
  page = patch(page, /ctx\.fillStyle = '#64748b';\s*ctx\.font = '11px monospace';/,
    "ctx.fillStyle = '#b5c6e0'; ctx.font = '12px monospace';");
  page = patch(page, /\/\/ Legend\s*if \(W > 350\)[\s\S]*?\/\/ Highlight effect/, '// Highlight effect');
  page = patch(page, /if \(Math\.abs\(slope\) < 100\)/, 'if (Number.isFinite(slope))');
  page = patch(page, /const run = 0\.8;/, 'const run = x0 > 2.4 ? -0.8 : 0.8;');
  // The original "inner tangent" call anchors the line at f(g(x)) instead
  // of g(x). The linear inner function itself is already its own tangent.
  page = patch(page, /\/\/ Draw inner tangent arrow[\s\S]+?\/\/ Highlight effect/, '// Highlight effect');
  page = patch(page, /ctx\.globalAlpha = 0\.4;\s*drawFunctionLine/, 'ctx.globalAlpha = 0.85; drawFunctionLine');
  page = patch(page, /#8b5cf6/g, '#a687ff');
  page = patch(page, /  if \(k === 1\) \{\s*explanation\.textContent =[\s\S]*?\/\/ Update slider displays/,
    "  explanation.textContent = fp === 0 ? '外层导数为 0，乘上 k 后仍是 0' : " +
    "k === 1 ? '内层导数是 1，两列读数相同' : '内层导数为 ' + k.toFixed(1) + '，它是式中的乘数';\n\n  // Update slider displays");
  return page;
}
