import { uid, deepClone, toNumber } from './util.js';
import { HIT_SHAPE_MODES } from './hitboxes.js';
import { OBJECT_KINDS, parseOptions } from './object-kinds.js';

export const VARIABLE_TYPES = ['number', 'text', 'boolean'];
const EVENT_TRIGGERS = ['click', 'purchase', 'broke', 'start', 'key', 'scene', 'enter', 'exit', 'timer'];

export const TYPE_DEFS = {
  button: {
    label: 'Button', icon: 'button',
    defaults: {
      w: 180, h: 56, bg: '#2b3b5e', borderColor: '#40598c', borderWidth: 1, radius: 8,
      text: 'Click Me', fontSize: 18, color: '#e6ecf7', align: 'center',
      costVariableId: null, costAmount: 0, assetId: null, fit: 'cover',
    },
  },
  text: {
    label: 'Text', icon: 'text',
    defaults: {
      w: 220, h: 32, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      text: 'Text', fontSize: 18, color: '#e6ecf7', align: 'left',
    },
  },
  image: {
    label: 'Image', icon: 'image',
    defaults: { w: 128, h: 128, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0, assetId: null, fit: 'contain' },
  },
  panel: {
    label: 'Panel', icon: 'panel',
    defaults: { w: 320, h: 200, bg: '#171c27', borderColor: '#2a3243', borderWidth: 1, radius: 10 },
  },
  progressbar: {
    label: 'Progress Bar', icon: 'progress',
    defaults: {
      w: 240, h: 20, bg: '#1a2030', borderColor: '#2a3243', borderWidth: 1, radius: 10,
      fillColor: '#4f8cff', valueVarId: null, maxVarId: null, maxValue: 100,
    },
  },
  counter: {
    label: 'Counter', icon: 'counter',
    defaults: {
      w: 200, h: 40, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      text: '', fontSize: 24, color: '#e6ecf7', align: 'left',
      variableId: null, prefix: '', suffix: '',
    },
  },
  shape: {
    label: 'Shape', icon: 'shape',
    defaults: { w: 120, h: 80, bg: '#4f8cff', borderColor: '#000000', borderWidth: 0, radius: 0, kind: 'rect', assetId: null, fit: 'cover' },
  },
  video: {
    label: 'Video', icon: 'image',
    defaults: { w: 320, h: 180, bg: '#000000', borderColor: '#000000', borderWidth: 0, radius: 8, url: '', videoSrc: null, loop: false, autoplay: false, muted: false },
  },
  input: {
    label: 'Input', icon: 'input',
    defaults: {
      w: 200, h: 36, bg: '#1a2030', borderColor: '#2a3243', borderWidth: 1, radius: 6,
      variableId: null, placeholder: 'Type…', fontSize: 14, color: '#e6ecf7',
    },
  },
  slider: {
    label: 'Slider', icon: 'slider',
    defaults: {
      w: 220, h: 32, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      variableId: null, min: 0, max: 100, step: 1, fillColor: '#4f8cff',
    },
  },
  toggle: {
    label: 'Toggle', icon: 'toggle',
    defaults: {
      w: 180, h: 36, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      variableId: null, text: 'Enabled', fontSize: 14, color: '#e6ecf7', fillColor: '#4f8cff',
    },
  },
  timer: {
    label: 'Timer', icon: 'timer',
    defaults: {
      w: 160, h: 44, bg: '#171c27', borderColor: '#2a3243', borderWidth: 1, radius: 8,
      fontSize: 22, color: '#e6ecf7', align: 'center',
      mode: 'countdown', seconds: 30, autoStart: true,
    },
  },
  trigger: {
    label: 'Trigger Zone', icon: 'alert',
    defaults: {
      w: 120, h: 120, bg: 'transparent', borderColor: '#b197fc', borderWidth: 1, radius: 4,
      targetName: '',
    },
  },
  emitter: {
    label: 'Emitter', icon: 'shape',
    defaults: {
      w: 20, h: 20, bg: '#2a3243', borderColor: '#3a465c', borderWidth: 1, radius: 10,
      rate: 20, life: 0.8, speed: 90, spread: 40, angle: -90, size: 6, gravity: 200,
      colors: '#ffd76e,#ff9e6b', running: true,
    },
  },
  tilemap: {
    label: 'Tilemap', icon: 'grid',
    defaults: {
      w: 320, h: 256, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      // v3.6: tiles[i] is the tile index in the sheet, '' = empty.
      // index -> sheet column = i % sheetCols, row = floor(i / sheetCols)
      tileW: 32, tileH: 32, cols: 10, rows: 8, sheetCols: 8, tilesetId: null, tiles: [],
    },
  },
  folder: {
    // Editor-only organizer: never renders, never exports, never runs physics.
    label: 'Folder', icon: 'folder',
    defaults: { w: 1, h: 1, bg: 'transparent', folderId: null },
  },
};

/**
 * v3.14: the 30 types in object-kinds.js join the table here, so `createObject`,
 * `normalizeObject`, the Create panel and the Inspector all see them without a
 * second list to keep in sync.
 */
for (const [type, def] of Object.entries(OBJECT_KINDS)) {
  if (TYPE_DEFS[type]) continue; // never shadow a built-in
  TYPE_DEFS[type] = { label: def.label, icon: def.icon, defaults: deepClone(def.defaults) };
}

/** Numeric properties the new types introduce; normalized like the old ones. */
const KIND_NUMBER_FIELDS = ['thickness', 'speed', 'gap', 'charsPerSecond', 'pause', 'rowHeight',
  'cell', 'lineWidth', 'blur', 'spread', 'intensity', 'strength', 'radius', 'angle',
  'damageAmount', 'cooldown', 'climbSpeed', 'power', 'forceX', 'forceY', 'dragPixels',
  'iconScale', 'maxValue', 'min', 'max', 'step', 'range', 'seconds', 'fontSize',
  'pullRadius', 'iconScale'];

function uniqueName(project, base) {
  const taken = new Set(project.objects.map(o => o.name));
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}

export function createObject(type, project, overrides = {}) {
  const def = TYPE_DEFS[type];
  if (!def) throw new Error(`Unknown object type: ${type}`);
  const maxLayer = project.objects.reduce((m, o) => Math.max(m, o.layer || 0), 0);
  const object = {
    id: uid('obj'),
    type,
    x: 40,
    y: 40,
    layer: maxLayer + 1,
    visible: true,
    opacity: 1,
    ...deepClone(def.defaults),
    scene: 'main', groupId: null, persist: false, gravity: 0, vx: 0, vy: 0, bounce: false, rotation: 0, z: 0, rotX: 0, rotY: 0,
    // Hitbox overrides (see js/hitboxes.js): 0 size = full object, shape 'auto' follows the art.
    hitShape: 'auto', hitW: 0, hitH: 0, hitOffsetX: 0, hitOffsetY: 0, hitboxRotate: false,
    // Sprite animation (v3.5): frames are asset ids played in order. An empty
    // list means "just draw assetId", so every older project behaves as before.
    frames: [], frameIndex: 0, frameFps: 8, frameLoop: true, animPlaying: false,
    // Collision resolution (v3.6): opt-in per object. Solid objects push others
    // and never move themselves.
    collides: false, solid: false,
    locked: false, folderId: null,
    ...overrides,
  };
  object.name = overrides.name || uniqueName(project, def.label);
  if (type === 'tilemap') {
    // a tilemap's size is its grid, not a free-floating w/h
    object.cols = Math.max(1, Math.round(toNumber(object.cols, 10)));
    object.rows = Math.max(1, Math.round(toNumber(object.rows, 8)));
    object.w = object.cols * Math.max(1, Math.round(toNumber(object.tileW, 32)));
    object.h = object.rows * Math.max(1, Math.round(toNumber(object.tileH, 32)));
    object.tiles = new Array(object.cols * object.rows).fill('');
  }
  return object;
}

/** Deep-copy an object (new id/name/scripts) and add it to the project. */
export function cloneObject(obj, project, overrides = {}) {
  const copy = normalizeObject({ ...deepClone(obj), ...overrides,
    id: uid('obj'),
    name: overrides.name || uniqueName(project, obj.name),
    x: (obj.x || 0) + 24, y: (obj.y || 0) + 24,
  });
  copy.codeScripts = (copy.codeScripts || []).map(s => ({ ...s, id: uid('scr'), _broken: undefined }));
  project.objects.push(copy);
  return copy;
}

export function createVariable(project, { name, type = 'number', value = 0 } = {}) {
  const taken = new Set(project.variables.map(v => v.name));
  let finalName = name || 'Variable';
  let i = 2;
  while (taken.has(finalName)) finalName = `${name || 'Variable'}${i++}`;
  return { id: uid('var'), name: finalName, type, value: coerceVarValue(value, type) };
}

export function coerceVarValue(value, type) {
  if (type === 'number') return toNumber(value, 0);
  if (type === 'boolean') return value === true || value === 'true';
  return value === null || value === undefined ? '' : String(value);
}

export function createEvent(project, overrides = {}) {
  const firstButton = project.objects.find(o => o.type === 'button');
  return {
    id: uid('evt'),
    name: 'New Event',
    trigger: 'click',
    targetId: firstButton ? firstButton.id : (project.objects[0]?.id ?? null),
    conditions: [],
    actions: [],
    ...overrides,
  };
}

export function createCondition(project) {
  return {
    id: uid('cond'),
    variableId: project.variables[0]?.id ?? null,
    operator: '>=',
    value: '0',
  };
}

export function createAction(project, type = 'add') {
  const base = { id: uid('act'), type };
  switch (type) {
    case 'add': case 'subtract': case 'set': case 'multiply':
      return { ...base, variableId: project.variables[0]?.id ?? null, value: '1' };
    case 'updateText':
      return { ...base, objectId: project.objects.find(o => o.type === 'text' || o.type === 'counter')?.id ?? null, text: '' };
    case 'show': case 'hide':
      return { ...base, objectId: project.objects[0]?.id ?? null };
    case 'setProperty':
      return { ...base, objectId: project.objects[0]?.id ?? null, property: 'opacity', value: '1' };
    case 'code':
      return { ...base, code: '' };
    default:
      return base;
  }
}

export function createProject(name = 'Untitled Game') {
  const now = Date.now();
  return {
    id: uid('proj'),
    name,
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    settings: { width: 960, height: 600, background: '#12161f', showGrid: true, gridSize: 10, snap: true, volume: 1, gravityScale: 1, startScene: '', worldWidth: 0, worldHeight: 0, showFps: false, frameCap: 0, timeScale: 1, maxDt: 0.1, physicsEnabled: true, autoPauseOnBlur: true },
    scripts: { onStart: '', onUpdate: '', onClick: '', onKey: '', onScene: '' },
    modules: [],
    scenes: [{ id: 'main', name: 'main', width: 960, height: 600, background: '#12161f' }],
    groups: [],
    variables: [],
    objects: [],
    events: [],
    assets: [],
    prefabs: [],
  };
}

const OBJECT_NUMBER_FIELDS = ['x', 'y', 'w', 'h', 'layer', 'opacity', 'borderWidth', 'radius', 'fontSize', 'maxValue', 'costAmount', 'min', 'max', 'step', 'seconds', 'rotation', 'gravity', 'vx', 'vy', 'letterSpacing', 'lineSpacing', 'strokeWidth', 'z', 'rotX', 'rotY', 'rate', 'life', 'speed', 'spread', 'angle', 'size',
  'hitW', 'hitH', 'hitOffsetX', 'hitOffsetY', 'tileW', 'tileH', 'cols', 'rows', 'sheetCols'];

/** Block trees (Scratch-style): light validation, unknown fields pass through untouched. */
function normalizeBlocks(raw) {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter(b => b && typeof b === 'object' && typeof b.type === 'string' && b.type)
    .map(b => {
      const block = { ...b, id: typeof b.id === 'string' && b.id ? b.id : uid('blk') };
      block.fields = b.fields && typeof b.fields === 'object' && !Array.isArray(b.fields) ? { ...b.fields } : {};
      if (b.children !== undefined) block.children = normalizeBlocks(b.children) || [];
      if (b.elseChildren !== undefined) block.elseChildren = normalizeBlocks(b.elseChildren) || [];
      return block;
    });
}

function normalizeObject(raw) {
  let type = raw.type === 'upgrade' ? 'button' : raw.type; // legacy: upgrade merged into button
  if (!TYPE_DEFS[type]) type = 'panel';
  const def = TYPE_DEFS[type].defaults;
  const object = { ...deepClone(def), ...raw };
  object.id = raw.id || uid('obj');
  object.type = type;
  // S7 fix (2026-12): only the LEGACY upgrade→button migration renames the
  // default "Upgrade Button"; a user-chosen name must survive normalization.
  const legacyUpgrade = raw.type === 'upgrade';
  let nm = typeof object.name === 'string' && object.name ? object.name : '';
  if (legacyUpgrade && nm === 'Upgrade Button') nm = '';
  object.name = nm || TYPE_DEFS[type].label;
  for (const field of OBJECT_NUMBER_FIELDS) {
    if (object[field] !== undefined) object[field] = toNumber(object[field], def[field] ?? 0);
  }
  object.w = Math.max(1, object.w);
  object.h = Math.max(1, object.h);
  // Hitbox fields are additive: projects saved before them keep full-size boxes.
  object.hitShape = HIT_SHAPE_MODES.includes(object.hitShape) ? object.hitShape : 'auto';
  object.hitW = Math.max(0, toNumber(object.hitW, 0));
  object.hitH = Math.max(0, toNumber(object.hitH, 0));
  object.hitOffsetX = toNumber(object.hitOffsetX, 0);
  object.hitOffsetY = toNumber(object.hitOffsetY, 0);
  object.hitboxRotate = object.hitboxRotate === true;
  // Sprite animation fields are additive too: no frames = the plain image.
  object.frames = Array.isArray(object.frames) ? object.frames.filter(f => typeof f === 'string' && f) : [];
  object.frameIndex = Math.max(0, Math.round(toNumber(object.frameIndex, 0)));
  if (type === 'tilemap') {
    object.tileW = Math.min(256, Math.max(4, Math.round(toNumber(object.tileW, 32))));
    object.tileH = Math.min(256, Math.max(4, Math.round(toNumber(object.tileH, 32))));
    object.cols = Math.min(128, Math.max(1, Math.round(toNumber(object.cols, 10))));
    object.rows = Math.min(128, Math.max(1, Math.round(toNumber(object.rows, 8))));
    object.sheetCols = Math.min(128, Math.max(1, Math.round(toNumber(object.sheetCols, 8))));
    const size = object.cols * object.rows;
    const raw = Array.isArray(object.tiles) ? object.tiles : [];
    // keep exactly cols*rows entries so a resized map never shifts its art
    object.tiles = Array.from({ length: size }, (_, i) =>
      raw[i] === undefined || raw[i] === null ? '' : String(raw[i]));
    object.w = object.cols * object.tileW;
    object.h = object.rows * object.tileH;
  }
  // v3.14 object types: numbers stay numbers, option lists stay short, and a
  // variable binding either points at a real variable or points at nothing.
  if (OBJECT_KINDS[type]) {
    for (const field of KIND_NUMBER_FIELDS) {
      if (object[field] !== undefined) object[field] = toNumber(object[field], def[field] ?? 0);
    }
    if (object.options !== undefined) {
      object.options = parseOptions(object.options).join(',');
    }
    for (const key of ['variableId', 'varXId', 'varYId', 'damageVariableId']) {
      if (object[key] !== null && object[key] !== undefined && typeof object[key] !== 'string') object[key] = null;
    }
    if (object.iconName !== undefined) object.iconName = String(object.iconName || 'play').slice(0, 30);
  }
  object.frameFps = Math.min(60, Math.max(1, toNumber(object.frameFps, 8)));
  object.frameLoop = object.frameLoop !== false;
  object.animPlaying = object.animPlaying === true;
  object.collides = object.collides === true || object.solid === true;
  object.solid = object.solid === true;
  object.visible = object.visible !== false;
  object.rotation = ((object.rotation % 360) + 360) % 360;
  object.opacity = Math.min(1, Math.max(0, object.opacity ?? 1));
  object.layer = Math.round(object.layer ?? 1);
  const sc = raw.scripts && typeof raw.scripts === 'object' ? raw.scripts : {};
  // Script children (Roblox-style). Legacy per-object hook strings migrate in.
  const HOOKS = ['init', 'click', 'update', 'hover', 'unhover', 'enter', 'exit', 'purchase', 'broke', 'timer'];
  const kids = Array.isArray(raw.codeScripts)
    ? raw.codeScripts.filter(s => s && typeof s === 'object').map(s => {
        const rec = {
          id: s.id || uid('scr'),
          name: typeof s.name === 'string' && s.name ? s.name : 'Script',
          hook: HOOKS.includes(s.hook) ? s.hook : 'update',
          code: String(s.code ?? ''),
          lang: s.lang === 'lua' ? 'lua' : 'js',
        };
        const blocks = normalizeBlocks(s.blocks);
        if (blocks) rec.blocks = blocks;
        return rec;
      })
    : [];
  for (const hook of HOOKS) {
    // S1 fix (2026-12): migrate a legacy hook string only when no codeScripts
    // entry already covers this hook — previously both existed and click hooks
    // fired twice on migrated projects.
    if (!String(sc[hook] ?? '').trim()) continue;
    if (kids.some(s => s.hook === hook)) continue;
    kids.push({
      id: uid('scr'),
      name: HOOK_LABEL[hook] || 'Script',
      hook, code: String(sc[hook]),
    });
  }
  object.codeScripts = kids;
  object.scene = typeof raw.scene === 'string' && raw.scene ? raw.scene : 'main';
  object.groupId = typeof raw.groupId === 'string' ? raw.groupId : null;
  object.persist = raw.persist === true;
  object.tags = Array.isArray(raw.tags) ? raw.tags.map(String) : [];
  object.blend = typeof raw.blend === 'string' ? raw.blend : '';
  object.shadow = typeof raw.shadow === 'string' ? raw.shadow : '';
  object.cursor = typeof raw.cursor === 'string' ? raw.cursor : '';
  object.bounce = !!raw.bounce;
  return object;
}

export const HOOK_LABEL = {
  init: 'On create', click: 'On click', update: 'Every frame',
  hover: 'On hover', unhover: 'On unhover', enter: 'On enter', exit: 'On exit',
  purchase: 'On purchase', broke: 'When unaffordable', timer: 'When timer ends',
};

/** Fills gaps / repairs malformed data so a broken file never crashes the editor. */
export function normalizeProject(raw) {
  const project = deepClone(raw || {});
  if (!project.id) project.id = uid('proj');
  project.name = typeof project.name === 'string' && project.name.trim() ? project.name : 'Untitled Game';
  project.createdAt = project.createdAt || Date.now();
  project.updatedAt = project.updatedAt || project.createdAt;
  project.settings = Object.assign(
    { width: 960, height: 600, background: '#12161f', showGrid: true, gridSize: 10, snap: true, volume: 1, gravityScale: 1, startScene: '', worldWidth: 0, worldHeight: 0, showFps: false, frameCap: 0, timeScale: 1, maxDt: 0.1, physicsEnabled: true, autoPauseOnBlur: true },
    project.settings || {}
  );
  project.settings.width = Math.max(160, toNumber(project.settings.width, 960));
  project.settings.height = Math.max(120, toNumber(project.settings.height, 600));
  project.settings.gridSize = Math.max(2, toNumber(project.settings.gridSize, 10));
  project.settings.snap = project.settings.snap !== false;
  project.settings.volume = Math.min(1, Math.max(0, toNumber(project.settings.volume, 1)));
  project.settings.gravityScale = Math.min(3, Math.max(0, toNumber(project.settings.gravityScale, 1)));
  project.settings.startScene = String(project.settings.startScene ?? '');
  // v3.12 runtime settings: every one of these is read by the game loop
  const st = project.settings;
  st.showFps = st.showFps === true;
  st.physicsEnabled = st.physicsEnabled !== false;
  st.autoPauseOnBlur = st.autoPauseOnBlur !== false;
  st.frameCap = Math.min(240, Math.max(0, toNumber(st.frameCap, 0)));
  st.timeScale = Math.min(4, Math.max(0.05, toNumber(st.timeScale, 1)));
  st.maxDt = Math.min(0.5, Math.max(1 / 240, toNumber(st.maxDt, 0.1)));

  // dashboard organization metadata (v2.7)
  project.favorite = project.favorite === true;
  project.folder = typeof project.folder === 'string' ? project.folder.slice(0, 40) : '';
  project.color = /^#[0-9a-f]{6}$/i.test(project.color || '') ? project.color : '';

  // custom modules (v3.13): named pieces of code that scripts pull in with
  // require("name"). Synchronous on purpose — require() returns a value.
  project.modules = Array.isArray(project.modules)
    ? project.modules
        .filter(m => m && typeof m === 'object')
        .slice(0, 40)
        .map(m => ({
          id: m.id || uid('mod'),
          name: String(m.name || 'module').slice(0, 40),
          code: String(m.code ?? '').slice(0, 200000),
          lang: m.lang === 'lua' ? 'lua' : 'js',
        }))
    : [];

  // prefabs (v3.6): named object templates that instances can be re-synced from
  project.prefabs = Array.isArray(project.prefabs)
    ? project.prefabs.filter(pf => pf && typeof pf === 'object' && pf.template && typeof pf.template === 'object')
        .map(pf => ({
          id: pf.id || uid('pref'),
          name: String(pf.name || 'Prefab'),
          template: deepClone(pf.template),
        }))
    : [];

  // groups (editor folders)
  project.groups = Array.isArray(project.groups)
    ? project.groups.filter(g => g && typeof g === 'object')
        .map(g => ({ id: g.id || uid('grp'), name: String(g.name || 'Group'), scene: String(g.scene || 'main') }))
    : [];

  // scenes: objects carry a scene NAME; each named scene has its own size + background
  if (!Array.isArray(project.scenes) || !project.scenes.length) project.scenes = [];
  const sceneNames = [...new Set((project.objects || []).map(o => (typeof o.scene === 'string' && o.scene) || 'main'))];
  if (!sceneNames.length) sceneNames.push('main');
  for (const sc of project.scenes) {
    sc.id = sc.id || uid('scn');
    sc.name = String(sc.name || 'Scene');
    sc.width = Math.min(8192, Math.max(160, toNumber(sc.width, project.settings.width)));
    sc.height = Math.min(8192, Math.max(120, toNumber(sc.height, project.settings.height)));
    sc.background = typeof sc.background === 'string' ? sc.background : project.settings.background;
  }
  for (const n of sceneNames) {
    if (!project.scenes.some(sc => sc.name.toLowerCase() === n.toLowerCase()))
      project.scenes.push({ id: n === 'main' ? 'main' : uid('scn'), name: n, width: project.settings.width, height: project.settings.height, background: project.settings.background });
  }
  // drop duplicate scene names (keep first)
  project.scenes = project.scenes.filter((sc, i) => project.scenes.findIndex(x => x.name.toLowerCase() === sc.name.toLowerCase()) === i);

  const sc = project.scripts && typeof project.scripts === 'object' ? project.scripts : {};
  project.scripts = {
    onStart: String(sc.onStart ?? sc.init ?? ''),
    onUpdate: String(sc.onUpdate ?? sc.update ?? ''),
    onClick: String(sc.onClick ?? ''),
    onKey: String(sc.onKey ?? ''),
    onScene: String(sc.onScene ?? ''),
    lang: sc.lang === 'lua' ? 'lua' : 'js',
  };
  for (const key of ['onStart', 'onUpdate', 'onClick', 'onKey', 'onScene']) {
    const blocks = normalizeBlocks(sc[key + 'Blocks']);
    if (blocks) project.scripts[key + 'Blocks'] = blocks;
  }

  const seenVarIds = new Set();
  project.variables = Array.isArray(project.variables)
    ? project.variables
        .filter(v => v && typeof v === 'object')
        .map(v => ({
          id: v.id && !seenVarIds.has(v.id) ? (seenVarIds.add(v.id), v.id) : (() => { const id = uid('var'); seenVarIds.add(id); return id; })(),
          name: typeof v.name === 'string' && v.name ? v.name : 'Variable',
          type: VARIABLE_TYPES.includes(v.type) ? v.type : 'number',
          value: coerceVarValue(v.value, VARIABLE_TYPES.includes(v.type) ? v.type : 'number'),
        }))
    : [];

  const seenObjIds = new Set();
  project.objects = Array.isArray(project.objects)
    ? project.objects
        .filter(o => o && typeof o === 'object' && o.type)
        .map(o => {
          const obj = normalizeObject(o);
          if (seenObjIds.has(obj.id)) obj.id = uid('obj');
          seenObjIds.add(obj.id);
          return obj;
        })
    : [];

  project.events = Array.isArray(project.events)
    ? project.events.filter(e => e && typeof e === 'object').map(e => ({
        id: e.id || uid('evt'),
        name: typeof e.name === 'string' && e.name ? e.name : 'Event',
        trigger: EVENT_TRIGGERS.includes(e.trigger) ? e.trigger : 'click',
        targetId: e.targetId ?? null,
        keyName: typeof e.keyName === 'string' ? e.keyName.trim().toLowerCase() : '',
        conditions: Array.isArray(e.conditions) ? e.conditions.map(c => ({
          id: c.id || uid('cond'),
          variableId: c.variableId ?? null,
          operator: ['>', '<', '==', '>=', '<=', '!='].includes(c.operator) ? c.operator : '>=',
          value: c.value ?? '0',
        })) : [],
        actions: Array.isArray(e.actions) ? e.actions.filter(a => a && a.type).map(a => ({ ...a, id: a.id || uid('act') })) : [],
      }))
    : [];

  project.assets = Array.isArray(project.assets)
    ? project.assets.filter(a => a && a.id && typeof a.dataUrl === 'string' && a.dataUrl).map(a => {
        const kind = ['image', 'audio', 'video'].includes(a.kind) ? a.kind
          : /^data:audio\//i.test(a.dataUrl) ? 'audio'
          : /^data:video\//i.test(a.dataUrl) ? 'video'
          : 'image';
        return {
          id: a.id, name: a.name || 'Asset', kind, dataUrl: a.dataUrl,
          width: a.width || 0, height: a.height || 0,
        };
      })
    : [];

  return project;
}

export const getObjectById = (project, id) => project.objects.find(o => o.id === id) || null;
export const getVariableById = (project, id) => project.variables.find(v => v.id === id) || null;
export const getVariableByName = (project, name) => project.variables.find(v => v.name === name) || null;
