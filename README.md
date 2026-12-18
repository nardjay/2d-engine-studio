<p align="center">
  <img src="docs/banner.svg" alt="2D Engine Studio — make and play 2D games in your browser" width="100%">
</p>

<p align="center">
  <img alt="version 3.16" src="https://img.shields.io/badge/version-3.16-7ad0ff?style=flat-square">
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-c78bff?style=flat-square">
  <img alt="zero dependencies" src="https://img.shields.io/badge/dependencies-0-3ddc84?style=flat-square">
  <img alt="no build step" src="https://img.shields.io/badge/build-none%20required-3ddc84?style=flat-square">
  <img alt="140 regression tests" src="https://img.shields.io/badge/regression%20tests-140-ffd76e?style=flat-square">
</p>

<h3 align="center">A game engine that is just a folder of JavaScript.</h3>

<p align="center">
  Visual scene editor · Scratch-style Blocks · JavaScript &amp; Lua · one-file HTML export<br>
  <b>No install. No build step. No account. No dependencies. Works offline.</b>
</p>

<p align="center">
  <a href="https://nardjay.github.io/2d-engine-studio/"><b>▶ Open the studio</b></a> ·
  <a href="https://nardjay.github.io/2d-engine-studio/examples/"><b>🎮 Play four games (live)</b></a> ·
  <a href="https://nardjay.github.io/2d-engine-studio/index.html?example=sky-hop&embed=1"><b>🕹️ Sky Hop, one click</b></a>
</p>

<p align="center">
  <img src="docs/demo.gif" alt="Sky Hop running: a hero hops across ledges and collects a star" width="720">
</p>

<p align="center">
  <sub><b>Sky Hop</b>, played by the engine itself: every frame's motion comes from
  <code>js/runtime/physics.js</code> and the real collision solver running on
  <a href="examples/sky-hop.json"><code>examples/sky-hop.json</code></a>; the pixels are a flat
  illustration of that run, not a screen capture (there is no headless browser in this repo's
  dev setup). Regenerate with <code>node tools/make-demo-gif.mjs</code>.</sub>
</p>

<p align="center">
  <sub>The gallery above runs the real runtime in an iframe — a live game, not a recording.
  Same page: <a href="#-showcase-games">showcase games</a> below.</sub>
</p>

<p align="center">
  <a href="#-quick-start">Quick start</a> ·
  <a href="#-whats-inside">Repo map</a> ·
  <a href="#-documentation">Documentation</a> ·
  <a href="#-testing">Testing</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

## 🎮 Showcase games

Four complete games ship in [`examples/`](examples/) — each one a plain JSON project
with its objects and scripts intact, so you can open it, read it and change it.

| Game | What it proves | Controls |
|---|---|---|
| **[Sky Hop](examples/sky-hop.json)** — platformer | gravity, solid ledges, a timed jump, pickups, a finish line | ← → or A D, Space |
| **[Cookie Forge](examples/cookie-forge.json)** — clicker | variables, `{{variable}}` labels, a cost-bound button | click the cookie |
| **[Star Patrol](examples/star-patrol.json)** — top-down shooter | spawned bullets and enemies, tags, shape collision, lives | ← → or mouse, Space to fire |
| **[Catch the Star](examples/catch-the-star.json)** — starter | a timer, a counter and a game-over message in 8 objects | click the stars |

Open one with **`index.html?example=sky-hop`** (`&play=1` drops straight into Play,
`&embed=1` mounts only the runtime), or browse them at
[`examples/index.html`](examples/index.html) with a live preview. Every file is
checked by `node tools/verify.mjs` and played by the runtime suite on every push, so a
broken example fails the build instead of the visitor.

## ✨ Why this exists

Most 2D engines ask you to install an editor, learn an API, and trust a black box.
2D Engine Studio runs in the browser tab you already have, stores your project in
that browser, and ships games as a single `.html` file you can email to a friend.

Everything is hand-written ES modules — the renderer, the runtime, the editor, the
Lua compiler and the exporter. Open any file, read it, change the engine itself.

|  |  |
|---|---|
| 🎬 **A real scene editor** — drag, snap, align, group, layer, zoom at the cursor, multi-select, 60-step undo | 🧩 **Blocks that become code** — every block compiles to readable JavaScript; the generated code is yours to edit |
| ⚡ **Three ways to script** — Blocks, JavaScript and Lua, swappable per script tab | 🎥 **Camera, worlds, particles** — follow-cam with shake, worlds up to 8192×8192, pooled particles, 3D perspective |
| 💾 **Projects that survive refresh** — IndexedDB autosave, 100 projects, JSON backup import/export | 📦 **One-file export** — the project, runtime and assets inline into a single offline `.html` |
| 🖱️ **Mouse and touch** — the same `mouse.x/y/down` API reads fingers and pointers | 🎯 **Shape-accurate collision** — ellipses collide as circles, stars as their outline; shrink, offset or rotate any hitbox, `F2` to see them |
| 🛠️ **Honest engineering** — 140 regression tests, documented limits, a bug log that keeps its scars | 🧱 **Play mode is isolated** — editor shortcuts go inert while a game runs, and a crashing script disables itself instead of killing the game |
| 🔍 **Nothing hidden** — no `node_modules`, no build step; open `runtime.js` and change the engine | ⌨️ **Keyboard-first** — every command has a menu entry, and the everyday ones have shortcuts (`Space`, `F2`, `Ctrl+Z`, `Ctrl+G`) |

---

## 🚀 Quick start

**Windows** — double-click **`start.bat`**. It starts a tiny built-in server
(PowerShell, already on Windows) and opens <http://127.0.0.1:8000>.

**macOS / Linux** — serve the folder with anything:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open <http://127.0.0.1:8000>.

> **Do not open `index.html` from disk.** Browsers block ES modules on `file://`,
> so the app will look broken. Use `start.bat` or any static server.

Then:

1. **New Project** → name it.
2. Drag an object from the palette onto the canvas.
3. Add a script: **Explorer → + → Add Script**.
4. Press **▶ Play** in the Game tab.
5. Hit **Export** to download a standalone `.html`.

Full walkthrough: **[docs/getting-started.md](docs/getting-started.md)**.

---

## 🧠 Three ways to script

The same object can run Blocks, JavaScript and Lua scripts side by side.

| Language | Best for | Example |
|---|---|---|
| **Blocks** | Learning, quick prototypes | `when every frame → if key arrowleft → move x by -300 × dt` |
| **JavaScript** | Full control, no compile step | `if (key("arrowleft")) self.x -= 300 * dt;` |
| **Lua** | Lua fans, compact logic | `if key("arrowleft") then self.x = self.x - 300 * dt end` |

Every block script has a **Code** tab showing the JavaScript it generated — so
Blocks is a teaching tool, not a cage. Errors appear in the **Console** with the
technical message *and* a plain-language "try this" hint. A broken *Every frame*
script disables itself instead of killing the game.

Reference: **[docs/scripting-api.md](docs/scripting-api.md)** ·
**[docs/lua.md](docs/lua.md)** · **[docs/CHEATSHEET.md](docs/CHEATSHEET.md)**

---

## 🎮 A sample project that already works

Open **[`examples/catch-the-star.json`](examples/catch-the-star.json)** with
**`index.html?example=catch-the-star&play=1`** (or import it from the dashboard with
**Data → Import projects (.json)…**), press **Play** and click the star before the
timer runs out. The three bigger games live next to it — see [showcase games](#-showcase-games). It uses Blocks for clicks,
score, random movement, sound, timers and scene changes — a good first read.

---

## 📚 Documentation

| Document | What's in it |
|---|---|
| **[docs.html](docs.html)** | *The Handbook* — the full in-app manual, 22 chapters, verified against the source |
| [Getting started](docs/getting-started.md) | Open the app, build a scene, script it, ship it |
| [Object types](docs/objects.md) | Every object, every property, every quirk |
| [Scripting API](docs/scripting-api.md) | The complete runtime API, organized by task |
| [Lua guide](docs/lua.md) | What the Lua compiler supports — and what it doesn't |
| [Cheat sheet](docs/CHEATSHEET.md) | One page: commands, hooks, shortcuts, limits |
| [Architecture](docs/architecture.md) | How the engine is wired, and where to add a feature |
| [Cross-browser & mobile](docs/CROSS-BROWSER.md) | The smoke-test procedure, the risk table and the manual matrix |
| [Limitations](docs/limitations.md) | Honest hard limits, the 55-point scripting checklist, lessons learned |
| [Roadmap](docs/roadmap.md) | What's next, in priority order, and why it takes time |
| [Bug log](docs/BUGFIX-LOG.md) | Every bug hunt round, with reproduction notes |
| [Changelog](CHANGELOG.md) | Release history, newest first |
| [Docs index](docs/README.md) | Reading paths for players, tinkerers and contributors |

---

## 🗂️ What's inside

```
2d-engine-studio/
├── index.html            app shell (dashboard + editor)
├── docs.html             The Handbook — in-app documentation
├── css/styles.css        one stylesheet, no framework
├── js/
│   ├── main.js           boot, session restore, dashboard ⇄ editor routing
│   ├── model.js          project/object schema, defaults, migrations
│   ├── render.js         the shared renderer (editor, Play and export)
│   ├── storage.js        IndexedDB with in-memory fallback
│   ├── history.js        undo/redo snapshots
│   ├── exporter.js       single-file HTML bundler
│   ├── dashboard.js      project gallery, import/export, data tools
│   ├── editor/           workspace, inspector, hierarchy, blocks, events, assets…
│   └── runtime/          runtime.js (game loop) + luac.js (Lua → JS)
├── examples/             four playable games + the gallery page (index.html)
├── tests/                runtime + editor regression suites
└── docs/                 guides, API reference, architecture, bug log
```

Nine thousand lines of vanilla JavaScript, no framework, no transpiler, no
`node_modules`. **[docs/architecture.md](docs/architecture.md)** explains how the
pieces fit together and what a new feature touches.

---

## 🧪 Testing

Five self-contained browser suites — no test runner, no install:

| Suite | What it covers | Run it |
|---|---|---|
| Runtime | Game loop, API, blocks, events, physics, camera, scenes, hitboxes, tilemaps, prefabs, solver, breakpoints, widget clicks, dial/joystick drag, zones, clock/typewriter text | open [`tests/runtime-regressions.html`](tests/runtime-regressions.html) |
| Editor | Groups, scenes, canvas repaint, Play-mode shortcuts, Events → Script, prefab round-trip, tile painting, sheet slicing, generated Inspector fields, Create palette groups | open [`tests/editor-regressions.html`](tests/editor-regressions.html) |
| Blocks | All **153** block definitions: valid code, run in the runtime, reporters return values, palette completeness | open [`tests/blocks-regressions.html`](tests/blocks-regressions.html) |
| Subsystems | `physics`, `collision`, `hitboxes`, `camera`, `timers`, `animation`, `particles`, `debugger`, `object-kinds`, `zones` — imported **without** a `GameRuntime`, so a failure here is the module, not the loop. Also renders all 30 new types. | open [`tests/subsystems-regressions.html`](tests/subsystems-regressions.html) |
| Storage | IndexedDB persistence with a fake database that aborts, blocks and disappears: writes and reads must agree, and no promise may hang | open [`tests/storage-regressions.html`](tests/storage-regressions.html) |

Every test is a literal `await test(...)` call: `tools/verify.mjs` counts them to
prove the docs quote the real number, so tests are never generated in a loop.

Open them through the local server (`http://127.0.0.1:8000/tests/…`): two
Catch-the-Star tests `fetch()` a fixture and cannot run from `file://`.
Expected result: **140 passing**.

From a terminal (dev-only, needs `npm install jsdom`):

```bash
node tools/verify.mjs            # static checks: syntax, imports, docs numbers, examples, exporter coverage
node tools/run-suites.mjs        # the five browser suites, one process per page
node tools/boot-check.mjs        # boots index.html and proves the dashboard appears
node tools/boot-panel-check.mjs  # the crash panel: no markup execution, no leftover listeners
node tools/example-check.mjs     # ?example=… opens, plays and embeds the showcase games
node tools/export-check.mjs      # builds a standalone export and boots it
node tools/bench.mjs             # ms/frame for physics, the solver and particles
node tools/make-demo-gif.mjs     # regenerate docs/demo.gif (needs ImageMagick, not a browser)
node tools/page-check.mjs        # clicks through benchmark.html and fails if it goes blank
node tools/smoke.mjs             # real Chromium: boot, touch, tab switch, export, offline open
node tools/smoke.mjs --all       # the same run with Chromium bundled by @sparticuz/chromium (npm)
```

`benchmark.html` measures the other half — real FPS with real DOM nodes — in a
browser. Numbers in `docs/limitations.md` come from those two commands, never from
memory.

---

## ⚖️ Honest limits (short version)

| Limit | Today |
|---|---|
| Rendering | DOM nodes, not canvas/WebGL — thousands of objects get heavy |
| Hitboxes | Exact for circles and the 8 shape kinds (rotation is opt-in); no per-pixel or mesh collision |
| Physics | Gravity / velocity / bounce fields, not a rigid-body engine |
| Animation | Frame lists with `playAnim(obj, fps)`, plus sheet slicing in the Inspector; no skeletal or mesh animation |
| Sound | WebAudio beeps + imported files; no mixer or effects |
| Players | Single-player only; no networking or leaderboards |
| Undo | 60 snapshots |
| Projects | 100 per browser, stored locally |
| Assets | 8 MB images/audio, 12 MB video; images downscaled to ≤1024 px |

The long version — including the 55-point scripting checklist — is in
**[docs/limitations.md](docs/limitations.md)**.

---

## 🔒 Privacy & security

- Projects live in **your browser's IndexedDB**. Nothing is uploaded; there is no account.
- Exported games are standalone files. They contain your scripts — only share them with people you trust.
- Scripts run via `new Function`, so hosting an exported game on a strict CSP needs `unsafe-eval`.
- Video embeds are allowlisted (YouTube, Vimeo, direct `.mp4/.webm`, imported files) and run sandboxed.
- Found a vulnerability? See [SECURITY.md](SECURITY.md) — please report privately, not in a public issue.

---

### Hosting it on GitHub Pages

The studio is plain static files, so `main` / *(root)* is all Pages needs — no
build step. `.nojekyll` tells Pages to serve the tree verbatim instead of running
it through Jekyll.

If the page ever comes up empty, it is not silent any more: `index.html` ships a
boot reporter that waits for the dashboard and prints the failing URL plus a
likely-cause list (module 404, wrong MIME type, `file://`, stale cache).
Hard-reload with `Ctrl+Shift+R` before filing a bug — `?v=` numbers change with
each shell revision.

## 🆕 What's new in 3.16

- **The real-browser smoke test has now actually run.** `tools/smoke.mjs` was written for browsers and never executed — its first run (Chromium 158 headless, 2026-12-18) passed 8/8 checks with one honest skip and, along the way, caught three bugs in the *test*: the export check asserted before the exported game's "click to start" gesture, `PUPPETEER_PATH` pointed at puppeteer-core's pre-v23 file layout, and the documented `--all` flag was never read. All fixed; `smoke.mjs` now reports `SKIP` for checks a headless environment physically cannot express (tab switching keeps every page visible).
- **`docs/CROSS-BROWSER.md` no longer miscounts itself** (it said "the five below" over a 9-row table and "these six" over 11 steps) and its **Recorded results** table has its first real row, with the exact recipe used to get a Chromium from npm on a system without one. The five-device matrix stays open and the table says so.

## 🆕 What's new in 3.15

- **Turn the Play-mode helpers off.** Five new switches in **Settings → Editor → Preferences**, so nothing is permanently bolted onto Play any more: the **live HUD** (fps / objects / time), the **Debug panel** (breakpoints, watch, signals), **click & event logging** in the console, the **on-screen error bar** (errors still reach the console either way) and **hitboxes visible when Play starts**. Each one is read where it is used, they default to exactly the old behaviour, and they live in this browser — a preference can never change the game a player exports.
- **A demo that is honest about what it is.** `docs/demo.gif` is generated by `tools/make-demo-gif.mjs`: it runs the engine's real `stepPhysics` + `solveCollisions` on `examples/sky-hop.json` and paints the result with ImageMagick. The caption burned into the GIF and the README both say "illustration, not a screen capture" — no headless browser was harmed, and none was available.
- **`docs/CROSS-BROWSER.md` refreshed** for 3.14/3.15: the checklist now covers the 30 new object types, widget/zone behaviour, dial/joystick dragging and the new preferences. The results table still says "not run" — it is a checklist for real hardware, not a claim.
- **140 regression tests** (up from 137): three editor tests prove each preference actually reaches Play (HUD/Debug on, off and alone; logging; error bar; hitbox start state).

## 🆕 What's new in 3.14

- **30 new object types** — the library goes from 15 placeable types to **45**, grouped in **Create** so nothing is a wall of 45 rows: **Form widgets** (dropdown, list box, radio group, checkbox, textarea), **Readouts** (progress ring, spinner, clock), **Animated text** (marquee, typewriter, badge, icon), **Decoration** (divider, frame, gradient, glow, light, vignette, frosted glass, grid overlay, tooltip), **Controls** (dial, joystick) and **Gameplay zones** (wind, conveyor, ladder, spring, teleport, hazard, magnet).
- **They work, they are not pictures.** A dropdown click writes its bound variable; a checkbox flips a boolean; a textarea writes text as you type; a dial writes its angle (min lower-left, max lower-right, dead gap at the bottom); a joystick writes `x` and `y` scaled by `range`. Wind pushes, conveyors carry, ladders lift, springs launch, teleports move, hazards subtract HP and magnets pull — each acts on any object with `gravity`, and contact fires that zone's **enter** events, so damage logic stays in the visual event editor.
- **Generated Inspector fields** — a type is one record in `js/object-kinds.js`: label, icon, defaults, Inspector fields, behaviour tag. The Inspector builds itself from that record, so "add a field" or "add a type" is one edit instead of five files that drift apart. Unbound controls get a **Create a variable for it** shortcut.
- **Animated without a loop cost** — marquee, spinner and conveyor stripes are CSS animations; clock and typewriter text are updated in place, never rebuilt. All four keyframes are inlined into exports.
- **137 regression tests** (up from 118): 64 runtime, 26 editor, 28 subsystems — including "all 30 types render a non-empty node", widget clicks writing variables, dial/joystick maths, zone physics and the palette grouping.
- **Docs, counts and diagnostics kept in sync** — [`docs/objects.md`](docs/objects.md) has a section per new type, `diagnostics.html` probes all **43** modules, and `tools/verify.mjs` now also catches hyphenated filenames in the exporter (it silently ignored `js/object-kinds.js` before).

## 🆕 What's new in 3.13

- **Signals with rules** — `on(name, fn, { priority })`, `once(name, fn)`, listener counts and a fire history. The play Debug panel lists every live signal and can fire one with a payload, so "why didn't my listener run" is a click instead of a guess.
- **Custom modules** — a **Modules** tab where you write `util`, `spawner`, `level`… and pull it into any script with `const util = require("util")`. Modules can require each other, are cached per run, and report missing or circular requires by name.
- **Real code suggestions** — API functions with signatures, your variables (inserting `get("Score")`), object names, module requires and whole snippets. Opens itself after two letters.
- **A debugger that shows its state** — breakpoints can be disabled without deleting, count their hits and keep a hit history; watch expressions (up to eight) are evaluated live and remembered per project. Still conditional, not line-level: scripts compile to functions.
- **118 regression tests** (up from 111), including the signal-bus rules, module caching and the debugger's watch/breakpoint behaviour.

## 🆕 What's new in 3.12

- **43 ready-made objects** — Player, Enemies, World, UI, Effects, Logic: a hero that jumps, a chaser, a turret, a moving platform, a coin, a locked door, a health bar, a mute button, a burst emitter, a victory check. Click one in **Create → Ready-made** (or drag it onto the canvas) and it arrives with its defaults, its script and the variables that script reads.
- **134 ready-made code snippets** in the script editor's new **Snippets** panel: search, pick a category, click to insert at the caret. The runtime suite compiles every one of them and checks every API name they call.
- **Type the zoom you want** — `137` is a valid zoom now. The field clamps at 10–600 %, snaps back on junk, and the step buttons use your own step size.
- **Six runtime settings that actually run**: FPS counter, frame cap, physics on/off, pause when the tab is hidden, game speed and a maximum time step.
- **Eight editor preferences** (autosave interval, undo depth, zoom step, duplicate offset, confirm-delete…) stored per browser, never inside the project — a preference cannot leak into the exported game.
- **A calmer Inspector and Explorer** — sections stay folded, a filter box finds any property by name, selected objects get quick Duplicate/Lock/Hide/Focus/Delete buttons, and the Explorer's ＋ opens the whole library.

## 🆕 What's new in 3.11

- **Four playable showcase games**, each a plain JSON project in [`examples/`](examples/): Sky Hop (platformer), Cookie Forge (clicker), Star Patrol (top-down shooter) and the Catch the Star starter. The gallery at [`examples/index.html`](examples/index.html) previews them in an iframe that runs the **real runtime** — a live game, not a recording.
- **One-click deep links** — `index.html?example=sky-hop` opens that project, `&play=1` starts it, `&embed=1` mounts only the runtime (what the gallery preview uses).
- **Every example is tested** — `tools/verify.mjs` validates each project file and every `?example=` link, and the runtime suite plays all four on every push, so a broken example fails the build instead of the visitor.
- **Audible on iOS and Safari** — the shared `AudioContext` is resumed on the first gesture, so sounds no longer stay silent until you tap something.
- **A real-browser smoke test and a cross-browser matrix** — `tools/smoke.mjs` drives Chromium through touch input, a tab switch, export and an offline open; [`docs/CROSS-BROWSER.md`](docs/CROSS-BROWSER.md) lists the manual steps for Firefox, Safari and real phones; its results table records exactly what has been run — so far one headless Chromium pass (8/8, tab-switch check skipped), and the five-device matrix is still open.

## 🆕 What's new in 3.10

- **Input is one press, one pointer.** Touch start never worked (the listener was registered while the handler was still `undefined`), and a single mouse press was counted as two pointers because the pointer and mouse paths were both wired. Both are fixed, `blur` releases held keys, and a scene change drops fingers, drags and hovers from the scene you left.
- **Storage can no longer hang or split.** An aborted IndexedDB transaction used to leave autosave waiting forever, and a failed write could go to memory while reads still came from the database. The fallback is latched for the session, `isPersistent()` says whether your work survives a reload, and `onabort` rejects like an error.
- **The crash panel is safe.** It built HTML from the failing URL and error text (a DOM-XSS hole on the error page itself) and left global listeners attached, so any later error repainted it over a healthy studio. It is DOM-built, text-only, and lets go after boot.
- **The Used-in column is honest.** Variables driven by Blocks, widget bindings, `{{name}}` text, game scripts or events are no longer reported as "unused", and the badge lives in the right column.
- **98 regression tests** (up from 81), one per bug in this release; `node tools/boot-panel-check.mjs` and `node tools/export-check.mjs` join the toolkit.

## 🆕 What's new in 3.9

- **The renderer ceiling, measured.** 2,000 moving sprites (2,003 DOM nodes) run at **37.1 fps** in a browser; the same 2,000 bodies cost 0.9 ms of *logic* per frame. That ratio — cheap simulation, expensive DOM — is now in `docs/limitations.md` with the arithmetic behind the ~1,200-node 60 fps estimate.

## 🆕 What's new in 3.8

- **`benchmark.html` works, and is tested.** It counts its own frames (so a throttled tab is reported as such instead of `0.0 fps`), explains a `file://` module block instead of going blank, prints every error it hits, and accepts `?scene=500` / `?scene=tilemap`. `node tools/page-check.mjs` clicks through it and fails if it ever goes quiet.

## 🆕 What's new in 3.7

- **The runtime is split up** — `js/runtime/runtime.js` went from 1,959 lines to **1,405**. Physics, the collision solver, camera, timers, frame animation, particles, breakpoints and the whole script API now live in `physics.js`, `collision.js`, `camera.js`, `timers.js`, `animation.js`, `particles.js`, `debugger.js` and `api.js`. `GameRuntime` is the orchestrator: mount, loop, scenes, events, public API.
- **A suite that doesn't need a game** — `tests/subsystems-regressions.html` imports those modules directly.
- **Docs can no longer drift** — `node tools/verify.mjs` reads the real block count, test count, module list and version from the code, then fails if `README.md`, the cheatsheet, getting-started, the roadmap or `diagnostics.html` disagrees. It found five stale numbers the moment it ran.
- **`tools/bench.mjs`** — frame cost for physics + the collision solver at 100/500/2000 bodies, so "the DOM is the ceiling" is a measurement instead of a claim.

## 🆕 What's new in 3.6

- **Tilemap painter** — a Tilemap object with a tileset, tile size and grid; paint with an 8-wide tile palette on the canvas, Shift-click to erase, resize without scrambling the map. `setTile` / `tileAt` drive tiles from code.
- **Sprite-sheet slicing** — Inspector → Animation → **Slice sheet…**: pick the image, columns, rows, margin and spacing, and the frames are cut and attached.
- **Conditional breakpoints + watches** — type `HP <= 7` in the play view's Debug panel; the run freezes on that frame, once, and the panel shows live variables.
- **Automatic collision resolution** — tick **Resolve collisions** on the bodies that should push, **Solid** on the ones that should not move.
- **Prefabs** — save any object as a template, place copies, edit once and **Update all**; `spawnPrefab()` at runtime.
- **`tools/run-suites.mjs`** — run the browser suites from a terminal (dev-only jsdom, one process per page).

## 🆕 What's new in 3.5

- **Sprite animation** — tick image assets into a filmstrip in the Inspector, then `playAnim(self, 12)` / `setFrame` / `nextFrame`. One-shot animations hold their last frame; the frame is swapped in place so nothing flickers.
- **Pause and step** — pause the running game (`Shift+P`), step one frame at a time (`F10`), and watch a live HUD of fps, objects, scripts and variables.
- **Drag & multi-touch** — `dragging(obj)` stays true while a finger holds an object, `pointerCount()` sees extra fingers, `objectAt(x, y)` picks by hitbox. One block (`drag … with the pointer`) covers the whole feature.
- **Event bus** — `on("wave-cleared", fn)` / `fire("wave-cleared", 5)`, plus the **when I receive** hat and **send event** block. Listeners are dropped on Reset.
- **Collision resolution** — `pushApart(a, b)` separates overlapping objects along the axis of least penetration, and honours `solid` objects.
- **153 blocks and a search box** — type to find any block across all twelve categories.
- **`node tools/verify.mjs` + CI** — a dependency-free check for syntax, dead import paths, missing assets and stale cache-busters, run on every push and PR.

## 🆕 What's new in 3.3

- **No more blank pages** — a boot splash, a failure panel that names the file that failed, and a `file://` explanation, all in one inline script that runs even when the modules don't.
- **`.nojekyll`** — GitHub Pages serves the app verbatim instead of filtering it through Jekyll.
- **Startup errors are visible** — `js/main.js` renders an error card instead of only logging to the console.

## 🆕 What's new in 3.2

- **Blocks grew from 103 to 135** — rotation, gravity, bounce, point-towards, spawning tagged shapes, delete-by-tag, hitbox control, "stop this script", console logging, and a generic property writer.
- **Sharper operators** — smaller/larger of, powers, square root, sin/cos in degrees, chance %, pick random from two values, clamp.
- **Smarter sensing** — property of an object, distance between objects, object and tag counts, mouse-over (hitbox accurate), camera x/y — plus mouse-over and chance-% conditions inside `if`.
- **Every block is tested** — a new suite runs each statement block in the real runtime and each reporter against real objects, so a broken generator fails the tests instead of your game.

## 🆕 What's new in 3.1

- **Shape-accurate hitboxes** — ellipses collide as circles, triangles/stars/diamonds/hexagons/pentagons/arrows as their exact outline, and `touching()`, triggers and hover all use them.
- **Per-object hitbox overrides** — shrink, offset and rotate a hitbox independently of the art (Inspector → Hitbox).
- **`F2` hitbox overlay** — outline every hitbox in the editor and in Play, colour-coded by shape.
- **New API** — `hitbox()`, `pointIn()`, `setHitbox()`, and `touching(a, b, "boxes")` for the legacy box test.

## 🆕 What's new in 3.0

- Camera no longer loses a destroyed follow target; spawned objects keep draw order.
- `set()`-created variables resolve in `{{labels}}` and counters immediately.
- Hover ends when the pointer leaves the stage; counters repaint on format changes.
- Ungroup no longer throws; scene rename keeps the active scene and rewrites references; scene duplication stops double-adding objects.
- Canvas repaints inspector edits (radius, border, shadow, cursor) instantly.
- Marquee selection skips locked objects; editor shortcuts are inert while a game runs.
- **Events → Script** now emits runnable, named code.
- `setVideo()` works in scripts again — it was missing from the script scope, so
every call (including the *set video* block) threw `ReferenceError`.

Details: [CHANGELOG.md](CHANGELOG.md) · [docs/BUGFIX-LOG.md](docs/BUGFIX-LOG.md)

---

<p align="center">
  <b>2D Engine Studio</b> is MIT licensed — games you build are yours.<br>
  Created by <a href="https://github.com/nardjay">Jaynard (@nardjay)</a>.<br>
  <sub>Vanilla JavaScript · ES modules · zero dependencies · works offline</sub>
</p>
