# Limitations, guarantees & lessons

*Applies to v3.17 (December 2026).* This page is the boundary of the
engine: hard numbers, what it deliberately cannot do, the scripting checklist
that drove development, and the mistakes that shaped the codebase.

**Contents:** [Hard limits](#hard-limits-copied-from-source) ·
[Rendering & runtime](#rendering--runtime-limits) ·
[55-point checklist](#the-55-point-scripting-checklist) ·
[Guarantees](#design-guarantees) · [Security](#security-notes) ·
[Lessons](#lessons-learned)

Release history lives in [CHANGELOG.md](../CHANGELOG.md); bug-level detail lives
in [BUGFIX-LOG.md](BUGFIX-LOG.md); future work lives in [roadmap.md](roadmap.md).

## Hard limits (copied from source)

| Limit | Value | Where it comes from |
|---|---|---|
| Projects per browser profile | **100** | `js/dashboard.js` (`MAX_PROJECTS`) |
| Undo history | **60 snapshots** by default, 10–500 as a preference | `js/history.js`, `js/editor/prefs.js` (`undoDepth`) |
| Scene size | **160×120 → 8192×8192** px | `js/model.js` (`normalizeProject`) |
| Particle cap (all emitters + bursts) | **260** | `js/runtime/runtime.js` (`spawnParticle`) |
| Image / sound import | **8 MB** each | `js/editor/assets.js` |
| Video import | **12 MB** | `js/editor/assets.js` |
| Image downscale on import | longest side **≤1024 px** | `js/editor/assets.js` |
| Explorer rendering | first **300** loose objects, then "Show all" (search ignores the cap) | `js/editor/hierarchy.js` |
| Tilemap size | up to **128 × 128** cells | `js/model.js` (`normalizeObject`) |
| Tile brush palette | **64** tiles shown at once | `js/editor/inspector.js` |
| Collision solver budget | **600** pair checks per frame, AABB broad phase | `js/runtime/runtime.js` (`resolveAllCollisions`) |
| Animation frames per object | no cap, but each frame is an image asset (8 MB each on import) | `js/model.js`, `js/editor/assets.js` |
| Canvas zoom | **10 % – 600 %**, any whole percent (typed) | `js/editor/workspace.js` (`ZOOM_MIN`/`ZOOM_MAX`) |
| Game speed | **0.25× – 2×** in the dialog, clamped to 0.05–4 on load | `js/editor/editor.js`, `js/model.js` |
| Largest time step | **0.004 s – 0.5 s** (default 0.1 s) | `js/model.js` (`maxDt`) |
| Frame cap | **0 (uncapped) – 240 fps** | `js/runtime/runtime.js` (`startLoop`) |
| Ready-made objects / snippets | **43** presets in 6 categories, **134** snippets in 14 | `js/editor/presets.js`, `js/editor/snippets.js` |
| Custom modules | **40** per project, **synchronous** (no top-level `await`) | `js/model.js`, `js/runtime/runtime.js` (`requireModule`) |
| Breakpoints / watches | `once` by default, hit history keeps **5**; up to **8** watch expressions, persisted per project | `js/runtime/debugger.js`, `js/editor/editor.js` |
| Object types (3.14) | **45** placeable types (15 base + 30 new) plus the editor-only Folder | `js/model.js` (`TYPE_DEFS`), `js/object-kinds.js` |
| Widget options | **24** entries per dropdown/listbox/radio, **40** characters each | `js/object-kinds.js` (`MAX_OPTIONS`) |
| Built-in icons | **74** glyphs for the Icon object | `js/icons.js` (`ICON_NAMES`) |
| Editor preferences | **13**, stored per browser (never inside the project) | `js/editor/prefs.js` (`PREF_DEFS`) |

## Measured performance (not claimed)

Game logic is cheap; the DOM is the ceiling. Both halves are measured, not guessed.

**Logic** — `node tools/bench.mjs`, Node 22, synthetic scenes, 1,500 frames after a
300-frame warm-up:

| Work per frame | 100 bodies | 500 bodies | 2,000 bodies |
|---|---|---|---|
| gravity + velocity integration (`physics.js`) | 0.0006 ms | 0.0033 ms | 0.013 ms |
| collision solver, AABB broad phase (`collision.js`) | 0.063 ms | 0.198 ms | 0.859 ms |
| particles at the 260 cap (`particles.js`) | — | — | 0.004 ms |

These move ±10% run to run and they are a laptop-class Node process, not your
browser — treat them as an order of magnitude, or re-run the command for your number.

**Rendering** — `benchmark.html`, real browser, three-second window, page's own frame
counter, tab in the foreground:

| Scene | DOM nodes | Measured | Verdict |
|---|---|---|---|
| 2,000 moving sprites | 2,003 | **37.1 fps** (118 frames / 3.18 s) | playable, visibly short of 60 |

That pair of tables is the whole story of this engine's ceiling: **2,000 bodies of
simulation cost ~0.9 ms per frame; drawing the same 2,000 costs ~27 ms.** The DOM is
roughly thirty times more expensive than the physics and the solver, which is why
effort goes into node count rather than into optimising the loop.

Two details from that run:

- The runtime's own HUD read **41 fps** while the page counted **37.1**. The HUD
  averages 500 ms windows and lags on a scene this heavy; the page's whole-window
  count is the number to trust, and the HUD is for a glance during play, not for
  benchmarks.
- 2,000 sprites ÷ 26.9 ms ≈ 13.5 µs per node, which puts a 60 fps budget at roughly
  **1,200 DOM nodes**. That is arithmetic from one data point, not a promise — rows
  for 500 / 1,000 sprites and the 1,200-cell tilemap get added when someone measures
  them. This table only ever contains pasted results.

Node counts you can predict from the source: one element per object, one element per
*painted* tile (a 40×30 map is 1,200), one pooled div per live particle (capped at 260,
dropped beyond), plus the stage and world wrappers.

Reproduce any of this:

```bash
node tools/bench.mjs          # logic, no browser
# rendering: open benchmark.html (or benchmark.html?scene=2000) in a browser
node tools/page-check.mjs     # proves that page still works
```

## Rendering & runtime limits

- **DOM nodes, not canvas/WebGL.** Every object is an element. A few hundred moving
  objects are comfortable; **2,000 measured 37 fps** (above). Static scenes are cheap
  because the renderer diffs instead of rebuilding.
- **Blocks are one vertical stack per hook.** There are no custom blocks, no
  loops over object lists and no nested reporter editing — a reporter has to be
  typed (or dragged) into a value field. Anything past that is a *Code* tab away,
  and the generated JavaScript is plain enough to continue by hand.
- **Hitboxes are shapes, not meshes.** Ellipses collide as circles, the six
  clipped kinds as their exact outline, everything else as a box. Rotation is
  opt-in per object (`hitboxRotate`), so a rotated sprite keeps an upright
  hitbox until you ask for it. There is no per-pixel collision and no convex
  decomposition — a star's outline is exact, but two stars do not push each
  other apart, they only report overlap.
- **Box culling only** with the camera — rotated objects cull by their box.
- **Particles are pooled DOM divs**, capped at 260; beyond that new particles are
  dropped rather than slowing the frame.
- **Background tabs freeze the loop.** `requestAnimationFrame` stops when a tab is
  hidden — correct browser behaviour, but it means a hidden preview runs zero
  frames.
- **`wait()` inside per-object scripts** cannot be cancelled by a quick
  stop/start; game-level waits end with the runtime.
- **One pointer.** Touch is mapped onto `mouse.x/y/down`; there is no multitouch,
  pinch or rotate gesture support.
- **Audio** is WebAudio beeps plus imported files — no mixer, panning, effects or
  streaming.
- **Exports inline everything.** Asset-heavy games produce large single files.
- **No networking.** No multiplayer, leaderboards or cloud saves.
- **Widgets are drawn, not native.** A dropdown is a box that cycles its options on
  click — there is no OS popup menu, no keyboard navigation inside a listbox and no
  scrollbar on a long list (use `rowHeight` or fewer rows). `textarea` is a real
  `<textarea>` (`Tab` inserts focus, not a tab character).
- **Zones only push physics.** Wind, conveyors, ladders, springs and magnets act on
  objects with `gravity` — a static shape is never moved, so "conveyor" means
  velocity, not literal transport of decoration. There are no slopes, no friction
  and no momentum transfer between bodies.
- **Ladders follow key names, not a controller map.** `W`/`↑` climb, `S`/`↓` descend;
  rebinding keys means an `onUpdate` script instead.
- **Teleport matches by object name** (one target, no scene travel). Crossing scenes
  is still `gotoScene()`.
- **A dial is a 270° knob** with a fixed dead gap at the bottom; the value pins to
  the nearest end there instead of wrapping.
- **Duplicate ids in a hand-edited file** are reset by `normalizeObject`, so an
  unknown widget type from a newer version renders as an empty box rather than a
  crash.
- **Play-mode helpers are preferences, not project settings.** The HUD, Debug panel,
  click/event logging, the on-screen error bar and the hitbox start state live in
  Settings → Editor and are stored per browser, so they never travel into an export.
  They default to the old behaviour (everything on except hitboxes); turning them off
  hides the UI, it does not stop the runtime from recording errors in the console.
- **A debug panel that is switched off cannot be opened mid-run.** Re-enable it in
  Settings and press Play again — there is no in-game hotkey for it.
- **Saves fall back through three tiers** (IndexedDB → localStorage → memory).
  Only the memory tier loses work on a reload; the save label and
  `isPersistent()` / `storageWarning()` report the active tier. Records written
  while browser storage was blocked are recovered into IndexedDB the next time it
  opens.
- **The real-browser record is one headless Chromium run** (`tools/smoke.mjs`,
  2026-12-18: 8/8 checks, the tab-switch check skipped because headless keeps every
  page visible). The five-device matrix in `docs/CROSS-BROWSER.md` is still open —
  nothing here claims Firefox, Safari or phone hardware has been exercised.

## The 55-point scripting checklist

The list that drove the scripting system, with today's status.

| # | Feature | Status | Notes |
|---|---|---|---|
| 1 | Variables | ✅ | `local x = 5` / `let x = 5`; game variables via `get`/`set` |
| 2 | Constants | ✅ | `const` (JS); Lua has no `const` — use a naming convention |
| 3 | Numbers | ✅ | Floats and ints, full operator set, `math.*` in Lua |
| 4 | Strings | ✅ | Quotes, `..` concat (Lua), `+` and templates (JS) |
| 5 | Booleans | ✅ | `true` / `false` / `nil` |
| 6 | Arrays | ✅ | Lua `{1,2,3}` → JS arrays |
| 7 | Lists | ✅ | `table.insert`, loops, `.length` / `#` |
| 8 | Dictionaries | ✅ | `{k = v}` → JS objects |
| 9 | Operators | ✅ | `+ - * / == ~= and or not < <= > >=` |
| 10 | Math operations | ✅ | Operators + `math.ceil/floor/abs/sqrt/min/max` + `clamp/pick/rand/randInt/chance` |
| 11 | Conditions | ✅ | `if / elseif / else / end` |
| 12 | Loops | ✅ | `while`, numeric `for`, `for … in ipairs/pairs`, `repeat … until` |
| 13 | Functions | ✅ | Named and anonymous |
| 14 | Return values | ✅ | Single value — return a table when you need more |
| 15 | Comments | ✅ | `--`, `--[[ ]]`, `//`, `/* */` |
| 16 | Object references | ✅ | `obj("Name")`, `objects()`, `tagged()`, `self` |
| 17 | Object properties | ✅ | Read/write live: `self.x`, `obj("Ball").bg` |
| 18 | Object creation | ✅ | `spawn("shape", {…})` returns a live handle |
| 19 | Object deletion | ✅ | `destroy("Name")` / `destroy(handle)` |
| 20 | Object cloning | ✅ | `clone("Ball")` — deep copy including scripts |
| 21 | Event handling | ✅ | Script hooks + the visual Events panel |
| 22 | Button click events | ✅ | On click, `cancel()`, cost/purchase system |
| 23 | Hover events | ✅ | On hover / On unhover, hit-tested (survive physics rebuilds) |
| 24 | Game start events | ✅ | Game → On start |
| 25 | Game update events | ✅ | Game → On update (`dt`, `time`) |
| 26 | Value changed events | ✅ | `changed("Var")` edge check |
| 27 | Custom events | ✅ | `on("name", fn)` / `fire("name", value)`; listeners drop on Reset |
| 28 | Signals | ✅ | `SignalBus` (`js/runtime/signals.js`): priority order, `once`, listener counts, a fire history; the play Debug panel lists every signal and can fire one with a payload |
| 29 | Timers | ✅ | Timer objects, `timerStart/Stop/Set/Reset/Change`, `seconds` |
| 30 | Delays | ✅ | `wait(1.5)` / `await wait(1.5)` — pauses only that script |
| 31 | Random numbers | ✅ | `rand`, `randInt`, `chance`, `pick` |
| 32 | Animations | ✅ | Frame lists with `playAnim`/`setFrame` + code-driven lerps; no strip slicing |
| 33 | Sound playback | ✅ | `play("asset")` + `beep()` synth |
| 34 | UI manipulation | ✅ | Every object is UI: `setText/setColor/move/hide/spawn` |
| 35 | Text manipulation | ✅ | Full JS string methods |
| 36 | Color manipulation | ✅ | `setColor` / `setTextColor`, any CSS colour |
| 37 | Visibility control | ✅ | `visible`, `hide/show/toggleVisible` |
| 38 | Position control | ✅ | `x/y`, `moveTo/moveBy` |
| 39 | Size control | ✅ | `w/h`, `setSize` |
| 40 | Scene management | ✅ | Per-object Scene field, per-scene size and background |
| 41 | Scene switching | ✅ | `gotoScene/currentScene/nextScene/previousScene` |
| 42 | Data saving | ✅ | `save("slot", data)` → localStorage, per project |
| 43 | Data loading | ✅ | `load("slot")`, `hasSave("slot")`, `clearSave("slot")` |
| 44 | Persistent variables | ✅ | Via save slots (plus `persist` objects across scenes) |
| 45 | Script communication | ✅ | Shared variables, `obj("Other")._state`, Game brain object |
| 46 | Debug printing | ✅ | `log()` → Console (Lua `print` maps to it) |
| 47 | Warnings | ✅ | `warn()` → Console (orange) |
| 48 | Error handling | ✅ | `try/catch`, Lua `pcall`/`error`; failing update scripts auto-disable |
| 49 | Custom modules | ✅ | `require("name")` over `project.modules` (Modules tab): cached per run, modules can require each other, circular and missing requires report a readable error. Synchronous — no top-level `await` in a module |
| 50 | Autocomplete | ✅ | Opens itself after two letters (or `Ctrl+Space`): API signatures, your variables, objects, modules and snippets, each with its kind and a one-line signature; accepting `setText` leaves the caret inside the parentheses |
| 51 | Syntax highlighting | ✅ | Real tokenizer, JS **and** Lua |
| 52 | Code suggestions | ✅ | The same suggestion list inserts real code (`get("Score")`, `require("util")`, whole snippets), plus 134 snippets in a searchable panel |
| 53 | Script debugger | ✅ | Pause/step, live HUD (fps, objects, scripts), console, a watch-expression editor (up to 8, persisted per project) evaluated against the breakpoint scope. Still **not** line-level stepping: scripts compile to functions |
| 54 | Breakpoints | ✅ | Conditional breakpoints with enable/disable, hit counts, hit history and an opt-out of the fire-once default; hits pause the loop and report where |
| 55 | Documentation | ✅ | `docs.html` + this folder, verified against source |

## Design guarantees

What you can rely on, and what you cannot.

- **No dependencies, no build step.** Nothing is fetched at runtime except the
  assets you import. The app works offline and from a plain static server.
- **Three paths or it doesn't ship.** A feature must work in the editor canvas,
  in Play, and in the exported `.html`. This is why `render.js` is shared.
- **Your projects are local.** IndexedDB, no account, no sync. If IndexedDB
  cannot open (strict private mode, blocked storage, a corrupt database), the
  studio keeps working in **memory for the rest of the session** — every read and
  write goes to the same place, so a project can never be written to memory and
  then read back from a stale database copy. `storageWarning()` is what the UI
  reads to warn you; a reload loses that work, and an aborted transaction (quota,
  eviction) rejects instead of leaving autosave waiting forever.
- **Your games are yours.** MIT — export, sell, modify, no attribution required.
- **Not a security boundary.** Project scripts run in the page context via
  `new Function`. Only import projects from people you trust.
- **Not a multiplayer engine.** Ever, unless the whole "offline, no account"
  design is deliberately abandoned.

## Security notes

- `serve.ps1` binds to `127.0.0.1` only, sends `Cache-Control: no-store`, and
  rejects path traversal (403), `.git` paths (404), drive-letter/colon paths and
  NUL bytes (400). URL-encoded and double-encoded traversal were tested.
- Video embeds are allowlisted (YouTube, Vimeo, direct `.mp4/.webm`, imported
  files); anything else is rejected before an iframe is created, and embeds are
  sandboxed.
- Project import spreads objects with `{...raw}`, which keeps `__proto__` as an
  inert own property. No global prototype-pollution vector was found in an audit;
  the behaviour is documented rather than papered over.
- Scripts use `new Function`, so hosting an export on a strict CSP requires
  `script-src 'unsafe-eval'`.

## Lessons learned

**The documentation incident (v2.4).** An earlier Handbook documented
`collide()`, `hits()`, `onGround()`, `vel()` and `print()` in JavaScript — none of
which exist. They were written from memory. Since then every API name is dumped
from the runtime's own `scriptApi` object and every hook payload is probed live.
The rule for this repo: **if it is in the docs, it is in `runtime.js`.**

**Test the way the player plays.** The first headless harness pumped frames and
synthesized input, which hid a bug where `pressed("space")` never fired because
the browser reports the spacebar as `" "`. Dispatching real keyboard and pointer
events is the only reliable verification. A second lesson: a harness must never
pre-create state the engine is supposed to create — pre-initializing `mouse`
hid a frame-one crash that users hit immediately.

**Version control for templates was not enough.** Fixing a game template did not
fix projects already saved from the broken version. Since templates were removed
(v2.0) the lesson still applies to every stored project migration:
`normalizeProject` upgrades data, it does not re-create it.

**Background tabs are not broken, they are paused.** `requestAnimationFrame`
stops when a tab is hidden; several "the game froze" reports were a paused tab,
not an engine bug.

**Undo is a snapshot stack.** Every commit stores a full project JSON, so undo is
exactly reversible and costs memory proportional to project size — 60 snapshots
is the compromise.

## Where these numbers come from

Limits and capabilities on this page are read from the source, not remembered:
`js/model.js` (scenes, defaults), `js/dashboard.js` (project cap),
`js/history.js` (undo), `js/editor/assets.js` (asset caps and downscaling),
`js/editor/hierarchy.js` (Explorer windowing), `js/runtime/runtime.js` (API,
particles, loop, physics), `js/runtime/luac.js` (Lua subset).
