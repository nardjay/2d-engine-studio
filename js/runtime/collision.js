/**
 * collision.js — pairwise separation (v3.7).
 *
 * The solver used to live inside the 2,000-line runtime. It is pure geometry over
 * objects with hitboxes, so it lives here where it can be tested without a game
 * loop. `hitboxOf` is the single source of truth for an object's shape.
 */
import { hitboxOf, hitboxesOverlap } from '../hitboxes.js';
import { toNumber } from '../util.js';

/** A frame budget, not a physics goal — huge scenes stay responsive. */
export const COLLISION_PAIR_BUDGET = 600;

/** Shape-exact overlap (or plain AABB when `mode` is 'boxes'). */
export function overlapObjects(a, b, mode = 'shapes') {
  if (!a || !b) return false;
  if (mode === 'boxes') {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }
  return hitboxesOverlap(hitboxOf(a), hitboxOf(b));
}

/**
 * Separate one pair along the axis of least penetration. Returns true when
 * something moved. `dir` points from b to a, so `a` moves along it and `b`
 * against it — the inverted version of this drove bodies together.
 */
export function pushPairApart(oa, ob) {
  if (oa === ob) return false;
  if (!overlapObjects(oa, ob, 'shapes')) return false;
  const ha = hitboxOf(oa);
  const hb = hitboxOf(ob);
  const ox = (ha.aabb.x2 - ha.aabb.x1) / 2 + (hb.aabb.x2 - hb.aabb.x1) / 2 - Math.abs(ha.cx - hb.cx);
  const oy = (ha.aabb.y2 - ha.aabb.y1) / 2 + (hb.aabb.y2 - hb.aabb.y1) / 2 - Math.abs(ha.cy - hb.cy);
  if (ox <= 0 || oy <= 0) return false;
  const solidA = oa.solid === true;
  const solidB = ob.solid === true;
  if (solidA && solidB) return false; // two walls: nothing to give
  const shareA = solidA ? 0 : (solidB ? 1 : 0.5);
  const shareB = solidB ? 0 : (solidA ? 1 : 0.5);
  if (ox < oy) {
    const dir = ha.cx < hb.cx ? -1 : 1;
    oa.x = toNumber(oa.x, 0) + dir * ox * shareA;
    ob.x = toNumber(ob.x, 0) - dir * ox * shareB;
  } else {
    const dir = ha.cy < hb.cy ? -1 : 1;
    oa.y = toNumber(oa.y, 0) + dir * oy * shareA;
    ob.y = toNumber(ob.y, 0) - dir * oy * shareB;
  }
  return true;
}

/**
 * Resolve every opted-in pair (`collides` or `solid`). AABB broad phase first, so
 * the exact hitbox test only runs for neighbours.
 *
 * @returns {{resolved:number, checked:number, pairs:number}}
 */
export function solveCollisions(objects, { limit = COLLISION_PAIR_BUDGET } = {}) {
  const bodies = objects.filter(o => o.visible !== false && (o.collides === true || o.solid === true));
  const stats = { resolved: 0, checked: 0, pairs: bodies.length };
  if (bodies.length < 2) return stats;
  const boxes = new Map();
  for (const o of bodies) boxes.set(o.id, hitboxOf(o).aabb);
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      if (++stats.checked > limit) return stats;
      const a = bodies[i];
      const b = bodies[j];
      const A = boxes.get(a.id);
      const B = boxes.get(b.id);
      if (A.x2 <= B.x1 || B.x2 <= A.x1 || A.y2 <= B.y1 || B.y2 <= A.y1) continue;
      if (pushPairApart(a, b)) {
        stats.resolved++;
        // the boxes moved — refresh them so later pairs see the new positions
        boxes.set(a.id, hitboxOf(a).aabb);
        boxes.set(b.id, hitboxOf(b).aabb);
      }
    }
  }
  return stats;
}
