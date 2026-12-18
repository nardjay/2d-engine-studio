/**
 * animation.js — frame stepping (v3.7).
 *
 * Frame lists are plain arrays of asset ids; this decides which index is showing
 * after `dt`. SVG/img swapping stays in the runtime.
 */
import { toNumber } from '../util.js';

/**
 * Advance an object's frame clock. Returns true when the visible frame changed.
 * One-shot animations (`frameLoop === false`) hold the last frame and stop.
 */
export function advanceAnimation(obj, dt) {
  const frames = Array.isArray(obj.frames) ? obj.frames : [];
  if (frames.length < 2 || !obj.animPlaying) return false;
  if (obj._animFrame === undefined) {
    obj._animFrame = Math.max(0, Math.round(obj.frameIndex || 0));
    obj._animClock = 0;
  }
  const fps = Math.min(60, Math.max(1, toNumber(obj.frameFps, 8)));
  obj._animClock = (obj._animClock || 0) + dt;
  const advance = Math.floor(obj._animClock * fps);
  if (advance < 1) return false;
  obj._animClock -= advance / fps;
  let next = obj._animFrame + advance;
  if (next >= frames.length) {
    if (obj.frameLoop === false) { next = frames.length - 1; obj.animPlaying = false; }
    else next %= frames.length;
  }
  if (next === obj._animFrame) return false;
  obj._animFrame = next;
  obj.frameIndex = next;
  return true;
}
