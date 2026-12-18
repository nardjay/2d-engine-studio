#!/usr/bin/env node
/**
 * example-check.mjs — the gallery's one-click path, end to end.
 *
 * Boots the real index.html three ways and checks what a visitor gets:
 *   ?example=sky-hop                 → the editor opens that project
 *   ?example=sky-hop&play=1          → it drops straight into Play
 *   ?example=star-patrol&embed=1     → bare runtime, no editor chrome (the
 *                                      gallery's live preview iframe)
 *   ?example=../../etc/passwd        → refused, with a readable message
 *
 *   npm install jsdom        # dev-only, not shipped
 *   node tools/example-check.mjs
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
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  const file = join(ROOT, path === '/' ? 'index.html' : path);
  if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': (TYPES[extname(file)] || 'application/octet-stream') + '; charset=utf-8' });
  res.end(readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const results = [];
const check = (name, fn) => {
  try { fn(); results.push('PASS ' + name); }
  catch (error) { results.push('FAIL ' + name + ': ' + error.message); }
};
const assert = (condition, message) => { if (!condition) throw new Error(message); };

/** Boot index.html at `query` and hand back the live window. */
async function boot(query) {
  const consoleErrors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => consoleErrors.push(String(e.message || e)));
  const dom = new JSDOM(readFileSync(join(ROOT, 'index.html'), 'utf8'), {
    url: BASE + '/' + query, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.fetch = (u, o) => globalThis.fetch(new URL(String(u), BASE + '/').href, o); },
  });
  const { window } = dom;
  globalThis.window = window;
  globalThis.document = window.document;
  // Overwrite every time: each boot is a different document, and a stale
  // `Node` would make `instanceof` fail for the new window's nodes.
  for (const key of ['requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement', 'HTMLInputElement',
    'HTMLSelectElement', 'HTMLTextAreaElement', 'Element', 'Node', 'Event', 'CustomEvent',
    'KeyboardEvent', 'MouseEvent', 'getComputedStyle', 'Image', 'Audio', 'localStorage', 'indexedDB',
    'URL', 'Blob', 'File', 'FileReader', 'DOMParser']) {
    try { if (window[key] !== undefined) globalThis[key] = window[key]; } catch { /* read-only */ }
  }
  // a fresh module graph per boot, the same way a browser reload would
  const stamp = '?check=' + Math.random().toString(36).slice(2);
  await import(new URL('file://' + join(ROOT, 'js/main.js')).href + stamp);
  await new Promise(r => setTimeout(r, 700));
  return { window, consoleErrors };
}

/* 1 — open in the editor */
{
  const { window, consoleErrors } = await boot('?example=sky-hop');
  const app = window.__app;
  check('?example= opens the project in the editor', () => {
    assert(app && !app.editor.runtime, 'the editor should not be playing yet');
    const project = app.editor.project;
    assert(project, 'no project was opened');
    assert(project.name === 'Sky Hop', `opened "${project.name}"`);
    assert(project.objects.length >= 8, `only ${project.objects.length} objects`);
    assert(window.document.getElementById('editor').classList.contains('hidden') === false, 'the editor stayed hidden');
    assert(window.document.getElementById('dashboard').classList.contains('hidden'), 'the dashboard is still on screen');
  });
  check('?example= loads without a jsdom error', () => assert(consoleErrors.length === 0, consoleErrors[0]));
}

/* 2 — straight into Play */
{
  const { window } = await boot('?example=sky-hop&play=1');
  const app = window.__app;
  check('&play=1 starts the game immediately', () => {
    assert(app.editor.runtime, 'Play mode did not start');
    assert(app.editor.runtime.stage, 'the runtime has no stage');
    assert(app.editor.runtime.project.objects.some(o => o.name === 'Hero'), 'the hero is missing from the running project');
  });
}

/* 3 — bare runtime for the gallery iframe */
{
  const { window } = await boot('?example=star-patrol&embed=1');
  const app = window.__app;
  check('&embed=1 mounts only the runtime', () => {
    assert(app.embedded, 'no embedded runtime');
    assert(app.embedded.stage && app.embedded.stage.isConnected, 'the embedded stage is not in the document');
    assert(window.document.body.classList.contains('embed-mode'), 'embed-mode class missing');
    assert(window.document.getElementById('dashboard').classList.contains('hidden'), 'the dashboard is still visible');
  });
}

/* 4 — a bad name is refused, not fetched */
{
  const { window } = await boot('?example=../index');
  const app = window.__app;
  check('a path-shaped example name is refused', () => {
    assert(!app.embedded, 'it tried to embed something');
    assert(!app.editor.project, 'it opened a project');
    assert(window.document.getElementById('dashboard').classList.contains('hidden') === false,
      'the dashboard should be showing after a refused link');
  });
}

/* 5 — the gallery page itself: four cards, and a click swaps the live preview */
{
  const dom = new JSDOM(readFileSync(join(ROOT, 'examples/index.html'), 'utf8'), { url: BASE + '/examples/', runScripts: 'dangerously' });
  check('the gallery lists every example and its preview runs the real runtime', () => {
    const { window } = dom;
    const cards = window.document.querySelectorAll('[data-slug]');
    assert(cards.length >= 4, `only ${cards.length} cards`);
    const frame = window.document.getElementById('preview');
    assert(frame, 'no preview iframe');
    assert(frame.getAttribute('src').includes('embed=1'), 'the preview must use the runtime-only embed mode');
    const before = frame.getAttribute('src');
    window.document.querySelector('[data-slug="star-patrol"]').click();
    const after = frame.getAttribute('src');
    assert(after.includes('example=star-patrol') && after !== before, 'clicking a card did not load that game');
    for (const card of cards) {
      const slug = card.dataset.slug;
      assert(existsSync(join(ROOT, 'examples', slug + '.json')), `card "${slug}" has no project file`);
    }
  });
}

const failed = results.filter(r => r.startsWith('FAIL'));
for (const line of results) console.log('  ' + line);
console.log(`\nexample-check: ${failed.length ? 'FAILED' : 'passed'} (${results.length - failed.length}/${results.length})`);
server.close();
process.exit(failed.length ? 1 : 0);
