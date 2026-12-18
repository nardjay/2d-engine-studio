/**
 * hitboxes.js — shape geometry and hit testing.
 *
 * One module owns three things so they can never drift apart:
 *   1. SHAPE_POINTS — the normalized outlines of the clip-path shapes.
 *   2. shapeClipPath() — what render.js paints.
 *   3. hitboxOf() / pointInHitbox() / hitboxesOverlap() — what the runtime tests.
 *
 * The renderer draws a triangle; the runtime tests the same triangle. Before
 * this module the renderer had the polygon literals and the runtime only knew
 * about boxes, so clicking a star's arm worked while hovering it did not.
 *
 * Hitboxes are pure functions of an object — no DOM, no project access — which
 * keeps them cheap to compute in a loop and easy to unit-test.
 */
import { toNumber } from './util.js';

/** Normalized outlines (0..1 of the object box) — the single source of truth. */
export const SHAPE_POINTS = {
  triangle: [[0.5, 0], [1, 1], [0, 1]],
  diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
  pentagon: [[0.5, 0], [1, 0.38], [0.81, 1], [0.19, 1], [0, 0.38]],
  hexagon: [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]],
  star: [
    [0.5, 0], [0.61, 0.35], [0.98, 0.35], [0.68, 0.57], [0.79, 0.91],
    [0.5, 0.70], [0.21, 0.91], [0.32, 0.57], [0.02, 0.35], [0.39, 0.35],
  ],
  arrow: [[0, 0.35], [0.6, 0.35], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.65], [0, 0.65]],
};

export const HIT_SHAPE_MODES = ['auto', 'box', 'circle', 'polygon'];

const pct = n => `${+((n * 100).toFixed(2))}%`;

/** CSS clip-path for a shape kind, or '' when the kind is a plain box. */
export function shapeClipPath(kind) {
  const pts = SHAPE_POINTS[kind];
  if (!pts) return '';
  return `polygon(${pts.map(([x, y]) => `${pct(x)} ${pct(y)}`).join(', ')})`;
}

const num = v => {
  const n = toNumber(v, 0);
  return Number.isFinite(n) ? n : 0;
};

function rotatePoint(x, y, deg) {
  if (!deg) return [x, y];
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  return [x * c - y * s, x * s + y * c];
}

/**
 * Which shape does this object collide as?
 * `hitShape` wins when set explicitly; otherwise shapes map to their art
 * (ellipse → circle, the six clip-path kinds → polygon) and everything else is
 * a box. Non-shape objects (buttons, panels, text…) are boxes.
 */
export function resolveHitShape(obj) {
  if (!obj) return 'box';
  const mode = obj.hitShape;
  if (mode === 'box' || mode === 'circle' || mode === 'polygon') return mode;
  if (obj.type === 'shape') {
    if (obj.kind === 'ellipse') return 'circle';
    if (SHAPE_POINTS[obj.kind]) return 'polygon';
  }
  return 'box';
}

/**
 * Resolve an object into a world-space hitbox descriptor.
 *
 *   { shape: 'box'|'circle'|'polygon', kind, cx, cy, hw, hh, r, rot, points, aabb }
 *
 * Size:  hitW/hitH of 0 (default) means "the full object size".
 * Offset: hitOffsetX/Y nudges the hitbox from the object's centre.
 * Rotate: rotates the hitbox with the object only when hitboxRotate is on —
 *         opt-in, so shipping this does not silently change existing games.
 */
export function hitboxOf(obj) {
  // A missing object is a zero box, not a TypeError: callers include pointer
  // hit-testing, the solver and user scripts, and a crash there kills the frame.
  if (!obj) {
    return { shape: 'box', kind: 'rect', cx: 0, cy: 0, hw: 0, hh: 0, r: 0, rot: 0, points: [],
      aabb: { x1: 0, y1: 0, x2: 0, y2: 0 } };
  }
  const shape = resolveHitShape(obj);
  // `scale` / `scaleX` / `scaleY` are deliberately NOT applied: the renderer does
  // not use them either (there is no CSS transform scale in render.js), so honouring
  // them here would grow the hitbox of art that never grew. Resize w/h instead.
  const w = Math.max(0, num(obj.w));
  const h = Math.max(0, num(obj.h));
  const customW = Math.max(0, num(obj.hitW));
  const customH = Math.max(0, num(obj.hitH));
  const hw = (customW > 0 ? customW : w) / 2;
  const hh = (customH > 0 ? customH : h) / 2;
  const cx = num(obj.x) + w / 2 + num(obj.hitOffsetX);
  const cy = num(obj.y) + h / 2 + num(obj.hitOffsetY);
  const rot = obj.hitboxRotate ? num(obj.rotation) : 0;
  const kind = obj.kind || 'rect';

  if (shape === 'circle') {
    const r = Math.min(hw, hh);
    return {
      shape: 'circle', kind, cx, cy, hw, hh, r, rot, points: [],
      aabb: { x1: cx - r, y1: cy - r, x2: cx + r, y2: cy + r },
    };
  }

  const outline = shape === 'polygon' && SHAPE_POINTS[kind] ? SHAPE_POINTS[kind] : null;
  const local = outline
    ? outline.map(([nx, ny]) => [(nx - 0.5) * 2 * hw, (ny - 0.5) * 2 * hh])
    : [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];

  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const points = local.map(([lx, ly]) => {
    const [rx, ry] = rotatePoint(lx, ly, rot);
    const p = { x: cx + rx, y: cy + ry };
    x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y);
    x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y);
    return p;
  });

  return {
    shape: outline ? 'polygon' : 'box',
    kind, cx, cy, hw, hh, r: 0, rot, points,
    aabb: { x1, y1, x2, y2 },
  };
}

/** Point in a hitbox (hover, clicks, spawn points). */
export function pointInHitbox(hb, x, y) {
  if (!hb) return false;
  if (hb.shape === 'circle') {
    const dx = x - hb.cx, dy = y - hb.cy;
    return dx * dx + dy * dy <= hb.r * hb.r;
  }
  if (hb.shape === 'box' && !hb.rot) {
    return Math.abs(x - hb.cx) <= hb.hw && Math.abs(y - hb.cy) <= hb.hh;
  }
  if (hb.shape === 'box' && hb.rot) {
    const [lx, ly] = rotatePoint(x - hb.cx, y - hb.cy, -hb.rot);
    return Math.abs(lx) <= hb.hw && Math.abs(ly) <= hb.hh;
  }
  return pointInPolygon(hb.points, x, y);
}

// Inclusive: two boxes resting exactly edge-to-edge ARE touching. The strict
// version made a player standing on a platform report "not touching" — the
// classic platformer ground check — while looking like it was standing on it.
const EPS = 1e-9;

const aabbOverlap = (a, b) => a.x1 <= b.x2 + EPS && b.x1 <= a.x2 + EPS
  && a.y1 <= b.y2 + EPS && b.y1 <= a.y2 + EPS;

/** Odd-even ray casting — works for the concave kinds (star, arrow). */
export function pointInPolygon(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x, yi = points[i].y;
    const xj = points[j].x, yj = points[j].y;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segmentIntersects(a, b, c, d) {
  const orient = (p, q, r) => (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
  const o1 = orient(a, b, c), o2 = orient(a, b, d);
  const o3 = orient(c, d, a), o4 = orient(c, d, b);
  // A proper crossing, OR a touching/collinear contact. The strict `< 0` version
  // missed every shared edge — two boxes resting exactly side by side reported
  // "not touching", and so did a vertex sitting precisely on an edge.
  if (o1 * o2 < -EPS && o3 * o4 < -EPS) return true;
  const onSegment = (p, q, r) => Math.abs(orient(p, q, r)) <= EPS
    && q.x >= Math.min(p.x, r.x) - EPS && q.x <= Math.max(p.x, r.x) + EPS
    && q.y >= Math.min(p.y, r.y) - EPS && q.y <= Math.max(p.y, r.y) + EPS;
  return onSegment(a, c, b) || onSegment(a, d, b) || onSegment(c, a, d) || onSegment(c, b, d);
}

function segmentDistanceSq(a, b, x, y) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  let t = len ? ((x - a.x) * dx + (y - a.y) * dy) / len : 0;
  t = Math.max(0, Math.min(1, t));
  const px = a.x + t * dx - x, py = a.y + t * dy - y;
  return px * px + py * py;
}

function circleVsPolygon(hb, points) {
  if (pointInPolygon(points, hb.cx, hb.cy)) return true;
  const r2 = hb.r * hb.r;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    if (segmentDistanceSq(points[j], points[i], hb.cx, hb.cy) <= r2) return true;
  }
  return false;
}

/**
 * Exact polygon/polygon overlap: either one contains a vertex of the other, or
 * some pair of edges crosses. Handles concave shapes, which SAT does not.
 */
function polygonsOverlap(a, b) {
  for (const p of a) if (pointInPolygon(b, p.x, p.y)) return true;
  for (const p of b) if (pointInPolygon(a, p.x, p.y)) return true;
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i], a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      if (segmentIntersects(a1, a2, b[j], b[(j + 1) % b.length])) return true;
    }
  }
  return false;
}

/**
 * Do two hitboxes overlap?
 * Fast paths: AABB rejection first, then the axis-aligned box test, then exact
 * circle math. Only genuinely rotated or polygonal pairs reach the edge walk.
 */
export function hitboxesOverlap(a, b) {
  if (!a || !b) return false;
  if (!aabbOverlap(a.aabb, b.aabb)) return false;
  if (a.shape === 'box' && b.shape === 'box' && !a.rot && !b.rot) return true;
  if (a.shape === 'circle' && b.shape === 'circle') {
    const dx = a.cx - b.cx, dy = a.cy - b.cy, r = a.r + b.r;
    return dx * dx + dy * dy <= r * r;
  }
  if (a.shape === 'circle') return circleVsPolygon(a, b.points);
  if (b.shape === 'circle') return circleVsPolygon(b, a.points);
  return polygonsOverlap(a.points, b.points);
}

/* ------------------------------------------------------------------ *
 * Debug drawing — shared by the editor overlay and the runtime overlay
 * ------------------------------------------------------------------ */

const SVG_NS = 'http://www.w3.org/2000/svg';

export const HITBOX_COLORS = {
  box: '#4f8cff',
  circle: '#57e3a0',
  polygon: '#ffd76e',
  trigger: '#b197fc',
};

export function hitboxColor(obj, hb) {
  if (obj && obj.type === 'trigger') return HITBOX_COLORS.trigger;
  return HITBOX_COLORS[hb.shape] || HITBOX_COLORS.box;
}

export function createHitboxSvg(width, height, { className = '' } = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(Math.max(1, width)));
  svg.setAttribute('height', String(Math.max(1, height)));
  svg.setAttribute('viewBox', `0 0 ${Math.max(1, width)} ${Math.max(1, height)}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible;pointer-events:none';
  if (className) svg.setAttribute('class', className);
  return svg;
}

/** Build one outline element for a hitbox. `nonScaling` keeps the stroke thin at any zoom. */
export function hitboxElement(hb, { color = '#7ad0ff', width = 1.5, dash = '', nonScaling = true } = {}) {
  let node;
  if (hb.shape === 'circle') {
    node = document.createElementNS(SVG_NS, 'circle');
    node.setAttribute('cx', String(hb.cx));
    node.setAttribute('cy', String(hb.cy));
    node.setAttribute('r', String(Math.max(0, hb.r)));
  } else {
    node = document.createElementNS(SVG_NS, 'polygon');
    node.setAttribute('points', hb.points.map(p => `${+p.x.toFixed(2)},${+p.y.toFixed(2)}`).join(' '));
  }
  node.setAttribute('fill', 'none');
  node.setAttribute('stroke', color);
  node.setAttribute('stroke-width', String(width));
  if (dash) node.setAttribute('stroke-dasharray', dash);
  if (nonScaling) node.setAttribute('vector-effect', 'non-scaling-stroke');
  return node;
}

/** Human-readable summary used by the Inspector and hitbox() from scripts. */
export function describeHitbox(hb) {
  if (!hb) return null;
  // A circle collides with its radius, not its box — report what it uses.
  const w = hb.shape === 'circle' ? Math.round(hb.r * 2) : Math.round(hb.hw * 2);
  const h = hb.shape === 'circle' ? Math.round(hb.r * 2) : Math.round(hb.hh * 2);
  return {
    shape: hb.shape,
    kind: hb.kind,
    width: w,
    height: h,
    radius: Math.round(hb.r * 10) / 10,
    rotation: Math.round(hb.rot),
    x: Math.round(hb.aabb.x1),
    y: Math.round(hb.aabb.y1),
    points: hb.shape === 'polygon' ? hb.points.map(p => [Math.round(p.x), Math.round(p.y)]) : [],
  };
}
