/**
 * zones.js — per-frame behaviour for the v3.14 object types (v3.14).
 *
 * Pure functions over plain objects, like physics.js: the runtime calls them from
 * its loop, the tests call them directly. Nothing here touches the DOM, so a head
 * less test can prove the numbers without a browser.
 *
 * Actor rule: a zone affects any *dynamic* object that overlaps it — an object
 * with a non-zero `gravity`, which is exactly what the engine already treats as
 * physics-driven. Static decoration is never moved by a wind zone.
 */
import { toNumber } from '../util.js';

const KEY_UP = ['w', 'arrowup', 'up'];
const KEY_DOWN = ['s', 'arrowdown', 'down'];

/** True when the two boxes overlap at all. */
export function boxesOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

const isDynamic = obj => obj.visible !== false && toNumber(obj.gravity, 0) !== 0;

/**
 * Run every zone over every actor for one frame.
 *
 * @param {object[]} objects  all scene objects (zones and actors mixed)
 * @param {number} dt         seconds
 * @param {object} opts       { keys:Set<string>, state:Map, onEffect(effect), values:Map }
 * @returns {{moved:number, effects:object[]}}
 */
export function applyZones(objects, dt, opts = {}) {
  const zones = objects.filter(o => o.type === 'windzone' || o.type === 'conveyor' || o.type === 'ladder'
    || o.type === 'spring' || o.type === 'teleport' || o.type === 'hazard' || o.type === 'magnet');
  const effects = [];
  if (!zones.length) return { moved: 0, effects };
  const keys = opts.keys instanceof Set ? opts.keys : new Set();
  const state = opts.state instanceof Map ? opts.state : new Map();
  const values = opts.values instanceof Map ? opts.values : new Map();
  let moved = 0;

  for (const zone of zones) {
    if (zone.visible === false || zone.enabled === false) continue;
    const now = toNumber(opts.now, 0); // seconds since the game started
    // Cooldown key: one contact timer per actor per zone.
    for (const actor of objects) {
      if (actor === zone || !isDynamic(actor)) continue;
      if (zone.type === 'magnet') {
        // Magnet reaches beyond its own box: radius in px from the centre.
        const cx = zone.x + zone.w / 2, cy = zone.y + zone.h / 2;
        const ax = actor.x + actor.w / 2, ay = actor.y + actor.h / 2;
        const dx = cx - ax, dy = cy - ay;
        const dist = Math.hypot(dx, dy);
        const reach = toNumber(zone.pullRadius, 0) > 0 ? toNumber(zone.pullRadius, 0) : Math.max(zone.w, zone.h) / 2;
        if (!dist || dist > reach) continue;
        const pull = toNumber(zone.strength, 120) * dt * (1 - Math.min(1, dist / reach) * 0.6);
        actor.vx = toNumber(actor.vx, 0) + (dx / dist) * pull;
        actor.vy = toNumber(actor.vy, 0) + (dy / dist) * pull;
        moved++;
        continue;
      }
      if (!boxesOverlap(actor, zone)) {
        state.delete(actor.id + '|' + zone.id); // leaving resets the spring/teleport cooldown
        continue;
      }
      switch (zone.type) {
        case 'windzone': {
          actor.vx = toNumber(actor.vx, 0) + toNumber(zone.forceX, 0) * dt;
          actor.vy = toNumber(actor.vy, 0) + toNumber(zone.forceY, 0) * dt;
          moved++;
          break;
        }
        case 'conveyor': {
          const speed = toNumber(zone.speed, 120) * (toNumber(zone.direction, 1) < 0 ? -1 : 1);
          actor.vx = speed;
          moved++;
          break;
        }
        case 'ladder': {
          // A ladder cancels most of gravity and lets up/down keys climb.
          actor.vy = toNumber(actor.vy, 0) * 0.12;
          actor.onLadder = true;
          const climb = toNumber(zone.climbSpeed, 140);
          if (KEY_UP.some(k => keys.has(k))) actor.vy = -climb;
          else if (KEY_DOWN.some(k => keys.has(k))) actor.vy = climb;
          moved++;
          break;
        }
        case 'spring': {
          const key = actor.id + '|' + zone.id;
          const last = state.get(key);
          const cd = Math.max(0, toNumber(zone.cooldown, 0.25));
          if (last !== undefined && now - last < cd) break;
          state.set(key, now);
          actor.vy = -Math.abs(toNumber(zone.power, 520));
          moved++;
          break;
        }
        case 'teleport': {
          const key = actor.id + '|' + zone.id;
          const last = state.get(key);
          const cd = Math.max(0, toNumber(zone.cooldown, 0.6));
          if (last !== undefined && now - last < cd) break;
          const target = objects.find(o => o.name === zone.targetName && o !== zone);
          if (!target) {
            if (!zone._warned) { zone._warned = true; effects.push({ type: 'warn', zone, message: `Teleport “${zone.name}” has no target named “${zone.targetName || '?'}”` }); }
            break;
          }
          state.set(key, now);
          actor.x = target.x + (target.w - actor.w) / 2;
          actor.y = target.y + (target.h - actor.h) / 2;
          actor.vx = 0; actor.vy = 0;
          effects.push({ type: 'teleport', zone, actor });
          moved++;
          break;
        }
        case 'hazard': {
          const key = actor.id + '|' + zone.id;
          const last = state.get(key);
          const cd = Math.max(0.05, toNumber(zone.cooldown, 0.8));
          if (last !== undefined && now - last < cd) break;
          state.set(key, now);
          if (zone.damageVariableId && values.has(zone.damageVariableId)) {
            // Damage *subtracts* — a hazard that healed would be a strange trap.
            const amount = toNumber(zone.damageAmount, 1);
            values.set(zone.damageVariableId, toNumber(values.get(zone.damageVariableId), 0) - amount);
          }
          effects.push({ type: 'hazard', zone, actor });
          moved++;
          break;
        }
        default: break;
      }
    }
  }
  return { moved, effects };
}

/** Seconds → "1:05" / "01:05.3" style text for the clock object. */
export function formatClock(seconds, mode = 'mmss') {
  // Callers pass what should be shown: elapsed for a stopwatch, remaining for a
  // countdown. Negative values clamp to zero so a finished countdown reads 0:00.
  const total = Math.max(0, toNumber(seconds, 0));
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const cs = Math.floor((total * 10) % 10);
  const pad = n => String(n).padStart(2, '0');
  if (mode === 'seconds') return total.toFixed(1);
  if (mode === 'hms') return `${Math.floor(m / 60)}:${pad(m % 60)}:${pad(s)}`;
  if (mode === 'mmss.t') return `${m}:${pad(s)}.${cs}`;
  return `${m}:${pad(s)}`;
}

/** How many characters of a typewriter line are visible at `time` seconds. */
export function typewriterCount(text, time, charsPerSecond = 12, pause = 1.5) {
  const chars = Math.max(1, Math.floor(toNumber(charsPerSecond, 12)));
  const len = text.length;
  if (!len) return 0;
  const hold = Math.max(0, toNumber(pause, 1.5)) * chars;
  const cycle = len + hold;
  const pos = Math.floor(time * chars) % Math.max(1, cycle);
  return Math.min(len, pos);
}
