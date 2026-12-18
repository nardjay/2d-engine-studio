import { el } from '../dom.js';
import { buildObjectElement, createRenderContext, objTransform } from '../render.js';
import { deepClone, toNumber, interpolate, uid } from '../util.js';
import { coerceVarValue, createObject, cloneObject } from '../model.js';
import { luaToJs } from './luac.js';
import { effectiveWorld, stepPhysics } from './physics.js';
import { applyZones, formatClock, typewriterCount } from './zones.js';
import { DRAG_KINDS, WIDGET_KINDS, ZONE_KINDS, parseOptions } from '../object-kinds.js';
import { overlapObjects, pushPairApart as separatePair, solveCollisions } from './collision.js';
import { stepCamera, isOffscreen } from './camera.js';
import { stepTimers, formatTimer } from './timers.js';
import { advanceAnimation } from './animation.js';
import { emitterSpecs, burstSpecs, stepParticles } from './particles.js';
import { BreakpointSet } from './debugger.js';
import { NUMBER_PROPS, WIDGET_TYPES, MAX_ACTIONS_PER_EVENT } from './constants.js';
import { createScriptApi } from './api.js';
import { SignalBus } from './signals.js';
import { hitboxOf, pointInHitbox, hitboxElement, hitboxColor, createHitboxSvg, describeHitbox } from '../hitboxes.js';


const pointInHitboxSafe = (obj, x, y) => pointInHitbox(hitboxOf(obj), x, y);

/**
 * Play-mode runtime: private clone of the project, rAF game loop, per-object
 * code hooks (init/update/click), bound widgets and automatic purchases.
 */
export class GameRuntime {
  constructor(sourceProject, { onError = () => {}, onScene = null, onInteract = null, onEventFired = null } = {}) {
    this.onError = onError;
    this.opts = { onScene, onInteract, onEventFired };
    this.source = sourceProject;
    this.mountHost = null;
    this.destroyed = false;
    this.stage = null;
    this._fnCache = new Map();
    this._raf = null;
    this.time = 0;
    // Debugger (v3.5): pause freezes simulation without stopping rendering;
    // step advances exactly one 60 Hz frame while paused.
    this.paused = false;
    this._stepFrames = 0;
    this._perf = { fps: 0, frames: 0, scripts: 0, errors: 0, since: 0 };
    // Conditional breakpoints (v3.6). Scripts run as compiled functions, so a
    // line breakpoint is not something this engine can honour honestly — instead
    // you give an expression and the game freezes on the frame it becomes true.
    this.breakpoints = new BreakpointSet({ onError: message => this.onError(message) });
    this._pointers = new Map();
    this._dragGrab = new Map();
    this.resetState();
  }

  /** Backwards-compatible view of the breakpoint list (editor panel, tests). */
  get _breakpoints() { return this.breakpoints.items; }

  /* ================= lifecycle ================= */

  resetState() {
    this.project = deepClone(this.source);
    // folders are editor-only organizers — the game never sees them
    this.project.objects = this.project.objects.filter(o => o.type !== 'folder');
    this._gameUpdateBroken = false;
    this._gameUpdateErrors = 0;
    for (const o of this.project.objects) o.codeScripts?.forEach(s => { s._broken = false; });
    this.values = new Map(this.project.variables.map(v => [v.id, v.value]));
    this.textOverrides = new Map(); // objectId -> runtime text override
    for (const o of this.project.objects) {
      if (o.type === 'timer') {
        o.seconds = toNumber(o.seconds, 0);
        o._initialSeconds = o.seconds;
        o.running = !!o.autoStart;
      }
    }
    this.dirty = false;
    this.nodes = new Map(); // objectId -> live DOM node (incremental refresh)
    // sprite animation state lives outside the project so a Reset replays the
    // animation from frame 0 with a clean clock
    for (const o of this.project.objects) { o._animClock = 0; o._animFrame = Math.max(0, Math.round(o.frameIndex || 0)); }
    this._objMapStale = true; // fresh clone → rebuild the name index on next obj() call
    this._prevValues = new Map(this.values);
    this._hoverObjects = this.project.objects.filter(o =>
      o.codeScripts?.some(s => (s.hook === 'hover' || s.hook === 'unhover') && s.code?.trim()));
    this._renderContext = createRenderContext(this.project, { values: this.values });
    this._renderOrderStale = true;
    this._scene = null;
    this._updateRunGeneration = (this._updateRunGeneration || 0) + 1;
    this._runningUpdateScripts = new WeakSet();
    this._gameUpdatePending = false;
    this._gameUpdateBroken = false; this._gameUpdateErrors = 0;
    // "brain" object for game-wide scripts: self._x in On start/On update persists across frames
    this.gameSelf = { name: 'Game' };
    // Event bus (v3.5): on(name, fn) / fire(name, value). Listeners are dropped
    // with the rest of the state so a Reset never runs handlers from the dead run.
    // Custom modules: compiled once per run and cached, so require("util") in
    // every script shares one exports object.
    this._moduleCache = new Map();
    this._moduleStack = [];
    // Signals (v3.13): priority, once and introspection live in SignalBus.
    this.signals = new SignalBus({ onError: message => this.onError(message) });
    // legacy mirror of `signal name -> count`: several older tests and tools read
    // `_listeners` to check that a Reset dropped its handlers
    this._listeners = { get: name => { const n = this.signals.listenerCount(name); return n ? { size: n } : undefined; }, has: name => this.signals.listenerCount(name) > 0, size: 0 };
  }

  mount(host) {
    this.unmount();
    this.mountHost = host;
    const { width, height, background } = this.project.settings;
    const bg0 = this.bgFor(this.dims().background);
    this.stage = el('div', {
      class: 'rt-stage',
      style: {
        width: width + 'px', height: height + 'px',
        backgroundColor: bg0.color, backgroundImage: bg0.image,
        backgroundSize: bg0.size, backgroundRepeat: bg0.repeat, backgroundPosition: bg0.position,
      },
    });
    // world layer: everything moves inside it; the camera translates this div
    this.world = el('div', { class: 'rt-world', style: { position: 'absolute', left: '0', top: '0', width: '0', height: '0' } });
    this.particleLayer = el('div', { class: 'rt-particles', style: { position: 'absolute', left: '0', top: '0', width: '0', height: '0' } });
    this.world.appendChild(this.particleLayer);
    // Hitbox debug overlay (F2 in the editor) lives in world space so it follows
    // the camera and stays glued to the objects it describes.
    this.hitboxLayer = el('div', {
      class: 'rt-hitboxes',
      style: { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', zIndex: '9000' },
    });
    this.hitboxLayer.style.display = this._hitboxDebug ? '' : 'none';
    this.world.appendChild(this.hitboxLayer);
    this.stage.appendChild(this.world);
    // Settings → "Show FPS": a small readout inside the play surface. It lives in
    // the stage, so the exported game shows it too when the author wants it.
    this._wantFpsBadge = !!this.project.settings.showFps;
    if (this._wantFpsBadge) {
      this._fpsBadge = el('div', { class: 'rt-fps', text: '0 fps' });
      this.stage.appendChild(this._fpsBadge);
    } else {
      this._fpsBadge = null;
    }
    this.camera = { x: 0, y: 0, shake: 0, _target: null, _smooth: 5 };
    this.particles = [];
    this._triggerIn = new Map();
    this.stage.addEventListener('click', e => this.onStageClick(e));
    this.mouse = { x: 0, y: 0, down: false }; // {x, y, down} in stage coords — ALWAYS an object, scripts can read it on frame 1
    // Drag & multitouch (v3.5): one record per finger/mouse, keyed by pointer id.
    // A press "grabs" the topmost hitbox under it and keeps it until release, so
    // dragging() stays true even if the pointer slides off the object.
    if (!this._pointers) this._pointers = new Map();
    if (!this._dragGrab) this._dragGrab = new Map(); // pointerId -> objectId
    this._pointerOutside = false; // hover must start clean on every Play/Reset
    this._hoverId = null;
    this._hitboxDebug = this._hitboxDebug || false;
    this._onStageMove = e => {
      this._pointerOutside = false;
      const r = this.stage.getBoundingClientRect();
      const sc = r.width / this.dims().width || 1;
      this.mouse.x = (e.clientX - r.left) / sc;
      this.mouse.y = (e.clientY - r.top) / sc;
      if (this.mouse.down) this.moveControls(this.mouse.x, this.mouse.y);
      this.updateHover();
    };
    // Leaving the stage ends the hover too: the pointer is no longer over any
    // object, so "On unhover" must fire (it used to stay stuck forever because
    // only mouse.down was cleared).
    this._onStageLeave = () => { this.mouse.down = false; this._pointerOutside = true; this.updateHover(); };
    // (the press/release handlers are registered below, once they exist — this
    // spot used to add `this._onStageUp` before it was assigned, so the stage
    // was listening for mouseup with `undefined` and release-on-stage was dead)
    this.stage.addEventListener('mousemove', this._onStageMove);
    // Pointer Events are the single source of truth where the browser has them;
    // the mouse/touch fallbacks stay for older mobile Safari. Registering both
    // unconditionally counted one mouse press as two pointers (`pointerCount()`
    // returned 2, so multitouch logic saw a phantom second finger).
    const hasPointerEvents = typeof window.PointerEvent === 'function';

    // touch → same mouse API (mobile support for every game, no code changes)
    this._onTouchMove = e => {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (t) this._onStageMove(t);
      if (e.cancelable) e.preventDefault(); // no page scroll while playing
    };
    // NOTE: defined BEFORE the addEventListener('touchstart', …) call below — it
    // used to be assigned after it, so the listener was registered as `undefined`
    // and touch start / touch drag simply never worked.
    this._onTouchStart = e => {
      this._onTouchMove(e);
      this.mouse.down = true;
      if (hasPointerEvents) return; // pointerdown already registered these fingers
      [...(e.changedTouches || [])].forEach((t, i) => {
        const pt = this.stagePoint(t);
        this.pressPointer('t' + (t.identifier ?? i), pt.x, pt.y);
      });
    };
    this._onTouchEnd = e => {
      this._onTouchMove(e);
      this.mouse.down = false;
      [...(e.changedTouches || [])].forEach((t, i) => {
        this.releasePointer('t' + (t.identifier ?? i));
        this.releasePointer('p' + (t.identifier ?? i)); // pointer events reuse the id
      });
    };

    this._onStageDown = e => {
      this._onStageMove(e);
      this.mouse.down = true;
      if (!hasPointerEvents) this.pressPointer('mouse', this.mouse.x, this.mouse.y);
    };
    this._onStageUp = () => {
      this.mouse.down = false;
      if (!hasPointerEvents) this.releasePointer('mouse');
    };

    // Pointer events cover pen + multi-finger on modern browsers.
    this._onPointerDown = e => {
      const pt = this.stagePoint(e);
      this.pressPointer('p' + (e.pointerId ?? 0), pt.x, pt.y);
    };
    this._onPointerMove = e => {
      const rec = this._pointers.get('p' + (e.pointerId ?? 0));
      if (!rec) return;
      const pt = this.stagePoint(e);
      rec.x = pt.x; rec.y = pt.y;
      this.moveControls(pt.x, pt.y);
    };
    this._onPointerUp = e => this.releasePointer('p' + (e.pointerId ?? 0));

    // A window that loses focus must not keep keys "held": alt-tabbing used to
    // leave the player running forever in whichever direction was pressed.
    this._onBlur = () => {
      if (this._keys) this._keys.clear();
      if (this._pressed) this._pressed.clear();
      this.mouse.down = false;
    };
    this._onVisibility = () => {
      if (!document.hidden) return;
      this._onBlur();
      // Settings → "Pause when the tab is hidden": a background tab must not keep
      // the game running where the player cannot see it.
      if ((this.project.settings || {}).autoPauseOnBlur !== false) this.pause();
    };

    this.stage.addEventListener('mousedown', this._onStageDown);
    this.stage.addEventListener('mouseup', this._onStageUp);
    window.addEventListener('mouseup', this._onStageUp); // release outside the stage still counts
    this.stage.addEventListener('touchstart', this._onTouchStart, { passive: false });
    this.stage.addEventListener('touchmove', this._onTouchMove, { passive: false });
    this.stage.addEventListener('touchend', this._onTouchEnd);
    this.stage.addEventListener('touchcancel', this._onTouchEnd);
    this.stage.addEventListener('pointerdown', this._onPointerDown);
    this.stage.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', this._onVisibility);
    this.stage.addEventListener('mouseleave', this._onStageLeave);
    this.stage.addEventListener('input', e => this.onStageInput(e));
    host.appendChild(this.stage);
    this._keys = new Set();
    this._pressed = new Set();
    window.addEventListener('keydown', this._onKey = e => this.onKey(e, true));
    window.addEventListener('keyup', this._onKeyUp = e => this.onKey(e, false));
    this.render();
    // SCENE OWNERSHIP at boot: objects belong to one scene unless persist.
    // Applies even with no startScene set — scenes are a partition, not opt-in.
    {
      const start = this.project.settings.startScene || this.sceneFirstName();
      if (start && this.sceneExists(start)) this.gotoScene(start, { silent: true });
      else for (const o of this.project.objects) o.visible = (o.scene || 'main') === 'main' || o.persist === true;
    }
    window.__rt = this; // debug handle for console/automation
    this.runInitScripts();
    this.runStartEvents();
    this.startLoop();
  }

  /* ================= pointer & drag (v3.5) ================= */

  /** Client/viewport coords → stage coords (accounts for the editor's scaling). */
  stagePoint(event) {
    if (!this.stage) return { x: 0, y: 0 };
    const r = this.stage.getBoundingClientRect();
    const sc = r.width / (this.dims().width || 1) || 1;
    return {
      x: ((event.clientX ?? 0) - r.left) / sc,
      y: ((event.clientY ?? 0) - r.top) / sc,
    };
  }

  /** Topmost visible object whose hitbox contains the point (draw order: last wins). */
  objectAt(x, y) {
    const ordered = this.orderedObjects();
    for (let i = ordered.length - 1; i >= 0; i--) {
      const o = ordered[i];
      if (o.visible === false) continue;
      if (pointInHitbox(hitboxOf(o), x, y)) return o;
    }
    return null;
  }

  pressPointer(id, x, y) {
    const target = this.objectAt(x, y);
    this._pointers.set(id, { x, y, down: true, targetId: target ? target.id : null });
    if (target) this._dragGrab.set(id, target.id);
    // v3.14: a dial or joystick under the pointer takes the value immediately and
    // keeps following until release (same pointer bookkeeping as object dragging).
    if (target && DRAG_KINDS.has(target.type)) {
      if (!this._controlGrab) this._controlGrab = new Map();
      this._controlGrab.set(id, target.id);
      this.dragControl(target, x, y);
    }
  }

  /**
   * Write a dial/joystick position into whatever variables it is bound to.
   * Exported behaviour: dial → one number in [min,max]; joystick → x/y numbers
   * scaled by `range` (1 = unit circle, which is what most games want).
   */
  dragControl(obj, x, y) {
    const cx = obj.x + obj.w / 2, cy = obj.y + obj.h / 2;
    if (obj.type === 'dial') {
      const min = toNumber(obj.min, 0);
      const max = Math.max(toNumber(obj.max, 100), min + 0.0001);
      let deg = Math.atan2(y - cy, x - cx) * 180 / Math.PI + 90; // 0 = straight up
      if (deg > 180) deg -= 360;
      if (deg <= -180) deg += 360; // keep the angle in (-180, 180]
      // A 270° dial: minimum at lower-left (-135°), maximum at lower-right (+135°),
      // straight up is the middle. The 90° gap at the bottom is dead — a pointer
      // there pins to the nearer end instead of snapping across the sweep.
      if (deg > 135) deg = 135;
      else if (deg < -135) deg = -135;
      const t = Math.max(0, Math.min(1, (deg + 135) / 270));
      let value = min + t * (max - min);
      const step = toNumber(obj.step, 0);
      if (step > 0) value = Math.round(value / step) * step;
      value = Math.round(value * 100) / 100;
      this.writeVariable(obj.variableId, value);
      const node = this.nodes.get(obj.id);
      if (node) node.setAttribute('data-value', String(value));
    } else if (obj.type === 'joystick') {
      const radius = Math.max(4, Math.min(obj.w, obj.h) / 2);
      let dx = (x - cx) / radius, dy = (y - cy) / radius;
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      const range = toNumber(obj.range, 1) || 1;
      const rx = Math.round(dx * range * 100) / 100;
      const ry = Math.round(dy * range * 100) / 100;
      this.writeVariable(obj.varXId, rx);
      this.writeVariable(obj.varYId, ry);
      const node = this.nodes.get(obj.id);
      if (node) { node.setAttribute('data-x', String(rx)); node.setAttribute('data-y', String(ry)); }
    }
    this.dirty = true;
    this.refreshDynamic();
  }

  /** Set one bound variable by id, ignoring unbound/invalid ids. */
  writeVariable(variableId, value) {
    if (!variableId) return false;
    const variable = this.project.variables.find(v => v.id === variableId);
    if (!variable) return false;
    this.values.set(variable.id, coerceVarValue(value, variable.type));
    return true;
  }

  /** Release every control grabbed by this pointer. */
  releaseControls(id) {
    if (this._controlGrab) this._controlGrab.delete(id);
  }

  /** Feed the pointer position to every grabbed dial/joystick. */
  moveControls(x, y) {
    if (!this._controlGrab || this._controlGrab.size === 0) return;
    for (const [pointerId, objId] of this._controlGrab) {
      if (!this._pointers.has(pointerId)) {
        // multi-touch: a finger that lifted elsewhere never released here
        this._controlGrab.delete(pointerId);
        continue;
      }
      const obj = this.project.objects.find(o => o.id === objId);
      if (obj) this.dragControl(obj, x, y);
    }
  }

  /**
   * A click on a dropdown/listbox/radio/checkbox changes its bound variable.
   * Returns true when the click was consumed by the widget itself.
   */
  activateWidget(obj, event) {
    const options = parseOptions(obj.options);
    const varId = obj.variableId;
    const current = varId ? this.values.get(varId) : undefined;
    const row = event && event.target && event.target.closest
      ? event.target.closest('[data-index]') : null;
    if (obj.type === 'dropdown') {
      const count = Math.max(1, options.length);
      const index = ((Math.floor(toNumber(current, -1)) + 1) % count + count) % count;
      this.writeVariable(varId, index);
      this.dirty = true;
      return true;
    }
    if (obj.type === 'listbox' || obj.type === 'radio') {
      const index = row ? Number(row.dataset.index) : NaN;
      if (Number.isFinite(index)) this.writeVariable(varId, index);
      this.dirty = true;
      return true;
    }
    if (obj.type === 'checkbox') {
      const on = typeof current === 'boolean' ? current : toNumber(current, 0) !== 0;
      if (varId) this.writeVariable(varId, !on);
      else obj.on = !on; // unbound checkbox still clicks, like an unbound toggle
      this.dirty = true;
      return true;
    }
    return false;
  }

  releasePointer(id) {
    this._pointers.delete(id);
    this._dragGrab.delete(id);
    this.releaseControls(id);
  }

  /** Is any finger/mouse currently holding this object? */
  isDragging(obj) {
    if (!obj) return false;
    for (const [id, objectId] of this._dragGrab) {
      if (objectId === obj.id && this._pointers.has(id)) return true;
    }
    return false;
  }

  pointerCount() {
    let n = 0;
    for (const p of this._pointers.values()) if (p.down) n++;
    return n;
  }

  sceneByName(name) {
    const scenes = this.project.scenes || [];
    return scenes.find(sc => sc.name === String(name)) || scenes.find(sc => sc.name.toLowerCase() === String(name).toLowerCase()) || scenes.find(sc => sc.name.toLowerCase() === 'main') || null;
  }

  sceneFirstName() {
    const s = (this.project.scenes || [])[0];
    return s ? s.name : '';
  }

  goToRelativeScene(offset) {
    const scenes = this.project.scenes || [];
    if (!scenes.length) return;
    const current = scenes.findIndex(scene => scene.name === this._scene);
    const index = current < 0 ? 0 : current;
    this.gotoScene(scenes[(index + offset + scenes.length) % scenes.length].name);
  }

  /** Current view size = active scene size (falls back to project settings). */
  bgFor(value) {
    // "img:<assetId>" → tiled/cover image background from the project's assets
    const s = String(value || '');
    if (s.startsWith('img:')) {
      const a = (this.project.assets || []).find(x => x.id === s.slice(4));
      if (a) return { color: '#000', image: `url("${a.dataUrl}")`, size: 'cover', repeat: 'no-repeat', position: 'center' };
    }
    return { color: s || '#12161f', image: 'none', size: '', repeat: '', position: '' };
  }

  dims() {
    const sc = this._scene ? this.sceneByName(this._scene) : null;
    const st = this.project.settings;
    return { width: sc ? sc.width : st.width, height: sc ? sc.height : st.height, background: sc ? sc.background : st.background };
  }

  /** True only for an actual scene (exact or case-insensitive) — unlike
   *  sceneByName(), no 'main' fallback. Used by the S5 unknown-scene guard. */
  sceneExists(name) {
    const n = String(name).toLowerCase();
    return (this.project.scenes || []).some(sc => sc.name === String(name) || sc.name.toLowerCase() === n);
  }

  gotoScene(name, opts = {}) {
    // S5 fix (2026-12): a typo'd scene used to hide every object and say
    // nothing. Unknown names now report and keep the current scene.
    if (!this.sceneExists(name)) {
      this.onError(`Unknown scene "${name}" — still on "${this._scene || 'main'}". Create it in the scene bar first.`);
      return;
    }
    this._scene = String(name);
    // Anything in flight belonged to the old scene: pending wait()s must not
    // resolve into the new one, and a finger held down on a now-hidden object
    // must not keep dragging it.
    this._waitGen = (this._waitGen || 0) + 1;
    if (this._pointers) this._pointers.clear();
    if (this._dragGrab) this._dragGrab.clear();
    this._hoverId = null;
    // scene ownership: objects belong to one scene UNLESS persist === true
    // (persistent objects — the player, HUD brains — travel across scenes)
    for (const o of this.project.objects) o.visible = (o.scene || 'main') === this._scene || o.persist === true;
    // resize the stage + background to the new scene
    const d = this.dims();
    if (this.stage) {
      this.stage.style.width = d.width + 'px';
      this.stage.style.height = d.height + 'px';
      const bg = this.bgFor(d.background);
      this.stage.style.backgroundColor = bg.color;
      this.stage.style.backgroundImage = bg.image;
      this.stage.style.backgroundSize = bg.size;
      this.stage.style.backgroundRepeat = bg.repeat;
      this.stage.style.backgroundPosition = bg.position;
    }
    this.camera.x = 0; this.camera.y = 0; this.camera._target = null; this.camera.shake = 0;
    this._objMapStale = true;
    // scene-entry depenetration: a dynamic object that lands INSIDE a static one
    // (persistent player teleporting onto a new scene's floor) is lifted out so
    // it can never fall through the world after a scene switch.
    {
      const statics = this.project.objects.filter(o => o.visible !== false && o.type === 'panel' && !o.gravity);
      for (const o of this.project.objects) {
        if (!o.gravity || o.visible === false) continue;
        for (const s of statics) {
          const ox = Math.min(o.x + o.w, s.x + s.w) - Math.max(o.x, s.x);
          const oy = Math.min(o.y + o.h, s.y + s.h) - Math.max(o.y, s.y);
          if (ox > 0 && oy > 0 && o.y + o.h <= s.y + s.h + 2) { o.y = s.y - o.h; o.vy = 0; }
        }
        if (o.y > this.worldDims().height + 200) { o.y = 40; o.vy = 0; }
      }
    }
    this.dirty = true;
    if (this.world) this.render(); // full rebuild: sizes & visibility changed wholesale
    if (this.opts && this.opts.onScene) this.opts.onScene();
    if (!opts.silent) this.runGameHook('onScene', { other: String(name) }, 'On scene');
    if (!opts.silent) this.fireEvents('scene');
  }

  /**
   * Shape-aware overlap.
   *
   * mode 'shapes' (default): each object's hitbox — circle for ellipses,
   * polygon for triangles/stars/diamonds/hexagons/pentagons/arrows, box for
   * everything else — plus any per-object override (hitShape/hitW/hitH/
   * hitOffset/hitboxRotate).
   * mode 'boxes': the legacy axis-aligned box test, for games that tuned their
   * collisions around it. Kept one argument away, never in the way.
   */
  overlap(a, b, mode = 'shapes') {
    return overlapObjects(a, b, mode);
  }

  /* ================= hitbox debug overlay ================= */

  /** Toggle the outline overlay (editor's F2). Works before or after mount. */
  setHitboxDebug(on) {
    this._hitboxDebug = !!on;
    if (this.hitboxLayer) this.hitboxLayer.style.display = this._hitboxDebug ? '' : 'none';
    this.renderHitboxOverlay();
  }

  /** Draw every visible object's resolved hitbox as one SVG. Debug only. */
  renderHitboxOverlay() {
    const layer = this.hitboxLayer;
    if (!layer) return;
    layer.innerHTML = '';
    if (!this._hitboxDebug) return;
    const world = this.worldDims();
    const svg = createHitboxSvg(world.width, world.height, { className: 'rt-hitbox-svg' });
    let drawn = 0;
    for (const obj of this.project.objects) {
      if (obj.type === 'folder' || obj.visible === false) continue;
      if (drawn++ >= 500) break; // the debug overlay must never be why a frame is slow
      const hb = hitboxOf(obj);
      svg.appendChild(hitboxElement(hb, { color: hitboxColor(obj, hb), width: 1.5 }));
    }
    layer.appendChild(svg);
  }

  updateHover() {
    if (!this.mouse) return;
    const cam = this._camVisual || { x: 0, y: 0 };
    const x = this.mouse.x + cam.x, y = this.mouse.y + cam.y; // stage → world space
    let top = null;
    for (const o of this._pointerOutside ? [] : this._hoverObjects) {
      if (o.visible === false) continue;
      // Same geometry the player sees: a star's hover follows its points, and
      // an object with a shrunken/offset hitbox hovers where it collides.
      if (!pointInHitboxSafe(o, x, y)) continue;
      if (!top || (o.layer || 0) > (top.layer || 0)) top = o;
    }
    const id = top ? top.id : null;
    if (id === this._hoverId) return;
    if (this._hoverId) {
      const old = this.nodes.get(this._hoverId)?._gameObject;
      if (old) this.runHookScripts(old, 'unhover');
    }
    this._hoverId = id;
    if (top) this.runHookScripts(top, 'hover');
  }

  onKey(e, down) {
    // typing in the code editor / inputs should not drive the game
    const t = document.activeElement;
    if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    let k = (e.key || '').toLowerCase();
    if (k === ' ' || k === 'spacebar') k = 'space';
    if (k === 'space' || k.startsWith('arrow')) e.preventDefault(); // stop page scroll + button re-click
    if (down) {
      if (e.repeat) { this._keys.add(k); return; } // held key auto-repeat must NOT re-trigger pressed()
      this._keys.add(k); this._pressed.add(k);
      if (this.project.scripts?.onKey?.trim()) this.runGameHook('onKey', { other: k }, 'On key');
      this.fireEvents('key', null, k);
    }
    else this._keys.delete(k);
  }

  unmount() {
    // S2 fix: bump the wait generation and silence playing clips so async
    // script tails cannot write into a stopped/reset session.
    this._waitGen = (this._waitGen || 0) + 1;
    for (const a of this._audios || []) { try { a.pause(); } catch { /* fine */ } }
    this._audios = [];
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    if (this._onMouseUp) { window.removeEventListener('mouseup', this._onMouseUp); this._onMouseUp = null; }
    if (this._onBlur) { window.removeEventListener('blur', this._onBlur); this._onBlur = null; }
    if (this._unlockAudio) {
      for (const type of ['pointerdown', 'touchstart', 'keydown']) window.removeEventListener(type, this._unlockAudio);
      this._unlockAudio = null;
    }
    if (this._audio) { try { this._audio.close?.(); } catch { /* already closed */ } this._audio = null; }
    if (this._onVisibility) { document.removeEventListener('visibilitychange', this._onVisibility); this._onVisibility = null; }
    if (this._onPointerUp) {
      window.removeEventListener('pointerup', this._onPointerUp);
      window.removeEventListener('pointercancel', this._onPointerUp);
      this._onPointerUp = null;
    }
    if (this._pointers) this._pointers.clear();
    if (this._dragGrab) this._dragGrab.clear();
    if (this._onKey) { window.removeEventListener('keydown', this._onKey); this._onKey = null; }
    if (this._onKeyUp) { window.removeEventListener('keyup', this._onKeyUp); this._onKeyUp = null; }
    if (this.stage) {
      this.stage.removeEventListener('mousemove', this._onStageMove);
      this.stage.removeEventListener('mousedown', this._onStageDown);
      this.stage.removeEventListener('mouseup', this._onStageUp);
      window.removeEventListener('mouseup', this._onStageUp);
      this.stage.removeEventListener('mouseleave', this._onStageLeave);
      this.stage.removeEventListener('touchstart', this._onTouchStart);
      this.stage.removeEventListener('touchmove', this._onTouchMove);
      this.stage.removeEventListener('touchend', this._onTouchEnd);
      this.stage.removeEventListener('touchcancel', this._onTouchEnd);
      this.stage.removeEventListener('pointerdown', this._onPointerDown);
      this.stage.removeEventListener('pointermove', this._onPointerMove);
    }
    if (this.stage) this.stage.remove();
    this.stage = null;
    this._fpsBadge = null;
  }

  reset() {
    if (this.destroyed) return;
    this.paused = false;
    this._stepFrames = 0;
    this._lastBreak = null;
    const host = this.mountHost;
    this.unmount();
    this.resetState();
    this.time = 0;
    if (host) this.mount(host);
  }

  destroy() {
    this.destroyed = true;
    this.unmount();
    this.mountHost = null;
  }

  /* ================= rendering ================= */

  ctx() {
    return this._renderContext;
  }

  orderedObjects() {
    if (this._renderOrderStale) {
      this._renderObjects = [...this.project.objects].sort((a, b) => (a.layer || 0) - (b.layer || 0));
      this._renderIds = new Set(this._renderObjects.map(o => o.id));
      this._renderOrderStale = false;
    }
    return this._renderObjects;
  }

  render() {
    if (!this.stage) return;
    this.stage.innerHTML = '';
    this.world.innerHTML = '';
    this.world.appendChild(this.particleLayer);
    this.stage.appendChild(this.world); // keep world + particle layer across full rebuilds
    // a full rebuild wipes the stage, so the FPS badge has to be put back
    if (this._wantFpsBadge) this.stage.appendChild(this._fpsBadge = el('div', { class: 'rt-fps', text: (this._fpsBadge?.textContent) || '0 fps' }));
    this._objMapStale = true;
    this.nodes = new Map();
    const ctx = this.ctx();
    for (const obj of this.orderedObjects()) {
      const node = this.materialize(obj, ctx);
      this.nodes.set(obj.id, node);
      this.world.appendChild(node);
    }
  }

  /** Rebuild displays, but keep focused widgets alive so typing doesn't stutter. */
  refreshDynamic() {
    if (!this.stage) return;
    // incremental sync: only rebuild what changed (spawn/destroy/property),
    // instead of replacing every node — smooth even with hundreds of objects
    const active = document.activeElement;
    const activeNode = active && active.closest ? active.closest('.ui-object') : null;
    const ctx = this.ctx();
    const objs = this.orderedObjects();
    const ids = this._renderIds;
    // remove nodes whose objects are gone
    for (const [id, node] of this.nodes) if (!ids.has(id)) { node.remove(); this.nodes.delete(id); }
    // Insert new nodes before the next object in draw order. Iterating last →
    // first keeps the DOM matching orderedObjects(), so several spawns in one
    // frame no longer land in reverse order (the old code always inserted
    // before the same `ref`, flipping them).
    let nextSibling = null;
    for (let i = objs.length - 1; i >= 0; i--) {
      const obj = objs[i];
      let node = this.nodes.get(obj.id);
      const isWidget = obj.type === 'counter' || obj.type === 'progressbar' || obj.type === 'slider' || obj.type === 'toggle' || obj.type === 'input';
      const varVal = isWidget ? this.values.get(obj.variableId) : '';
      // B2/B3 fix (2026-12): progress bars render from valueVarId/maxVarId and
      // buy-buttons render the cost variable's live value — none were part of
      // the signature, so their DOM went stale whenever only the variable moved.
      const extraVal = obj.type === 'progressbar'
        ? [this.values.get(obj.valueVarId), this.values.get(obj.maxVarId)]
        : (obj.costVariableId ? [this.values.get(obj.costVariableId)] : []);
      const resolvedText = interpolate(obj.text || '', ctx.getVarByName);
      const sig = JSON.stringify([
        obj.type, obj.text, resolvedText, obj.bg, obj.borderColor, obj.borderWidth, obj.radius,
        obj.color, obj.fontSize, obj.bold, obj.italic, obj.underline, obj.strike,
        obj.fontFamily, obj.letterSpacing, obj.lineSpacing, obj.strokeWidth, obj.strokeColor,
        obj.align, obj.kind, obj.visible, obj.opacity, obj.rotation, obj.layer, obj.z, obj.rotX, obj.rotY,
        obj.running, obj.seconds, obj.value, obj.assetId, obj.fit, obj.fillColor, obj.maxValue,
        obj.min, obj.max, obj.step, obj.placeholder, obj.on, obj.url, obj.videoSrc,
        obj.loop, obj.autoplay, obj.muted, obj.blend, obj.shadow, obj.cursor,
        obj.tilesetId, obj.tileW, obj.tileH, obj.cols, obj.rows, obj.sheetCols,
        Array.isArray(obj.tiles) ? obj.tiles.length + ':' + obj.tiles.join('|') : '',
        obj.costAmount, obj.prefix, obj.suffix, // cost readout / counter affixes are rendered too
        this.textOverrides.get(obj.id) || '', varVal, obj.variableId, ...extraVal,
      ]);
      if (!node || node._dsig !== sig) {
        if (node === activeNode) {
          node.style.left = obj.x + 'px';
          node.style.top = obj.y + 'px';
          node.style.width = obj.w + 'px';
          node.style.height = obj.h + 'px';
          node.style.zIndex = String(1 + (obj.layer || 0));
          nextSibling = node;
          continue;
        }
        const fresh = this.materialize(obj, ctx);
        fresh._dsig = sig;
        if (node) node.replaceWith(fresh);            // in-place: keeps DOM order, no ref issues
        else if (nextSibling) this.world.insertBefore(fresh, nextSibling); // brand-new object, correct draw order
        else this.world.appendChild(fresh);
        node = fresh;
        this.nodes.set(obj.id, node);
      } else if (node !== activeNode) {
        node.style.left = obj.x + 'px';
        node.style.top = obj.y + 'px';
        node.style.width = obj.w + 'px';
        node.style.height = obj.h + 'px';
        node.style.zIndex = String(1 + (obj.layer || 0));
        node.style.transform = objTransform(obj);
        node._cv = undefined; // let the camera culler re-decide visibility
      }
      nextSibling = node;
    }
    this.dirty = false;
  }

  materialize(obj, ctx) {
    let source = obj;
    if (this.textOverrides.has(obj.id)) {
      source = Object.assign({}, obj, { text: this.textOverrides.get(obj.id) });
    }
    if (source.type === 'trigger') source = Object.assign({}, source, { visible: false }); // zones are editor-only
    const node = buildObjectElement(source, ctx, { interactive: true });
    node._gameObject = obj;
    if (obj.type === 'timer') node._timerText = node.querySelector('.timer-text');
    const clickable = obj.type === 'button' || obj.type === 'upgrade' || WIDGET_TYPES.has(obj.type) ||
      (obj.codeScripts || []).some(s => s.hook === 'click' && s.code?.trim());
    if (clickable) node.classList.add('rt-clickable');
    // hover/unhover fire via stage hit-testing (see updateHover) — node listeners would
    // be lost whenever a physics rebuild replaces the node.
    return node;
  }

  runHookScripts(obj, hook, extra = null) {
    for (const s of obj.codeScripts || []) {
      if (s.hook !== hook || !s.code?.trim()) continue;
      this.runScript(s.code, this.scriptApi(obj, { dt: 0, time: this.time, other: extra?.other ? this.live(extra.other) : undefined }), s.name,
        err => this.onError(`"${obj.name}/${s.name}" ${hook}: ${err.message || err}`), s.lang);
    }
  }

  /* ================= game loop ================= */

  /* ================= debugger & perf (v3.5) ================= */

  /** Freeze simulation. Rendering, input and the pause overlay keep working. */
  pause() {
    if (this.destroyed) return false;
    this.paused = true;
    return true;
  }

  resume() {
    this.paused = false;
    this._stepFrames = 0;
    return true;
  }

  togglePause() {
    return this.paused ? this.resume() : this.pause();
  }

  /** Advance one frame while paused (a no-op while running). */
  step() {
    if (!this.paused) return false;
    this._stepFrames += 1;
    return true;
  }

  /**
   * Freeze when `expression` turns true. The expression sees every variable by
   * name plus mouse, time, paused and a few counters. It fires once and is then
   * removed — a breakpoint that re-fires every frame is a nuisance, not a tool.
   */
  addBreakpoint(expression, label, options) {
    const bp = this.breakpoints.add(expression, label, options);
    return bp ? { id: bp.id, expr: bp.expr, label: bp.label } : null;
  }

  removeBreakpoint(id) {
    return this.breakpoints.remove(id);
  }

  /** The state a breakpoint expression can read. */
  breakpointScope() {
    const vars = {};
    for (const v of this.project.variables) vars[v.name] = this.values.get(v.id);
    return { ...vars, mouse: this.mouse, time: Math.round(this.time * 1000) / 1000,
      paused: this.paused, objects: this.project.objects.length };
  }

  checkBreakpoints() {
    if (this.paused) return null;
    const hit = this.breakpoints.check(this.breakpointScope());
    if (!hit) return null;
    this._lastBreak = { ...hit, time: Math.round(this.time * 100) / 100 };
    this.pause();
    return this._lastBreak;
  }

  countFrame(stamp) {
    const p = this._perf;
    p.frames += 1;
    if (!p.since) p.since = stamp;
    const elapsed = stamp - p.since;
    if (elapsed >= 500) {
      p.fps = Math.round((p.frames * 1000) / elapsed);
      p.frames = 0;
      p.since = stamp;
      if (this._fpsBadge) this._fpsBadge.textContent = `${p.fps} fps`;
    }
  }

  /** Live numbers for the editor HUD: fps, objects, DOM nodes, script count. */
  stats() {
    let scripts = 0;
    for (const o of this.project.objects) scripts += (o.codeScripts || []).filter(s => s.code && s.code.trim()).length;
    scripts += Object.values(this.project.scripts || {}).filter(code => String(code || '').trim()).length;
    return {
      fps: this._perf.fps,
      paused: this.paused,
      objects: this.project.objects.length,
      nodes: this.nodes ? this.nodes.size : 0,
      scripts,
      values: this.values ? this.values.size : 0,
      time: Math.round(this.time * 10) / 10,
      breakpoints: this.breakpoints.size,
      lastBreak: this._lastBreak || null,
    };
  }

  startLoop() {
    // The rAF timestamp is the only clock this loop trusts: mixing it with
    // performance.now() lets the two drift apart (different time origins), and a
    // negative dt ran timers backwards so countdowns grew instead of ticking.
    let last = null;
    const step = now => {
      if (this.destroyed || !this.stage) return;
      const stamp = typeof now === 'number' ? now : performance.now();
      const settings = this.project.settings || {};
      if (last === null) last = stamp;
      // Settings → Frame cap: 0 is uncapped, otherwise this is the shortest gap
      // between frames. Skipping the work keeps the loop alive while idling.
      const cap = Number(settings.frameCap) || 0;
      if (cap > 0 && stamp - last < 1000 / cap - 1) {
        this._raf = requestAnimationFrame(step);
        return;
      }
      // Settings → "Largest time step": one hitch must not become one giant frame
      // that teleports objects through walls.
      const maxDt = Math.min(0.5, Math.max(1 / 240, Number(settings.maxDt) || 0.1));
      let dt = Math.max(0, Math.min(maxDt, (stamp - last) / 1000));
      last = stamp;
      // Settings → game speed: 1 normal, 0.5 half speed, 2 double.
      dt *= Math.min(4, Math.max(0.05, Number(settings.timeScale) || 1));
      this.countFrame(stamp);
      if (this.paused) {
        if (this._stepFrames <= 0) { this._raf = requestAnimationFrame(step); return; }
        this._stepFrames -= 1;
        dt = 1 / 60; // a step is always one deterministic frame, never "however long it was paused"
      }
      this.time += dt;
      this._prevValues.clear();
      for (const [id, value] of this.values) this._prevValues.set(id, value);
      this.tickAnimations(dt);
      this.tickTimers(dt);
      // Settings → Physics: off means scripts still run (hand-rolled movement) but
      // nothing falls and nothing collides.
      if (settings.physicsEnabled !== false) {
        this.tickPhysics(dt);
        this.resolveAllCollisions();
      }
      this.runUpdateScripts(dt);
      this.tickCamera(dt);
      this.tickTriggers(dt);
      this.tickEmitters(dt);
      this.tickParticles(dt);
      this.tickZones(dt);
      this.tickKindText();
      this.checkBreakpoints();
      this._pressed.clear(); // pressed() is edge-triggered: valid only during the frame it happened
      const wasDirty = this.dirty;
      if (this.dirty) this.refreshDynamic();
      if (this._hitboxDebug && wasDirty) this.renderHitboxOverlay();
      this._raf = requestAnimationFrame(step);
    };
    this._raf = requestAnimationFrame(step);
  }

  /**
   * Sprite animation (v3.5): every object with more than one frame and
   * `animPlaying` advances its frameIndex at `frameFps`. The DOM image is
   * patched in place — swapping a src is far cheaper than rebuilding a node,
   * and it keeps CSS transitions on the object intact.
   */
  tickAnimations(dt) {
    for (const obj of this.project.objects) {
      if (advanceAnimation(obj, dt)) this.syncFrame(obj);
    }
  }

  /** Point an object's <img> at its current frame without rebuilding the node. */
  syncFrame(obj) {
    const frames = Array.isArray(obj.frames) ? obj.frames : [];
    const node = this.nodes && this.nodes.get(obj.id);
    const img = node ? node.querySelector('img') : null;
    const index = Math.min(Math.max(0, frames.length - 1), Math.max(0, Math.round(obj.frameIndex || 0)));
    const asset = frames.length ? this.ctx().getAssetById(frames[index]) : null;
    if (img && asset) { img.src = asset.dataUrl; return true; }
    this.dirty = true; // no node/img yet, or the frames list changed shape → full refresh
    return false;
  }

  /**
   * Automatic collision resolution (v3.6): every object with `collides` (moves)
   * or `solid` (never moves) is separated from every other after physics runs.
   * Broad phase first — an AABB reject costs one comparison, so the O(n²) pair
   * scan only reaches the exact hitbox test for things that are actually near.
   */
  resolveAllCollisions() {
    const result = solveCollisions(this.project.objects);
    if (result.resolved) this.dirty = true;
    this._lastSolve = result;
    return result.resolved;
  }

  /** One pair, shape-exact: returns true when something moved. */
  pushPairApart(oa, ob) {
    return separatePair(oa, ob);
  }

  tickTimers(dt) {
    const { expired } = stepTimers(this.project.objects, dt);
    // labels update in place: cheap, no rebuild, no transition loss
    for (const obj of this.project.objects) {
      if (obj.type !== 'timer') continue;
      const label = this.nodes.get(obj.id)?._timerText;
      if (label) label.textContent = formatTimer(obj.seconds);
    }
    for (const obj of expired) {
      this.runHookScripts(obj, 'timer');
      this.fireEvents('timer', obj.id);
    }
  }

  /**
   * B4 fix (2026-12): effective world size. Settings use 0 to mean
   * "same as view" (see editor world field); toNumber(0, fallback) kept the 0,
   * so bouncing bodies got floor = 0 - h and stuck at the top of the canvas.
   */
  worldDims() {
    return effectiveWorld(this.dims(), this.project.settings || {});
  }

  tickPhysics(dt) {
    const world = this.worldDims();
    const moved = stepPhysics(this.project.objects, {
      dt,
      worldWidth: world.width,
      worldHeight: world.height,
      gravityScale: this.project.settings.gravityScale,
    });
    if (moved) this.dirty = true;
    return moved;
  }

  /**
   * v3.14 gameplay zones. Wind, conveyors, ladders, springs, teleports, hazards and
   * magnets move *dynamic* objects (anything with gravity) that overlap them; the
   * maths lives in zones.js so it can be tested without a browser.
   */
  tickZones(dt) {
    if (!this._zoneState) this._zoneState = new Map();
    let hasZone = false;
    for (const o of this.project.objects) {
      if (o.onLadder) o.onLadder = false;
      if (ZONE_KINDS.has(o.type)) hasZone = true;
    }
    if (!hasZone) return 0;
    const { moved, effects } = applyZones(this.project.objects, dt, {
      keys: this._keys,
      state: this._zoneState,
      values: this.values,
      now: this.time,
    });
    for (const fx of effects) {
      if (fx.type === 'warn') { this.onError(fx.message); continue; }
      // Contact fires the zone's own enter events, so damage/teleport logic stays
      // in the visual event editor instead of hidden in here.
      this.fireEvents('enter', fx.zone.id);
      this.runHookScripts(fx.zone, 'enter', { other: fx.actor });
    }
    if (moved) this.dirty = true;
    return moved;
  }

  /** Clock and typewriter text, updated in place (no node rebuild, no flicker). */
  tickKindText() {
    for (const obj of this.project.objects) {
      if (obj.type !== 'clock' && obj.type !== 'typewriter') continue;
      const node = this.nodes.get(obj.id);
      if (!node) continue;
      if (obj.type === 'clock') {
        const label = node.querySelector('.dk-clock-text');
        if (!label) continue;
        const seconds = obj.mode === 'countdown'
          ? toNumber(obj.seconds, 60) - this.time
          : this.time;
        const next = formatClock(seconds, obj.mode);
        if (label.textContent !== next) label.textContent = next;
      } else {
        const label = node.querySelector('.dk-tw-text');
        if (!label) continue;
        const full = node.dataset.full ?? '';
        const next = full.slice(0, typewriterCount(full, this.time, obj.charsPerSecond, obj.pause));
        if (label.textContent !== next) label.textContent = next;
      }
    }
  }

  /* ================= camera ================= */
  // The camera is a viewport into a larger world. All objects live in world
  // space; the world layer is translated by (-x, -y). Generic: no game logic.
  tickCamera(dt) {
    const cam = this.camera;
    if (!cam) return;
    // A destroyed object is gone from project.objects; release the camera instead
    // of staring at a ghost (the `__gone` flag was read here but never set).
    if (cam._target && !this.objIndex().has(typeof cam._target === 'object' ? cam._target.id : cam._target)) {
      cam._target = null;
    }
    const target = cam._target && typeof cam._target === 'object' ? cam._target
      : (cam._target ? this.objIndex().get(cam._target) : null);
    const { shakeX: sx, shakeY: sy } = stepCamera(cam, {
      dt, target, view: this.dims(), world: this.worldDims(),
    });
    if (this.world) this.world.style.transform = `translate3d(${Math.round(-cam.x + sx)}px, ${Math.round(-cam.y + sy)}px, 0)`;
    this._camVisual = { x: cam.x - sx, y: cam.y - sy };
    // viewport culling: hide nodes fully outside the camera view (skip layout/paint).
    if (cam._cull !== false) {
      const view = this.dims();
      const vx = cam.x - sx, vy = cam.y - sy;
      const box = { x: vx, y: vy, width: view.width, height: view.height };
      for (const o of this.project.objects) {
        if (o.type === 'trigger') continue;
        const node = this.nodes.get(o.id);
        if (!node) continue;
        if (o.visible === false) continue; // script-hidden stays hidden
        const v = isOffscreen(o, box) ? 'hidden' : '';
        if (node._cv !== v) { node._cv = v; node.style.visibility = v; }
      }
    }
  }

  snapshotValues() {
    this._prevValues = new Map(this.values);
  }

  /* ================= triggers ================= */
  // A trigger object watches one target object (by name) crossing its box.
  // Fires On enter / On exit script hooks with `other` = the crossing object.
  tickTriggers(dt) {
    for (const t of this.project.objects) {
      if (t.type !== 'trigger' || t.visible === false) continue;
      const target = this.objIndex().get(t.targetName);
      const inside = !!target && this.overlap(t, target);
      const was = this._triggerIn.get(t.id) || false;
      if (inside === was) continue;
      this._triggerIn.set(t.id, inside);
      if (target) {
        if (inside) { this.runHookScripts(t, 'enter', { other: target }); this.fireEvents('enter', t.id); }
        else { this.runHookScripts(t, 'exit', { other: target }); this.fireEvents('exit', t.id); }
      }
    }
  }

  /* ================= particles ================= */
  // Emitters are objects with type 'emitter'; emit() API makes one-shot bursts.
  // Particles are pooled divs in the world layer — cheap, capped, never leak.
  spawnParticle(x, y, opts = {}) {
    if (this.particles.length >= 260) return; // hard cap: perf safety
    let node = this._freeParticles?.pop();
    if (!node) {
      node = document.createElement('div');
      node.style.position = 'absolute';
      node.style.pointerEvents = 'none';
    }
    const color = opts.color || '#ffd76e';
    node.style.background = color;
    node.style.borderRadius = opts.square ? '2px' : '50%';
    const p = {
      x, y,
      vx: opts.vx ?? (Math.random() * 2 - 1) * 60,
      vy: opts.vy ?? -(Math.random() * 80 + 40),
      life: 0,
      max: opts.life ?? (0.5 + Math.random() * 0.5),
      size: opts.size ?? 6,
      gravity: opts.gravity ?? 300,
      node,
    };
    node.style.width = node.style.height = p.size + 'px';
    this.particleLayer.appendChild(node);
    this.particles.push(p);
  }

  emitBurst(x, y, count = 12, opts = {}) {
    for (const spec of burstSpecs(x, y, count, opts)) {
      this.spawnParticle(spec.x, spec.y, spec);
    }
  }

  tickEmitters(dt) {
    for (const e of this.project.objects) {
      for (const spec of emitterSpecs(e, dt)) this.spawnParticle(spec.x, spec.y, spec);
    }
  }

  tickParticles(dt) {
    stepParticles(this.particles, dt, p => {
      p.node.remove();
      (this._freeParticles = this._freeParticles || []).push(p.node);
    });
  }

  changed(name) {
    const v = this.findVar(name);
    if (!v) return false;
    const prev = this._prevValues ? this._prevValues.get(v.id) : undefined;
    return this.values.get(v.id) !== prev;
  }

  findVar(key) {
    return this.project.variables.find(v => v.id === key || v.name === key);
  }

  /**
   * O(1) name/id → object index for obj() lookups.
   * Rebuilt lazily only when the object set changes (spawn/destroy/rename/reset).
   */
  /** Live proxy handle: writes coerce numbers, mark dirty, keep indices fresh. */
  live(o) {
    const runtime = this;
    return new Proxy(o, {
      set(target, prop, value) {
        target[prop] = NUMBER_PROPS.has(prop) ? toNumber(value, target[prop]) : value;
        if (prop === 'text') runtime.textOverrides.set(target.id, value);
        if (prop === 'name') runtime._objMapStale = true;
        if (prop === 'layer') runtime._renderOrderStale = true;
        runtime.dirty = true;
        return true;
      },
    });
  }

  objIndex() {
    if (!this._objMap || this._objMapStale) {
      this._objMap = new Map();
      for (const o of this.project.objects) {
        if (!this._objMap.has(o.name)) this._objMap.set(o.name, o); // first wins, like .find()
        this._objMap.set(o.id, o);
      }
      this._objMapStale = false;
    }
    return this._objMap;
  }

  runGameHook(key, extra, label) {
    const code = this.project.scripts?.[key];
    if (!code || !code.trim()) return;
    this.runScript(code, this.scriptApi(this.gameSelf, Object.assign({ dt: 0, time: this.time }, extra)), 'game',
      err => this.onError('Game script "' + label + '" error: ' + (err.message || err)), this.project.scripts.lang || 'js');
  }

  runUpdateScripts(dt) {
    if (this.project.scripts?.onUpdate && !this._gameUpdateBroken && !this._gameUpdatePending) {
      this._gameUpdatePending = true;
      const generation = this._updateRunGeneration;
      let failed = false;
      const task = this.runScript(this.project.scripts.onUpdate, this.scriptApi(this.gameSelf, { dt, time: this.time }), 'game',
        err => {
          failed = true;
          this.onError(`Game script "On update" error: ${err.message || err}`);
        }, this.project.scripts.lang || 'js');
      Promise.resolve(task).then(() => {
        if (generation !== this._updateRunGeneration) return;
        this._gameUpdatePending = false;
        // decay instead of reset: a script that fails every other frame used to
        // never trip the breaker because each success wiped the count.
        this._gameUpdateErrors = failed ? this._gameUpdateErrors + 1 : Math.max(0, this._gameUpdateErrors - 1);
        if (this._gameUpdateErrors >= 5 && !this._gameUpdateBroken) {
          this._gameUpdateBroken = true;
          this.onError('Game script "On update" disabled after 5 bad runs — press Reset or fix the code');
        }
      });
    }
    for (const obj of this.project.objects) {
      for (const s of obj.codeScripts || []) {
        if (s.hook !== 'update' || !s.code?.trim() || s._broken || this._runningUpdateScripts.has(s)) continue;
        this._runningUpdateScripts.add(s);
        const task = this.runScript(s.code, this.scriptApi(obj, { dt, time: this.time }), s.name, err => {
          s._broken = true; // report once, not every frame
          this.onError(`"${obj.name}/${s.name}" update disabled after error: ${err.message || err}`);
        }, s.lang);
        Promise.resolve(task).then(() => this._runningUpdateScripts.delete(s));
      }
    }
  }

  runInitScripts() {
    if (this.project.scripts?.onStart) {
      this.runScript(this.project.scripts.onStart, this.scriptApi(this.gameSelf, { dt: 0, time: 0 }), 'game',
        err => this.onError(`Game script "On start": ${err.message || err}`), this.project.scripts.lang || 'js');
    }
    for (const obj of this.project.objects) {
      for (const s of obj.codeScripts || []) {
        if (s.hook !== 'init' || !s.code?.trim()) continue;
        this.runScript(s.code, this.scriptApi(obj, { dt: 0, time: 0 }), s.name,
          err => this.onError(`"${obj.name}/${s.name}" on create: ${err.message || err}`), s.lang);
      }
    }
    this.dirty = true;
  }

  /* ================= input handling ================= */

  onStageClick(e) {
    if (this.project.scripts?.onClick?.trim()) {
      const node = e.target.closest('[data-object-id]');
      const o = node ? this.project.objects.find(x => x.id === node.dataset.objectId) : null;
      this.runGameHook('onClick', { other: o ? this.live(o) : null }, 'On click');
    }
    if (this.destroyed) return;
    const node = e.target.closest('.ui-object');
    if (!node) return;
    const obj = this.project.objects.find(o => o.id === node.dataset.objectId);
    if (!obj || obj.visible === false) return;
    // feedback hook: the editor flashes the clicked object and logs it while playing
    this.opts.onInteract?.(obj, node);

    if (obj.type === 'toggle') {
      this.flipToggle(obj);
      this.runClickScripts(obj);
      this.refreshDynamic();
      return;
    }

    // v3.14 widgets: dropdown cycles, listbox/radio pick the clicked row,
    // checkbox toggles — each writes straight into its bound variable.
    if (WIDGET_KINDS.has(obj.type) && this.activateWidget(obj, e)) {
      this.runClickScripts(obj);
      this.refreshDynamic();
      return;
    }

    // Script children with the click hook run first; cancel() short-circuits purchase + events.
    if (this.runClickScripts(obj)) { this.refreshDynamic(); return; }

    // Purchase mode: cost-enabled buttons deduct automatically; a failed
    // purchase swallows the click (no click events run) but fires "can't afford".
    if (obj.costVariableId) {
      if (!this.tryPurchase(obj)) {
        this.runHookScripts(obj, 'broke');
        this.fireEvents('broke', obj.id);
        this.refreshDynamic();
        return;
      }
      this.runHookScripts(obj, 'purchase');
      this.fireEvents('purchase', obj.id);
    }

    this.fireEvents('click', obj.id);
    this.refreshDynamic();
  }

  /** Runs every "On click" script child of obj. Returns true if any called cancel(). */
  runClickScripts(obj) {
    let cancelled = false;
    for (const s of obj.codeScripts || []) {
      if (s.hook !== 'click' || !s.code?.trim()) continue;
      this.runScript(s.code, this.scriptApi(obj, { dt: 0, time: this.time, cancel: () => { cancelled = true; } }),
        s.name, err => this.onError(`"${obj.name}/${s.name}" on click: ${err.message || err}`), s.lang);
      if (cancelled) break;
    }
    return cancelled;
  }

  onStageInput(e) {
    const node = e.target.closest('.ui-object');
    if (!node) return;
    const obj = this.project.objects.find(o => o.id === node.dataset.objectId);
    if (!obj || !obj.variableId) return;
    const variable = this.project.variables.find(v => v.id === obj.variableId);
    if (!variable) { this.onError(`Widget "${obj.name}" binds a missing variable`); return; }
    const raw = e.target.value;
    this.values.set(variable.id, coerceVarValue(
      variable.type === 'number' ? toNumber(raw, 0) : variable.type === 'boolean' ? raw === 'true' : raw,
      variable.type,
    ));
    // Display widgets (counter/text/progressbar/button cost) follow live values.
    this.dirty = true;
    this.refreshDynamic();
  }

  flipToggle(obj) {
    if (!obj.variableId) {
      // unbound toggle: flip its own on/off flag so it always works
      obj.on = !obj.on;
      this.dirty = true;
      return;
    }
    const variable = this.project.variables.find(v => v.id === obj.variableId);
    if (!variable) return;
    if (variable.type === 'boolean') {
      this.values.set(variable.id, !this.values.get(variable.id));
      this.dirty = true; // force the switch node to rebuild even though widgets are focus-safe
    } else if (variable.type === 'number') {
      // audit fix: toggling a number flips 0 ⇄ 1 (on/off switch), matching how
      // games use number flags — previously this only logged an error.
      const cur = toNumber(this.values.get(variable.id), 0);
      const next = cur ? 0 : 1;
      this.values.set(variable.id, coerceVarValue(next, 'number'));
      this.dirty = true;
    } else {
      this.onError(`Toggle "${obj.name}" must bind a boolean or number variable`);
    }
  }

  /* ================= events ================= */

  eventsFor(trigger, objectId, keyName) {
    return this.project.events.filter(e =>
      e.trigger === trigger && (
        trigger === 'start' || trigger === 'scene'
        || (trigger === 'key' && (!e.keyName || String(e.keyName).toLowerCase() === keyName))
        || e.targetId === objectId)
    );
  }

  /** Fire every event matching a trigger (conditions gate the actions). */
  fireEvents(trigger, objectId, keyName) {
    for (const event of this.eventsFor(trigger, objectId, keyName)) {
      if (!this.checkConditions(event)) continue;
      try { this.opts.onEventFired?.(event, trigger); } catch { /* panel gone */ }
      this.runEvent(event);
    }
  }

  runStartEvents() {
    for (const event of this.eventsFor('start')) this.runEvent(event);
    this.refreshDynamic();
  }

  tryPurchase(obj) {
    const variable = this.project.variables.find(v => v.id === obj.costVariableId);
    if (!variable) { this.onError(`Button "${obj.name}" cost variable is missing`); return false; }
    const cost = toNumber(obj.costAmount, 0);
    const have = toNumber(this.values.get(variable.id), 0);
    if (have < cost) return false;
    this.values.set(variable.id, variable.type === 'number' ? have - cost : have);
    return true;
  }

  runEvent(event) {
    let count = 0;
    for (const action of event.actions || []) {
      if (count++ >= MAX_ACTIONS_PER_EVENT) {
        this.onError(`Event "${event.name}" exceeded ${MAX_ACTIONS_PER_EVENT} actions`);
        break;
      }
      try {
        this.applyAction(action);
      } catch (err) {
        this.onError(`Event "${event.name}": ${err.message || err}`);
      }
    }
  }

  checkConditions(event) {
    for (const cond of event.conditions || []) {
      if (!this.evalCondition(cond)) return false;
    }
    return true;
  }

  evalCondition(cond) {
    const variable = this.project.variables.find(v => v.id === cond.variableId);
    if (!variable) { this.onError(`Condition references a missing variable`); return false; }
    const left = this.values.get(variable.id);
    const right = cond.value;
    switch (variable.type) {
      case 'number': {
        const a = toNumber(left, 0);
        const b = toNumber(right, 0);
        switch (cond.operator) {
          case '>': return a > b;
          case '<': return a < b;
          case '>=': return a >= b;
          case '<=': return a <= b;
          case '==': return a === b;
          case '!=': return a !== b;
          default: return false;
        }
      }
      case 'boolean': {
        const a = left === true;
        const b = right === true || right === 'true';
        return cond.operator === '!=' ? a !== b : a === b;
      }
      default: {
        const a = String(left ?? '');
        const b = String(right ?? '');
        switch (cond.operator) {
          case '>': return a > b;
          case '<': return a < b;
          case '>=': return a >= b;
          case '<=': return a <= b;
          case '==': return a === b;
          case '!=': return a !== b;
          default: return false;
        }
      }
    }
  }

  /* ================= actions ================= */

  getVar(id) {
    const variable = this.project.variables.find(v => v.id === id);
    if (!variable) throw new Error('Unknown variable');
    return variable;
  }

  applyAction(action) {
    switch (action.type) {
      case 'add': case 'subtract': case 'multiply': case 'set': {
        const variable = this.getVar(action.variableId);
        const current = this.values.get(variable.id);
        let next;
        if (variable.type === 'number') {
          const operand = toNumber(action.value, 0);
          const a = toNumber(current, 0);
          next = action.type === 'add' ? a + operand
            : action.type === 'subtract' ? a - operand
            : action.type === 'multiply' ? a * operand
            : operand;
        } else if (variable.type === 'boolean') {
          next = action.type === 'set' ? (action.value === true || action.value === 'true') : current;
        } else { // text
          next = action.type === 'set' ? String(action.value ?? '')
            : action.type === 'add' ? String(current ?? '') + String(action.value ?? '')
            : action.type === 'subtract' ? String(current ?? '').replace(String(action.value ?? ''), '')
            : String(current ?? '');
        }
        this.values.set(variable.id, coerceVarValue(next, variable.type));
        break;
      }
      case 'updateText': {
        const obj = this.project.objects.find(o => o.id === action.objectId);
        if (!obj) throw new Error('Unknown object for updateText');
        const ctx = this.ctx();
        this.textOverrides.set(obj.id, resolveText(action.text ?? '', ctx));
        break;
      }
      case 'show': case 'hide': {
        const obj = this.project.objects.find(o => o.id === action.objectId);
        if (!obj) throw new Error('Unknown object for ' + action.type);
        obj.visible = action.type === 'show';
        break;
      }
      case 'setProperty': {
        const obj = this.project.objects.find(o => o.id === action.objectId);
        if (!obj) throw new Error('Unknown object for setProperty');
        const prop = action.property;
        if (!prop) throw new Error('setProperty missing property name');
        obj[prop] = NUMBER_PROPS.has(prop) ? toNumber(action.value, obj[prop]) : action.value;
        break;
      }
      case 'code': {
        this.runScript(action.code || '', this.scriptApi(this.gameSelf, { dt: 0, time: this.time }), 'action',
          err => this.onError(`Event code action: ${err.message || err}`));
        break;
      }
      default:
        throw new Error(`Unknown action type: ${action.type}`);
    }
  }

  /* ================= audio & async helpers ================= */

  /**
   * The shared AudioContext, created on first use.
   *
   * Safari and iOS (and Chrome, before any interaction) hand back a SUSPENDED
   * context, so every sound played before the first tap was silent — a game that
   * beeps on start made no noise at all. Creating it here is not enough: the
   * first pointer/key/touch gesture resumes it, and each beep retries a resume in
   * case the page was opened without an interaction yet.
   */
  audioContext() {
    try {
      if (!this._audio) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        this._audio = new Ctor();
        const unlock = () => { this.resumeAudio(); };
        this._unlockAudio = unlock;
        // passive: these only ever nudge the context, never the page
        for (const type of ['pointerdown', 'touchstart', 'keydown']) {
          window.addEventListener(type, unlock, { passive: true });
        }
      }
      if (this._audio.state === 'suspended') this.resumeAudio();
      return this._audio;
    } catch { return null; }
  }

  /** Resume a suspended context; a no-op where it is already running. */
  resumeAudio() {
    try {
      const result = this._audio?.resume?.();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch { /* audio unavailable */ }
  }

  beep(freq = 440, ms = 80) {
    // clamp to what a speaker can do, so a bad script value cannot throw
    freq = Math.max(20, Math.min(20000, toNumber(freq, 440)));
    ms = Math.max(10, Math.min(5000, toNumber(ms, 80)));
    // S4 fix (2026-12): master volume 0 used to still pop (absolute ramp
    // target); silence is now explicit, and the ramp floor scales with volume.
    const master = Math.min(1, Math.max(0, this.project.settings.volume ?? 1));
    if (master <= 0) return;
    try {
      const ac = this.audioContext();
      if (!ac) return;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.frequency.value = freq;
      osc.type = 'square';
      gain.gain.setValueAtTime(0.06 * master, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.00001, 0.001 * master), ac.currentTime + ms / 1000);
      osc.connect(gain).connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + ms / 1000);
    } catch { /* audio unavailable */ }
  }

  wait(sec) {
    // usable inside async code: `await wait(1)` — resolves after N seconds of game time
    // S2 fix (2026-12): when the runtime is stopped/reset (_waitGen bumps in
    // unmount), pending waits never resolve → async script tails die silently
    // instead of mutating the fresh session's values.
    const gen = this._waitGen || 0;
    return new Promise(res => setTimeout(() => { if ((this._waitGen || 0) === gen && !this.destroyed && this.stage) res(); }, Math.max(0, sec) * 1000));
  }

  /** Audio asset playback: upload mp3/wav in the Assets panel, then play("jump"). */
  playAsset(name, vol = 1) {
    vol = Math.max(0, Math.min(1, toNumber(vol, 1)));
    const asset = (this.project.assets || []).find(a => a.name === name || a.id === name);
    if (!asset || !asset.dataUrl) throw new Error(`Unknown sound asset: ${name}`);
    try {
      const a = new Audio(asset.dataUrl);
      a.volume = Math.min(1, Math.max(0, vol)) * Math.min(1, Math.max(0, toNumber(this.project.settings.volume, 1)));
      a.play().catch(() => {});
      // S2 fix: track live clips so Stop can silence them.
      (this._audios = this._audios || []).push(a);
      a.addEventListener('ended', () => { const i = this._audios.indexOf(a); if (i >= 0) this._audios.splice(i, 1); });
      return a;
    } catch { return null; }
  }

  /** Persistent game storage (localStorage), namespaced per project + slot. */
  saveDataKey(slot) {
    return `2dengine-studio-save:${this.project.id}:${slot}`;
  }

  saveData(slot, data) {
    try {
      localStorage.setItem(this.saveDataKey(slot), JSON.stringify(data ?? null));
      return true;
    } catch { return false; }
  }

  loadData(slot) {
    try {
      const raw = localStorage.getItem(this.saveDataKey(slot));
      return raw === null ? null : JSON.parse(raw);
    } catch { return null; }
  }

  hasData(slot) {
    try { return localStorage.getItem(this.saveDataKey(slot)) !== null; }
    catch { return false; }
  }

  clearData(slot) {
    try {
      localStorage.removeItem(this.saveDataKey(slot));
      return true;
    } catch { return false; }
  }

  /**
   * Evaluate one expression against the breakpoint scope — what the Debug panel's
   * watch list uses. Never throws: a typo is a returned error, not a crash.
   */
  evaluate(expression) {
    const expr = String(expression || '').trim();
    if (!expr) return { ok: false, error: 'empty expression' };
    try {
      const scope = this.breakpointScope();
      const fn = new Function('__s', 'with (__s) { return (' + expr + '); }');
      return { ok: true, value: fn(scope) };
    } catch (error) {
      return { ok: false, error: error && error.message ? error.message : String(error) };
    }
  }

  /* ================= signals ================= */

  /** Every signal with listeners, with counts (what the editor's panel lists). */
  signalList() {
    return this.signals.names();
  }

  /** Fire a signal from the editor while the game runs. */
  fireSignal(name, value) {
    return this.signals.fire(name, value);
  }

  /* ================= custom modules ================= */

  /**
   * `require("name")` — run `project.modules` entry `name` once and return its
   * `module.exports`.
   *
   * Deliberately synchronous: a script writes `const util = require("util")` and
   * uses it on the next line. JS modules with top-level `await` are not supported
   * here; the module body runs like a classic function body.
   */
  requireModule(name) {
    const key = String(name ?? '');
    if (this._moduleCache.has(key)) return this._moduleCache.get(key).exports;
    const modules = this.project.modules || [];
    const def = modules.find(m => m.name === key);
    if (!def) {
      const available = modules.map(m => m.name);
      throw new Error(`require("${key}"): no module with that name` +
        (available.length ? ` — available: ${available.join(', ')}` : ' — this project has no modules'));
    }
    if (this._moduleStack.includes(key)) {
      throw new Error(`require("${key}"): circular dependency (${[...this._moduleStack, key].join(' → ')})`);
    }
    const module = { exports: {}, id: def.id, name: key };
    this._moduleStack.push(key);
    try {
      let body = def.code || '';
      if (def.lang === 'lua') body = luaToJs(body);
      // same sandbox as a script: only the game API, `module` and `exports`
      const fn = new Function('api', 'module', 'exports', 'require',
        `"use strict";\n${body}\n;return module.exports;`);
      const api = this.scriptApi(null, { module, exports: module.exports });
      const result = fn(api, module, module.exports, name => this.requireModule(name));
      // `module.exports = fn` wins over `exports.x = …`, exactly like Node
      const exported = result === undefined ? module.exports : result;
      this._moduleCache.set(key, { exports: exported });
      return exported;
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      throw new Error(`module "${key}": ${message}`);
    } finally {
      this._moduleStack.pop();
    }
  }

  /* ================= scripting ================= */

  /** @param lang 'js' (default) or 'lua' — Lua is compiled to JS by luac. */
  compile(code, lang = 'js') {
    const key = lang + '\u0000' + code;
    let fn = this._fnCache.get(key);
    if (!fn) {
      let body = code;
      if (lang === 'lua') {
        try { body = luaToJs(code); }
        catch (err) { throw new Error('Lua compile error: ' + err.message); }
      }
      fn = new Function('api', `"use strict";
const { get, set, add, subtract, multiply, increase, decrease, toggleVar, obj, tagged, objects,
  hide, show, toggleVisible, setText, moveTo, moveBy, setSize, setProperty,
  setColor, setTextColor, setOpacity, setVideo, bring, spawn, destroy,
  timerStart, timerStop, timerSet, timerReset, timerChange, beep, wait, vars,
  rand, randInt, chance, pick, clamp, key, pressed, changed, clone, touching, hitbox, pointIn, setHitbox,
  setFrame, nextFrame, prevFrame, playAnim, stopAnim, frameOf, frameCount,
  on, once, off, fire, signalCount, signals, recentSignals, pushApart, resolveCollisions, setSolid, spawnPrefab, setTile, tileAt,
  pauseGame, resumeGame, isPaused, dragging, pointerCount, pointer, objectAt,
  gotoScene, currentScene, nextScene, previousScene, restart, save, load, hasSave, clearSave, play, mouse, log, warn, error, pcall, len,
  self, other, dt, time, cancel, cam, emit, view,
  require, module: __module, exports: __exports } = api;
return (async () => {
${body}
})();`);
      this._fnCache.set(key, fn);
    }
    return fn;
  }

  /** Run a compiled script; report synchronous errors and async rejections to onErr. */
  runScript(code, api, label, onErr, lang = 'js') {
    try {
      const r = this.compile(code, lang)(api);
      if (r && typeof r.catch === 'function') return r.catch(err => onErr(err));
      return r;
    } catch (err) {
      onErr(err);
      return undefined;
    }
  }

  scriptApi(selfObj, extra = {}) {
    return createScriptApi(this, selfObj, extra);
  }
}

/** updateText may contain {{vars}}; resolve them against live values now. */
function resolveText(raw, ctx) {
  return interpolate(String(raw ?? ''), ctx.getVarByName);
}
