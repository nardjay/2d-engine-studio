/**
 * presets.js — the "Ready-made" half of the Create panel.
 *
 * A preset is not a new engine feature: it is an ordinary object of an existing
 * type with useful defaults and (usually) one small script attached. That is the
 * point — anything you can drop from here, you can also build by hand, open, read
 * and edit. Nothing here is hidden or special-cased by the renderer.
 *
 * Presets that need a variable name one in a binding field (`variable`,
 * `valueVar`, `maxVar`); `createFromPreset` creates the variable if the project
 * does not have it yet and swaps the name for its id, so the binding is real.
 */
import { createObject, createVariable } from '../model.js';
import { uid } from '../util.js';

/** Grouping order for the panel. */
export const PRESET_CATEGORIES = ['Player', 'Enemies', 'World', 'UI', 'Effects', 'Logic'];

/** @type {Array<{id:string,cat:string,label:string,type:string,w:number,h:number,overrides:object,scripts:Array,hint:string}>} */
export const PRESETS = [
  {
    id: "hero-platformer", cat: "Player", label: "Platformer hero", type: "shape",
    w: 34, h: 44, hint: "Gravity, arrow-key running and a space-bar jump",
    overrides: {"bg": "#7ad0ff", "radius": 8},
    scripts: [{ name: "Run & jump", hook: "update", code: "const speed = 330;\nlet dir = 0;\nif (key(\"arrowleft\") || key(\"a\")) dir -= 1;\nif (key(\"arrowright\") || key(\"d\")) dir += 1;\nif (dir) moveBy(self, dir * speed * dt, 0);\nif (pressed(\"space\") || pressed(\"arrowup\")) self.vy = -620;" }],
  },
  {
    id: "hero-topdown", cat: "Player", label: "Top-down hero", type: "shape",
    w: 36, h: 36, hint: "Eight-way movement with no gravity",
    overrides: {"bg": "#9be89b", "radius": 18, "kind": "circle"},
    scripts: [{ name: "8-way move", hook: "update", code: "let dx = 0, dy = 0;\nif (key(\"arrowleft\") || key(\"a\")) dx -= 1;\nif (key(\"arrowright\") || key(\"d\")) dx += 1;\nif (key(\"arrowup\") || key(\"w\")) dy -= 1;\nif (key(\"arrowdown\") || key(\"s\")) dy += 1;\nconst d = Math.hypot(dx, dy) || 1;\nmoveBy(self, (dx / d) * 260 * dt, (dy / d) * 260 * dt);" }],
  },
  {
    id: "hero-mouse", cat: "Player", label: "Mouse follower", type: "shape",
    w: 30, h: 30, hint: "Smoothly chases the cursor",
    overrides: {"bg": "#ffd76e", "radius": 15, "kind": "circle"},
    scripts: [{ name: "Follow the cursor", hook: "update", code: "moveTo(self, self.x + (mouse.x - self.x - self.w / 2) * Math.min(1, 8 * dt), self.y + (mouse.y - self.y - self.h / 2) * Math.min(1, 8 * dt));" }],
  },
  {
    id: "ship-shooter", cat: "Player", label: "Shooter ship", type: "shape",
    w: 40, h: 40, hint: "Moves left/right, fires on space or click",
    overrides: {"bg": "#4f8cff", "radius": 10},
    scripts: [{ name: "Fly & fire", hook: "update", code: "let dx = 0;\nif (key(\"arrowleft\") || key(\"a\")) dx -= 420;\nif (key(\"arrowright\") || key(\"d\")) dx += 420;\nif (dx) moveBy(self, dx * dt, 0);\nself.x = clamp(self.x, 0, view().width - self.w);\nself._cool = Math.max(0, (self._cool || 0) - dt);\nif ((pressed(\"space\") || mouse.down) && !self._cool) {\n  self._cool = 0.16;\n  spawn(\"shape\", { name: \"Shot\", x: self.x + self.w / 2 - 3, y: self.y - 14, w: 6, h: 14, bg: \"#9fe8ff\", borderWidth: 0, radius: 3, tags: [\"shot\"] });\n  beep(880, 35);\n}" }],
  },
  {
    id: "enemy-chaser", cat: "Enemies", label: "Chaser", type: "shape",
    w: 32, h: 32, hint: "Walks toward an object named Hero",
    overrides: {"bg": "#ff7b8a", "radius": 16, "kind": "circle"},
    scripts: [{ name: "Chase the hero", hook: "update", code: "const [ok, hero] = pcall(() => obj(\"Hero\"));\nif (!ok) return;\nconst dx = hero.x - self.x, dy = hero.y - self.y;\nconst d = Math.max(1, Math.hypot(dx, dy));\nmoveBy(self, (dx / d) * 110 * dt, (dy / d) * 110 * dt);" }],
  },
  {
    id: "enemy-patrol", cat: "Enemies", label: "Patrol walker", type: "shape",
    w: 34, h: 34, hint: "Paces left and right, turning at the edges",
    overrides: {"bg": "#ffa94d", "radius": 6},
    scripts: [{ name: "Patrol", hook: "update", code: "self.dir = self.dir || 1;\nmoveBy(self, 90 * self.dir * dt, 0);\nif (self.x < 0 || self.x + self.w > view().width) self.dir *= -1;" }],
  },
  {
    id: "enemy-faller", cat: "Enemies", label: "Faller", type: "shape",
    w: 30, h: 30, hint: "Drops down and re-enters from the top",
    overrides: {"bg": "#c084fc", "radius": 15, "kind": "circle"},
    scripts: [{ name: "Fall & respawn", hook: "update", code: "moveBy(self, 0, 150 * dt);\nif (self.y > view().height + 40) moveTo(self, randInt(20, view().width - 50), -40);" }],
  },
  {
    id: "enemy-orbiter", cat: "Enemies", label: "Orbiter", type: "shape",
    w: 26, h: 26, hint: "Circles the centre of the scene",
    overrides: {"bg": "#f472b6", "radius": 13, "kind": "circle"},
    scripts: [{ name: "Orbit the middle", hook: "update", code: "const a = time * 1.6;\nconst cx = view().width / 2, cy = view().height / 2, r = 150;\nmoveTo(self, cx + Math.cos(a) * r - self.w / 2, cy + Math.sin(a) * r - self.h / 2);" }],
  },
  {
    id: "enemy-turret", cat: "Enemies", label: "Turret", type: "shape",
    w: 36, h: 36, hint: "Spawns a hazard every 1.2 s",
    overrides: {"bg": "#94a3b8", "radius": 4},
    scripts: [{ name: "Fire every second", hook: "update", code: "self._t = (self._t || 0) + dt;\nif (self._t < 1.2) return;\nself._t = 0;\nspawn(\"shape\", { name: \"EnemyShot\", x: self.x + self.w / 2 - 4, y: self.y + self.h, w: 8, h: 8, bg: \"#ff9f43\", borderWidth: 0, radius: 4, tags: [\"hazard\"] });" }],
  },
  {
    id: "hazard-spikes", cat: "Enemies", label: "Spike strip", type: "shape",
    w: 120, h: 24, hint: "Costs a life and sends the hero back to the start",
    variables: [{ name: "Lives", type: "number", value: 3 }],
    overrides: {"bg": "#ff6b6b", "radius": 2},
    scripts: [{ name: "Hurt on touch", hook: "update", code: "const [ok, hero] = pcall(() => obj(\"Hero\"));\nif (!ok) return;\nif (touching(self, hero)) { subtract(\"Lives\", 1); beep(140, 140); moveTo(hero, 40, 40); }" }],
  },
  {
    id: "enemy-bullet", cat: "Enemies", label: "Hazard shot", type: "shape",
    w: 8, h: 8, hint: "A falling projectile that deletes itself",
    overrides: {"bg": "#ff9f43", "radius": 4, "kind": "circle", "tags": ["hazard"]},
    scripts: [{ name: "Fly and clean up", hook: "update", code: "moveBy(self, 0, 260 * dt);\nif (self.y > view().height + 20) destroy(self);" }],
  },
  {
    id: "ground-platform", cat: "World", label: "Ground platform", type: "panel",
    w: 480, h: 32, hint: "Solid floor: physics bodies land on it",
    overrides: {"bg": "#25314a", "borderColor": "#3a4b6d", "borderWidth": 0, "radius": 0, "solid": true},
    scripts: [],
  },
  {
    id: "wall-block", cat: "World", label: "Solid wall", type: "panel",
    w: 32, h: 240, hint: "A solid vertical block",
    overrides: {"bg": "#2c3b58", "borderWidth": 0, "radius": 0, "solid": true},
    scripts: [],
  },
  {
    id: "platform-moving", cat: "World", label: "Moving platform", type: "panel",
    w: 180, h: 22, hint: "A solid ledge that slides horizontally",
    overrides: {"bg": "#3b5273", "borderWidth": 0, "radius": 0, "solid": true},
    scripts: [{ name: "Slide side to side", hook: "update", code: "self._o = (self._o === undefined) ? self.x : self._o;\nmoveTo(self, self._o + Math.sin(time * 1.2) * 90, self.y);" }],
  },
  {
    id: "coin-pickup", cat: "World", label: "Coin", type: "shape",
    w: 24, h: 24, hint: "Adds 1 to Score and disappears",
    overrides: {"bg": "#ffd76e", "radius": 12, "kind": "circle"},
    scripts: [{ name: "Collect", hook: "update", code: "const [ok, hero] = pcall(() => obj(\"Hero\"));\nif (!ok) return;\nif (touching(self, hero)) { add(\"Score\", 1); beep(880, 60); destroy(self); }" }],
  },
  {
    id: "gem-pickup", cat: "World", label: "Gem", type: "shape",
    w: 22, h: 30, hint: "Worth 5 points",
    overrides: {"bg": "#7ad0ff", "radius": 4, "rotation": 45},
    scripts: [{ name: "Collect", hook: "update", code: "const [ok, hero] = pcall(() => obj(\"Hero\"));\nif (!ok) return;\nif (touching(self, hero)) { add(\"Score\", 5); beep(990, 80); destroy(self); }" }],
  },
  {
    id: "key-pickup", cat: "World", label: "Key", type: "shape",
    w: 26, h: 14, hint: "Sets the HasKey variable (created on first use)",
    variables: [{ name: "HasKey", type: "boolean", value: false }],
    overrides: {"bg": "#e6ecf7", "radius": 3},
    scripts: [{ name: "Pick up", hook: "update", code: "const [ok, hero] = pcall(() => obj(\"Hero\"));\nif (!ok) return;\nif (touching(self, hero)) { set(\"HasKey\", true); beep(660, 70); destroy(self); }" }],
  },
  {
    id: "door-locked", cat: "World", label: "Locked door", type: "panel",
    w: 40, h: 120, hint: "Hides itself once HasKey is true",
    variables: [{ name: "HasKey", type: "boolean", value: false }],
    overrides: {"bg": "#8b5cf6", "borderColor": "#c4b5fd", "borderWidth": 2, "radius": 6},
    scripts: [{ name: "Open with a key", hook: "update", code: "if (get(\"HasKey\") === true && self.visible) { hide(self); beep(440, 120); }" }],
  },
  {
    id: "checkpoint", cat: "World", label: "Checkpoint", type: "trigger",
    w: 40, h: 80, hint: "Stores the hero position in variables",
    overrides: {"bg": "#34d399"},
    scripts: [{ name: "Remember the hero", hook: "update", code: "const [ok, hero] = pcall(() => obj(\"Hero\"));\nif (!ok) return;\nif (touching(self, hero)) { set(\"CheckX\", Math.round(hero.x)); set(\"CheckY\", Math.round(hero.y)); }" }],
  },
  {
    id: "spawner-enemies", cat: "World", label: "Enemy spawner", type: "emitter",
    w: 24, h: 24, hint: "Drops an enemy every 2 s",
    overrides: {"rate": 30, "life": 0.1, "speed": 0, "colors": "#ff7b8a"},
    scripts: [{ name: "Spawn on a timer", hook: "update", code: "self._s = (self._s || 0) + dt;\nif (self._s < 2) return;\nself._s = 0;\nspawn(\"shape\", { name: \"Enemy\", x: randInt(20, view().width - 60), y: -30, w: 30, h: 30, kind: \"circle\", radius: 15, bg: \"#ff7b8a\", borderWidth: 0, tags: [\"enemy\"] });" }],
  },
  {
    id: "portal", cat: "World", label: "Portal", type: "trigger",
    w: 60, h: 90, hint: "Sends the hero somewhere else",
    overrides: {"bg": "#22d3ee"},
    scripts: [{ name: "Teleport", hook: "update", code: "const [ok, hero] = pcall(() => obj(\"Hero\"));\nif (!ok) return;\nif (touching(self, hero)) { moveTo(hero, randInt(60, Math.max(120, view().width - 120)), 60); beep(520, 90); }" }],
  },
  {
    id: "kill-zone", cat: "World", label: "Kill zone", type: "trigger",
    w: 480, h: 40, hint: "Restarts when the hero falls in",
    overrides: {"bg": "#ef4444"},
    scripts: [{ name: "Reset the run", hook: "update", code: "const [ok, hero] = pcall(() => obj(\"Hero\"));\nif (!ok) return;\nif (touching(self, hero)) restart();" }],
  },
  {
    id: "level-goal", cat: "World", label: "Level goal", type: "trigger",
    w: 40, h: 120, hint: "Finishes the level",
    overrides: {"bg": "#ffd76e"},
    scripts: [{ name: "Next scene", hook: "update", code: "const [ok, hero] = pcall(() => obj(\"Hero\"));\nif (!ok) return;\nif (touching(self, hero)) { beep(720, 120); nextScene(); }" }],
  },
  {
    id: "clock-timer", cat: "World", label: "Countdown clock", type: "timer",
    w: 120, h: 32, hint: "A 30-second timer that other scripts can read",
    overrides: {"seconds": 30, "running": true, "mode": "countdown"},
    scripts: [],
  },
  {
    id: "label-score", cat: "UI", label: "Score label", type: "text",
    w: 200, h: 32, hint: "Shows the Score variable live",
    overrides: {"text": "Score {{Score}}", "fontSize": 22},
    scripts: [],
  },
  {
    id: "label-lives", cat: "UI", label: "Lives label", type: "text",
    w: 200, h: 32, hint: "Shows the Lives variable live",
    overrides: {"text": "Lives {{Lives}}", "fontSize": 22},
    scripts: [],
  },
  {
    id: "bar-health", cat: "UI", label: "Health bar", type: "progressbar",
    w: 240, h: 20, hint: "Bound to a Health variable (created if missing)",
    overrides: {"valueVar": "Health", "maxValue": 100, "fillColor": "#ff6b6b"},
    scripts: [],
  },
  {
    id: "label-title", cat: "UI", label: "Title text", type: "text",
    w: 420, h: 54, hint: "A big centred title",
    overrides: {"text": "My Game", "fontSize": 40, "color": "#ffd76e", "align": "center"},
    scripts: [],
  },
  {
    id: "label-instructions", cat: "UI", label: "Instructions", type: "text",
    w: 460, h: 28, hint: "A quiet line of help text",
    overrides: {"text": "Arrows to move \u00b7 Space to jump", "fontSize": 16, "color": "#93a3bd"},
    scripts: [],
  },
  {
    id: "button-start", cat: "UI", label: "Start button", type: "button",
    w: 200, h: 52, hint: "Hides itself and sets Playing = true",
    overrides: {"text": "\u25b6 Play", "fontSize": 20, "radius": 10, "bg": "#4f8cff", "color": "#06101f"},
    scripts: [{ name: "Start the game", hook: "click", code: "set(\"Playing\", true);\nbeep(660, 80);\nhide(self);" }],
  },
  {
    id: "button-restart", cat: "UI", label: "Restart button", type: "button",
    w: 160, h: 44, hint: "Restarts the run",
    overrides: {"text": "Restart", "fontSize": 16, "radius": 8},
    scripts: [{ name: "Restart", hook: "click", code: "restart();" }],
  },
  {
    id: "button-mute", cat: "UI", label: "Mute button", type: "toggle",
    w: 160, h: 40, hint: "Flips a Muted variable",
    overrides: {"text": "Sound", "fontSize": 15},
    scripts: [{ name: "Toggle", hook: "click", code: "toggleVar(\"Muted\");" }],
  },
  {
    id: "counter-score", cat: "UI", label: "Score counter", type: "counter",
    w: 160, h: 40, hint: "A big number bound to a variable",
    overrides: {"variable": "Score", "fontSize": 28},
    scripts: [],
  },
  {
    id: "label-message", cat: "UI", label: "Message line", type: "text",
    w: 460, h: 40, hint: "An empty line for setText() messages",
    overrides: {"text": "", "fontSize": 20, "align": "center", "color": "#e6ecf7"},
    scripts: [],
  },
  {
    id: "panel-hud", cat: "UI", label: "HUD panel", type: "panel",
    w: 960, h: 56, hint: "A translucent bar across the top",
    overrides: {"bg": "#0d131ecc", "borderWidth": 0, "radius": 0},
    scripts: [],
  },
  {
    id: "emitter-burst", cat: "Effects", label: "Particle burst", type: "emitter",
    w: 20, h: 20, hint: "A steady fountain of sparks",
    overrides: {"rate": 26, "life": 0.7, "speed": 120, "gravity": 120, "colors": "#ffd76e,#ff9e6b"},
    scripts: [],
  },
  {
    id: "emitter-trail", cat: "Effects", label: "Trail puffs", type: "emitter",
    w: 16, h: 16, hint: "Soft puffs that drift up",
    overrides: {"rate": 14, "life": 0.5, "speed": 30, "gravity": -20, "colors": "#7ad0ff"},
    scripts: [],
  },
  {
    id: "screen-flash", cat: "Effects", label: "Screen flash", type: "panel",
    w: 960, h: 600, hint: "A full-screen flash that fades (driver: a Hit variable)",
    variables: [{ name: "Hit", type: "boolean", value: false }],
    overrides: {"bg": "#ffffff", "opacity": 0.0, "borderWidth": 0, "radius": 0},
    scripts: [{ name: "Fade out on hit", hook: "update", code: "if (get(\"Hit\") === true && (self.opacity || 0) < 0.4) setOpacity(self, 0.45);\nif ((self.opacity || 0) > 0) setOpacity(self, Math.max(0, self.opacity - 1.6 * dt));" }],
  },
  {
    id: "floating-text", cat: "Effects", label: "Floating text", type: "text",
    w: 120, h: 28, hint: "Rises and fades out \u2014 good on a pickup",
    overrides: {"text": "+1", "fontSize": 20, "color": "#9be89b"},
    scripts: [{ name: "Rise and fade", hook: "update", code: "moveBy(self, 0, -40 * dt);\nsetOpacity(self, Math.max(0, (self.opacity ?? 1) - 0.8 * dt));" }],
  },
  {
    id: "logic-folder", cat: "Logic", label: "Organiser folder", type: "folder",
    w: 1, h: 1, hint: "Editor-only folder for the Explorer \u2014 it never renders and never runs",
    overrides: {},
    scripts: [],
  },
  {
    id: "logic-victory", cat: "Logic", label: "Victory check", type: "text",
    w: 460, h: 40, hint: "Writes a win message once Score reaches 3",
    variables: [{ name: "Score", type: "number", value: 0 }],
    overrides: { "text": "", "fontSize": 22, "align": "center", "color": "#ffd76e" },
    scripts: [{ name: "Win at 3", hook: "update", code: 'if (Number(get("Score") ?? 0) >= 3 && !self.text) setText(self, "You win!");' }],
  },
  {
    id: "logic-scene-switch", cat: "Logic", label: "Scene switcher", type: "button",
    w: 160, h: 40, hint: "A button that advances a scene",
    overrides: {"text": "Next level", "fontSize": 15},
    scripts: [{ name: "Go to the next scene", hook: "click", code: "nextScene();" }],
  },
  {
    id: "logic-timer-reset", cat: "Logic", label: "Timer reset pad", type: "trigger",
    w: 60, h: 60, hint: "Resets a Clock timer every 3 s",
    overrides: {"bg": "#38bdf8"},
    scripts: [{ name: "Reset the clock", hook: "update", code: "self._c = (self._c || 0) + dt;\nif (self._c < 3) return;\nself._c = 0;\nconst [ok, clock] = pcall(() => obj(\"Clock\"));\nif (ok) timerReset(clock);" }],
  },
];

/** Variable-typed binding fields: name in the preset → id on the object. */
const VAR_BINDINGS = { variable: 'variableId', valueVar: 'valueVarId', maxVar: 'maxVarId', costVar: 'costVariableId', targetVar: 'targetVarId' };

/** Find or create a variable; returns its id. `spec` is a name or {name,type,value}. */
function variableId(project, spec) {
  const wanted = typeof spec === 'string' ? { name: spec } : { ...spec };
  const found = (project.variables || []).find(v => v.name === wanted.name);
  if (found) return found.id;
  const created = createVariable(project, { name: wanted.name, type: wanted.type || 'number', value: wanted.value ?? 0 });
  project.variables.push(created);
  return created.id;
}

/**
 * Add an object built from a preset. Returns the new object (already in the
 * project, in `scene`) so the caller can select it and commit history.
 */
export function createFromPreset(preset, project, { x = 40, y = 40, scene = 'main' } = {}) {
  if (!preset) throw new Error('Unknown preset');
  // variables the preset's scripts read must exist before the first frame,
  // otherwise get("Score") throws and the runtime disables the script
  for (const spec of preset.variables || []) variableId(project, spec);
  const overrides = { ...preset.overrides, w: preset.w, h: preset.h, scene };
  for (const [field, idField] of Object.entries(VAR_BINDINGS)) {
    if (typeof overrides[field] === 'string') {
      overrides[idField] = variableId(project, overrides[field]);
      delete overrides[field];
    }
  }
  const obj = createObject(preset.type, project, overrides);
  obj.x = Math.round(x);
  obj.y = Math.round(y);
  obj.codeScripts = (preset.scripts || []).map(s => ({ id: uid('scr'), name: s.name, hook: s.hook, lang: s.lang || 'js', code: s.code, _broken: false }));
  project.objects.push(obj);
  return obj;
}

/** Presets in one category, in declaration order. */
export function presetsByCategory(cat) {
  return PRESETS.filter(p => p.cat === cat);
}

/** Case-insensitive search over label, category and hint. */
export function searchPresets(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return PRESETS;
  return PRESETS.filter(p =>
    p.label.toLowerCase().includes(q) || p.cat.toLowerCase().includes(q) || p.hint.toLowerCase().includes(q));
}
