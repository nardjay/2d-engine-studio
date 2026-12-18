/**
 * api.js — the object handed to every user script (v3.7).
 *
 * `self`, `obj()`, `set()`, `tween`, the camera, storage, audio and the rest. It
 * took 400 lines out of the orchestrator; the functions still call back into the
 * runtime, but the surface is one file you can read top to bottom.
 */
import { toNumber, interpolate, uid, deepClone } from '../util.js';
import { coerceVarValue, createObject, cloneObject } from '../model.js';
import { hitboxOf, pointInHitbox, describeHitbox, hitboxColor } from '../hitboxes.js';
import { createRenderContext } from '../render.js';
import { NUMBER_PROPS, WIDGET_TYPES } from './constants.js';

export function createScriptApi(runtime, selfObj, extra = {}) {
  const project = runtime.project;
  const findVar = key => {
    const v = project.variables.find(x => x.id === key || x.name === key);
    if (!v) throw new Error(`Unknown variable: ${key}`);
    return v;
  };
  const markDirty = () => { runtime.dirty = true; };
  // `extra` is how a module gets its own `module`/`exports`; scripts get neither
  const moduleScope = {
    require: name => runtime.requireModule(name),
    ...(extra.module ? { module: extra.module, exports: extra.exports } : {}),
  };
  const live = o => new Proxy(o, {
    set(target, prop, value) {
      target[prop] = NUMBER_PROPS.has(prop) ? toNumber(value, target[prop]) : value;
      if (prop === 'text') runtime.textOverrides.set(target.id, value);
      if (prop === 'name') runtime._objMapStale = true; // renames must re-index obj() lookups
      if (prop === 'layer') runtime._renderOrderStale = true;
      markDirty();
      return true;
    },
  });
  const api = {
    get: key => runtime.values.get(findVar(key).id),
    set: (key, value) => {
      let v = project.variables.find(x => x.id === key || x.name === key);
      if (!v) { // code-first flow: set() creates the variable on the fly
        v = { id: uid('var'), name: String(key), type: typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'text', value: null };
        project.variables.push(v);
        // the render context caches name → variable maps; without a rebuild
        // {{NewVar}} in any label stayed a literal token and vars() missed it
        runtime._renderContext = createRenderContext(runtime.project, { values: runtime.values });
      }
      runtime.values.set(v.id, coerceVarValue(value, v.type));
      markDirty();
    },
    add: (key, n) => { api.set(key, toNumber(api.get(key), 0) + toNumber(n, 0)); return api.get(key); },
    subtract: (key, n) => api.set(key, toNumber(api.get(key), 0) - toNumber(n, 0)),
    multiply: (key, n) => api.set(key, toNumber(api.get(key), 0) * toNumber(n, 0)),
    increase: (key, n = 1) => api.add(key, n),
    decrease: (key, n = 1) => api.subtract(key, n),
    toggleVar: key => { const v = findVar(key); api.set(key, !(runtime.values.get(v.id) === true)); },
    objIndex: () => runtime.objIndex(),
    obj: sel => {
      const key = sel && typeof sel === 'object' ? sel.id : sel;
      const o = runtime.objIndex().get(key);
      if (!o) throw new Error(`Unknown object: ${sel}`);
      return live(o);
    },
    tagged: tag => project.objects.filter(o => (o.tags || []).includes(tag)).map(live),
    objects: () => project.objects.map(live),
    // --- object control ---
    hide: sel => { api.obj(sel).visible = false; },
    show: sel => { api.obj(sel).visible = true; },
    toggleVisible: sel => { const o = api.obj(sel); o.visible = !(o.visible !== false); },
    setText: (sel, t) => { api.obj(sel).text = String(t); },
    moveTo: (sel, x, y) => { const o = api.obj(sel); o.x = x; o.y = y; markDirty(); },
    moveBy: (sel, dx, dy) => { const o = api.obj(sel); o.x = toNumber(o.x, 0) + dx; o.y = toNumber(o.y, 0) + dy; markDirty(); },
    setSize: (sel, w, h) => { const o = api.obj(sel); o.w = w; o.h = h; markDirty(); },
    setProperty: (sel, prop, value) => { api.obj(sel)[prop] = value; },
    setColor: (sel, css) => { api.obj(sel).bg = css; markDirty(); },
    setTextColor: (sel, css) => { api.obj(sel).color = css; markDirty(); },
    setVideo: (sel, src) => { api.obj(sel).videoSrc = String(src ?? ''); markDirty(); },
    setOpacity: (sel, v) => { api.obj(sel).opacity = Math.max(0, Math.min(1, v)); markDirty(); },
    bring: (sel, front = true) => {
      const o = api.obj(sel);
      const max = Math.max(...project.objects.map(x => x.layer || 0), 0);
      const min = Math.min(...project.objects.map(x => x.layer || 0), 0);
      o.layer = front ? max + 1 : min - 1;
      runtime._renderOrderStale = true;
      markDirty();
    },
    spawn: (type, opts = {}) => {
      const obj = createObject(type, project, opts);
      if (obj.scene === 'main' && !opts.scene && runtime._scene) obj.scene = runtime._scene;
      project.objects.push(obj);
      runtime._objMapStale = true;
      runtime._renderOrderStale = true;
      runtime._hoverObjects = project.objects.filter(o =>
        o.codeScripts?.some(s => (s.hook === 'hover' || s.hook === 'unhover') && s.code?.trim()));
      markDirty();
      return live(obj);
    },
    /** Create an instance of a prefab by name (templates live in project.prefabs). */
    spawnPrefab: (name, opts = {}) => {
      const prefabs = project.prefabs || [];
      const prefab = prefabs.find(pf => pf.name === name) || prefabs.find(pf => pf.id === name);
      if (!prefab) throw new Error(`Unknown prefab: ${name}`);
      const obj = createObject(prefab.template.type, project, {});
      const keepId = obj.id;
      Object.assign(obj, deepClone(prefab.template));
      obj.id = keepId; // every instance needs its own identity
      obj.prefabId = prefab.id;
      obj.codeScripts = (obj.codeScripts || []).map(sc => ({ ...sc, id: uid('scr'), _broken: false }));
      if (opts.x !== undefined) obj.x = toNumber(opts.x, obj.x);
      if (opts.y !== undefined) obj.y = toNumber(opts.y, obj.y);
      if (opts.name) obj.name = String(opts.name);
      if (opts.tags) obj.tags = String(opts.tags).split(',').map(t => t.trim()).filter(Boolean);
      if (obj.scene === 'main' && !opts.scene && runtime._scene) obj.scene = runtime._scene;
      project.objects.push(obj);
      runtime._objMapStale = true;
      runtime._renderOrderStale = true;
      runtime._hoverObjects = project.objects.filter(o =>
        o.codeScripts?.some(sc => (sc.hook === 'hover' || sc.hook === 'unhover') && sc.code?.trim()));
      markDirty();
      return live(obj);
    },
    destroy: sel => {
      const o = typeof sel === 'object' && sel.id ? project.objects.find(x => x.id === sel.id) : api.obj(sel);
      if (!o) return;
      o.__gone = true; // live handles (camera target, `other`) can tell it is gone
      o.visible = false;
      if (runtime.camera?._target && runtime.camera._target.id === o.id) runtime.camera._target = null;
      if (runtime._hoverId === o.id) runtime._hoverId = null;
      project.objects = project.objects.filter(x => x.id !== o.id);
      runtime._objMapStale = true;
      runtime._renderOrderStale = true;
      runtime._hoverObjects = project.objects.filter(x =>
        x.codeScripts?.some(s => (s.hook === 'hover' || s.hook === 'unhover') && s.code?.trim()));
      markDirty();
    },
    // --- timer control ---
    timerStart: sel => { api.obj(sel).running = true; markDirty(); },
    timerStop: sel => { api.obj(sel).running = false; markDirty(); },
    timerSet: (sel, seconds) => {
      const o = api.obj(sel);
      o.seconds = toNumber(seconds, 0);
      o._initialSeconds = o.mode === 'stopwatch' ? 0 : o.seconds;
      markDirty();
    },
    timerReset: sel => {
      const o = api.obj(sel);
      o.seconds = toNumber(o._initialSeconds, o.mode === 'stopwatch' ? 0 : o.seconds);
      o.running = false;
      markDirty();
    },
    timerChange: (sel, seconds) => {
      const o = api.obj(sel);
      o.seconds = Math.max(0, toNumber(o.seconds, 0) + toNumber(seconds, 0));
      markDirty();
    },
    // --- audio & misc ---
    beep: (freq = 440, ms = 80) => runtime.beep(toNumber(freq, 440), toNumber(ms, 80)),
    wait: sec => runtime.wait(sec),
    vars: () => Object.fromEntries(project.variables.map(v => [v.name, runtime.values.get(v.id)])),
    rand: (min, max) => min + Math.random() * (max - min),
    randInt: (min, max) => Math.floor(min + Math.random() * (max - min + 1)),
    chance: p => Math.random() < p,
    pick: arr => arr[Math.floor(Math.random() * arr.length)],
    clamp: (v, min, max) => Math.min(max, Math.max(min, v)),
    key: name => runtime._keys.has(String(name).toLowerCase()),
    pressed: name => runtime._pressed.has(String(name).toLowerCase()),
    mouse: runtime.mouse,
    // --- this round's upgrades ---
    changed: name => runtime.changed(name),
    clone: sel => {
      const o = api.obj(sel);
      if (!o) return null;
      const copy = cloneObject(project.objects.find(x => x.id === o.id) || o, project);
      runtime._objMapStale = true;
      runtime._renderOrderStale = true;
      runtime._hoverObjects = project.objects.filter(x =>
        x.codeScripts?.some(s => (s.hook === 'hover' || s.hook === 'unhover') && s.code?.trim()));
      markDirty();
      return live(copy);
    },
    touching: (a, b, mode) => {
      const oa = api.obj(a), ob = api.obj(b);
      if (!oa || !ob) return false;
      return runtime.overlap(oa, ob, mode === 'boxes' ? 'boxes' : 'shapes');
    },
    /** Read the resolved hitbox (shape, size, offset, rotation, outline). */
    hitbox: sel => describeHitbox(hitboxOf(api.obj(sel))),
    /** Point-in-object against the hitbox, not the bounding box. */
    pointIn: (sel, x, y) => pointInHitbox(hitboxOf(api.obj(sel)), toNumber(x, 0), toNumber(y, 0)),
    /** Override the hitbox at runtime: { shape, w, h, offsetX, offsetY, rotate }. */
    setHitbox: (sel, opts = {}) => {
      const o = api.obj(sel);
      if (!o) return null;
      if (['auto', 'box', 'circle', 'polygon'].includes(opts.shape)) o.hitShape = opts.shape;
      if (opts.w !== undefined) o.hitW = Math.max(0, toNumber(opts.w, 0));
      if (opts.h !== undefined) o.hitH = Math.max(0, toNumber(opts.h, 0));
      if (opts.offsetX !== undefined) o.hitOffsetX = toNumber(opts.offsetX, 0);
      if (opts.offsetY !== undefined) o.hitOffsetY = toNumber(opts.offsetY, 0);
      if (opts.rotate !== undefined) o.hitboxRotate = opts.rotate === true;
      markDirty();
      return describeHitbox(hitboxOf(o));
    },
    /* --- sprite animation (v3.5) --- */
    /** Jump to a frame; out-of-range values clamp, so `setFrame(self, 99)` is safe. */
    setFrame: (sel, index) => {
      const o = api.obj(sel);
      if (!o) return 0;
      const frames = Array.isArray(o.frames) ? o.frames : [];
      const last = Math.max(0, frames.length - 1);
      const next = Math.min(last, Math.max(0, Math.round(toNumber(index, 0))));
      o.frameIndex = next;
      o._animFrame = next;
      o._animClock = 0;
      runtime.syncFrame(o);
      markDirty();
      return next;
    },
    /** Step one frame, wrapping (or holding the last frame when frameLoop is off). */
    nextFrame: sel => {
      const o = api.obj(sel);
      if (!o) return 0;
      const frames = Array.isArray(o.frames) ? o.frames : [];
      if (frames.length < 2) return Math.max(0, Math.round(o.frameIndex || 0));
      const last = frames.length - 1;
      let next = Math.max(0, Math.round(o.frameIndex || 0)) + 1;
      if (next > last) next = o.frameLoop === false ? last : 0;
      o.frameIndex = next;
      o._animFrame = next;
      o._animClock = 0;
      runtime.syncFrame(o);
      markDirty();
      return next;
    },
    prevFrame: sel => {
      const o = api.obj(sel);
      if (!o) return 0;
      const frames = Array.isArray(o.frames) ? o.frames : [];
      if (frames.length < 2) return Math.max(0, Math.round(o.frameIndex || 0));
      const last = frames.length - 1;
      let next = Math.max(0, Math.round(o.frameIndex || 0)) - 1;
      if (next < 0) next = o.frameLoop === false ? 0 : last;
      o.frameIndex = next;
      o._animFrame = next;
      o._animClock = 0;
      runtime.syncFrame(o);
      markDirty();
      return next;
    },
    /** Start looping through the object's frames at `fps` (default: the object's own). */
    playAnim: (sel, fps) => {
      const o = api.obj(sel);
      if (!o) return false;
      const frames = Array.isArray(o.frames) ? o.frames : [];
      if (frames.length < 2) return false; // nothing to animate — say so instead of pretending
      if (fps !== undefined) o.frameFps = Math.min(60, Math.max(1, toNumber(fps, o.frameFps || 8)));
      o.animPlaying = true;
      o._animClock = 0;
      o._animFrame = Math.max(0, Math.round(o.frameIndex || 0));
      runtime.syncFrame(o);
      markDirty();
      return true;
    },
    stopAnim: sel => { const o = api.obj(sel); if (o) { o.animPlaying = false; markDirty(); } },
    /** Current frame index / frame count — reporters for scripts and tests. */
    frameOf: sel => { const o = api.obj(sel); return o ? Math.max(0, Math.round(o.frameIndex || 0)) : 0; },
    frameCount: sel => { const o = api.obj(sel); return o && Array.isArray(o.frames) ? o.frames.length : 0; },
    /* --- tilemaps (v3.6) --- */
    /** Paint one cell at runtime (doors, switches, crumbling floors). -1 clears it. */
    setTile: (sel, col, row, tile) => {
      const o = api.obj(sel);
      if (!o || o.type !== 'tilemap') return false;
      const cols = Math.max(1, o.cols || 1), rows = Math.max(1, o.rows || 1);
      const cx = Math.round(toNumber(col, 0)), cy = Math.round(toNumber(row, 0));
      if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return false;
      const index = cy * cols + cx;
      if (!Array.isArray(o.tiles)) o.tiles = new Array(cols * rows).fill('');
      const next = tile === -1 || tile === null || tile === undefined ? '' : String(Math.round(toNumber(tile, 0)));
      if (o.tiles[index] === next) return false;
      o.tiles[index] = next;
      markDirty();
      return true;
    },
    /** Tile index at a cell ('' when empty, null when out of bounds). */
    tileAt: (sel, col, row) => {
      const o = api.obj(sel);
      if (!o || o.type !== 'tilemap') return null;
      const cols = Math.max(1, o.cols || 1), rows = Math.max(1, o.rows || 1);
      const cx = Math.round(toNumber(col, 0)), cy = Math.round(toNumber(row, 0));
      if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return null;
      const value = (o.tiles || [])[cy * cols + cx];
      return value === undefined || value === null ? '' : value;
    },
    /* --- collision resolution (v3.5) --- */
    /**
     * Push two overlapping objects apart along the axis of least penetration.
     * Detection only ever told you two things touched; this moves them.
     * `solid` (on either object) pins it: only the other one moves.
     * Returns { dx, dy } actually applied, or null when nothing overlapped.
     */
    pushApart: (a, b, opts = {}) => {
      const oa = api.obj(a), ob = api.obj(b);
      if (!oa || !ob || oa === ob) return null;
      if (!runtime.overlap(oa, ob, opts.mode === 'boxes' ? 'boxes' : 'shapes')) return null;
      const ha = hitboxOf(oa), hb = hitboxOf(ob);
      const ox = (ha.aabb.x2 - ha.aabb.x1) / 2 + (hb.aabb.x2 - hb.aabb.x1) / 2
        - Math.abs(ha.cx - hb.cx);
      const oy = (ha.aabb.y2 - ha.aabb.y1) / 2 + (hb.aabb.y2 - hb.aabb.y1) / 2
        - Math.abs(ha.cy - hb.cy);
      const strength = Math.max(0, toNumber(opts.strength, 1));
      if (ox <= 0 || oy <= 0) return null;             // not actually overlapping
      const solidA = opts.solidA === true || oa.solid === true;
      const solidB = opts.solidB === true || ob.solid === true;
      if (solidA && solidB) return null;               // two walls: nothing to give
      const shareA = solidA ? 0 : (solidB ? 1 : 0.5);
      const shareB = solidB ? 0 : (solidA ? 1 : 0.5);
      let dx = 0, dy = 0;
      if (ox < oy) {
        const dir = ha.cx < hb.cx ? -1 : 1; // move a away from b on x
        dx = dir * ox * strength;
        oa.x = toNumber(oa.x, 0) + dx * shareA;
        ob.x = toNumber(ob.x, 0) - dx * shareB;
      } else {
        const dir = ha.cy < hb.cy ? -1 : 1;
        dy = dir * oy * strength;
        oa.y = toNumber(oa.y, 0) + dy * shareA;
        ob.y = toNumber(ob.y, 0) - dy * shareB;
      }
      markDirty();
      return { dx: dx * (shareA || shareB), dy: dy * (shareA || shareB) };
    },
    /** Run the solver now (returns how many pairs were separated). */
    resolveCollisions: () => runtime.resolveAllCollisions(),
    /** Turn automatic collision resolution on/off for one object at runtime. */
    /**
     * Pin an object. `setSolid(x, true)` opts it into the solver as immovable;
     * `setSolid(x, false)` removes it from the solver entirely (solid AND
     * collides), because leaving `collides` set is what made "unpin" look broken:
     * the body kept being pushed around by a solver it was no longer part of.
     */
    setSolid: (sel, isSolid = true) => {
      const o = api.obj(sel);
      if (!o) return false;
      o.solid = isSolid === true;
      o.collides = isSolid === true;
      markDirty();
      return o.solid;
    },
    /* --- signals (v3.13: priority, once, introspection — see runtime/signals.js) --- */
    /**
     * Listen for fire(name, value). Returns an unsubscribe function.
     * `on(name, fn, { priority: 10 })` runs earlier than lower priorities;
     * `on(name, fn, { once: true })` (or `once(name, fn)`) runs a single time.
     */
    on: (name, fn, options) => runtime.signals.on(name, fn, options || {}),
    once: (name, fn, options) => runtime.signals.once(name, fn, options || {}),
    off: (name, fn) => runtime.signals.off(name, fn),
    /** Broadcast to every listener; a throwing listener is reported, not fatal. */
    fire: (name, ...args) => runtime.signals.fire(name, ...args),
    /** How many handlers listen for a signal. */
    signalCount: name => runtime.signals.listenerCount(name),
    /** Every signal with listeners: [{ name, count }]. */
    signals: () => runtime.signals.names(),
    /** Names that fired most recently, newest first. */
    recentSignals: limit => runtime.signals.recentNames(limit),
    /* --- drag & multitouch (v3.5) --- */
    /** True while a finger/mouse holds this object (the press must start on its hitbox). */
    dragging: sel => runtime.isDragging(api.obj(sel)),
    pointerCount: () => runtime.pointerCount(),
    /** Position of finger `index` (0-based, in press order) — { x, y, down }. */
    pointer: (index = 0) => {
      const list = [...runtime._pointers.values()].filter(p => p.down);
      const i = Math.round(toNumber(index, 0));
      // A finger that is not there is not the last finger: clamping made
      // `pointer(3)` on a one-finger tap report a press that never happened.
      const p = i >= 0 && i < list.length ? list[i] : null;
      return p ? { x: p.x, y: p.y, down: true } : { x: runtime.mouse.x, y: runtime.mouse.y, down: false };
    },
    /** Topmost object under a point, or null — the hitbox-exact pick. */
    objectAt: (x, y) => {
      const o = runtime.objectAt(toNumber(x, 0), toNumber(y, 0));
      return o ? live(o) : null;
    },
    /* --- debugger hooks, also usable from game code (cutscenes, menus) --- */
    pauseGame: () => runtime.pause(),
    resumeGame: () => runtime.resume(),
    isPaused: () => runtime.paused,
    gotoScene: name => runtime.gotoScene(name),
    currentScene: () => runtime._scene,
    nextScene: () => runtime.goToRelativeScene(1),
    previousScene: () => runtime.goToRelativeScene(-1),
    restart: () => runtime.reset(), // replay from On start (generic, for game-over "press space")
    // --- camera & particles ---
    cam: {
      follow: (target, smooth = 5) => { runtime.camera._target = typeof target === 'string' ? api.obj(target) : target; runtime.camera._smooth = smooth; },
      unfollow: () => { runtime.camera._target = null; },
      moveTo: (x, y) => { runtime.camera.x = x; runtime.camera.y = y; },
      shake: (mag = 8) => { runtime.camera.shake = Math.max(runtime.camera.shake || 0, mag); },
      persp: (d = 800) => {
        runtime.camera._persp = toNumber(d, 800);
        if (runtime.world) {
          runtime.world.style.perspective = runtime.camera._persp + 'px';
          runtime.world.style.transformStyle = 'preserve-3d';
        }
      },
      get x() { return runtime.camera.x; },
      set x(v) { runtime.camera.x = v; },
      get y() { return runtime.camera.y; },
      set y(v) { runtime.camera.y = v; },
    },
    emit: (x, y, count = 12, opts = {}) => runtime.emitBurst(x, y, count, opts),
    view: () => ({ width: runtime.dims().width, height: runtime.dims().height, scenes: (project.scenes || []).map(s2 => s2.name), scene: runtime._scene || 'main',
      worldWidth: runtime.worldDims().width,
      worldHeight: runtime.worldDims().height }),
    save: (slot, data) => runtime.saveData(slot, data),
    load: slot => runtime.loadData(slot),
    hasSave: slot => runtime.hasData(slot),
    clearSave: slot => runtime.clearData(slot),
    play: (name, vol = 1) => runtime.playAsset(name, Math.max(0, Math.min(1, toNumber(vol, 1)))),
    log: (...args) => console.log('[game]', ...args),
    warn: (...args) => console.warn('[game]', ...args),
    error: msg => { throw new Error(String(msg)); },
    pcall: fn => { try { return [true, fn()]; } catch (err) { return [false, err]; } },
    len: x => (x && x.length) || 0,
    self: selfObj ? live(selfObj) : null,
    other: extra.other, // set in On enter / On exit hooks: the object that crossed the trigger
    cancel: extra.cancel || (() => {}),
    dt: extra.dt ?? 0,
    time: extra.time ?? runtime.time,
    ...moduleScope,
  };
  return api;
}
