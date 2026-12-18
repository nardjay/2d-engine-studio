/**
 * particles.js — emitter maths and particle integration (v3.7).
 *
 * The runtime owns the pooled DOM nodes; this module owns the numbers. Every
 * spawn returns a plain spec, so a test can check the physics with no document.
 */
import { toNumber } from '../util.js';

export const PARTICLE_CAP = 260;

/**
 * How many particles an emitter wants this frame, and what they look like.
 * Accumulator lives on the emitter (`_acc`), like the old inline loop.
 *
 * @returns {object[]} spawn specs (x, y, vx, vy, life, size, gravity, color)
 */
export function emitterSpecs(emitter, dt, random = Math.random) {
  if (emitter.type !== 'emitter' || emitter.running === false || emitter.visible === false) return [];
  emitter._acc = (emitter._acc || 0) + dt * toNumber(emitter.rate, 20);
  const specs = [];
  while (emitter._acc >= 1) {
    emitter._acc -= 1;
    const ang = (toNumber(emitter.angle, -90) * Math.PI) / 180;
    const spread = (toNumber(emitter.spread, 40) * Math.PI) / 180;
    const a = ang + (random() * 2 - 1) * spread / 2;
    const sp = toNumber(emitter.speed, 90) * (0.6 + random() * 0.8);
    const colors = String(emitter.colors || '#ffd76e,#ff9e6b').split(',');
    specs.push({
      x: toNumber(emitter.x, 0) + toNumber(emitter.w, 0) / 2,
      y: toNumber(emitter.y, 0) + toNumber(emitter.h, 0) / 2,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: toNumber(emitter.life, 0.8),
      size: toNumber(emitter.size, 6),
      gravity: toNumber(emitter.gravity, 200),
      color: colors[Math.floor(random() * colors.length)].trim(),
    });
  }
  return specs;
}

/** Particle specs for a one-shot burst (emitBurst). */
export function burstSpecs(x, y, count = 12, opts = {}, random = Math.random) {
  const specs = [];
  const speed = opts.speed ?? 120;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + random() * 0.6;
    specs.push({
      ...opts,
      x, y,
      vx: Math.cos(a) * speed * (0.5 + random()),
      vy: Math.sin(a) * speed * (0.5 + random()),
    });
  }
  return specs;
}

/**
 * Integrate and age the live particles. `onExpire(particle)` is called for each
 * one that died, so the caller can recycle its node.
 */
export function stepParticles(list, dt, onExpire = () => {}) {
  let died = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life += dt;
    if (p.life >= p.max) {
      onExpire(p);
      list.splice(i, 1);
      died++;
      continue;
    }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  return died;
}
