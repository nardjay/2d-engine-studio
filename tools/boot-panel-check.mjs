#!/usr/bin/env node
/**
 * boot-panel-check.mjs — the crash panel must be safe and must let go.
 *
 * Runs index.html's inline boot script in jsdom and checks the two things the
 * review found broken there:
 *
 *   1. panel() built HTML from strings, so a URL or an error message carrying
 *      markup executed (DOM-XSS on the page whose job is to report errors);
 *   2. __bootOk() and the watchdog left global listeners attached, so any later
 *      runtime error re-rendered the boot panel over a healthy studio.
 *
 *   npm install jsdom      # dev-only, not shipped
 *   node tools/boot-panel-check.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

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

const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const bootScript = (html.match(/<script>([\s\S]*?)<\/script>/g) || [])
  .map(block => block.replace(/^<script>|<\/script>$/g, ''))
  .find(source => source.includes('__bootFail')) || '';
const results = [];
const check = (name, fn) => {
  try { fn(); results.push('PASS ' + name); }
  catch (error) { results.push('FAIL ' + name + ': ' + error.message); }
};
const assert = (condition, message) => { if (!condition) throw new Error(message); };

if (!bootScript.trim()) {
  console.error('No inline boot script found in index.html — did the panel move?');
  process.exit(1);
}

/** A page with the boot script running and its listeners recorded. */
const boot = (url = 'https://example.test/') => {
  const dom = new JSDOM(html.replace(/<script>[\s\S]*?<\/script>/g, ''), { url, runScripts: 'outside-only' });
  const { window } = dom;
  const added = [], removed = [];
  const add = window.addEventListener.bind(window);
  const remove = window.removeEventListener.bind(window);
  window.addEventListener = (type, fn, options) => { added.push({ type, fn, capture: !!(options === true || (options && options.capture)) }); return add(type, fn, options); };
  window.removeEventListener = (type, fn, options) => { removed.push({ type, fn, capture: !!(options === true || (options && options.capture)) }); return remove(type, fn, options); };
  const cleared = [];
  const realClear = window.clearTimeout.bind(window);
  window.clearTimeout = id => { cleared.push(id); return realClear(id); };
  window.eval(bootScript);
  return { window, added, removed, cleared };
};

const errorEvent = (window, error) => {
  const event = new window.ErrorEvent('error', { error, message: error && error.message });
  window.dispatchEvent(event);
  return event;
};

check('the boot panel never executes markup from an error message', () => {
  const { window } = boot('https://example.test/?q=<img src=x onerror="window.pwned=1">');
  errorEvent(window, new Error('<img src=x onerror="window.pwned=1">'));
  const box = window.document.getElementById('boot-error');
  assert(box, 'the panel did not appear for a startup error');
  assert(!box.querySelector('img'), 'markup inside the error message became an element');
  assert(box.textContent.includes('<img src=x onerror='), 'the message should be shown as literal text');
  assert(window.pwned === undefined, 'the injected handler ran');
});

check('a URL with markup is rendered as text, not as HTML', () => {
  const { window } = boot('https://example.test/?x=<script>window.pwned=2</script>');
  errorEvent(window, new Error('boom'));
  const box = window.document.getElementById('boot-error');
  assert(!box.querySelector('script'), 'the page URL was parsed as HTML');
  assert(box.textContent.includes('Page: https://example.test/?x='), 'the page URL is not shown');
  assert(window.pwned === undefined, 'the injected script ran');
});

check('one error produces one panel, and a later failure does not repaint it', () => {
  const { window } = boot();
  errorEvent(window, new Error('first'));
  const first = window.document.getElementById('boot-error');
  assert(first, 'no panel for the first failure');
  window.__bootFail('Second', 'ignored');
  assert(window.document.querySelectorAll('#boot-error').length === 1, 'the panel was duplicated');
  assert(/first/.test(first.textContent), 'the first diagnosis was overwritten');
});

check('__bootOk removes exactly the listeners it added', () => {
  const { window, added, removed, cleared } = boot();
  assert(added.some(l => l.type === 'error'), 'the boot script never listened for errors');
  window.__bootOk();
  for (const listener of added) {
    const gone = removed.some(r => r.type === listener.type && r.fn === listener.fn && r.capture === listener.capture);
    assert(gone, `the ${listener.type} listener (capture=${listener.capture}) was never removed`);
  }
  assert(cleared.length >= 1, 'the ten-second watchdog was not cleared');
});

check('after booting, an error no longer reopens the panel', () => {
  const { window } = boot();
  window.__bootOk();
  errorEvent(window, new Error('a later, unrelated runtime error'));
  assert(!window.document.getElementById('boot-error'), 'a healthy studio got the crash panel back');
  assert(!window.document.getElementById('boot-splash'), 'the splash survived a successful boot');
});

check('a rejected startup promise still reports, once', () => {
  const { window } = boot();
  const event = new window.Event('unhandledrejection');
  event.reason = new Error('module import failed');
  window.dispatchEvent(event);
  const box = window.document.getElementById('boot-error');
  assert(box && /module import failed/.test(box.textContent), 'the rejection was not reported');
});

const failed = results.filter(r => r.startsWith('FAIL'));
for (const line of results) console.log('  ' + line);
console.log(`\nboot-panel-check: ${failed.length ? 'FAILED' : 'passed'} (${results.length - failed.length}/${results.length})`);
process.exit(failed.length ? 1 : 0);
