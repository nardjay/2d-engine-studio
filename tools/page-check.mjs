#!/usr/bin/env node
/**
 * page-check.mjs — prove benchmark.html actually works.
 *
 * The page is a module + a canvas + a game loop, which is exactly the kind of thing
 * that rots silently: a renamed import, a moved helper, a typo in a scene builder,
 * and all the user sees is a blank stage. This loads the page's real inline module
 * under jsdom, clicks the buttons, and fails unless the panel reaches a verdict
 * (a measured fps, or a diagnosis we recognise).
 *
 *   npm install jsdom      # dev-only
 *   node tools/page-check.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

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
const { JSDOM } = jsdom;
const PAGE = 'benchmark.html';
const html = readFileSync(join(ROOT, PAGE), 'utf8');
const moduleSource = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];

// Node cannot resolve relative specifiers from a temp file, so point them at the repo.
const rewritten = moduleSource.replace(/(['"])(\.\/[^'"]+)\1/g, (_, quote, spec) => {
  return quote + pathToFileURL(join(ROOT, spec)).href + quote;
});
const modulePath = join(tmpdir(), `benchmark-page-${process.pid}.mjs`);
writeFileSync(modulePath, rewritten);

const dom = new JSDOM(html.replace(/<script type="module">[\s\S]*?<\/script>/, ''), {
  url: 'http://localhost/' + PAGE,
  pretendToBeVisual: true,
});
const { window } = dom;
globalThis.window = window;
globalThis.document = window.document;
for (const key of ['HTMLElement', 'Element', 'Node', 'Event', 'CustomEvent', 'MouseEvent',
  'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame',
  'Image', 'Audio', 'location']) {
  try { if (window[key] !== undefined) globalThis[key] = window[key]; } catch { /* read-only */ }
}

const out = window.document.getElementById('out');
const click = label => {
  const button = [...window.document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(label));
  if (!button) throw new Error(`no button starting with "${label}"`);
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
};
const panel = () => out.textContent.trim();
const wait = ms => new Promise(r => setTimeout(r, ms));

let failed = false;
const check = (name, ok, detail) => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${ok ? '' : ' — ' + detail}`);
  if (!ok) failed = true;
};

try {
  await import(pathToFileURL(modulePath).href);
  check('the page module loads and binds its buttons', true);

  click('250 sprites');
  await wait(4200);
  let text = panel();
  check('a sprite scene reports a measured frame rate',
    /measured: \d+\.\d+ fps/.test(text) || /0 frames in 3 seconds/.test(text), text.replace(/\n+/g, ' | ').slice(0, 220));
  check('the verdict explains what it means',
    /Comfortable|short of 60|DOM ceiling|tab is hidden|never ran/.test(text), text.replace(/\n+/g, ' | ').slice(0, 220));

  click('40 × 30 tilemap');
  await wait(1200);
  text = panel();
  const hasCanvas = (() => {
    try { return !!window.document.createElement('canvas').getContext('2d'); } catch { return false; }
  })();
  check('the tilemap scene either runs or explains itself',
    hasCanvas ? /tilemap|measured|frames/.test(text) : /no 2D canvas/.test(text),
    text.replace(/\n+/g, ' | ').slice(0, 220));
} catch (error) {
  console.error('  ✗ page module threw: ' + ((error && error.message) || error));
  failed = true;
}

console.log(failed ? 'page-check: FAILED' : 'page-check: passed');
process.exit(failed ? 1 : 0);
