/**
 * timers.js — countdown/stopwatch objects (v3.7).
 *
 * One frame of timer state, no DOM. The runtime asks for the expiries and then
 * fires the hooks and repaints the labels, which keeps "what a timer is" separate
 * from "how a timer looks".
 */
import { toNumber } from '../util.js';

/**
 * @returns {{expired: object[], changed: number}}
 *   `expired` holds timers that reached 0 this frame (already stopped).
 */
export function stepTimers(objects, dt) {
  const expired = [];
  let changed = 0;
  for (const obj of objects) {
    if (obj.type !== 'timer' || obj.running === false) continue;
    let s = toNumber(obj.seconds, 0);
    if (obj.mode === 'stopwatch') s += dt;
    else s = Math.max(0, s - dt);
    obj.seconds = s;
    changed++;
    if (obj.mode !== 'stopwatch' && s === 0) {
      obj.running = false;
      expired.push(obj);
    }
  }
  return { expired, changed };
}

/** "m:ss" label for a timer's display node. */
export function formatTimer(seconds) {
  const t = Math.max(0, Math.ceil(toNumber(seconds, 0)));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}
