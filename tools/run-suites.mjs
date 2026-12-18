#!/usr/bin/env node
/**
 * run-suites.mjs — run the browser regression pages in Node with jsdom.
 *
 * The suites are real pages (open them in a browser and they run there). This
 * runner exists so the same files can be checked from a terminal or CI without a
 * headless browser. jsdom is a dev-only dependency and is NOT part of the app:
 *
 *   npm install jsdom          # once, anywhere
 *   node tools/run-suites.mjs  # or: node tools/run-suites.mjs tests/runtime-regressions.html
 *
 * Point at a different install with JSDOM_PATH=/path/to/node_modules/jsdom.
 */
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, resolve, dirname } from 'node:path';

const HERE = dirname(new URL(import.meta.url).pathname);
const ROOT = resolve(HERE, '..');

let jsdom;
for (const candidate of [process.env.JSDOM_PATH, 'jsdom', join(ROOT, 'node_modules/jsdom')].filter(Boolean)) {
  try { jsdom = await import(candidate.startsWith('/') ? candidate + '/lib/api.js' : candidate); break; }
  catch { /* try the next one */ }
}
if (!jsdom) {
  console.error('jsdom not found. Install it with `npm install jsdom`, or set JSDOM_PATH=/path/to/node_modules/jsdom.');
  process.exit(2);
}
const { JSDOM, VirtualConsole } = jsdom;

const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.md': 'text/markdown' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'content-type': (TYPES[extname(file)] || 'application/octet-stream') + '; charset=utf-8' });
  res.end(readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const args = process.argv.slice(2);
const single = args.includes('--single');
const targets = args.filter(a => !a.startsWith('-'));
const pages = targets.length
  ? targets.map(t => resolve(process.cwd(), t))
  : ['tests/runtime-regressions.html', 'tests/editor-regressions.html', 'tests/blocks-regressions.html',
     'tests/subsystems-regressions.html', 'tests/storage-regressions.html']
      .map(p => join(ROOT, p));

// Each page gets its own process: the suites share one global DOM, so running
// three of them in one process leaks state between them (and hides real fails).
if (!single) {
  const { spawnSync } = await import('node:child_process');
  server.close();
  let failed = 0;
  for (const page of pages) {
    const run = spawnSync(process.execPath, [new URL(import.meta.url).pathname, '--single', page], {
      stdio: 'inherit', env: process.env,
    });
    if (run.status !== 0) failed++;
  }
  process.exit(failed ? 1 : 0);
}

let failed = 0;
for (const page of pages) {
  const html = readFileSync(page, 'utf8');
  const vc = new VirtualConsole();
  const jsdomErrors = [];
  vc.on('jsdomError', e => jsdomErrors.push(String(e.message || e)));
  const dom = new JSDOM(html, {
    url: `${BASE}/tests/${page.split('/').pop()}`,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(win) {
      win.fetch = (u, o) => nativeFetch(new URL(String(u), BASE + '/tests/x.html').href, o);
    },
  });
  const { window } = dom;
  globalThis.window = window;
  globalThis.document = window.document;
  const nativeFetch = globalThis.fetch;
  globalThis.fetch = (u, o) => nativeFetch(String(u).startsWith('http') ? String(u)
    : new URL(String(u), BASE + '/tests/x.html').href, o);
  const DOM_FORCE = ['Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'TouchEvent',
    'HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'HTMLImageElement',
    'Element', 'Node', 'Document', 'DOMParser', 'File', 'FileReader', 'Blob', 'Image', 'Audio', 'XMLHttpRequest'];
  for (const key of DOM_FORCE) { try { if (window[key] !== undefined) globalThis[key] = window[key]; } catch { /* yes */ } }
  for (const key of Object.getOwnPropertyNames(window)) {
    if (key === 'undefined' || key === 'NaN' || key === 'Infinity' || key === 'fetch') continue;
    if (globalThis[key] !== undefined) continue;
    let value;
    try { value = window[key]; } catch { continue; }
    try { globalThis[key] = typeof value === 'function' && key[0] === key[0].toLowerCase() ? value.bind(window) : value; }
    catch { /* read-only global */ }
  }

  const code = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n')
    .replace(/\.\.\/js\//g, 'file://' + join(ROOT, 'js') + '/');
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const body = code.replace(/^(\s*)import\s+([\s\S]*?)\s+from\s+(['"][^'"]+['"]);?$/gm,
    '$1const $2 = await import($3);');
  try {
    await new AsyncFunction(body)();
  } catch (error) {
    console.error(`SUITE CRASH ${page}\n${(error && error.stack) || error}`);
    failed++;
    continue;
  }
  const out = window.document.getElementById('results');
  const text = out ? out.textContent : '(no #results element)';
  const lines = text.split('\n').filter(line => line.trim());
  const fails = lines.filter(line => line.startsWith('FAIL'));
  const summary = lines[lines.length - 1] || '';
  console.log(`${page.split('/').pop().padEnd(28)} ${summary.trim()}`);
  for (const line of fails) console.log('   ' + line);
  if (fails.length) failed++;
  window.close();
}
server.close();
process.exit(failed ? 1 : 0);
