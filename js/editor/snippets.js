/**
 * snippets.js — the ready-made code library behind the script editor's
 * "Snippets" panel.
 *
 * Every entry is a STATEMENT fragment: it is pasted at the caret inside the
 * script body (which the runtime wraps in an async function), so `await wait(1)`,
 * `return` and `self` all behave the way they do in a hand-written script.
 *
 * Two rules keep this file honest:
 *   1. every snippet must parse as a function body — `tools/verify.mjs` compiles
 *      all of them and fails on a syntax error, so a typo cannot ship;
 *   2. every snippet must only use API that exists — the same check rejects a
 *      call to a name the runtime does not export.
 */

/** @typedef {{ id: string, cat: string, name: string, code: string }} Snippet */

export const SNIPPET_CATEGORIES = [
  'Movement', 'Objects', 'Variables', 'Input', 'Scenes', 'Audio', 'Timers',
  'Physics', 'Animation', 'Events', 'Data', 'UI', 'Math', 'Debug',
];

/** @type {Snippet[]} */
export const SNIPPETS = [
  { id: "move-right", cat: "Movement", name: "Move right", code: "moveBy(self, 120 * dt, 0);" },
  { id: "move-left", cat: "Movement", name: "Move left", code: "moveBy(self, -120 * dt, 0);" },
  { id: "move-up", cat: "Movement", name: "Move up", code: "moveBy(self, 0, -120 * dt);" },
  { id: "move-down", cat: "Movement", name: "Move down", code: "moveBy(self, 0, 120 * dt);" },
  { id: "follow-the-mouse", cat: "Movement", name: "Follow the mouse", code: "moveTo(self, mouse.x - self.w / 2, mouse.y - self.h / 2);" },
  { id: "arrow-key-walking", cat: "Movement", name: "Arrow-key walking", code: "let dir = 0;\nif (key(\"arrowleft\") || key(\"a\")) dir -= 1;\nif (key(\"arrowright\") || key(\"d\")) dir += 1;\nmoveBy(self, dir * 220 * dt, 0);" },
  { id: "jump-once-per-press", cat: "Movement", name: "Jump once per press", code: "if (pressed(\"space\")) self.vy = -620;" },
  { id: "gravity-helper", cat: "Movement", name: "Gravity helper", code: "self.vy = (self.vy || 0) + 1500 * dt;\nmoveBy(self, 0, self.vy * dt);" },
  { id: "stay-inside-the-scene", cat: "Movement", name: "Stay inside the scene", code: "self.x = clamp(self.x, 0, view().width - self.w);\nself.y = clamp(self.y, 0, view().height - self.h);" },
  { id: "wrap-around-the-edges", cat: "Movement", name: "Wrap around the edges", code: "if (self.x > view().width) moveTo(self, -self.w, self.y);\nif (self.x < -self.w) moveTo(self, view().width, self.y);" },
  { id: "circle-a-point", cat: "Movement", name: "Circle a point", code: "const angle = (time * 2) % (Math.PI * 2);\nconst cx = view().width / 2, cy = view().height / 2, r = Math.min(cx, cy) * 0.6;\nmoveTo(self, cx + Math.cos(angle) * r - self.w / 2, cy + Math.sin(angle) * r - self.h / 2);" },
  { id: "drift-and-wrap-bounce-off-walls", cat: "Movement", name: "Drift and wrap (bounce off walls)", code: "moveBy(self, self.dx * dt, self.dy * dt);\nif (self.x < 0 || self.x + self.w > view().width) { self.dx *= -1; moveBy(self, self.dx * dt, 0); }\nif (self.y < 0 || self.y + self.h > view().height) { self.dy *= -1; moveBy(self, 0, self.dy * dt); }" },
  { id: "fly-toward-a-target", cat: "Movement", name: "Fly toward a target", code: "const target = obj(\"Target\");\nconst dx = target.x - self.x, dy = target.y - self.y;\nconst d = Math.max(1, Math.hypot(dx, dy));\nmoveBy(self, (dx / d) * 180 * dt, (dy / d) * 180 * dt);" },
  { id: "keep-a-distance-from-the-mouse", cat: "Movement", name: "Keep a distance from the mouse", code: "const dx = self.x + self.w / 2 - mouse.x, dy = self.y + self.h / 2 - mouse.y;\nconst d = Math.max(1, Math.hypot(dx, dy));\nif (d < 140) moveBy(self, (dx / d) * 2, (dy / d) * 2);" },
  { id: "bobbing-idle", cat: "Movement", name: "Bobbing idle", code: "moveTo(self, self.x, self.y + Math.sin(time * 3) * 1.2);" },
  { id: "dash-on-shift", cat: "Movement", name: "Dash on shift", code: "if (pressed(\"shift\")) moveBy(self, 90 * Math.sign(mouse.x - self.x), 0);" },
  { id: "hide-another-object", cat: "Objects", name: "Hide another object", code: "hide(\"Name\");" },
  { id: "show-another-object", cat: "Objects", name: "Show another object", code: "show(\"Name\");" },
  { id: "toggle-visibility", cat: "Objects", name: "Toggle visibility", code: "toggleVisible(\"Name\");" },
  { id: "teleport-a-copy", cat: "Objects", name: "Teleport a copy", code: "moveTo(self, 40, 40);" },
  { id: "set-a-label", cat: "Objects", name: "Set a label", code: "setText(\"Name\", \"Hello\");" },
  { id: "resize", cat: "Objects", name: "Resize", code: "setSize(self, 120, 40);" },
  { id: "recolour", cat: "Objects", name: "Recolour", code: "setColor(self, \"#ffd76e\");" },
  { id: "fade-out", cat: "Objects", name: "Fade out", code: "setOpacity(self, 0.2);" },
  { id: "delete-this-object", cat: "Objects", name: "Delete this object", code: "destroy(self);" },
  { id: "clone-this-object", cat: "Objects", name: "Clone this object", code: "const copy = clone(self);\ncopy.x += 40;" },
  { id: "spawn-a-projectile", cat: "Objects", name: "Spawn a projectile", code: "spawn(\"shape\", { name: \"Bullet\", x: self.x + self.w / 2, y: self.y, w: 8, h: 8, kind: \"circle\", radius: 4, tags: [\"bullet\"] });" },
  { id: "spawn-an-enemy", cat: "Objects", name: "Spawn an enemy", code: "spawn(\"shape\", { name: \"Enemy\", x: randInt(20, 900), y: -40, w: 34, h: 34, kind: \"circle\", radius: 17, tags: [\"enemy\"] });" },
  { id: "spawn-a-label", cat: "Objects", name: "Spawn a label", code: "spawn(\"text\", { name: \"Note\", x: 40, y: 40, w: 260, h: 30, text: \"New label\", fontSize: 18 });" },
  { id: "everything-with-a-tag", cat: "Objects", name: "Everything with a tag", code: "for (const e of tagged(\"enemy\")) { if (e.y > view().height) destroy(e); }" },
  { id: "bring-to-front", cat: "Objects", name: "Bring to front", code: "bring(self, true);" },
  { id: "set-any-property", cat: "Objects", name: "Set any property", code: "setProperty(self, \"radius\", 18);" },
  { id: "add-to-a-variable", cat: "Variables", name: "Add to a variable", code: "add(\"Score\", 1);" },
  { id: "subtract", cat: "Variables", name: "Subtract", code: "subtract(\"Health\", 10);" },
  { id: "multiply", cat: "Variables", name: "Multiply", code: "multiply(\"Coins\", 2);" },
  { id: "set-a-value", cat: "Variables", name: "Set a value", code: "set(\"Level\", 1);" },
  { id: "toggle-a-boolean", cat: "Variables", name: "Toggle a boolean", code: "toggleVar(\"Paused\");" },
  { id: "read-with-a-default", cat: "Variables", name: "Read with a default", code: "const lives = Number(get(\"Lives\") ?? 3);" },
  { id: "show-all-values", cat: "Variables", name: "Show all values", code: "log(vars());" },
  { id: "clamp-a-stat-to-0\u2013100", cat: "Variables", name: "Clamp a stat to 0–100", code: "set(\"Health\", clamp(get(\"Health\"), 0, 100));" },
  { id: "count-up-when-below-a-cap", cat: "Variables", name: "Count up when below a cap", code: "if (get(\"Coins\") < 999) add(\"Coins\", 1);" },
  { id: "detect-a-change", cat: "Variables", name: "Detect a change", code: "if (changed(\"Score\")) log(\"Score is now \" + get(\"Score\"));" },
  { id: "is-a-key-held?", cat: "Input", name: "Is a key held?", code: "if (key(\"arrowup\")) moveBy(self, 0, -160 * dt);" },
  { id: "is-a-key-pressed-once?", cat: "Input", name: "Is a key pressed once?", code: "if (pressed(\"space\")) beep(660, 60);" },
  { id: "mouse-position", cat: "Input", name: "Mouse position", code: "setText(\"Name\", Math.round(mouse.x) + \", \" + Math.round(mouse.y));" },
  { id: "mouse-button-held", cat: "Input", name: "Mouse button held", code: "if (mouse.down) setColor(self, \"#7ad0ff\");" },
  { id: "click-this-object", cat: "Input", name: "Click this object", code: "/* On click hook: */\nadd(\"Score\", 1);\nbeep(880, 60);" },
  { id: "hovered", cat: "Input", name: "Hovered", code: "/* On hover hook: */\nsetColor(self, \"#ffd76e\");" },
  { id: "unhovered", cat: "Input", name: "Unhovered", code: "/* On unhover hook: */\nsetColor(self, \"#4f8cff\");" },
  { id: "number-of-fingers/pointers", cat: "Input", name: "Number of fingers/pointers", code: "setText(\"Name\", pointerCount() + \" pointers\");" },
  { id: "read-the-nth-pointer", cat: "Input", name: "Read the nth pointer", code: "const p = pointer(0);\nif (p.down) moveTo(self, p.x - self.w / 2, p.y - self.h / 2);" },
  { id: "drag-this-object", cat: "Input", name: "Drag this object", code: "/* On update, Draggable ticked in the Inspector */\nconst g = dragging(self);\nif (g) setColor(self, \"#9be89b\");" },
  { id: "any-key-on-key-hook", cat: "Input", name: "Any key (On key hook)", code: "/* On key hook — `other` is the key */\nif (other === \"r\") restart();" },
  { id: "scene-click-game-\u2192-on-click", cat: "Input", name: "Scene click (Game → On click)", code: "/* Game → On click */\nbeep(440, 40);" },
  { id: "go-to-a-scene", cat: "Scenes", name: "Go to a scene", code: "gotoScene(\"Level 2\");" },
  { id: "next-scene", cat: "Scenes", name: "Next scene", code: "nextScene();" },
  { id: "previous-scene", cat: "Scenes", name: "Previous scene", code: "previousScene();" },
  { id: "current-scene-name", cat: "Scenes", name: "Current scene name", code: "setText(\"Name\", currentScene());" },
  { id: "restart-the-run", cat: "Scenes", name: "Restart the run", code: "restart();" },
  { id: "pause-the-game", cat: "Scenes", name: "Pause the game", code: "pauseGame();" },
  { id: "resume-the-game", cat: "Scenes", name: "Resume the game", code: "resumeGame();" },
  { id: "is-it-paused?", cat: "Scenes", name: "Is it paused?", code: "if (isPaused()) return;" },
  { id: "beep", cat: "Audio", name: "Beep", code: "beep(440, 80);" },
  { id: "rising-beep", cat: "Audio", name: "Rising beep", code: "beep(300 + get(\"Score\") * 20, 60);" },
  { id: "play-an-imported-sound", cat: "Audio", name: "Play an imported sound", code: "play(\"Coin\", 0.8);" },
  { id: "mute/unmute-a-variable", cat: "Audio", name: "Mute/unmute a variable", code: "if (get(\"Muted\")) return;\nbeep(660, 50);" },
  { id: "start-a-timer", cat: "Timers", name: "Start a timer", code: "timerStart(\"Clock\");" },
  { id: "stop-a-timer", cat: "Timers", name: "Stop a timer", code: "timerStop(\"Clock\");" },
  { id: "set-timer-seconds", cat: "Timers", name: "Set timer seconds", code: "timerSet(\"Clock\", 10);" },
  { id: "add-seconds", cat: "Timers", name: "Add seconds", code: "timerChange(\"Clock\", 5);" },
  { id: "reset-a-timer", cat: "Timers", name: "Reset a timer", code: "timerReset(\"Clock\");" },
  { id: "read-the-clock", cat: "Timers", name: "Read the clock", code: "setText(\"Name\", obj(\"Clock\").seconds.toFixed(1));" },
  { id: "wait-inside-async-code", cat: "Timers", name: "Wait inside async code", code: "await wait(1);\nbeep(440, 60);" },
  { id: "wait-in-milliseconds", cat: "Timers", name: "Wait in milliseconds", code: "await wait(250 / 1000);" },
  { id: "do-something-every-second", cat: "Timers", name: "Do something every second", code: "self._tick = (self._tick || 0) + dt;\nif (self._tick >= 1) { self._tick = 0; add(\"Score\", 1); }" },
  { id: "am-i-touching-that?", cat: "Physics", name: "Am I touching that?", code: "if (touching(self, \"Player\")) { destroy(self); }" },
  { id: "overlap-with-boxes-instead-of-shapes", cat: "Physics", name: "Overlap with boxes instead of shapes", code: "if (touching(self, \"Wall\", \"boxes\")) beep(200, 40);" },
  { id: "point-inside-a-hitbox", cat: "Physics", name: "Point inside a hitbox", code: "if (pointIn(self, mouse.x, mouse.y)) setColor(self, \"#ffd76e\");" },
  { id: "separate-two-bodies", cat: "Physics", name: "Separate two bodies", code: "pushApart(\"Player\", self);" },
  { id: "resolve-every-collision", cat: "Physics", name: "Resolve every collision", code: "resolveCollisions();" },
  { id: "turn-solid-on/off", cat: "Physics", name: "Turn solid on/off", code: "setSolid(self, false);" },
  { id: "shrink-the-hitbox", cat: "Physics", name: "Shrink the hitbox", code: "setHitbox(self, { shape: \"circle\", w: 20, h: 20 });" },
  { id: "inspect-a-hitbox", cat: "Physics", name: "Inspect a hitbox", code: "log(hitbox(self));" },
  { id: "top-down-camera-follow", cat: "Physics", name: "Top-down camera follow", code: "cam(self);" },
  { id: "shake-the-camera", cat: "Physics", name: "Shake the camera", code: "/* requires a camera target */\nview();" },
  { id: "next-frame", cat: "Animation", name: "Next frame", code: "nextFrame(self);" },
  { id: "go-to-a-frame", cat: "Animation", name: "Go to a frame", code: "setFrame(self, 0);" },
  { id: "play-the-sprite-animation", cat: "Animation", name: "Play the sprite animation", code: "playAnim(self);" },
  { id: "stop-animating", cat: "Animation", name: "Stop animating", code: "stopAnim(self);" },
  { id: "which-frame-am-i-on?", cat: "Animation", name: "Which frame am I on?", code: "setText(\"Name\", \"frame \" + frameOf(self) + \"/\" + frameCount(self));" },
  { id: "listen-for-an-event", cat: "Events", name: "Listen for an event", code: "on(\"hit\", value => { add(\"Score\", value || 1); });" },
  { id: "fire-an-event", cat: "Events", name: "Fire an event", code: "fire(\"hit\", 5);" },
  { id: "stop-listening", cat: "Events", name: "Stop listening", code: "off(\"hit\");" },
  { id: "emit-particles", cat: "Events", name: "Emit particles", code: "emit(self, { count: 12, speed: 160, life: 0.6 });" },
  { id: "emit-on-destroy", cat: "Events", name: "Emit on destroy", code: "emit(self, { count: 20, speed: 220, life: 0.8 });\ndestroy(self);" },
  { id: "save-a-slot", cat: "Data", name: "Save a slot", code: "save(\"slot1\", { score: get(\"Score\"), time: time });" },
  { id: "load-a-slot", cat: "Data", name: "Load a slot", code: "const data = load(\"slot1\");\nif (data) set(\"Score\", data.score);" },
  { id: "does-a-save-exist?", cat: "Data", name: "Does a save exist?", code: "if (hasSave(\"slot1\")) setText(\"Name\", \"continue\");" },
  { id: "clear-a-save", cat: "Data", name: "Clear a save", code: "clearSave(\"slot1\");" },
  { id: "save-the-whole-game-state", cat: "Data", name: "Save the whole game state", code: "save(\"auto\", vars());" },
  { id: "score-label-with-a-variable", cat: "UI", name: "Score label with a variable", code: "setText(self, \"Score: \" + get(\"Score\"));" },
  { id: "countdown-label", cat: "UI", name: "Countdown label", code: "setText(self, Math.ceil(obj(\"Clock\").seconds) + \"s\");" },
  { id: "show-a-game-over-message", cat: "UI", name: "Show a game-over message", code: "setText(\"Message\", \"Game over — score \" + get(\"Score\"));" },
  { id: "button-that-costs-coins", cat: "UI", name: "Button that costs coins", code: "/* On click: charge, then act */\nif (get(\"Coins\") < 10) { beep(180, 80); cancel(); return; }\nsubtract(\"Coins\", 10);\nadd(\"Level\", 1);" },
  { id: "health-bar-from-a-variable", cat: "UI", name: "Health bar from a variable", code: "/* Progress bar bound to Health in the Inspector */\nset(\"Health\", clamp(get(\"Health\"), 0, 100));" },
  { id: "random-integer", cat: "Math", name: "Random integer", code: "const n = randInt(1, 6);" },
  { id: "random-choice", cat: "Math", name: "Random choice", code: "const who = pick([\"rock\", \"paper\", \"scissors\"]);" },
  { id: "chance", cat: "Math", name: "Chance", code: "if (chance(0.25)) beep(880, 40);" },
  { id: "random-float-in-a-range", cat: "Math", name: "Random float in a range", code: "const speed = rand(0.5, 2.5);" },
  { id: "distance-to-the-mouse", cat: "Math", name: "Distance to the mouse", code: "const d = Math.hypot(mouse.x - self.x, mouse.y - self.y);" },
  { id: "lerp-toward-a-target", cat: "Math", name: "Lerp toward a target", code: "self.x = self.x + (400 - self.x) * Math.min(1, 4 * dt);" },
  { id: "angle-to-another-object", cat: "Math", name: "Angle to another object", code: "const other = obj(\"Target\");\nconst a = Math.atan2(other.y - self.y, other.x - self.x);\nlog(a);" },
  { id: "wrap-a-number", cat: "Math", name: "Wrap a number", code: "const wrapped = ((value, max) => ((value % max) + max) % max);" },
  { id: "log-a-value", cat: "Debug", name: "Log a value", code: "log(\"x\", self.x, \"y\", self.y);" },
  { id: "warn", cat: "Debug", name: "Warn", code: "warn(\"something looks off\");" },
  { id: "guarded-call", cat: "Debug", name: "Guarded call", code: "const [ok, result] = pcall(() => obj(\"Missing\"));\nif (!ok) log(\"no such object\");" },
  { id: "count-objects", cat: "Debug", name: "Count objects", code: "log(objects().length + \" objects\");" },
  { id: "frame-time", cat: "Debug", name: "Frame time", code: "log(\"dt\", Math.round(dt * 1000) + \" ms\");" },
  { id: "everything-about-this-object", cat: "Debug", name: "Everything about this object", code: "log({ x: self.x, y: self.y, w: self.w, h: self.h, vx: self.vy });" },
  { id: "stop-this-script-early", cat: "Debug", name: "Stop this script early", code: "if (!get(\"Playing\")) return;" },
  { id: "snake-trail-spawn-a-ghost", cat: "Movement", name: "Snake trail (spawn a ghost)", code: "spawn(\"panel\", { name: \"Trail\", x: self.x, y: self.y, w: self.w, h: self.h, bg: \"#4f8cff33\", borderWidth: 0 });" },
  { id: "count-the-tagged-objects", cat: "Objects", name: "Count the tagged objects", code: "setText(\"Name\", tagged(\"enemy\").length + \" alive\");" },
  { id: "store-a-timestamp", cat: "Variables", name: "Store a timestamp", code: "set(\"LastHit\", Math.round(time * 1000));" },
  { id: "two-finger-pinch-check", cat: "Input", name: "Two-finger pinch check", code: "if (pointerCount() >= 2) log(\"pinch\");" },
  { id: "scene-boundary", cat: "Scenes", name: "Scene boundary", code: "if (self.x > view().width) nextScene();" },
  { id: "quiet-success", cat: "Audio", name: "Quiet success", code: "beep(990, 40);" },
  { id: "cooldown-gate", cat: "Timers", name: "Cooldown gate", code: "self._cool = Math.max(0, (self._cool || 0) - dt);\nif (pressed(\"space\") && !self._cool) { self._cool = 0.25; beep(760, 40); }" },
  { id: "bounce-off-a-floor", cat: "Physics", name: "Bounce off a floor", code: "if (self.y + self.h > view().height) { self.y = view().height - self.h; self.vy = -Math.abs(self.vy) * 0.8; }" },
  { id: "advance-frames-by-hand", cat: "Animation", name: "Advance frames by hand", code: "setFrame(self, Math.floor(time * 8) % Math.max(1, frameCount(self)));" },
  { id: "broadcast-every-second", cat: "Events", name: "Broadcast every second", code: "self._e = (self._e || 0) + dt;\nif (self._e >= 1) { self._e = 0; fire(\"tick\"); }" },
  { id: "export-state-as-json", cat: "Data", name: "Export state as JSON", code: "log(JSON.stringify(vars()));" },
  { id: "right-aligned-label", cat: "UI", name: "Right-aligned label", code: "setText(self, \"HP \" + get(\"Health\"));" },
  { id: "clamp-a-speed", cat: "Math", name: "Clamp a speed", code: "const speed = clamp(Math.hypot(self.vx || 0, self.vy || 0), 0, 600);" },
  { id: "trace-a-condition", cat: "Debug", name: "Trace a condition", code: "if (self.x < 0 || self.x > view().width) log(\"off-screen\", self.x);" },
];

/** Snippets in a category, in declaration order. */
export function snippetsByCategory(cat) {
  return SNIPPETS.filter(s => s.cat === cat);
}

/** Case-insensitive search over name, category and code. */
export function searchSnippets(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return SNIPPETS;
  return SNIPPETS.filter(s =>
    s.name.toLowerCase().includes(q) || s.cat.toLowerCase().includes(q) || s.code.toLowerCase().includes(q));
}

/** Language keywords that look like calls (`if (`, `for (`, …) but are not. */
const CALL_KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'typeof',
  'function', 'new', 'await', 'do', 'else', 'in', 'of', 'throw', 'delete', 'void', 'yield']);

/** The API names a snippet calls, for the "does this exist?" check in verify.mjs. */
export function calledNames(code) {
  const names = new Set();
  for (const match of String(code).matchAll(/(?<![.\w$])([a-zA-Z_$][\w$]*)\s*\(/g)) {
    if (!CALL_KEYWORDS.has(match[1])) names.add(match[1]);
  }
  return [...names];
}

