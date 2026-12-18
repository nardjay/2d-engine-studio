# Scripting API

Every name on this page is already in scope in every script — no imports, no
setup. The list is generated from the runtime's own API object, so if something
is missing here it is missing from the engine too.

Scripts are **async**: `await wait(2)` pauses that one script while the game
keeps running at 60 fps.

**Contents:** [Scope](#scope) · [Variables](#variables) · [Objects](#objects) ·
[Appearance](#appearance-and-text) · [Physics](#movement-and-physics) ·
[Input](#input) · [Timers](#timers) · [Scenes](#scenes) ·
[Camera and particles](#camera-and-particles) · [Sound](#sound) ·
[Saves](#saving-data) · [Math](#math-and-randomness) · [Console](#console-and-errors) ·
[Flow](#flow) · [Patterns](#patterns) · [Index](#a-to-z-index)

---

## Scope

| Name | What it is |
|---|---|
| `self` | The object running the script. In **Game** scripts it is a shared "brain" object that keeps custom fields across frames. |
| `other` | The event subject: crossing object (triggers), clicked object (game On click), key name (game On key), scene name (game On scene). |
| `dt` | Seconds since the last frame (~0.016). **Multiply all movement by it.** |
| `time` | Seconds since Play started. |
| `cancel()` | In an On click script: skips the button's purchase check and later click scripts. |

Scripts are compiled once per edit and cached. Any property you set on a handle
(`rock._vy = 200`) is stored on the object and survives until it is destroyed.

> **Never shadow API names.** Declaring `const get = …` or `function obj()` in a
> script breaks every API call in that script. The same applies to `self`,
> `time`, `dt`, `mouse`, `cam`.

---

## Variables

Variables are **number**, **text** or **boolean**. `set()` creates one on the
fly, inferring the type from the value.

| Command | Example | Notes |
|---|---|---|
| `get(name)` | `get("Coins")` | Throws `Unknown variable` if it doesn't exist — use `set` first |
| `set(name, value)` | `set("Coins", 50)` | Creates the variable when missing |
| `add(name, n)` | `add("Score", 10)` | Numbers; returns the new value |
| `subtract(name, n)` | `subtract("HP", 5)` | |
| `multiply(name, n)` | `multiply("Power", 2)` | |
| `increase(name)` / `decrease(name)` | `increase("Level")` | ±1, or pass an amount |
| `toggleVar(name)` | `toggleVar("Paused")` | Writes `true`/`false` |
| `changed(name)` | `if (changed("Score")) …` | True for one frame after a change — check it *after* the code that changed it |
| `vars()` | `log(vars())` | Snapshot object of every variable |

**Display them without code:** a text object with `Score: {{Score}}`, a
**counter** bound to the variable, or a **progressbar** bound to value + max.
Labels re-interpolate every frame, including variables created later by the
script (no refresh needed).

---

## Objects

### Finding

| Call | Returns |
|---|---|
| `obj("Ball")` | Live handle by **name** or **id**; accepts another handle and `self` too |
| `objects()` | Array of live handles for every object — loops work |
| `tagged("enemy")` | Array of handles whose **Tags** field contains the tag |

`obj()` uses an O(1) index that rebuilds only when objects spawn, die or rename.
Handles are proxies: writing any property marks the frame dirty and repaints.

### Creating and destroying

```js
const rock = spawn("shape", { x: 40, y: -30, w: 30, kind: "ellipse", bg: "red" });
rock._vy = 200;                 // custom state lives on the object
destroy(rock);                  // or destroy("Bullet3")
const twin = clone("Star");     // deep copy incl. scripts, offset +24px, auto-named Star2
```

`spawn(type, opts)` accepts any object type — the 15 base types plus the 30 added
in 3.14 (`dropdown listbox radio checkbox textarea progressring spinner clock
marquee typewriter badge icon divider frame gradient glow light vignette frosted
gridoverlay tooltip dial joystick windzone conveyor ladder spring teleport hazard
magnet`) — plus any property from [objects.md](objects.md). Defaults: `x: 40, y: 40`, unique name, current
scene.

`destroy()` marks the object gone (`handle.__gone === true`), clears it as a
camera target and as the hover object, and removes it from `objects()`.

---

## Appearance and text

```js
hide("Ball");  show("Ball");  toggleVisible("Ball");
setText("Label", "Score " + get("Score"));   // counters: replaces the whole readout
setSize("Ball", 80, 80);
setProperty("Ball", "rotation", 45);          // any property by name
setColor("Btn", "#ff5555");                   // fill / background
setTextColor("Lbl", "#ffffff");
setOpacity("Ghost", 0.4);
setVideo("TV", "https://youtu.be/dQw4w9WgXcQ"); // or an imported video's asset name
bring("Ball");                                 // raise to the top layer
```

| Call | Notes |
|---|---|
| `bring(sel, front = true)` | Layer ordering. Lower layers draw behind. |
| `setProperty(sel, prop, value)` | Escape hatch for anything without a dedicated setter (`kind`, `fit`, `radius`, …) |
| `setVideo(sel, src)` | YouTube/Vimeo/direct `.mp4/.webm` URL, or an imported asset name. Unsafe sources are rejected by the player. |

Writable properties: `x y w h text visible opacity rotation bg color seconds
running layer z rotX rotY kind fit radius borderWidth borderColor tags` — and
anything custom.

---

## Movement and physics

| Call | Notes |
|---|---|
| `moveTo(sel, x, y)` / `moveBy(sel, dx, dy)` | Instant, in scene pixels |
| `touching(a, b)` | **Shape-aware** overlap: circles for ellipses, exact outlines for clipped shapes, boxes for everything else |
| `touching(a, b, "boxes")` | Force the legacy axis-aligned box test |
| `self.x += 300 * dt` | The everyday case |

Hitboxes are per object and can be overridden in **Inspector → Hitbox**, or from
code:

```js
hitbox("Boss");                 // { shape, kind, width, height, x, y, points, … }
pointIn("Boss", mouse.x, mouse.y);              // true / false
setHitbox("Boss", { shape: "circle", w: 60, h: 60 });
setHitbox("Car", { w: 80, h: 40, offsetY: 10, rotate: true });
```

| Call | Notes |
|---|---|
| `hitbox(sel)` | Resolved descriptor: shape, kind, size, radius, rotation, outline points |
| `pointIn(sel, x, y)` | Point test against the hitbox (not the bounding box) |
| `setHitbox(sel, { shape, w, h, offsetX, offsetY, rotate })` | Any subset; size `0` = full object |

Press **F2** to draw every hitbox while the game runs.

Built-in fields, integrated every frame **without any script**:

| Field | Effect |
|---|---|
| `gravity` | px/s² downward (scaled by Settings → Gravity scale) |
| `vx` / `vy` | px/s initial velocity |
| `bounce` | Bounce off world edges: 62% energy vertically, 80% horizontally; settles below 25 px/s |

```js
// A ball that bounces forever: set Gravity 900 and Bounce on, no code needed.
// Launch it instead:
obj("Ball").vy = -520;
```

Rotation and 3D: `rotation` spins in 2D; `z`, `rotX`, `rotY` are CSS 3D
transforms, meaningful with `cam.persp(800)`.

---

## Input

```js
if (key("arrowleft") || key("a")) self.x -= 300 * dt;   // held down
if (pressed("space")) jump();                            // edge: true once per press
if (mouse.down) shoot(mouse.x, mouse.y);
```

| Name | Notes |
|---|---|
| `key(name)` | Any of the lowercase names below |
| `pressed(name)` | True only on the frame the key went down (auto-repeat ignored) |
| `mouse.x` / `mouse.y` | Pointer position in **scene** coordinates |
| `mouse.down` | Left button / touch held |

Key names: `a`–`z`, `0`–`9`, `space enter escape tab shift control alt
arrowup arrowdown arrowleft arrowright`. Keys typed into an input field while
editing code never reach the game.

### Widgets, controls and zones

The 3.14 types are ordinary objects to a script: they read and write **variables**,
which is the same channel `get`/`set` already uses. That means one script can drive
a whole form, and the form can drive the script.

```js
// a dropdown writes the chosen index; read it like any variable
const speedIndex = get("SpeedChoice");
self.speed = 60 + speedIndex * 40;

// an unbound checkbox flips its own flag; a bound one writes the variable
obj("Sound").on;                      // display state, no variable needed

// a dial/joystick is just two numbers while the player drags
self.x += get("MoveX") * 240 * dt;
self.y += get("MoveY") * 240 * dt;
```

| Type group | What a script sees |
|---|---|
| dropdown / listbox / radio | The bound variable holds the **index** (0-based) of the chosen entry |
| checkbox | `true`/`false`, or 0/1 when the variable is a number |
| textarea | The typed text, in a `text` variable |
| dial | One number between `min` and `max`, rounded to `step` |
| joystick | Two numbers scaled by `range`; the pair never leaves a unit circle |
| zones | They change `vx`/`vy`/`x`/`y` and (hazard) the damage variable; contact fires the zone's **enter** events, so `events` and `onEnter` hooks see it too |

`enabled = false` on a zone turns it off without deleting it, which is how you
make a bridge appear after a switch.

### Drag & multitouch

```js
// one block or one line: the object centres on the pointer while it is held
if (dragging(self)) { self.x = mouse.x - self.w / 2; self.y = mouse.y - self.h / 2; }

dragging("Crate");     // is a finger/mouse holding this object right now?
pointerCount();        // how many pointers are down (0–10)
pointer(0);            // { x, y, down } for the first pointer, in press order
objectAt(mouse.x, mouse.y);   // topmost object whose hitbox contains the point
```

A press **grabs** whatever hitbox is under it and keeps the grab until release, so
`dragging()` stays true even when the pointer slides off the object — that is what
makes drag-and-drop feel right instead of snapping away mid-drag. Mouse, pen and
touch all feed the same three calls; `pointerCount()` is how you tell one finger
from two.

Touch works through the same names too — `mouse.x`/`mouse.y` follow the first
finger, and every additional finger is visible through `pointerCount()`.

---

## Sprite animation

```js
playAnim("Hero", 12);   // loop every frame at 12 fps
setFrame("Hero", 0);    // jump to a frame (clamped, never throws)
nextFrame("Hero");      // step one frame, wrapping at the end
frameOf("Hero");        // current index
frameCount("Hero");     // how many frames this object has
stopAnim("Hero");       // freeze on the current frame
```

Frames are the image assets ticked in the inspector's **Animation** section, in
tick order. With `Loop` off, an animation holds its last frame and stops itself —
that is how one-shot effects (explosions, flashes) are built. The runtime swaps
the `<img>` source in place, so a moving, rotating, CSS-transitioned object keeps
its node and never flickers.

## Events (signals)

```js
const off = on("wave-cleared", wave => set("Score", get("Score") + wave));
fire("wave-cleared", 5);      // returns how many listeners ran
off();                        // unsubscribe (also: off("wave-cleared", fn))
```

Listeners live inside the running game: they are dropped on Reset, so a replay
starts clean. A listener that throws is reported to the error bar and does not
stop the others. The Blocks hat **when I receive** registers a listener, and
**send event** fires one.

### Ordering, one-shots and inspection

```js
// higher priority runs first; insertion order breaks ties
on("hit", () => set("HP", get("HP") - 1), { priority: 10 }); // the writer
on("hit", () => log(get("HP")),            { priority: 0 });  // the reader

once("game-over", () => gotoScene("Title")); // never runs twice, even if re-fired

on("hit", fn); off("hit", fn);      // remove a specific listener
signalCount("hit");                 // → 2
signals();                          // → [{ name: "hit", count: 2 }, …]
recentSignals(5);                   // names that fired, newest first
```

Signals are untyped: whatever you pass to `fire(name, …args)` arrives in the
listener. They are not queued across scenes — re-register in `On start` after a
`gotoScene()`.

## Modules (`require`)

Any project can carry reusable code. Write it in the bottom dock's **Modules**
tab, then pull it into a script:

```js
const util = require("util");        // runs the module once per Play
set("Score", util.double(21));       // whatever it put on module.exports

const level = require("level");      // modules may require other modules
```

Inside a module body you have the same API as a script, plus `module` and
`exports`:

```js
// module "util"
exports.double = n => n * 2;
module.exports.label = "util";      // module.exports = … also works
```

| Behaviour | Detail |
|---|---|
| Caching | One execution per Play: every `require("util")` returns the same object |
| Nesting | A module can `require` another; a cycle is reported as `circular dependency (loopA → loopB → loopA)` |
| Missing | `require("nope")` throws with the available names listed |
| Errors | A throwing module is reported as `module "util": <message>` |
| Reset | The module cache is cleared with the run, never shared across Plays |
| Limit | Modules are **synchronous** — no top-level `await` inside one |

## Collision resolution

```js
pushApart(self, "Wall");                        // split the overlap 50 / 50
pushApart("Player", "Wall", { solidB: true });  // Wall stays put, Player takes it all
resolveCollisions();                            // run the solver now, returns pairs fixed
setSolid("Crate", true);                        // pin an object at runtime
```

Detection always told you *that* two things touched; `pushApart` moves a pair apart
along the axis of least penetration and returns the applied `{ dx, dy }`.

The **automatic solver** runs every frame, after physics and before your scripts,
over objects that opted in from the Inspector: **Resolve collisions** makes a body
movable, **Solid** makes it immovable (and opts it in). It uses an AABB broad phase
and a per-frame pair budget, so a few dozen bodies are free and hundreds stay
usable. It does not rest objects on each other or handle slopes — it pushes them
apart.

## Tilemaps

```js
setTile("Level", 4, 2, 7);      // paint cell column 4, row 2 with tile 7
setTile("Level", 4, 2, -1);     // erase it
tileAt("Level", 4, 2);          // '7', '' for empty, null out of bounds
```

A tilemap is a grid of tile indices into an image sheet (`sheetCols` says how many
tiles across the sheet). Tiles are visuals: give the tilemap a Hitbox, or place
hitbox objects, if a level should block movement.

## Prefabs

```js
spawnPrefab("Turret", { x: 320, y: 200 });   // fresh instance of the template
spawnPrefab("Turret", { x: 0, y: 0, tags: "enemy" });
```

Prefabs are edited in the Inspector (Save as prefab / Update from prefab) and
stored in the project, so an export carries them.

## Debugger

```js
pauseGame();   // freeze simulation (rendering, HUD and input keep working)
resumeGame();
isPaused();
```

Breakpoints are editor-side: type an expression in the play view's **Debug**
panel (`HP <= 7`, `Score > 10 && mouse.down`) and the run freezes on the frame it
becomes true, with the hit recorded. The expression sees every variable by name
plus `mouse`, `time`, `paused` and `objects`.

Each breakpoint row has an enable checkbox (disable without deleting), a hit count
and can be removed. By default a breakpoint fires **once** and then removes
itself; `addBreakpoint(expr, label, { once: false })` keeps it armed so it pauses
every time the condition holds. The last five hits are kept.

The **Watch** list evaluates expressions live while the game runs — `HP * 2`,
`objects`, `time > 10` — up to eight per project, remembered across reloads. A
typo shows its error inline instead of breaking the run. The **Signals** list below
it shows every live signal with its listener count and can fire one with an
optional payload.

There is deliberately no line-level stepping: scripts compile to functions, so
there is no line to stop on and no call stack to show.

In the editor the same thing is the pause button, **Shift+P**, and **F10** to step
one frame at a time; a HUD in the Game view shows fps (or *paused*), object count,
script count, variable count and run time.

---

## Timers

```js
timerStart("Clock");  timerStop("Clock");
timerSet("Clock", 30);        // absolute
timerChange("Clock", -5);     // relative
timerReset("Clock");          // back to the starting value, stopped
obj("Clock").seconds;         // read live
```

Timer objects display `m:ss`, can count **down** or run as a **stopwatch**, and
fire an **When timer ends** script child at zero. Set them from the Inspector,
from code, or from Blocks → Timer.

---

## Scenes

Every object has a **Scene** field. Scenes have their own name, size and
background (160×120 up to 8192×8192).

```js
gotoScene("Room 2");     // switches size, background and visible objects
currentScene();          // "Room 2"
nextScene();             // in project order, wraps
previousScene();
view();                  // { width, height, worldWidth, worldHeight, scene, scenes }
```

Objects with **Persist** ticked travel across scene changes — use it for the
player, HUD and game brain. Everyone else is hidden when their scene is not
active, and shown again on return.

---

## Camera and particles

The camera is a viewport into a larger world (Settings → World width/height; `0`
means "same as the view"). Objects outside the view are culled automatically.

| Call | Does |
|---|---|
| `cam.follow("Hero", 8)` | Track an object with smoothing (higher = snappier). Accepts a name or handle. |
| `cam.unfollow()` | Stop tracking |
| `cam.moveTo(x, y)` | Jump the camera |
| `cam.shake(12)` | Add decaying shake |
| `cam.x` / `cam.y` | Read **or write** the camera position |
| `cam.persp(800)` | CSS perspective for `z`/`rotX`/`rotY` object transforms |
| `emit(x, y, 14, { color: "#ffd76e", speed: 140, life: 0.5, gravity: 300, size: 6, square: true })` | One-shot burst in world coordinates |
| `view()` | Current view + world size and scene list |

Parallax: move a background layer by `cam.x * 0.35`. HUD: reposition labels to
`cam.x + n` each frame.

Particles are pooled DOM dots with a **hard cap of 260** across the game — when
the cap is reached, new particles are dropped rather than slowing the frame.

---

## Sound

```js
beep(440, 80);            // frequency Hz, duration ms — synthesized, no files
play("jump", 0.8);        // imported sound asset (Assets → Import Sound), volume 0–1
```

`play()` uses an asset by name; importing the same file twice keeps one copy.
There is no mixer, panning or streaming yet.

---

## Saving data

Saves go to `localStorage`, per project, and survive closing the tab.

```js
save("best", { score: get("Score"), level: 3 });  // any JSON value
const data = load("best");                        // null when absent
if (hasSave("best")) log("welcome back");
clearSave("best");
```

Use them for high scores, settings and checkpoints. They are **not** encrypted
and not synced — a different browser is a different save.

---

## Math and randomness

| Call | Returns |
|---|---|
| `rand(1, 6)` | Float in range |
| `randInt(1, 6)` | Integer, inclusive |
| `chance(0.25)` | `true` about 25% of calls |
| `pick(["a", "b", "c"])` | One random element |
| `clamp(v, 0, 100)` | Value pinned to the range |
| `len(x)` | `.length` or 0 |

Plain JavaScript math works everywhere: `Math.abs`, `Math.floor`, `Math.min`,
`Math.PI`, string methods, array methods. Lua scripts get `math.*`, `string`
concatenation via `..`, and `table.insert/remove` — see [lua.md](lua.md).

---

## Console and errors

| Call | Goes to |
|---|---|
| `log(...)` | Console tab (Lua `print` maps here) |
| `warn(...)` | Console, orange |
| `error("msg")` | Throws — caught by the script guard |
| `pcall(fn)` | `[true, result]` or `[false, error]`, never throws |

Error behaviour:

- A synchronous throw or rejected promise is reported with the script name and hook.
- An **Every frame** script that fails 5 frames in a row is **disabled** — the game keeps running, and the Console explains how to re-arm it (Reset).
- Errors include a plain-language "try this" hint next to the technical message.

---

## Flow

```js
await wait(1.5);   // pause only this script
restart();         // replay from On start (game-over screens)
```

`restart()` rebuilds the runtime state: variables return to their starting
values, destroyed objects come back, the scene resets.

---

## Patterns

**State machine** — one Game script, no events:

```js
if (get("State") === "menu" && pressed("enter")) set("State", "play");
```

**Enemy spawner with a difficulty ramp** (Game → On update):

```js
self._t = (self._t || 0) - dt;
if (self._t <= 0) {
  self._t = Math.max(0.2, 1 - time * 0.01);
  const e = spawn("shape", { x: rand(0, 900), y: -30, w: 30, h: 30 });
  e._vy = rand(100, 200) + time;
}
for (const o of objects()) {
  if (!o._vy) continue;
  o.y += o._vy * dt;
  if (o.y > 560) destroy(o);
}
```

**Collision response:**

```js
const p = obj("Player"), coin = obj("Coin");
if (touching(p, coin)) { add("Score", 1); destroy(coin); emit(coin.x, coin.y, 10); }
```

**HUD pinned to the camera:**

```js
// Game → On update
obj("HUD").x = cam.x + 20;
obj("HUD").y = cam.y + 20;
```

**Shop button** — set **Cost variable** + **Cost amount** in the Inspector, then:

```js
// On click
add("Speed", 1);
setText("Msg", "Upgraded!");
```

The engine checks the cost, deducts it, and skips the script (firing *When
unaffordable*) if the player is short.

---

## Performance

- Cache handles in hot loops: `self.ball = obj("Ball")` in On create, then `self.ball.x += 10 * dt`.
- Prefer one Game **On update** script over 100 per-object update scripts.
- Keep particle counts modest; the cap is 260 for a reason.
- Avoid `Math.random()` inside loops that run every frame when you can use `chance()`.
- Setting a property repaints the frame once — batching your writes in one script is cheaper than spreading them across many.

---

## A to Z index

`add` · `beep` · `bring` · `cam` · `cancel` · `chance` · `changed` · `clamp` ·
`clearSave` · `clone` · `currentScene` · `decrease` · `destroy` · `dt` · `emit` ·
`error` · `get` · `gotoScene` · `hasSave` · `hide` · `hitbox` · `increase` · `key` · `len` ·
`load` · `log` · `mouse` · `moveBy` · `moveTo` · `multiply` · `nextScene` · `obj` ·
`objects` · `other` · `pcall` · `pick` · `play` · `pointIn` · `pressed` · `previousScene` ·
`rand` · `randInt` · `restart` · `save` · `self` · `set` · `setColor` · `setHitbox` ·
`dragging` · `fire` · `frameCount` · `frameOf` · `isPaused` · `nextFrame` · `objectAt` ·
`resolveCollisions` · `setSolid` · `setTile` · `spawnPrefab` · `tileAt` ·
`off` · `on` · `pauseGame` · `playAnim` · `pointer` · `pointerCount` · `prevFrame` · `pushApart` ·
`resumeGame` · `setFrame` · `stopAnim` ·
`setOpacity` · `setProperty` · `setSize` · `setText` · `setTextColor` ·
`setVideo` · `show` · `spawn` · `subtract` · `tagged` · `time` · `timerChange` ·
`timerReset` · `timerSet` · `timerStart` · `timerStop` · `toggleVar` ·
`toggleVisible` · `touching` · `vars` · `view` · `wait` · `warn`
