# Cheat sheet

One page. Everything you reach for daily.

## Run it

```bash
start.bat                          # Windows: serves on 127.0.0.1:8000 and opens the browser
python3 -m http.server 8000        # macOS / Linux
```

Never open `index.html` from disk — ES modules need HTTP.

## Editor

| Keys | Action |
|---|---|
| `Ctrl+S` | Save now |
| `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` | Undo / redo (60 snapshots) |
| `Ctrl+C` `Ctrl+X` `Ctrl+V` `Ctrl+D` | Copy / cut / paste / duplicate |
| `Delete` | Delete selection |
| `Ctrl+G` / `Ctrl+Shift+G` | Group / ungroup |
| `Ctrl+L` | Lock / unlock |
| `Arrows` / `Shift+Arrows` | Nudge 1 px / 10 px |
| `Esc` | Deselect |
| `Ctrl+Space` | Suggestions in a script tab (also open by typing 2 letters) |
| `Alt` + drag | Bypass snapping |
| Wheel / `Shift`+wheel | Zoom at cursor / pan |
| Middle-drag | Pan |
| `F2` | Show / hide every hitbox (works in Play too) |

## Hooks

`init` On create · `update` Every frame · `click` On click · `hover` / `unhover` ·
`enter` / `exit` (trigger zones) · `timer` When timer ends · `purchase` / `broke`
(buttons). Game-level: On start, On update, On click, On key, On scene.

## Scope

`self` object (or Game brain) · `other` event subject · `dt` seconds per frame ·
`time` seconds since Play · `cancel()` in On click · `cam` · `mouse`.

## Variables

```js
set("Coins", 50)      get("Coins")        add("Coins", 10)     subtract("HP", 5)
multiply("Power", 2)  increase("Level")   decrease("Lives")    toggleVar("Paused")
changed("Coins")      vars()              // set() creates the variable if missing
```

Display with `{{Coins}}` in text, a **counter**, or a **progressbar**.

## Signals & modules

```js
on("hit", fn, { priority: 10 })   once("game-over", fn)   off("hit", fn)
fire("hit", 3)                    signalCount("hit")      signals()

const util = require("util")      // Modules tab → exports.double = n => n * 2
```

Higher priority runs first; `once` can never fire twice; a listener that throws is
reported and the rest still run. Modules run once per Play and may require each
other (synchronously — no top-level `await`).

## Objects

```js
obj("Ball")                 objects()             tagged("enemy")
spawn("shape", {x: 40, y: 0, w: 30, kind: "ellipse"})
destroy("Bullet")           clone("Star")         // clone keeps scripts
obj("Ball")._vy = 200       // custom state lives on the object
```

## Look & text

```js
hide("Ball")  show("Ball")  toggleVisible("X")

// widgets & zones (3.14): they write variables, you read them
get("SpeedChoice")     // dropdown/listbox/radio write the option index
get("MoveX"), get("MoveY")   // joystick, unit circle
obj("Gust").enabled = false  // a zone without deleting it
setText("Label", "Score " + get("Score"))
setSize("Ball", 80, 80)     setOpacity("Ghost", 0.4)
setColor("Btn", "#ff5555")  setTextColor("Lbl", "#fff")
setProperty("Ball", "rotation", 45)          // any property by name
setVideo("TV", "https://youtu.be/…")         // or an imported video name
bring("Ball")                                 // top layer
```

## Motion & physics

```js
moveTo("Ball", 100, 200)   moveBy("Ball", 10, 0)
touching("A", "B")              // shape-aware: circles + polygons
touching("A", "B", "boxes")     // legacy axis-aligned box test
hitbox("Boss")                  // { shape, kind, width, height, points… }
pointIn("Boss", mouse.x, mouse.y)
setHitbox("Boss", { shape: "circle", w: 60, h: 60 })
setHitbox("Car", { w: 80, h: 40, offsetY: 10, rotate: true })
```

Inspector fields, no code: **Gravity** (px/s²) · **Vel X/Y** · **Bounce** ·
**Rotation** · **Z / RotX / RotY** (3D look with `cam.persp()`).

**Hitbox** (Inspector): shape auto/box/circle/polygon · Hit W/H (0 = full size) ·
Off X/Y · Rotate with object. Defaults follow the art — stars and triangles
already collide as their outline.

## Input

```js
key("arrowleft")    pressed("space")    mouse.x   mouse.y   mouse.down
```

Key names: `a`–`z`, `0`–`9`, `space enter escape tab shift control alt arrowup
arrowdown arrowleft arrowright`.

## Timers

```js
timerStart("Clock")   timerStop("Clock")   timerSet("Clock", 30)
timerChange("Clock", -5)   timerReset("Clock")   obj("Clock").seconds
```

## Scenes

```js
gotoScene("Room 2")   currentScene()   nextScene()   previousScene()
view()                // { width, height, worldWidth, worldHeight, scene, scenes }
```

Tick **Persist** on objects that should travel between scenes (player, HUD).

## Camera & particles

```js
cam.follow("Hero", 8)   cam.unfollow()   cam.moveTo(x, y)   cam.shake(12)
cam.x   cam.y           cam.persp(800)
emit(x, y, 14, { color: "#ffd76e", speed: 140, life: 0.5, gravity: 300, size: 6 })
```

World size lives in Settings → World width/height (`0` = same as the view).
Particles are capped at 260 for the whole game.

## Sound

```js
beep(440, 80)        play("jump", 0.8)
```

## Saves

```js
save("best", { score: 120 })   load("best")   hasSave("best")   clearSave("best")
```

`localStorage`, per project, survives closing the tab.

## Math & randomness

```js
rand(1, 6)   randInt(1, 6)   chance(0.25)   pick(["a","b"])   clamp(v, 0, 100)   len(x)
```

## Console & flow

```js
log(...)   warn(...)   error("msg")   pcall(fn)   await wait(1.5)   restart()
```

## Blocks categories

Motion · Looks · Sound · Events · Control · Operators · Sensing · Variables ·
Timer · Scene · Data · Camera — **153 blocks** in total.

The palette has a **search box** that filters across every category at once.

Newest picks (all generate plain API calls):

| Category | Blocks |
|---|---|
| Motion | `set rotation of … to …°` · `turn … by …°` · `move by x/y` · `set gravity` · `set bounce` · `make … point towards …` · `set <property> of … to …` |
| Looks | `toggle visibility` · `set text color` · `send to back` · `create a <shape> … tag …` · `delete every object tagged` · `set hitbox to …` |
| Control | `stop this script` · `log … to the console` |
| Variables | `multiply … by …` |
| Operators | `smaller/larger of` · `to the power` · `square root` · `sin` · `cos` (degrees) · `chance N%` · `pick random from A or B` · `keep between min and max` |
| Sensing | `<prop> of <object>` · `distance from A to B` · `number of objects` · `number of objects tagged` · `mouse over …?` · `camera x/y` |
| If-conditions | `mouse over <object>` · `chance N%` |

Every block script shows its generated JavaScript in the **Code** tab.

## Lua quick map

`local x = 5` · `if a then … end` · `for i = 1, 10 do … end` ·
`for v in ipairs(t) do … end` · `a .. b` (concat) · `#t` (length) ·
`print(x)` → `log` · `nil` → `null`. Tables are **0-indexed** once compiled.
See [lua.md](lua.md).

## Limits

100 projects · 60 undo · 260 particles · 8192×8192 max scene ·
8 MB images/sounds · 12 MB video · 1024 px image downscale · 300 objects
rendered in the Explorer before "Show all" · single-player only.

## Gotchas

- Never name a variable or function after an API command (`get`, `obj`, `time`…).
- `dt` is mandatory for movement; `time` is for pacing.
- Handles are live proxies — writing a property repaints, reading is free.
- `changed()` must be checked *after* the code that changes the value.
- A failing *Every frame* script disables itself after 5 frames; press Reset to re-arm.
- `set()` creates variables; `get()` throws on a name that does not exist yet.
- Ellipses collide as circles; rotated objects keep box hitboxes.
- Exports use `new Function` — strict CSP hosting needs `unsafe-eval`.
