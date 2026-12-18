import { el } from '../ui.js';
import { buildObjectElement, createRenderContext, objTransform } from '../render.js';
import { deepClone, toNumber, interpolate, uid } from '../util.js';
import { coerceVarValue, createObject, cloneObject } from '../model.js';
import { luaToJs } from './luac.js';
import { hitboxOf, hitboxesOverlap, pointInHitbox, hitboxElement, hitboxColor, createHitboxSvg, describeHitbox } from '../hitboxes.js';

const NUMBER_PROPS = new Set(['x', 'y', 'w', 'h', 'layer', 'opacity', 'borderWidth', 'radius', 'fontSize', 'maxValue', 'costAmount', 'seconds', 'min', 'max', 'step', 'rotation', 'z', 'rotX', 'rotY', 'frameIndex', 'frameFps']);
const MAX_ACTIONS_PER_EVENT = 200; // guard against accidental cascades
const WIDGET_TYPES = new Set(['input', 'slider', 'toggle']);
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
    this._breakpoints = [];
    this._pointers = new Map();
    this._dragGrab = new Map();
    this.resetState();
  }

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
    this._listeners = new Map();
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
      this.updateHover();
    };
    // Leaving the stage ends the hover too: the pointer is no longer over any
    // object, so "On unhover" must fire (it used to stay stuck forever because
    // only mouse.down was cleared).
    this._onStageLeave = () => { this.mouse.down = false; this._pointerOutside = true; this.updateHover(); };
    this._onStageUp = () => { this.mouse.down = false; };
    this.stage.addEventListener('mousemove', this._onStageMove);
    this.stage.addEventListener('mouseup', this._onStageUp);
    // touch → same mouse API (mobile support for every game, no code changes)
    this._onTouchMove = e => {
      const t = e.touches[0] || e.changedTouches[0];
      if (t) this._onStageMove(t);
      if (e.cancelable) e.preventDefault(); // no page scroll while playing
    };
    this._onTouchEnd = e => {
      this._onTouchMove(e);
      this.mouse.down = false;
      [...(e.changedTouches || [])].forEach((t, i) => this.releasePointer('t' + (t.identifier ?? i)));
    };
    this.stage.addEventListener('touchstart', this._onTouchStart, { passive: false });
    this.stage.addEventListener('touchmove', this._onTouchMove, { passive: false });
    this.stage.addEventListener('touchend', this._onTouchEnd);
    this.stage.addEventListener('touchcancel', this._onTouchEnd);
    window.addEventListener('mouseup', this._onStageUp); // release outside the stage still counts
    this.stage.addEventListener('mousedown', e => { this._onStageMove(e); this.mouse.down = true; this.pressPointer('mouse', this.mouse.x, this.mouse.y); });
    window.addEventListener('mouseup', this._onMouseUp = () => this.releasePointer('mouse'));
    // Pointer events cover pen + multi-finger on modern browsers; the touch
    // handlers above stay for old mobile Safari.
    this._onPointerDown = e => {
      const pt = this.stagePoint(e);
      this.pressPointer('p' + (e.pointerId ?? 0), pt.x, pt.y);
    };
    this._onPointerMove = e => {
      const rec = this._pointers.get('p' + (e.pointerId ?? 0));
      if (!rec) return;
      const pt = this.stagePoint(e);
      rec.x = pt.x; rec.y = pt.y;
    };
    this._onPointerUp = e => this.releasePointer('p' + (e.pointerId ?? 0));
    this.stage.addEventListener('pointerdown', this._onPointerDown);
    this.stage.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    // a finger press also starts a drag
    this._onTouchStart = e => {
      this._onTouchMove(e);
      this.mouse.down = true;
      [...(e.changedTouches || [])].forEach((t, i) => {
        const pt = this.stagePoint(t);
        this.pressPointer('t' + (t.identifier ?? i), pt.x, pt.y);
      });
    };
    this._onTouchEndDrag = e => {
      this._onTouchMove(e);
      this.mouse.down = false;
      [...(e.changedTouches || [])].forEach((t, i) => this.releasePointer('t' + (t.identifier ?? i)));
    };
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
  }

  releasePointer(id) {
    this._pointers.delete(id);
    this._dragGrab.delete(id);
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
    if (!a || !b) return false;
    if (mode === 'boxes') {
      return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    }
    return hitboxesOverlap(hitboxOf(a), hitboxOf(b));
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
    if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable)) return;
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
      this.stage.removeEventListener('mousedown', this._onStageMove);
      this.stage.removeEventListener('mouseup', this._onStageUp);
      window.removeEventListener('mouseup', this._onStageUp);
      this.stage.removeEventListener('mouseleave', this._onStageLeave);
      this.stage.removeEventListener('touchstart', this._onTouchStart);
      this.stage.removeEventListener('touchmove', this._onTouchMove);
      this.stage.removeEventListener('touchend', this._onTouchEnd);
      this.stage.removeEventListener('touchcancel', this._onTouchEnd);
    }
    if (this.stage) this.stage.remove();
    this.stage = null;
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
  addBreakpoint(expression, label) {
    const expr = String(expression || '').trim();
    if (!expr) return null;
    let fn;
    try {
      // sloppy-mode Function so `with` is legal: variables resolve by their names
      fn = new Function('__s', 'with (__s) { return (' + expr + '); }');
    } catch (error) {
      this.onError('breakpoint: ' + (error.message || error));
      return null;
    }
    const bp = { id: 'bp' + (this._breakpoints.length + 1) + '-' + Date.now(), expr, label: label || expr, test: fn };
    this._breakpoints.push(bp);
    return bp;
  }

  removeBreakpoint(id) {
    this._breakpoints = this._breakpoints.filter(bp => bp.id !== id);
  }

  /** The state a breakpoint expression can read. */
  breakpointScope() {
    const vars = {};
    for (const v of this.project.variables) vars[v.name] = this.values.get(v.id);
    return { ...vars, mouse: this.mouse, time: Math.round(this.time * 1000) / 1000,
      paused: this.paused, objects: this.project.objects.length };
  }

  checkBreakpoints() {
    if (!this._breakpoints.length || this.paused) return;
    const scope = this.breakpointScope();
    for (const bp of [...this._breakpoints]) {
      let hit = false;
      try { hit = !!bp.test(scope); }
      catch (error) {
        hit = false;
        this.onError('breakpoint "' + bp.expr + '": ' + (error.message || error));
        this.removeBreakpoint(bp.id);
        continue;
      }
      if (hit) {
        this._lastBreak = { id: bp.id, expr: bp.expr, label: bp.label, time: Math.round(this.time * 100) / 100 };
        this.removeBreakpoint(bp.id);
        this.pause();
        return;
      }
    }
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
      breakpoints: this._breakpoints.length,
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
      if (last === null) last = stamp;
      let dt = Math.max(0, Math.min(0.1, (stamp - last) / 1000));
      last = stamp;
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
      this.tickPhysics(dt);
      this.resolveAllCollisions();
      this.runUpdateScripts(dt);
      this.tickCamera(dt);
      this.tickTriggers(dt);
      this.tickEmitters(dt);
      this.tickParticles(dt);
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
      const frames = Array.isArray(obj.frames) ? obj.frames : [];
      if (frames.length < 2 || !obj.animPlaying) continue;
      if (obj._animFrame === undefined) { obj._animFrame = Math.max(0, Math.round(obj.frameIndex || 0)); obj._animClock = 0; }
      const fps = Math.min(60, Math.max(1, toNumber(obj.frameFps, 8)));
      obj._animClock = (obj._animClock || 0) + dt;
      const advance = Math.floor(obj._animClock * fps);
      if (advance < 1) continue;
      obj._animClock -= advance / fps;
      let next = obj._animFrame + advance;
      if (next >= frames.length) {
        // one-shot animations hold the last frame and stop themselves
        if (obj.frameLoop === false) { next = frames.length - 1; obj.animPlaying = false; }
        else next %= frames.length;
      }
      if (next === obj._animFrame) continue;
      obj._animFrame = next;
      obj.frameIndex = next;
      this.syncFrame(obj);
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
    const bodies = this.project.objects.filter(o =>
      o.visible !== false && (o.collides === true || o.solid === true));
    if (bodies.length < 2) return 0;
    const boxes = new Map();
    for (const o of bodies) boxes.set(o.id, hitboxOf(o).aabb);
    const limit = 600; // a frame budget, not a physics goal — huge scenes stay responsive
    let checked = 0, resolved = 0;
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        if (++checked > limit) break;
        const a = bodies[i], b = bodies[j];
        const A = boxes.get(a.id), B = boxes.get(b.id);
        if (A.x2 <= B.x1 || B.x2 <= A.x1 || A.y2 <= B.y1 || B.y2 <= A.y1) continue;
        if (this.pushPairApart(a, b)) {
          resolved++;
          // the boxes moved — refresh them so later pairs see the new positions
          boxes.set(a.id, hitboxOf(a).aabb);
          boxes.set(b.id, hitboxOf(b).aabb);
        }
      }
    }
    if (resolved) { this.dirty = true; this._renderOrderStale = this._renderOrderStale || false; }
    return resolved;
  }

  /** One pair, shape-exact: returns true when something moved. */
  pushPairApart(oa, ob) {
    if (oa === ob) return false;
    if (!this.overlap(oa, ob, 'shapes')) return false;
    const ha = hitboxOf(oa), hb = hitboxOf(ob);
    const ox = (ha.aabb.x2 - ha.aabb.x1) / 2 + (hb.aabb.x2 - hb.aabb.x1) / 2 - Math.abs(ha.cx - hb.cx);
    const oy = (ha.aabb.y2 - ha.aabb.y1) / 2 + (hb.aabb.y2 - hb.aabb.y1) / 2 - Math.abs(ha.cy - hb.cy);
    if (ox <= 0 || oy <= 0) return false;
    const solidA = oa.solid === true, solidB = ob.solid === true;
    if (solidA && solidB) return false; // two walls: nothing to give
    const shareA = solidA ? 0 : (solidB ? 1 : 0.5);
    const shareB = solidB ? 0 : (solidA ? 1 : 0.5);
    // dir points from b to a, so `a` moves along it and `b` against it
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

  tickTimers(dt) {
    for (const obj of this.project.objects) {
      if (obj.type !== 'timer' || obj.running === false) continue;
      let s = toNumber(obj.seconds, 0);
      if (obj.mode === 'stopwatch') s += dt;
      else {
        s = Math.max(0, s - dt);
      }
      obj.seconds = s;
      if (obj.mode !== 'stopwatch' && s === 0) {
        obj.running = false;
        this.runHookScripts(obj, 'timer');
        this.fireEvents('timer', obj.id);
      }
      // Update display text in place (cheap, no rebuild, no transition loss).
      const node = this.nodes.get(obj.id)?._timerText;
      if (node) {
        const t = Math.max(0, Math.ceil(toNumber(obj.seconds, 0)));
        node.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      }
    }
  }

  /**
   * B4 fix (2026-12): effective world size. Settings use 0 to mean
   * "same as view" (see editor world field); toNumber(0, fallback) kept the 0,
   * so bouncing bodies got floor = 0 - h and stuck at the top of the canvas.
   */
  worldDims() {
    const d = this.dims();
    const s = this.project.settings || {};
    return {
      width: Math.max(d.width, toNumber(s.worldWidth, 0) || 0),
      height: Math.max(d.height, toNumber(s.worldHeight, 0) || 0),
    };
  }

  tickPhysics(dt) {
    const worldW = this.worldDims().width;
    const worldH = this.worldDims().height;
    for (const obj of this.project.objects) {
      const g = toNumber(obj.gravity, 0) * toNumber(this.project.settings.gravityScale, 1);
      const vx = toNumber(obj.vx, 0);
      const vy = toNumber(obj.vy, 0);
      if (!g && !vx && !vy) continue;
      obj.vy = vy + g * dt;
      obj.x = toNumber(obj.x, 0) + obj.vx * dt;
      obj.y = toNumber(obj.y, 0) + obj.vy * dt;
      if (obj.bounce) {
        const floor = worldH - obj.h, right = worldW - obj.w;
        if (obj.y >= floor) { obj.y = floor; if (obj.vy > 0) obj.vy = -obj.vy * 0.62; if (Math.abs(obj.vy) < 25) obj.vy = 0; }
        if (obj.y <= 0 && obj.vy < 0) { obj.y = 0; obj.vy = -obj.vy * 0.62; }
        if (obj.x >= right) { obj.x = right; obj.vx = -obj.vx * 0.8; }
        if (obj.x <= 0 && obj.vx < 0) { obj.x = 0; obj.vx = -obj.vx * 0.8; }
      }
      this.dirty = true;
    }
  }

  /* ================= camera ================= */
  // The camera is a viewport into a larger world. All objects live in world
  // space; the world layer is translated by (-x, -y). Generic: no game logic.
  tickCamera(dt) {
    const cam = this.camera;
    if (!cam) return;
    if (cam._target) {
      const t = typeof cam._target === 'object' ? cam._target : this.objIndex().get(cam._target);
      // A destroyed object is gone from project.objects but the camera used to
      // keep following the detached copy forever (the `__gone` flag was read
      // here but never set). Release it instead of staring at a ghost.
      if (!t || t.__gone || !this.objIndex().has(t.id)) {
        cam._target = null;
      } else {
        const dv = this.dims();
        const vw = dv.width, vh = dv.height;
        const tx = t.x + t.w / 2 - vw / 2, ty = t.y + t.h / 2 - vh / 2;
        const k = Math.min(1, (cam._smooth || 5) * dt);
        cam.x += (tx - cam.x) * k;
        cam.y += (ty - cam.y) * k;
      }
    }
    // clamp to world bounds (when world is bigger than the view)
    const d = this.dims();
    const world = this.worldDims();
    const ww = world.width;
    const wh = world.height;
    cam.x = Math.max(0, Math.min(cam.x, Math.max(0, ww - d.width)));
    cam.y = Math.max(0, Math.min(cam.y, Math.max(0, wh - d.height)));
    // shake: decaying random offset, purely visual (doesn't move game state)
    cam.shake = Math.max(0, cam.shake - dt * 30);
    const sx = cam.shake ? (Math.random() * 2 - 1) * cam.shake : 0;
    const sy = cam.shake ? (Math.random() * 2 - 1) * cam.shake : 0;
    if (this.world) this.world.style.transform = `translate3d(${Math.round(-cam.x + sx)}px, ${Math.round(-cam.y + sy)}px, 0)`;
    this._camVisual = { x: cam.x - sx, y: cam.y - sy };
    // viewport culling: hide nodes fully outside the camera view (skip layout/paint).
    if (cam._cull !== false) {
      const { width: vw, height: vh } = this.dims();
      const vx = cam.x - sx, vy = cam.y - sy;
      for (const o of this.project.objects) {
        if (o.type === 'trigger') continue;
        const node = this.nodes.get(o.id);
        if (!node) continue;
        if (o.visible === false) continue; // script-hidden stays hidden
        const off = o.x + o.w < vx - 60 || o.x > vx + vw + 60 || o.y + o.h < vy - 60 || o.y > vy + vh + 60;
        const v = off ? 'hidden' : '';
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
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const sp = opts.speed ?? 120;
      this.spawnParticle(x, y, {
        ...opts,
        vx: Math.cos(a) * sp * (0.5 + Math.random()),
        vy: Math.sin(a) * sp * (0.5 + Math.random()),
      });
    }
  }

  tickEmitters(dt) {
    for (const e of this.project.objects) {
      if (e.type !== 'emitter' || e.running === false || e.visible === false) continue;
      e._acc = (e._acc || 0) + dt * toNumber(e.rate, 20);
      while (e._acc >= 1) {
        e._acc -= 1;
        const ang = (toNumber(e.angle, -90) * Math.PI) / 180;
        const spread = (toNumber(e.spread, 40) * Math.PI) / 180;
        const a = ang + (Math.random() * 2 - 1) * spread / 2;
        const sp = toNumber(e.speed, 90) * (0.6 + Math.random() * 0.8);
        const colors = String(e.colors || '#ffd76e,#ff9e6b').split(',');
        this.spawnParticle(e.x + e.w / 2, e.y + e.h / 2, {
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: toNumber(e.life, 0.8), size: toNumber(e.size, 6),
          gravity: toNumber(e.gravity, 200),
          color: colors[Math.floor(Math.random() * colors.length)].trim(),
        });
      }
    }
  }

  tickParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.max) {
        p.node.remove();
        (this._freeParticles = this._freeParticles || []).push(p.node);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.node.style.transform = `translate3d(${p.x | 0}px, ${p.y | 0}px, 0)`;
      p.node.style.opacity = (1 - p.life / p.max).toFixed(2);
    }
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
        this._gameUpdateErrors = failed ? this._gameUpdateErrors + 1 : 0;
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

  beep(freq = 440, ms = 80) {
    // S4 fix (2026-12): master volume 0 used to still pop (absolute ramp
    // target); silence is now explicit, and the ramp floor scales with volume.
    const master = Math.min(1, Math.max(0, this.project.settings.volume ?? 1));
    if (master <= 0) return;
    try {
      if (!this._audio) this._audio = new (window.AudioContext || window.webkitAudioContext)();
      const ac = this._audio;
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
    const asset = (this.project.assets || []).find(a => a.name === name || a.id === name);
    if (!asset || !asset.dataUrl) throw new Error(`Unknown sound asset: ${name}`);
    try {
      const a = new Audio(asset.dataUrl);
      a.volume = Math.min(1, Math.max(0, vol)) * (this.project.settings.volume ?? 1);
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
  on, off, fire, pushApart, resolveCollisions, setSolid, spawnPrefab, setTile, tileAt,
  pauseGame, resumeGame, isPaused, dragging, pointerCount, pointer, objectAt,
  gotoScene, currentScene, nextScene, previousScene, restart, save, load, hasSave, clearSave, play, mouse, log, warn, error, pcall, len,
  self, other, dt, time, cancel, cam, emit, view } = api;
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
    const project = this.project;
    const runtime = this;
    const findVar = key => {
      const v = project.variables.find(x => x.id === key || x.name === key);
      if (!v) throw new Error(`Unknown variable: ${key}`);
      return v;
    };
    const markDirty = () => { runtime.dirty = true; };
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
      objIndex: () => this.objIndex(),
      obj: sel => {
        const key = sel && typeof sel === 'object' ? sel.id : sel;
        const o = this.objIndex().get(key);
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
      beep: (freq = 440, ms = 80) => runtime.beep(freq, ms),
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
        const solidA = opts.solidA === true || oa.solid === true;
        const solidB = opts.solidB === true || ob.solid === true;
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
      setSolid: (sel, isSolid = true) => {
        const o = api.obj(sel);
        if (!o) return false;
        o.solid = isSolid === true;
        if (o.solid) o.collides = true;
        markDirty();
        return o.solid;
      },
      /* --- event bus (v3.5) --- */
      /** Listen for fire(name, value): returns an unsubscribe function. */
      on: (name, fn) => {
        const key = String(name ?? '');
        if (typeof fn !== 'function') return () => {};
        if (!runtime._listeners.has(key)) runtime._listeners.set(key, new Set());
        runtime._listeners.get(key).add(fn);
        return () => { const set = runtime._listeners.get(key); if (set) set.delete(fn); };
      },
      off: (name, fn) => {
        const set = runtime._listeners.get(String(name ?? ''));
        if (set) set.delete(fn);
      },
      /** Broadcast to every listener; a throwing listener is reported, not fatal. */
      fire: (name, ...args) => {
        const set = runtime._listeners.get(String(name ?? ''));
        if (!set || !set.size) return 0;
        let called = 0;
        for (const fn of [...set]) {
          called++;
          try { fn(...args); }
          catch (err) { runtime.onError(`event "${name}": ${err && err.message ? err.message : err}`); }
        }
        return called;
      },
      /* --- drag & multitouch (v3.5) --- */
      /** True while a finger/mouse holds this object (the press must start on its hitbox). */
      dragging: sel => runtime.isDragging(api.obj(sel)),
      pointerCount: () => runtime.pointerCount(),
      /** Position of finger `index` (0-based, in press order) — { x, y, down }. */
      pointer: (index = 0) => {
        const list = [...runtime._pointers.values()].filter(p => p.down);
        const p = list[Math.max(0, Math.min(list.length - 1, Math.round(index)))];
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
      play: (name, vol = 1) => runtime.playAsset(name, vol),
      log: (...args) => console.log('[game]', ...args),
      warn: (...args) => console.warn('[game]', ...args),
      error: msg => { throw new Error(String(msg)); },
      pcall: fn => { try { return [true, fn()]; } catch (err) { return [false, err]; } },
      len: x => (x && x.length) || 0,
      self: selfObj ? live(selfObj) : null,
      other: extra.other, // set in On enter / On exit hooks: the object that crossed the trigger
      cancel: extra.cancel || (() => {}),
      dt: extra.dt ?? 0,
      time: extra.time ?? this.time,
    };
    return api;
  }
}

/** updateText may contain {{vars}}; resolve them against live values now. */
function resolveText(raw, ctx) {
  return interpolate(String(raw ?? ''), ctx.getVarByName);
}
