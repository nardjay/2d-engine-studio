/**
 * camera.js — follow, clamp, shake (v3.7).
 *
 * The camera is a viewport into a larger world: objects stay in world space and
 * the world layer is translated by (-x, -y). This module owns the arithmetic and
 * nothing else — the runtime applies the transform and does the culling.
 */
import { toNumber } from '../util.js';

/**
 * Advance the camera one frame.
 *
 * @param {{x:number,y:number,shake?:number,_target?:any,_smooth?:number}} cam mutated in place
 * @param {{dt:number, target:object|null, view:{width:number,height:number},
 *          world:{width:number,height:number}, random?:() => number}} opts
 * @returns {{shakeX:number, shakeY:number, moved:boolean}}
 */
export function stepCamera(cam, { dt, target = null, view, world, random = Math.random }) {
  if (!cam) return { shakeX: 0, shakeY: 0, moved: false };
  let moved = false;

  if (target) {
    const tx = toNumber(target.x, 0) + toNumber(target.w, 0) / 2 - view.width / 2;
    const ty = toNumber(target.y, 0) + toNumber(target.h, 0) / 2 - view.height / 2;
    const k = Math.min(1, toNumber(cam._smooth, 5) * dt);
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;
    moved = true;
  }

  // clamp to the world when it is bigger than the view
  cam.x = Math.max(0, Math.min(cam.x, Math.max(0, world.width - view.width)));
  cam.y = Math.max(0, Math.min(cam.y, Math.max(0, world.height - view.height)));

  // shake: a decaying random offset, purely visual — it never touches game state
  cam.shake = Math.max(0, toNumber(cam.shake, 0) - dt * 30);
  const shakeX = cam.shake ? (random() * 2 - 1) * cam.shake : 0;
  const shakeY = cam.shake ? (random() * 2 - 1) * cam.shake : 0;
  return { shakeX, shakeY, moved };
}

/** True when an object is far enough outside the view to skip layout/paint. */
export function isOffscreen(obj, { x, y, width, height }, margin = 60) {
  return obj.x + obj.w < x - margin || obj.x > x + width + margin
    || obj.y + obj.h < y - margin || obj.y > y + height + margin;
}
