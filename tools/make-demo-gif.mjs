#!/usr/bin/env node
/**
 * make-demo-gif.mjs — regenerate docs/demo.gif.
 *
 * There is no headless browser in this repository's dev environment, so the README
 * demo cannot be a screen recording. Instead this script *runs the engine's real
 * physics and collision solver* on the real example project (`examples/sky-hop.json`)
 * and paints each frame with ImageMagick. The motion is the engine's; the pixels are
 * a flat illustration of it — the README says exactly that, and so does the caption
 * burned into the first frame.
 *
 * Requirements: node (any recent version) and ImageMagick's `convert` on PATH.
 *
 *   node tools/make-demo-gif.mjs            # writes docs/demo.gif
 *   node tools/make-demo-gif.mjs --frames   # keeps the PNG frames in /tmp
 */
import { readFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const { stepPhysics } = await import('file://' + ROOT + '/js/runtime/physics.js');
const { solveCollisions } = await import('file://' + ROOT + '/js/runtime/collision.js');

const project = JSON.parse(readFileSync(join(ROOT, 'examples/sky-hop.json'), 'utf8'));
const W = 720, H = 450, SCALE = W / 960;
const FPS = 12, SECONDS = 7, FRAMES = FPS * SECONDS;
const DT = 1 / FPS;

const objects = project.objects.map(o => ({ ...o }));
const hero = objects.find(o => o.name === 'Hero');
const stars = objects.filter(o => /^Star /.test(o.name || ''));
const ground = objects.find(o => o.name === 'Ground');
const toScreen = v => Math.round(v * SCALE);
const box = o => ({ x: toScreen(o.x), y: toScreen(o.y), w: Math.max(2, toScreen(o.w)), h: Math.max(2, toScreen(o.h)) });

let score = 0;
const collected = new Set();
hero.x = 70; hero.y = 440; hero.vx = 110; hero.vy = 0;

const frames = [];
mkdirSync(join(tmpdir(), 'demo-frames'), { recursive: true });
const frameDir = join(tmpdir(), 'demo-frames');
for (const file of existsSync(frameDir) ? [] : []) void file;

const starPoints = (cx, cy, r) => {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${Math.round(cx + Math.cos(ang) * rad)},${Math.round(cy + Math.sin(ang) * rad)}`);
  }
  return pts.join(' ');
};

for (let frame = 0; frame < FRAMES; frame++) {
  // --- the engine moves the hero: real gravity, real solver, a scripted hop ---
  // Four substeps per frame: at 12 fps one step would be 83 ms of fall and the hero
  // would tunnel straight through a 40 px floor (exactly the artefact the engine's
  // own `maxDt` setting exists to prevent).
  const nextStar = stars.find(star => !collected.has(star.id) && star.x - hero.x > -20 && star.x - hero.x < 150);
  for (let sub = 0; sub < 4; sub++) {
    stepPhysics([hero], { dt: DT / 4, worldWidth: 960, worldHeight: 600, gravityScale: 1 });
    const onGround = hero.y + hero.h >= 520 - 2 && hero.vy >= 0;
    // A player would jump for a star that is ahead; the arc itself is still gravity
    // and the landing is still the collision solver.
    const jump = onGround && sub === 0 && (frame % 6 === 0 || nextStar);
    if (jump) hero.vy = nextStar ? -680 : -560;
    solveCollisions(objects);
  }
  if (hero.x > 900) { hero.x = 40; hero.y = 440; hero.vy = 0; score = 0; collected.clear(); }

  // stars are collected on overlap (same box test the engine uses for touching)
  for (const star of stars) {
    if (collected.has(star.id)) continue;
    const hit = hero.x < star.x + star.w && hero.x + hero.w > star.x && hero.y < star.y + star.h && hero.y + hero.h > star.y;
    if (hit) { collected.add(star.id); score++; }
  }

  // ImageMagick takes one token per option, so the draw list is built as tokens.
  const args = [];
  const fill = color => args.push('-fill', color);
  const stroke = (color, width = 1) => args.push('-stroke', color, '-strokewidth', String(width));
  const draw = shape => args.push('-draw', shape);
  // NB: `-annotate +x+y` is parsed as a rotation/skew pair (18°, 26°) and prints
  // the label rotated; the geometry has to be spelled `0x0+x+y`.
  const text = (font, size, color, x, y, value) => args.push('-font', font, '-pointsize', String(size), '-fill', color, '-annotate', `0x0+${x}+${y}`, value);

  // backdrop + a slowly drifting grid so motion reads at a glance
  fill('#0b0e14'); draw(`rectangle 0,0 ${W},${H}`);
  stroke('#101823');
  for (let gx = (-frame * 2) % 40; gx < W; gx += 40) draw(`line ${Math.round(gx)},0 ${Math.round(gx)},${H}`);
  for (let gy = 0; gy < H; gy += 40) draw(`line 0,${gy} ${W},${gy}`);
  stroke('none');

  for (const obj of objects) {
    if (obj.name === 'Hero' || obj.name === 'Hud') continue; // the GIF draws its own HUD
    const b = box(obj);
    if (obj.type === 'panel' || obj.type === 'shape') {
      fill(obj.bg || '#25314a');
      draw(`roundrectangle ${b.x},${b.y} ${b.x + b.w},${b.y + b.h} 4,4`);
    } else if (obj.type === 'button') {
      stroke('#3a4a66'); fill('#1b2436');
      draw(`roundrectangle ${b.x},${b.y} ${b.x + b.w},${b.y + b.h} 6,6`);
      stroke('none');
      text('DejaVu-Sans', 11, '#dde4f0', b.x + 12, b.y + Math.round(b.h * 0.7), String(obj.text || obj.name));
    } else if (obj.type === 'text') {
      text('DejaVu-Sans-Bold', 12, '#8fa6c8', b.x, b.y + 18, String(obj.text || '').replace(/'/g, ''));
    }
  }

  // stars pulse so they read as pickups rather than scenery
  for (const star of stars) {
    if (collected.has(star.id)) continue;
    const b = box(star);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const r = b.w * (0.75 + 0.1 * Math.sin((frame / FPS) * 6));
    fill('#ffd76e'); stroke('none');
    draw(`polygon ${starPoints(cx, cy, r)}`);
  }

  // hero: the position stepPhysics/solveCollisions computed this frame
  {
    const b = box(hero);
    fill('#7ad0ff');
    draw(`roundrectangle ${b.x},${b.y} ${b.x + b.w},${b.y + b.h} 5,5`);
    fill('#0b0e14');
    draw(`circle ${b.x + b.w - 9},${b.y + 12} ${b.x + b.w - 6},${b.y + 12}`);
  }

  // HUD + the honest caption that ships inside every copy of the GIF
  text('DejaVu-Sans-Bold', 13, '#e6ecf7', 18, 26, 'SKY HOP');
  text('DejaVu-Sans', 11, '#8fa6c8', 18, 44, `${FPS} fps demo`);
  text('DejaVu-Sans-Bold', 12, '#ffd76e', 104, 44, `★ ${score}/3`);
  text('DejaVu-Sans', 9, '#5b657a', 18, H - 8,
    'engine physics + solver on examples/sky-hop.json — illustration, not a screen capture');

  const file = join(frameDir, `f-${String(frame).padStart(3, '0')}.png`);
  execFileSync('convert', ['-size', `${W}x${H}`, 'xc:#0b0e14', ...args, file]);
  frames.push(file);
}

const out = join(ROOT, 'docs/demo.gif');
execFileSync('convert', ['-delay', String(Math.round(100 / FPS)), '-loop', '0', ...frames, '-layers', 'Optimize', out]);
const { size } = await import('node:fs').then(fs => fs.statSync(out));
console.log(`docs/demo.gif written — ${frames.length} frames, ${(size / 1024).toFixed(0)} kB`);
if (!process.argv.includes('--frames')) rmSync(frameDir, { recursive: true, force: true });
