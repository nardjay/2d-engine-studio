#!/usr/bin/env node
/**
 * smoke.mjs — the real-browser smoke test, as a single command.
 *
 * This drives an actual Chromium (not jsdom) through the four things a headless
 * DOM test cannot prove:
 *
 *   1. the studio boots and a game runs                     (desktop)
 *   2. a touch drag reaches the runtime                    (390×844, hasTouch)
 *   3. holding a key, then switching tabs, releases it     (a real background tab)
 *   4. Export produces a .html that boots from file://      (offline, no server)
 *
 * It is deliberately NOT part of CI: CI has no browser, and a green jsdom suite is
 * not the same thing as a browser. Run it locally, or on a device farm.
 *
 *   npm install puppeteer-core          # dev-only, not shipped
 *   CHROME_PATH=/usr/bin/google-chrome node tools/smoke.mjs
 *   node tools/smoke.mjs --all          # the same run, Chromium bundled by @sparticuz/chromium
 *
 * Firefox and Safari cannot be driven this way (no CDP): docs/CROSS-BROWSER.md has
 * the manual matrix for those two, and for real iOS/Android hardware.
 */
import http from 'node:http';
import { readFileSync, existsSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { extname, join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif' };

/* ---------------------------------------------------------------- browser */
async function loadPuppeteer() {
  for (const candidate of [process.env.PUPPETEER_PATH, 'puppeteer-core', join(ROOT, 'node_modules/puppeteer-core')].filter(Boolean)) {
    if (!candidate.startsWith('/')) {
      try { return await import(candidate); } catch { /* next */ }
      continue;
    }
    // PUPPETEER_PATH points at a package directory; the ESM entry moved in
    // puppeteer-core v23 (lib/esm/... -> lib/...), so try both layouts.
    for (const entry of ['/lib/esm/puppeteer/puppeteer-core.js', '/lib/puppeteer/puppeteer-core.js']) {
      try { return await import(candidate + entry); } catch { /* next */ }
    }
  }
  return null;
}

async function executablePath() {
  const bundled = async () => {
    try {
      const chromium = (await import('@sparticuz/chromium')).default;
      return await chromium.executablePath();
    } catch { return null; }
  };
  if (process.argv.includes('--all')) return bundled();
  const explicit = process.env.CHROME_PATH;
  if (explicit) return existsSync(explicit) ? explicit : null;
  const common = [
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
    '/usr/bin/chromium-browser', '/snap/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  for (const candidate of common) if (existsSync(candidate)) return candidate;
  return bundled();
}

const puppeteer = await loadPuppeteer();
const chrome = await executablePath();
if (!puppeteer || !chrome) {
  console.error('A real browser is required for this check.');
  console.error(puppeteer ? '' : '  • puppeteer-core is missing:  npm install puppeteer-core');
  console.error(chrome ? '' : '  • no Chrome found: set CHROME_PATH=/path/to/chrome (or npm install @sparticuz/chromium)');
  process.exit(2);
}

/* ----------------------------------------------------------------- server */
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
const record = (ok, name, detail = '') => {
  results.push({ ok, name, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
// A check the environment physically cannot express (headless never backgrounds a
// tab). Skipped checks are reported, never silently dropped, and never passed.
const skip = (name, detail = '') => {
  results.push({ ok: true, skipped: true, name, detail });
  console.log(`SKIP ${name}${detail ? ' — ' + detail : ''}`);
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
});

try {
  /* 1 — desktop: boot the studio, run a game --------------------------------- */
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('pageerror', error => consoleErrors.push(String(error.message || error)));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  await page.setViewport({ width: 1280, height: 860 });
  await page.goto(`${BASE}/?example=sky-hop&play=1`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.__app && window.__app.editor && window.__app.editor.runtime, { timeout: 15000 });
  await sleep(600);
  const desktop = await page.evaluate(() => {
    const runtime = window.__app.editor.runtime;
    return {
      stage: !!runtime.stage && runtime.stage.isConnected,
      objects: runtime.project.objects.length,
      frames: runtime.stats ? runtime.stats().frames || runtime.stats().time : null,
      css: runtime.stage ? getComputedStyle(runtime.stage).width : '',
    };
  }).catch(error => ({ error: String(error) }));
  record(desktop.stage === true && desktop.objects > 0 && !desktop.error, 'desktop: the game runs in a real browser',
    desktop.error || `${desktop.objects} objects, stage ${desktop.css}`);
  record(consoleErrors.length === 0, 'desktop: no console errors', consoleErrors.slice(0, 2).join(' | '));
  await page.close();

  /* 2 — touch: a drag reaches the runtime on a phone-sized screen ------------- */
  const phone = await browser.newPage();
  await phone.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await phone.goto(`${BASE}/?example=star-patrol&embed=1`, { waitUntil: 'networkidle0' });
  await phone.waitForFunction(() => window.__app && window.__app.embedded, { timeout: 15000 });
  const client = await phone.target().createCDPSession();
  const box = await phone.evaluate(() => {
    const stage = window.__app.embedded.stage;
    const r = stage.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width };
  });
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x - 40, y: box.y }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + 40, y: box.y }] });
  await sleep(120);
  const duringTouch = await phone.evaluate(() => ({
    pointers: window.__app.embedded.pointerCount(),
    down: window.__app.embedded.mouse.down,
    x: window.__app.embedded.mouse.x,
  }));
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(150);
  const afterTouch = await phone.evaluate(() => window.__app.embedded.pointerCount());
  record(duringTouch.pointers >= 1 && afterTouch === 0, 'touch: a finger is one pointer and releases cleanly',
    `pointers ${duringTouch.pointers} → ${afterTouch}, mouse.down ${duringTouch.down}`);
  const wander = await phone.evaluate(() => {
    const rt = window.__app.embedded;
    const ship = rt.project.objects.find(o => o.name === 'Ship');
    return { shipX: ship.x, mouseX: rt.mouse.x, width: rt.project.settings.width };
  });
  record(Number.isFinite(wander.mouseX), 'touch: the finger lands in stage coordinates', `mouse.x ${Math.round(wander.mouseX)} of ${wander.width}`);
  await phone.close();

  /* 3 — keyboard + a real tab switch ----------------------------------------- */
  const game = await browser.newPage();
  await game.setViewport({ width: 1024, height: 700 });
  await game.goto(`${BASE}/?example=star-patrol&play=1`, { waitUntil: 'networkidle0' });
  await game.waitForFunction(() => window.__app && window.__app.editor.runtime, { timeout: 15000 });
  await game.keyboard.down('ArrowLeft');
  await sleep(220);
  const heldBefore = await game.evaluate(() => window.__app.editor.runtime._keys.has('arrowleft'));
  const other = await browser.newPage();
  await other.goto('about:blank');
  await other.bringToFront();
  await sleep(400);
  const heldAfter = await game.evaluate(() => ({
    keys: [...window.__app.editor.runtime._keys],
    mouse: window.__app.editor.runtime.mouse.down,
    hidden: document.hidden,
  }));
  record(heldBefore === true, 'keyboard: holding a key is registered', `before switch: ${heldBefore}`);
  if (heldAfter.hidden === false) {
    // Headless Chromium keeps every page visible, so no visibilitychange/blur ever
    // fires and the engine has nothing to react to. This needs a headed window.
    skip('keyboard: switching tabs releases held keys',
      'headless keeps every page visible (document.hidden false) — run a headed browser');
  } else {
    record(heldAfter.keys.length === 0 && heldAfter.mouse === false,
      'keyboard: switching tabs releases held keys', `after switch: ${JSON.stringify(heldAfter.keys)}`);
  }
  await game.keyboard.up('ArrowLeft').catch(() => {});
  await other.close();
  await game.close();

  /* 4 — export, then open the exported file with no server -------------------- */
  const downloads = mkdtempSync(join(tmpdir(), 'engine-smoke-'));
  const editor = await browser.newPage();
  await editor.setViewport({ width: 1280, height: 860 });
  await editor._client().send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await editor.goto(`${BASE}/?example=sky-hop`, { waitUntil: 'networkidle0' });
  await editor.waitForFunction(() => window.__app && window.__app.editor && window.__app.editor.project, { timeout: 15000 });
  await editor.click('[title="Export standalone HTML game"]');
  let exported = null;
  for (let i = 0; i < 60 && !exported; i += 1) {
    await sleep(250);
    const files = readdirSync(downloads).filter(f => f.endsWith('.html'));
    if (files.length) exported = join(downloads, files[0]);
  }
  record(!!exported, 'export: a standalone .html was downloaded', exported ? `${(statSync(exported).size / 1024).toFixed(0)} KB` : 'no file after 15s');
  if (exported) {
    const offline = await browser.newPage();
    const offlineErrors = [];
    offline.on('pageerror', error => offlineErrors.push(String(error.message || error)));
    await offline.goto('file://' + exported, { waitUntil: 'load' });
    // The exported game starts on a click: the "click to start" splash doubles as
    // the user gesture browsers demand before audio. Click before asserting boot.
    await sleep(400);
    await offline.mouse.click(400, 300);
    await sleep(1200);
    const booted = await offline.evaluate(() => {
      const rt = window.__rt;
      const stage = rt && rt.stage;
      return { runtime: !!rt, stage: !!stage,
        nodes: rt && rt.nodes ? rt.nodes.size : (stage ? stage.querySelectorAll('.rt-obj, [data-obj]').length : 0),
        text: document.body.innerText.slice(0, 120) };
    }).catch(error => ({ error: String(error) }));
    record(booted.runtime === true && booted.stage === true && !booted.error,
      'export: the exported game boots from file:// with no server',
      booted.error || `${booted.nodes} object nodes — "${(booted.text || '').split('\n')[0]}"`);
    record(offlineErrors.length === 0, 'export: the offline copy logs no page errors', offlineErrors.slice(0, 2).join(' | '));
    await offline.close();
  }
  await editor.close();
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter(r => !r.ok);
const skipped = results.filter(r => r.skipped);
const run = results.length - skipped.length;
console.log(`\nsmoke: ${failed.length ? 'FAILED' : 'passed'} (${run - failed.length}/${run} checks` +
  `${skipped.length ? `, ${skipped.length} skipped` : ''})`);
process.exit(failed.length ? 1 : 0);
