#!/usr/bin/env node
/**
 * export-check.mjs — build a standalone export and prove it runs.
 *
 * The exporter inlines ES modules as one classic script by rewriting import/export
 * syntax, and it hard-codes the module list. Both are easy to break silently: a
 * leftover `export { a, b };` or a module missing from the list still produces a
 * file — just one that throws before it draws anything.
 *
 * This builds an export of a project containing every object type, checks the
 * bundle parses, then boots the exported HTML in jsdom and asserts objects render.
 *
 *   npm install jsdom      # dev-only
 *   node tools/export-check.mjs
 */
import http from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { extname, join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
let jsdom;
for (const candidate of [process.env.JSDOM_PATH, 'jsdom', join(ROOT, 'node_modules/jsdom')].filter(Boolean)) {
  try { jsdom = await import(candidate.startsWith('/') ? candidate + '/lib/api.js' : candidate); break; }
  catch { /* next */ }
}
if (!jsdom) {
  console.error('jsdom not found. Install it with `npm install jsdom`, or set JSDOM_PATH=/path/to/node_modules/jsdom.');
  process.exit(2);
}
const { JSDOM, VirtualConsole } = jsdom;

const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  const file = join(ROOT, path === '/' ? 'index.html' : path);
  if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': (TYPES[extname(file)] || 'application/octet-stream') + '; charset=utf-8' });
  res.end(readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const nativeFetch = globalThis.fetch;
globalThis.fetch = (url, opts) => nativeFetch(String(url).startsWith('http') ? String(url) : new URL(String(url), BASE + '/index.html').href, opts);

const dom = new JSDOM('<!doctype html><body></body>', { url: BASE + '/', pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
for (const key of ['HTMLElement', 'Element', 'Node', 'Event', 'CustomEvent', 'getComputedStyle',
  'Image', 'Audio', 'localStorage', 'Blob', 'File', 'FileReader']) {
  try { if (dom.window[key] !== undefined && globalThis[key] === undefined) globalThis[key] = dom.window[key]; } catch { /* read-only */ }
}
let captured = null;
globalThis.URL.createObjectURL = blob => { captured = blob; return 'blob:captured'; };
globalThis.URL.revokeObjectURL = () => {};
dom.window.HTMLAnchorElement.prototype.click = function () {};

const { createProject, createObject } = await import('file://' + ROOT + '/js/model.js');
const { exportProjectHTML } = await import('file://' + ROOT + '/js/exporter.js');

const project = createProject('Export Check');
project.assets = [
  { id: 'sheet', name: 'sheet', kind: 'image', dataUrl: 'data:image/png;base64,AA==' },
  { id: 'still', name: 'still', kind: 'image', dataUrl: 'data:image/png;base64,AA==' },
];
project.variables.push({ id: 'v_score', name: 'Score', type: 'number', value: 0 });
const add = (type, overrides) => {
  const obj = createObject(type, project, overrides);
  project.objects.push(obj);
  return obj;
};
const player = add('shape', { name: 'Player', x: 40, y: 40, w: 32, h: 32, kind: 'rect', bg: '#ffd76e' });
player.codeScripts = [{ id: 's1', name: 'Move', hook: 'update', code: 'self.x = 40 + Math.floor(time * 8);', lang: 'js' }];
player.collides = true;
add('text', { name: 'Title', x: 10, y: 10, w: 200, h: 24, text: 'Export Check' });
add('button', { name: 'Go', x: 10, y: 300, w: 90, h: 32, text: 'Go' });
// legacy alias: a project saved before the rename still carries type 'upgrade'
project.objects.push({ id: 'legacy-upgrade', type: 'upgrade', name: 'LegacyUpgrade', x: 120, y: 300, w: 90, h: 32, text: 'Buy', layer: 3 });
add('panel', { name: 'Panel', x: 220, y: 300, w: 120, h: 60, bg: '#1c2433' });
add('image', { name: 'Still', x: 400, y: 40, w: 64, h: 64, assetId: 'still' });
add('progressbar', { name: 'Bar', x: 10, y: 340, w: 120, h: 12, valueVarId: 'v_score', maxValue: 10 });
add('counter', { name: 'ScoreLabel', x: 10, y: 360, w: 120, h: 20, variableId: 'v_score', prefix: 'Score: ' });
add('timer', { name: 'Clock', x: 600, y: 10, w: 80, h: 24, seconds: 30, running: false });
add('emitter', { name: 'Puff', x: 500, y: 200, w: 8, h: 8, rate: 0, running: false });
add('trigger', { name: 'Zone', x: 300, y: 200, w: 60, h: 60 });
const map = add('tilemap', { name: 'Map', x: 0, y: 400, cols: 6, rows: 3, tileW: 20, tileH: 20, tilesetId: 'sheet' });
map.tiles[0] = '1'; map.tiles[7] = '3';
// v3.14: a widget, a zone and a dragged control must work in the exported game too
project.variables.push({ id: 'v_pick', name: 'Pick', type: 'number', value: 0 });
project.variables.push({ id: 'v_stick', name: 'Stick', type: 'number', value: 0 });
add('dropdown', { name: 'Menu', x: 700, y: 300, w: 160, h: 34, options: 'A,B,C', variableId: 'v_pick' });
add('windzone', { name: 'Gust', x: 620, y: 100, w: 240, h: 200, forceX: 300, forceY: 0 });
add('shape', { name: 'Floaty', x: 700, y: 150, w: 20, h: 20, kind: 'rect', gravity: 300 });
add('dial', { name: 'Knob', x: 640, y: 320, w: 60, h: 60, min: 0, max: 10, step: 1, variableId: 'v_stick' });
// v3.13: a custom module + a signal must work in the exported game too
project.modules.push({ id: 'mod-util', name: 'util', code: 'exports.double = n => n * 2;' });
project.scripts.onStart = [
  'const util = require("util");',
  'set("Score", util.double(3));',
  'on("ready", value => log("[game] ready " + value));',
  'fire("ready", 42);',
  'log("[game] export booted");',
].join('\n');
// v3.12 runtime settings must survive the export and be honoured by the bundled loop
project.settings.showFps = true;
project.settings.timeScale = 1;

const results = [];
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${ok ? '' : ' — ' + detail}`);
  results.push(ok);
};

try {
  await exportProjectHTML(project);
} catch (error) {
  console.error('  ✗ export threw: ' + ((error && error.message) || error));
  server.close();
  process.exit(1);
}
const html = captured ? await captured.text() : '';
check('export produced a document', /<!DOCTYPE html>/i.test(html), 'no doctype in output');

const bundle = (html.match(/<script>\n([\s\S]*?)\n<\/script>/) || [])[1] || '';
const leftovers = bundle.split('\n').filter(line => /^\s*(import|export)\s/.test(line));
check('the bundle has no module syntax left', leftovers.length === 0, leftovers.slice(0, 2).join(' | '));
let parses = true;
try { new Function(bundle); } catch (error) { parses = false; console.error('    ' + error.message); }
check('the bundle is a valid classic script', parses);
check('the cache-busted engine is what got bundled', /\?v=\d+/.test(html) || bundle.length > 1000, 'bundle looks empty');

// an export must run: boot it and look at the stage
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', error => errors.push(String(error.message || error)));
const game = new JSDOM(html, { url: BASE + '/export.html', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc });
const win = game.window;
const logs = [];
win.console.log = (...args) => logs.push(args.join(' '));
writeFileSync(join(tmpdir(), 'export-check.html'), html);
await new Promise(r => setTimeout(r, 150));
const overlay = win.document.getElementById('tap-to-start');
if (overlay) overlay.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
await new Promise(r => setTimeout(r, 400));
const root = win.document.getElementById('game-root');
const nodes = root ? root.querySelectorAll('[data-object-id]').length : 0;
const cells = root ? root.querySelectorAll('.tilemap-cell').length : 0;
check('the exported game boots', logs.some(line => line.includes('export booted')), logs.slice(0, 2).join(' | '));
check('objects render in the export', nodes >= 10, `${nodes} object nodes`);
check('the tilemap renders its painted cells', cells === 2, `${cells} cells`);
check('no runtime errors in the export', errors.length === 0, errors.slice(0, 2).join(' | '));
const badge = root ? root.querySelector('.rt-fps') : null;
check('the exported game honours Show FPS', !!badge && /fps/.test(badge.textContent), 'no .rt-fps badge');
const embedded = (html.match(/"showFps":\s*true/) || [])[0];
check('the exported JSON carries the runtime settings', !!embedded, 'showFps missing from the export');
check('require() works in the exported game', logs.some(line => line.includes('export booted')) && /Score: 6/.test(root ? root.textContent : ''),
  'the module did not run (expected Score: 6)');
check('signals fire in the exported game', logs.some(line => line.includes('ready 42')), logs.join(' | '));

const rt = win.__rt;
if (!rt) {
  check('the export exposes a runtime for diagnosis', false, 'window.__rt missing');
} else {
  const pick = rt.project.variables.find(v => v.name === 'Pick');
  const menu = rt.project.objects.find(o => o.name === 'Menu');
  rt.nodes.get(menu.id).click();
  check('a dropdown writes its variable in the export', rt.values.get(pick.id) === 1, `Pick is ${rt.values.get(pick.id)}`);
  const floaty = rt.project.objects.find(o => o.name === 'Floaty');
  check('a wind zone pushes a body in the export', (floaty.vx || 0) > 0, `vx ${floaty.vx}`);
  const knob = rt.project.objects.find(o => o.name === 'Knob');
  const stick = rt.project.variables.find(v => v.name === 'Stick');
  rt.dragControl(knob, knob.x + knob.w / 2, knob.y + knob.h); // straight down = maximum
  check('dragging a dial writes its variable in the export', rt.values.get(stick.id) === 10, `Stick is ${rt.values.get(stick.id)}`);
}

server.close();
const passed = results.every(Boolean);
console.log(passed ? 'export-check: passed' : `export-check: FAILED (${results.filter(r => !r).length} checks)`);
process.exit(passed ? 0 : 1);
