#!/usr/bin/env node
/**
 * bench.mjs — what a frame costs, measured instead of asserted.
 *
 * Runs the pure runtime subsystems (physics, the collision solver, particles)
 * over synthetic scenes and prints milliseconds per frame. No DOM, no browser, no
 * dependencies: `node tools/bench.mjs`.
 *
 * What this does NOT measure: DOM layout and paint. That is the real ceiling of a
 * div-per-object renderer, and it can only be measured in a browser — see
 * `benchmark.html`, which reports FPS for the same scenes.
 */
import { createProject, createObject } from '../js/model.js';
import { effectiveWorld, stepPhysics } from '../js/runtime/physics.js';
import { solveCollisions } from '../js/runtime/collision.js';
import { emitterSpecs, stepParticles } from '../js/runtime/particles.js';

const DT = 1 / 60;
const FRAMES = 1500;
const WARMUP = 300;

const makeScene = (count, { collides = false, gravity = 400 } = {}) => {
  const project = createProject('bench');
  const objects = [];
  for (let i = 0; i < count; i++) {
    const obj = createObject('shape', project, {
      name: 'b' + i,
      x: (i * 37) % 900,
      y: (i * 53) % 600,
      w: 24,
      h: 24,
      kind: 'rect',
      gravity,
      vx: i % 3 ? 40 : -40,
      vy: i % 5 ? -20 : 20,
    });
    if (collides) { obj.collides = true; if (i % 10 === 0) obj.solid = true; }
    objects.push(obj);
  }
  return objects;
};

const timeIt = fn => {
  for (let i = 0; i < WARMUP; i++) fn(i);
  const start = process.hrtime.bigint();
  for (let i = 0; i < FRAMES; i++) fn(i);
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  return ms / FRAMES;
};

const rows = [];
const row = (label, count, perFrame) => {
  rows.push({ label, count, perFrame, budget: (perFrame / 16.67) * 100 });
};

for (const count of [100, 500, 2000]) {
  const objects = makeScene(count);
  const world = effectiveWorld({ width: 960, height: 600 }, {});
  let frame = 0;
  row('physics + integration', count, timeIt(() => {
    stepPhysics(objects, { dt: DT, worldWidth: world.width, worldHeight: world.height });
    if (++frame % 120 === 0) { objects.forEach((o, i) => { o.x = (i * 37) % 900; o.y = (i * 53) % 600; }); }
  }));
}

for (const count of [100, 500, 2000]) {
  const objects = makeScene(count, { collides: true, gravity: 0 });
  let tick = 0;
  row('collision solver (AABB broad phase)', count, timeIt(() => {
    solveCollisions(objects);
    // nudge the crowd so the broad phase never sees a cache-warm, static scene
    tick++;
    const drift = Math.sin(tick / 8) * 3;
    objects.forEach((o, i) => { o.x = (i * 37) % 900 + drift; });
  }));
}

{
  const emitter = createObject('emitter', createProject('bench'), {
    name: 'puff', rate: 120, life: 1, speed: 90, gravity: 200, w: 8, h: 8,
  });
  const particles = [];
  for (let i = 0; i < 260; i++) particles.push({ x: 0, y: 0, vx: 40, vy: -40, gravity: 200, life: Math.random() * 0.8, max: 1 });
  row('particles at the 260 cap', 260, timeIt(() => {
    for (const spec of emitterSpecs(emitter, DT)) {
      if (particles.length < 260) particles.push({ ...spec, life: 0, max: spec.life });
    }
    stepParticles(particles, DT, () => {});
    if (particles.length === 0) particles.push({ x: 0, y: 0, vx: 0, vy: 0, gravity: 0, life: 0, max: 1 });
  }));
}

const pad = (text, width) => String(text).padEnd(width);
console.log('');
console.log('2D Engine Studio — logic cost per frame (Node ' + process.version + ', no DOM)');
console.log('');
console.log(pad('subsystem', 36) + pad('bodies', 9) + pad('ms/frame', 11) + 'share of a 60 fps budget');
console.log('-'.repeat(80));
for (const r of rows) {
  console.log(pad(r.label, 36) + pad(r.count, 9) + pad(r.perFrame.toFixed(4), 11) + r.budget.toFixed(1) + '%');
}
console.log('-'.repeat(80));
console.log('');
console.log('The collision solver is capped at 600 pair checks per frame, so its cost is flat');
console.log('past a few hundred bodies by design. Renderer cost is NOT in this table:');
console.log('open benchmark.html in a browser for FPS with real DOM nodes.');
