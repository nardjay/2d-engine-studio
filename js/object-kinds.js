/**
 * object-kinds.js — the 30 object types added in v3.14, defined once.
 *
 * Before this file every object type meant edits in five places that could drift
 * apart: `model.js` (defaults), `render.js` (drawing), `inspector.js` (fields),
 * the runtime (behaviour) and the docs. Here a type is one record:
 *
 *   { label, icon, kind, defaults, fields, runtime }
 *
 * - `defaults` seeds the object (model.js merges it into TYPE_DEFS)
 * - `fields`   is the Inspector, declaratively: ['key', 'kind', 'Label', options?]
 * - `runtime`  says what the loop has to do with it:
 *                'widget'  → click/toggle interaction (dropdown, listbox, radio, checkbox)
 *                'input'   → its form value writes the bound variable (textarea)
 *                'drag'    → pointer drag writes a value (dial) / two values (joystick)
 *                'tick'    → the loop advances its animation (marquee, typewriter, clock)
 *                'zone'    → the loop applies an area effect (wind, conveyor, ladder,
 *                            spring, teleport, hazard, magnet)
 *                'render'  → decoration only; nothing at runtime
 *
 * Keeping the behaviour in one table is what makes "30 new objects" reviewable:
 * you can read this file and know exactly what each one does.
 */

/** Inspector field kinds: text | area | num | color | bool | select | var | list | icon */
const f = (key, kind, label, extra = {}) => ({ key, kind, label, ...extra });

export const OBJECT_KINDS = {
  /* ---------------- form widgets (click / input) ---------------- */
  dropdown: {
    label: 'Dropdown', icon: 'chevronDown', kind: 'widget',
    defaults: {
      w: 220, h: 40, bg: '#1a2030', borderColor: '#2a3243', borderWidth: 1, radius: 6,
      text: 'Choose…', fontSize: 14, color: '#e6ecf7', variableId: null,
      options: 'One,Two,Three', loop: true,
    },
    fields: [
      f('text', 'text', 'Placeholder'), f('options', 'list', 'Options (comma separated)'),
      f('variableId', 'var', 'Binds variable'), f('fontSize', 'num', 'Font size', { min: 6 }),
      f('color', 'color', 'Text color'), f('loop', 'bool', 'Wrap around when cycling'),
    ],
    hint: 'Click cycles through its options and writes the bound variable',
  },
  listbox: {
    label: 'List Box', icon: 'list', kind: 'widget',
    defaults: {
      w: 200, h: 132, bg: '#141a26', borderColor: '#2a3243', borderWidth: 1, radius: 6,
      options: 'Alpha,Beta,Gamma', rowHeight: 32, fontSize: 13, color: '#cfd8e8',
      fillColor: '#4f8cff', variableId: null,
    },
    fields: [
      f('options', 'list', 'Options (comma separated)'), f('variableId', 'var', 'Binds variable'),
      f('rowHeight', 'num', 'Row height', { min: 12 }), f('fontSize', 'num', 'Font size', { min: 6 }),
      f('fillColor', 'color', 'Selection color'), f('color', 'color', 'Text color'),
    ],
    hint: 'Click a row to select it; the row index goes into the bound variable',
  },
  radio: {
    label: 'Radio Group', icon: 'radio', kind: 'widget',
    defaults: {
      w: 200, h: 96, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      options: 'Low,Medium,High', rowHeight: 26, fontSize: 13, color: '#e6ecf7',
      fillColor: '#4f8cff', variableId: null,
    },
    fields: [
      f('options', 'list', 'Options (comma separated)'), f('variableId', 'var', 'Binds variable'),
      f('rowHeight', 'num', 'Row height', { min: 12 }), f('fontSize', 'num', 'Font size', { min: 6 }),
      f('fillColor', 'color', 'Dot color'), f('color', 'color', 'Text color'),
    ],
    hint: 'One of N choices; the selected index goes into the bound variable',
  },
  checkbox: {
    label: 'Checkbox', icon: 'checkbox', kind: 'widget',
    defaults: {
      w: 180, h: 30, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      text: 'Enabled', fontSize: 14, color: '#e6ecf7', fillColor: '#4f8cff', variableId: null,
    },
    fields: [
      f('text', 'text', 'Label'), f('variableId', 'var', 'Binds variable'),
      f('fontSize', 'num', 'Font size', { min: 6 }), f('fillColor', 'color', 'Check color'),
      f('color', 'color', 'Text color'),
    ],
    hint: 'Toggles a boolean (or 0/1) variable',
  },
  textarea: {
    label: 'Text Area', icon: 'textbox', kind: 'input',
    defaults: {
      w: 280, h: 120, bg: '#101622', borderColor: '#2a3243', borderWidth: 1, radius: 6,
      placeholder: 'Type a longer message…', fontSize: 13, color: '#e6ecf7', variableId: null,
    },
    fields: [
      f('placeholder', 'text', 'Placeholder'), f('variableId', 'var', 'Binds variable'),
      f('fontSize', 'num', 'Font size', { min: 6 }), f('color', 'color', 'Text color'),
    ],
    hint: 'Multi-line text form field; typing writes the bound variable',
  },

  /* ---------------- readouts ---------------- */
  progressring: {
    label: 'Progress Ring', icon: 'gauge', kind: 'render',
    defaults: {
      w: 120, h: 120, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      variableId: null, maxValue: 100, thickness: 10, fillColor: '#4f8cff', trackColor: '#1c2433',
      fontSize: 18, color: '#e6ecf7', showText: true,
    },
    fields: [
      f('variableId', 'var', 'Binds variable'), f('maxValue', 'num', 'Maximum', { min: 1 }),
      f('thickness', 'num', 'Ring thickness', { min: 2, max: 40 }),
      f('fillColor', 'color', 'Fill color'), f('trackColor', 'color', 'Track color'),
      f('showText', 'bool', 'Show percentage'), f('fontSize', 'num', 'Text size', { min: 6 }),
    ],
  },
  spinner: {
    label: 'Spinner', icon: 'spinner', kind: 'render',
    defaults: {
      w: 48, h: 48, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      fillColor: '#4f8cff', trackColor: 'rgba(255,255,255,.12)', thickness: 4, speed: 1,
    },
    fields: [
      f('fillColor', 'color', 'Color'), f('trackColor', 'color', 'Track color'),
      f('thickness', 'num', 'Thickness', { min: 1, max: 20 }),
      f('speed', 'num', 'Turns per second', { min: 0.1, max: 10, step: 0.1 }),
    ],
  },
  clock: {
    label: 'Clock Face', icon: 'clock', kind: 'tick',
    defaults: {
      w: 120, h: 120, bg: '#101622', borderColor: '#2a3243', borderWidth: 2, radius: 0,
      faceColor: '#101622', handColor: '#e6ecf7', secondColor: '#ff7a7a',
      showSeconds: true, mode: 'time', seconds: 60,
    },
    fields: [
      f('mode', 'select', 'Shows', { options: [['time', 'Time since Play'], ['countdown', 'Countdown from seconds']] }),
      f('seconds', 'num', 'Countdown seconds', { min: 1 }),
      f('handColor', 'color', 'Hand color'), f('secondColor', 'color', 'Second hand'),
      f('showSeconds', 'bool', 'Show the second hand'), f('faceColor', 'color', 'Face color'),
    ],
    hint: 'Analog clock: hands follow the run clock, or count down from `seconds`',
  },

  /* ---------------- animated text ---------------- */
  marquee: {
    label: 'Marquee', icon: 'marquee', kind: 'tick',
    defaults: {
      w: 260, h: 34, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      text: 'Scrolling text — edit me', fontSize: 18, color: '#e6ecf7', speed: 60, gap: 60, bold: false,
    },
    fields: [
      f('text', 'text', 'Text'), f('fontSize', 'num', 'Font size', { min: 6 }),
      f('color', 'color', 'Color'), f('speed', 'num', 'Speed (px/s)', { min: 0, max: 800 }),
      f('gap', 'num', 'Gap between copies', { min: 0 }),
    ],
    hint: 'Text that scrolls sideways forever',
  },
  typewriter: {
    label: 'Typewriter', icon: 'typewriter', kind: 'tick',
    defaults: {
      w: 280, h: 36, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      text: 'Hello, world.', fontSize: 18, color: '#e6ecf7', charsPerSecond: 20, loop: true, pause: 1.2,
    },
    fields: [
      f('text', 'text', 'Text'), f('fontSize', 'num', 'Font size', { min: 6 }),
      f('color', 'color', 'Color'), f('charsPerSecond', 'num', 'Characters per second', { min: 1, max: 200 }),
      f('loop', 'bool', 'Restart when finished'), f('pause', 'num', 'Pause before restart (s)', { min: 0, max: 10, step: 0.1 }),
    ],
    hint: 'Reveals its text one character at a time',
  },
  badge: {
    label: 'Badge', icon: 'badge', kind: 'render',
    defaults: {
      w: 84, h: 24, bg: '#4f8cff', borderColor: '#000000', borderWidth: 0, radius: 12,
      text: 'NEW', fontSize: 12, color: '#ffffff', align: 'center',
    },
    fields: [f('text', 'text', 'Label'), f('fontSize', 'num', 'Font size', { min: 6 }), f('color', 'color', 'Text color')],
  },
  icon: {
    label: 'Icon', icon: 'star', kind: 'render',
    defaults: {
      w: 40, h: 40, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      iconName: 'play', color: '#e6ecf7', iconScale: 1,
    },
    fields: [
      f('iconName', 'icon', 'Glyph'), f('color', 'color', 'Color'),
      f('iconScale', 'num', 'Scale', { min: 0.25, max: 4, step: 0.05 }),
    ],
  },

  /* ---------------- decoration ---------------- */
  divider: {
    label: 'Divider', icon: 'divider', kind: 'render',
    defaults: { w: 260, h: 2, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0, lineColor: '#2a3243', thickness: 2, style: 'solid' },
    fields: [
      f('lineColor', 'color', 'Line color'), f('thickness', 'num', 'Thickness', { min: 1, max: 24 }),
      f('style', 'select', 'Style', { options: [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']] }),
    ],
  },
  frame: {
    label: 'Frame', icon: 'frame', kind: 'render',
    defaults: {
      w: 320, h: 200, bg: '#171c27', borderColor: '#2a3243', borderWidth: 1, radius: 10,
      title: 'Frame', fontSize: 12, color: '#8fa6c8', showTitle: true,
    },
    fields: [
      f('title', 'text', 'Title'), f('showTitle', 'bool', 'Show the title bar'),
      f('fontSize', 'num', 'Title size', { min: 6 }), f('color', 'color', 'Title color'),
    ],
  },
  gradient: {
    label: 'Gradient', icon: 'gradient', kind: 'render',
    defaults: { w: 320, h: 160, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 8, from: '#4f8cff', to: '#ffd76e', angle: 135 },
    fields: [f('from', 'color', 'From'), f('to', 'color', 'To'), f('angle', 'num', 'Angle (deg)', { min: 0, max: 360 })],
  },
  glow: {
    label: 'Glow Block', icon: 'glow', kind: 'render',
    defaults: { w: 160, h: 160, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0, color: '#7ad0ff', blur: 40, spread: 6, inner: true },
    fields: [
      f('color', 'color', 'Glow color'), f('blur', 'num', 'Blur', { min: 0, max: 200 }),
      f('spread', 'num', 'Spread', { min: 0, max: 100 }), f('inner', 'bool', 'Inner glow'),
    ],
  },
  light: {
    label: 'Light', icon: 'light', kind: 'render',
    defaults: { w: 220, h: 220, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0, color: '#ffd76e', intensity: 0.55, blend: 'screen' },
    fields: [
      f('color', 'color', 'Light color'), f('intensity', 'num', 'Intensity', { min: 0, max: 1, step: 0.05 }),
      f('blend', 'select', 'Blend', { options: [['screen', 'Screen'], ['normal', 'Normal'], ['overlay', 'Overlay'], ['lighten', 'Lighten']] }),
    ],
  },
  vignette: {
    label: 'Vignette', icon: 'vignette', kind: 'render',
    defaults: { w: 960, h: 600, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0, color: '#000000', strength: 0.7 },
    fields: [f('color', 'color', 'Edge color'), f('strength', 'num', 'Strength', { min: 0, max: 1, step: 0.05 })],
  },
  frosted: {
    label: 'Frosted Panel', icon: 'frosted', kind: 'render',
    defaults: {
      w: 320, h: 200, bg: 'rgba(12,16,24,.35)', borderColor: 'rgba(255,255,255,.12)', borderWidth: 1,
      radius: 12, blur: 8, tint: 'rgba(12,16,24,.35)',
    },
    fields: [f('blur', 'num', 'Blur (px)', { min: 0, max: 40 }), f('tint', 'color', 'Tint')],
  },
  gridoverlay: {
    label: 'Grid Overlay', icon: 'grid', kind: 'render',
    defaults: { w: 480, h: 320, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0, cell: 32, lineColor: 'rgba(255,255,255,.10)', lineWidth: 1 },
    fields: [
      f('cell', 'num', 'Cell size', { min: 4, max: 200 }), f('lineColor', 'color', 'Line color'),
      f('lineWidth', 'num', 'Line width', { min: 1, max: 6 }),
    ],
  },
  tooltip: {
    label: 'Tooltip', icon: 'tooltip', kind: 'render',
    defaults: {
      w: 150, h: 34, bg: '#0f1420', borderColor: '#2a3243', borderWidth: 1, radius: 6,
      text: 'Hint text', fontSize: 12, color: '#cfd8e8',
    },
    fields: [f('text', 'text', 'Text'), f('fontSize', 'num', 'Font size', { min: 6 }), f('color', 'color', 'Text color')],
  },

  /* ---------------- input controls ---------------- */
  dial: {
    label: 'Dial', icon: 'dial', kind: 'drag',
    defaults: {
      w: 96, h: 96, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      variableId: null, min: 0, max: 100, step: 1, fillColor: '#4f8cff', ringColor: '#243049',
      fontSize: 15, color: '#e6ecf7', dragPixels: 120,
    },
    fields: [
      f('variableId', 'var', 'Binds variable'), f('min', 'num', 'Minimum'), f('max', 'num', 'Maximum'),
      f('step', 'num', 'Step', { min: 0.01, step: 0.01 }), f('fillColor', 'color', 'Knob color'),
      f('ringColor', 'color', 'Track color'), f('dragPixels', 'num', 'Pixels for full range', { min: 20 }),
    ],
    hint: 'Drag left/right to turn the knob and write the variable',
  },
  joystick: {
    label: 'Joystick', icon: 'joystick', kind: 'drag',
    defaults: {
      w: 120, h: 120, bg: 'transparent', borderColor: '#000000', borderWidth: 0, radius: 0,
      varXId: null, varYId: null, range: 1, fillColor: '#4f8cff', ringColor: '#243049',
    },
    fields: [
      f('varXId', 'var', 'X variable (-1…1)'), f('varYId', 'var', 'Y variable (-1…1)'),
      f('range', 'num', 'Output range', { min: 0.1, max: 100, step: 0.1 }),
      f('fillColor', 'color', 'Stick color'), f('ringColor', 'color', 'Base color'),
    ],
    hint: 'Drag the stick; writes two variables in -range…range',
  },

  /* ---------------- gameplay zones ---------------- */
  windzone: {
    label: 'Wind Zone', icon: 'wind', kind: 'zone',
    defaults: {
      w: 240, h: 160, bg: 'rgba(122,208,255,.06)', borderColor: 'rgba(122,208,255,.5)', borderWidth: 1, radius: 4,
      forceX: 160, forceY: -40, showArrow: true,
    },
    fields: [
      f('forceX', 'num', 'Force X (px/s²)'), f('forceY', 'num', 'Force Y (px/s²)'),
      f('showArrow', 'bool', 'Draw the arrow'),
    ],
    hint: 'Adds acceleration to objects inside it, every frame',
  },
  conveyor: {
    label: 'Conveyor', icon: 'conveyor', kind: 'zone',
    defaults: {
      w: 220, h: 36, bg: '#243049', borderColor: '#33405c', borderWidth: 1, radius: 4,
      speed: 120, direction: 1, showStripes: true,
    },
    fields: [
      f('speed', 'num', 'Speed (px/s)', { min: 0, max: 800 }),
      f('direction', 'select', 'Direction', { options: [['1', 'Right'], ['-1', 'Left']] }),
      f('showStripes', 'bool', 'Show stripes'),
    ],
    hint: 'Objects standing on it are carried along',
  },
  ladder: {
    label: 'Ladder', icon: 'ladder', kind: 'zone',
    defaults: {
      w: 64, h: 180, bg: 'rgba(255,215,110,.06)', borderColor: 'rgba(255,215,110,.45)', borderWidth: 1, radius: 4,
      climbSpeed: 90,
    },
    fields: [f('climbSpeed', 'num', 'Climb speed (px/s)', { min: 10, max: 400 })],
    hint: 'Inside it gravity is off; up/down move the object at climbSpeed',
  },
  spring: {
    label: 'Spring', icon: 'spring', kind: 'zone',
    defaults: {
      w: 80, h: 24, bg: '#7ad0ff', borderColor: '#ffffff', borderWidth: 1, radius: 6,
      power: 620, cooldown: 0.25,
    },
    fields: [f('power', 'num', 'Launch speed (px/s)', { min: 50, max: 3000 }), f('cooldown', 'num', 'Cooldown (s)', { min: 0, max: 3, step: 0.05 })],
    hint: 'Launches anything that lands on it upward',
  },
  teleport: {
    label: 'Teleport', icon: 'portal', kind: 'zone',
    defaults: {
      w: 64, h: 64, bg: 'rgba(177,151,252,.16)', borderColor: '#b197fc', borderWidth: 2, radius: 32,
      targetName: '', cooldown: 0.6,
    },
    fields: [f('targetName', 'object', 'Sends to object'), f('cooldown', 'num', 'Cooldown (s)', { min: 0, max: 5, step: 0.1 })],
    hint: 'Anything that touches it reappears at the target object',
  },
  hazard: {
    label: 'Hazard', icon: 'hazard', kind: 'zone',
    defaults: {
      w: 80, h: 80, bg: 'rgba(255,110,110,.18)', borderColor: 'rgba(255,110,110,.7)', borderWidth: 1, radius: 4,
      damageVariableId: null, damageAmount: 1, cooldown: 0.8, signalName: 'hit',
    },
    fields: [
      f('damageVariableId', 'var', 'Damage variable'), f('damageAmount', 'num', 'Amount'),
      f('cooldown', 'num', 'Cooldown (s)', { min: 0, max: 10, step: 0.1 }),
      f('signalName', 'text', 'Signal to fire'),
    ],
    hint: 'On overlap: subtract from the variable and fire the signal',
  },
  magnet: {
    label: 'Magnet', icon: 'magnet', kind: 'zone',
    defaults: {
      w: 160, h: 160, bg: 'rgba(155,232,155,.08)', borderColor: 'rgba(155,232,155,.5)', borderWidth: 1, radius: 80,
      // `radius` is the box's corner radius (a shared visual property), so the
      // magnet's reach is pullRadius: the two must never fight over one key.
      pullRadius: 180, strength: 260, tagName: '',
    },
    fields: [
      f('pullRadius', 'num', 'Pull radius (px)', { min: 20, max: 1200 }), f('strength', 'num', 'Pull strength (px/s²)', { min: 0, max: 3000 }),
      f('tagName', 'text', 'Only objects tagged'),
    ],
    hint: 'Pulls nearby objects toward its centre',
  },
};

/** Types whose click/toggle behaviour the runtime owns. */
export const WIDGET_KINDS = new Set(Object.entries(OBJECT_KINDS).filter(([, d]) => d.kind === 'widget').map(([k]) => k));
/** Types the loop animates. */
export const TICK_KINDS = new Set(Object.entries(OBJECT_KINDS).filter(([, d]) => d.kind === 'tick').map(([k]) => k));
/** Types that act on objects inside their rectangle. */
export const ZONE_KINDS = new Set(Object.entries(OBJECT_KINDS).filter(([, d]) => d.kind === 'zone').map(([k]) => k));
/** Types whose pointer drag writes values. */
export const DRAG_KINDS = new Set(Object.entries(OBJECT_KINDS).filter(([, d]) => d.kind === 'drag').map(([k]) => k));

export const OBJECT_KIND_COUNT = Object.keys(OBJECT_KINDS).length;

/**
 * "One,Two,Three" → ['One', 'Two', 'Three'] (trimmed, empty entries dropped).
 * Capped at 24 entries × 40 characters: a paste of a whole document would become
 * both the menu and the saved project size.
 */
export const MAX_OPTIONS = 24;
export const MAX_OPTION_LENGTH = 40;
export function parseOptions(raw) {
  return String(raw ?? '')
    .split(',')
    .map(entry => entry.trim().slice(0, MAX_OPTION_LENGTH))
    .filter(Boolean)
    .slice(0, MAX_OPTIONS);
}

/**
 * How the Create panel groups the new types. The six groups match how a game is
 * actually built (a form, a readout, a banner, decoration, a control, a trap), so
 * nobody has to scroll 46 flat entries to find "Conveyor".
 */
export const KIND_CATEGORIES = {
  'Form widgets': ['dropdown', 'listbox', 'radio', 'checkbox', 'textarea'],
  Readouts: ['progressring', 'spinner', 'clock'],
  'Animated text': ['marquee', 'typewriter', 'badge', 'icon'],
  Decoration: ['divider', 'frame', 'gradient', 'glow', 'light', 'vignette', 'frosted', 'gridoverlay', 'tooltip'],
  Controls: ['dial', 'joystick'],
  'Gameplay zones': ['windzone', 'conveyor', 'ladder', 'spring', 'teleport', 'hazard', 'magnet'],
};
