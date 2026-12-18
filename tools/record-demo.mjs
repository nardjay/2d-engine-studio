#!/usr/bin/env node
/**
 * record-demo.mjs — record the README's demo GIF from the real studio.
 *
 * It drives a real Chromium through the loop the README advertises — open a
 * showcase game, hit Play, export — and writes an animated GIF of what the
 * browser actually painted. No mock-ups: the frames come from the same build the
 * site serves.
 *
 *   npm install puppeteer-core pngjs gifenc     # dev-only, none of this ships
 *   CHROME_PATH=/usr/bin/google-chrome node tools/record-demo.mjs
 *   node tools/record-demo.mjs --out docs/media/demo.gif --seconds 18 --fps 10
 *
 * Requires a real browser on purpose: this repository has no browser in CI, so
 * the GIF is a build artifact you record and commit, not something a headless
 * DOM can fake.
 */
import http from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, dirname } from 'node:path';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf('--' + name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const OUT = resolve(ROOT, arg('out', 'docs/media/demo.gif'));
const SECONDS = Number(arg('seconds', '18'));
const FPS = Number(arg('fps', '10'));
const WIDTH = Number(arg('width', '900'));

const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

const load = async (name, sub) => {
  for (const candidate of [process.env[name], sub, join(ROOT, 'node_modules', sub)].filter(Boolean)) {
    try { return await import(candidate.startsWith('/') ? candidate : sub); }
    catch { /* next */ }
  }
  return null;
};
const puppeteer = await load('PUPPETEER_PATH', 'puppeteer-core');
const pngModule = await load('PNGJS_PATH', 'pngjs'); // CommonJS: the class hides in `default`
const PNG = pngModule?.PNG || pngModule?.default?.PNG || null;
const gifenc = await load('GIFENC_PATH', 'gifenc');

async function chromePath() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  for (const candidate of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']) {
    if (existsSync(candidate)) return candidate;
  }
  try { return await (await import('@sparticuz/chromium')).default.executablePath(); } catch { return null; }
}

const chrome = await chromePath();
if (!puppeteer || !PNG || !gifenc || !chrome) {
  console.error('Recording needs a real browser plus three dev packages:');
  console.error(puppeteer ? '' : '  • npm install puppeteer-core');
  console.error(gifenc ? '' : '  • npm install gifenc');
  console.error(PNG ? '' : '  • npm install pngjs');
  console.error(chrome ? '' : '  • set CHROME_PATH=/path/to/chrome (or npm install @sparticuz/chromium)');
  process.exit(2);
}

const server = http.createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  const file = join(ROOT, path === '/' ? 'index.html' : path);
  if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': (TYPES[extname(file)] || 'application/octet-stream') + '; charset=utf-8' });
  res.end(readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setViewport({ width: WIDTH, height: Math.round(WIDTH * 0.62), deviceScaleFactor: 1 });
const client = await page.target().createCDPSession();
const frames = [];

/** Capture a screenshot and remember how long it should stay on screen. */
async function shot(ms) {
  const { data } = await client.send('Page.captureScreenshot', { format: 'png' });
  const png = PNG.sync.read(Buffer.from(data, 'base64'));
  frames.push({ png, ms });
}

try {
  console.log('recording: studio → showcase game → Play → export');
  await page.goto(`${BASE}/?example=sky-hop`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.__app && window.__app.editor.project, { timeout: 20000 });
  await sleep(900);
  await shot(900);

  // a few beats on the editor, then Play
  await page.evaluate(() => window.__app.editor.setSelection([window.__app.editor.project.objects.find(o => o.name === 'Hero').id]));
  await sleep(700);
  await shot(800);
  await page.evaluate(() => window.__app.editor.play(false));
  await sleep(400);
  for (let i = 0; i < Math.round(SECONDS * FPS * 0.5); i += 1) {
    await shot(1000 / FPS);
    await sleep(1000 / FPS);
  }
  // back out, hit export, show the toast
  await page.evaluate(() => window.__app.editor.stopRuntime());
  await sleep(400);
  await shot(700);
  await page.click('[title="Export standalone HTML game"]').catch(() => {});
  await sleep(700);
  await shot(1200);
} finally {
  await browser.close();
  server.close();
}

/* ------------------------------------------------------------------- gif */
const { GIFEncoder, quantize, applyPalette } = gifenc;
const encoder = GIFEncoder();
const width = frames[0].png.width;
const height = frames[0].png.height;
let total = 0;
for (const frame of frames) {
  const palette = quantize(frame.png.data, 256, { format: 'rgba4444' });
  const index = applyPalette(frame.png.data, palette, 'rgba4444');
  encoder.writeFrame(index, width, height, { palette, delay: Math.round(frame.ms), repeat: 0 });
  total += frame.ms;
}
encoder.finish();
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.from(encoder.bytes()));
console.log(`wrote ${OUT} — ${frames.length} frames, ${(total / 1000).toFixed(1)}s, ${width}×${height}`);
console.log('\nREADME snippet:\n');
console.log('  <p align="center"><img src="docs/media/demo.gif" alt="Opening a game, pressing Play and exporting a standalone .html" width="900"></p>\n');
