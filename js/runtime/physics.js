/**
 * physics.js — gravity, velocity integration and bouncing (v3.7).
 *
 * Pure functions over plain objects. No DOM, no `this`: the runtime calls these
 * from its loop, tests call them directly. Every function returns what it changed
 * so the caller can decide whether a repaint is needed.
 */
import { toNumber } from '../util.js';

/**
 * Effective world size. `worldWidth/worldHeight: 0` means "same as the view" —
 * reading it with a plain fallback kept the 0 and stuck bouncing bodies at the
 * top of the canvas (bug B4), so the max() is deliberate.
 */
export function effectiveWorld(dims, settings = {}) {
  return {
    width: Math.max(dims.width, toNumber(settings.worldWidth, 0) || 0),
    height: Math.max(dims.height, toNumber(settings.worldHeight, 0) || 0),
  };
}

/**
 * Integrate one frame of velocity/gravity for every object that has any.
 * Returns the number of objects that moved.
 *
 * @param {object[]} objects
 * @param {{dt:number, worldWidth:number, worldHeight:number, gravityScale?:number}} opts
 */
export function stepPhysics(objects, { dt, worldWidth, worldHeight, gravityScale = 1 }) {
  const scale = toNumber(gravityScale, 1);
  let moved = 0;
  for (const obj of objects) {
    const g = toNumber(obj.gravity, 0) * scale;
    const vx = toNumber(obj.vx, 0);
    const vy = toNumber(obj.vy, 0);
    if (!g && !vx && !vy) continue;
    // Write the coerced values back and move with them. Using the raw fields
    // here turned `x` into NaN for any object with gravity and no explicit vx
    // (undefined * dt), which then poisoned the hitbox and the render transform.
    obj.vx = vx;
    obj.vy = vy + g * dt;
    obj.x = toNumber(obj.x, 0) + vx * dt;
    obj.y = toNumber(obj.y, 0) + obj.vy * dt;
    if (obj.bounce) {
      const floor = worldHeight - toNumber(obj.h, 0);
      const right = worldWidth - toNumber(obj.w, 0);
      if (obj.y >= floor) { obj.y = floor; if (obj.vy > 0) obj.vy = -obj.vy * 0.62; if (Math.abs(obj.vy) < 25) obj.vy = 0; }
      if (obj.y <= 0 && obj.vy < 0) { obj.y = 0; obj.vy = -obj.vy * 0.62; }
      if (obj.x >= right) { obj.x = right; obj.vx = -obj.vx * 0.8; }
      if (obj.x <= 0 && obj.vx < 0) { obj.x = 0; obj.vx = -obj.vx * 0.8; }
    }
    moved++;
  }
  return moved;
}
