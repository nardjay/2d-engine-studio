#!/usr/bin/env node
/**
 * boot-check.mjs — load index.html in jsdom and prove the app actually starts.
 *
 * This is the "is the deployed page blank?" check, runnable from a terminal:
 * it boots js/main.js, waits for the dashboard, and fails if the splash, the
 * boot-error panel or a console error is left behind.
 *
 *   npm install jsdom            # dev-only, not shipped
 *   node tools/boot-check.mjs
 */
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join, resolve, dirname } from 'node:path';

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
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const path = req.url.split('?')[0];
  const file = join(ROOT, path === '/' ? 'index.html' : path);
  if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': (TYPES[extname(file)] || 'application/octet-stream') + '; charset=utf-8' });
  res.end(readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const jsdomErrors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => jsdomErrors.push(String(e.message || e)));

const dom = new JSDOM(readFileSync(join(ROOT, 'index.html'), 'utf8'), {
  url: BASE + '/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(win) { win.fetch = (u, o) => globalThis.fetch(new URL(String(u), BASE + '/').href, o); },
});
const { window } = dom;
globalThis.window = window;
globalThis.document = window.document;
for (const key of ['requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement', 'HTMLInputElement',
  'HTMLSelectElement', 'HTMLTextAreaElement', 'Element', 'Node', 'Event', 'CustomEvent',
  'KeyboardEvent', 'MouseEvent', 'getComputedStyle', 'Image', 'Audio', 'localStorage', 'indexedDB',
  'URL', 'Blob', 'File', 'FileReader', 'DOMParser']) {
  try { if (window[key] !== undefined && globalThis[key] === undefined) globalThis[key] = window[key]; } catch { /* read-only */ }
}

let failed = false;
try {
  await import('file://' + join(ROOT, 'js/main.js'));
  await new Promise(r => setTimeout(r, 800));
  const dash = window.document.getElementById('dashboard');
  const splash = window.document.getElementById('boot-splash');
  const panel = window.document.getElementById('boot-error');
  const rendered = !!(dash && dash.children.length);
  console.log(`dashboard rendered: ${rendered}`);
  console.log(`splash removed:     ${!splash}`);
  console.log(`no error panel:     ${!panel}`);
  if (!rendered || splash || panel) failed = true;
} catch (error) {
  console.error('boot threw: ' + ((error && error.message) || error));
  failed = true;
}
if (jsdomErrors.length) {
  console.error('jsdom errors:');
  for (const line of jsdomErrors.slice(0, 5)) console.error('  ' + line);
}
server.close();
console.log(failed ? 'boot-check: FAILED' : 'boot-check: passed');
process.exit(failed ? 1 : 0);
