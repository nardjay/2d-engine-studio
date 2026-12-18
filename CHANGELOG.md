# Changelog

Notable changes to 2D Engine Studio, newest first. Version numbers mark feature
rounds rather than strict SemVer. Bug-level detail — reproductions, root causes,
what the tests missed — lives in [docs/BUGFIX-LOG.md](docs/BUGFIX-LOG.md).

## [3.17] — 2026-12-18

Saving-system fixes, verified in a real browser, plus a documentation cleanup.

### Fixed

- **Session restore could never fire.** `openEditor` wrote `project.id` to the
  restore key before normalisation generated one, storing the literal string
  `"undefined"`; the next load looked up a project that could not exist and fell
  back to the dashboard. The key is written after normalisation now, and old
  `"undefined"`/`"null"` keys are treated as empty.
- **Saves could vanish on a reload without a warning.** When IndexedDB is blocked
  (private windows, third-party iframes), the store fell back to memory only and
  nothing survived a refresh. There is now a localStorage tier between the two:
  saves survive reloads whenever localStorage works, records saved during a
  blocked session are recovered into IndexedDB on a later visit, and the tier is
  latched so every read and write agrees.
- **The editor claimed "Save failed" for saves that worked** and showed no warning
  while saves were reload-fragile. The save state now reports where a write landed
  ("Saved (local storage)" / "Saved (memory only)") and a persistent editor banner
  states what survives a reload.
- **`autosaveSeconds` was hundredths of a second.** The "Autosave every 4 s"
  preference debounced 400 ms; it now waits the configured 2–120 seconds.

### Changed

- Documentation prose cleanup across README, CHANGELOG and the guides: facts
  without commentary about the documents themselves.
- The storage suite now covers all three tiers (4 tests; totals unchanged at 140).

## [3.16] — 2026-12-18

Real-browser smoke-test fixes and cross-browser documentation cleanup.

### Fixed

`tools/smoke.mjs` was written for browsers and never executed. Its first run
(Chromium 158 headless, `@sparticuz/chromium` on Linux) passed 8/8 checks — and
found three bugs in the test itself, now fixed:

- The export check asserted "boots from file://" **before** the exported game's
  "click to start" gesture. The splash is the user gesture browsers demand before
  audio; the exported game was fine. The check now clicks first and reports the
  game's own text as proof (`10 object nodes — "Collect 3 stars, then reach the
  flag"`).
- `PUPPETEER_PATH` pointed at puppeteer-core's pre-v23 ESM layout
  (`lib/esm/…`); v23+ moved it to `lib/…`. Both layouts are tried now.
- The documented `--all` flag ("use the Chromium bundled by @sparticuz/chromium")
  was never read — the bundled path only ran as a silent fallback. `--all` now
  means what it says.

### Added

- `smoke.mjs` reports **`SKIP`** for checks the environment cannot express, so a
  limitation is visible without being recorded as a failure. Currently one: tab
  switching under headless, where every page stays visible (`document.hidden` is
  `false`) and `visibilitychange`/`blur` never fire; it needs a headed window.
- `docs/CROSS-BROWSER.md` **Recorded results** now has its first recorded row
  (Chromium 158 headless, 2026-12-18: 8/8, 1 skipped) plus the exact reproduction
  recipe: `@sparticuz/chromium` only extracts its shared-library bundle on AWS
  Lambda; elsewhere inflate `bin/al2023.tar.br` and put it on `LD_LIBRARY_PATH`.

### Changed

- `docs/CROSS-BROWSER.md` stopped miscounting itself: "the five below" stood over a
  9-row table and "Do these six" over an 11-step matrix. The counts are gone from
  the prose — the tables are the counts now.

The five-device manual matrix (Chrome/Firefox/Safari desktop, Safari iOS, Chrome
Android) remains unrun, and the recorded-results table says so. jsdom suites and
verify are unchanged: 140 tests.

## [3.15] — 2026-12-18

Play-mode helpers become preferences (HUD, Debug panel, logging, error bar,
hitbox start state), plus a generated demo GIF and a cross-browser checklist update.

### Added

- **Play-mode preferences** (`js/editor/prefs.js`, rendered automatically in
  **Settings → Editor → Preferences**):
  - `liveHud` — the fps / objects / time pill (default on)
  - `debugPanel` — breakpoints, watch list and signals (default on)
  - `playFeedback` — "clicked X" and "event fired" lines in the console (default on)
  - `errorBar` — the on-screen bar for script errors; the console line stays either
    way (default on)
  - `hitboxesInPlay` — start Play with the hitbox overlay visible (default off)
  Each is read where the thing is drawn (`startHud`, `onInteract`, `onEventFired`,
  `onError`, `play`), so switching one off removes it instead of hiding it. They are
  preferences rather than project settings on purpose: a preference must never change
  the exported game.
- **`tools/make-demo-gif.mjs`** — regenerates `docs/demo.gif` from
  `examples/sky-hop.json` using the engine's own `stepPhysics` and `solveCollisions`,
  then paints the frames with ImageMagick (four substeps per frame so the hero cannot
  tunnel through the floor). The caption inside the GIF and the README both say it is
  an illustration, not a screen capture.
- **README demo** — the GIF is embedded above the showcase table with that caption and
  the regeneration command.

### Changed

- `docs/CROSS-BROWSER.md` refreshed for 3.14/3.15: `conic-gradient`,
  `backdrop-filter` and `mix-blend-mode` fallbacks, reduced-motion behaviour, dial
  drags under `pointercancel`, five new manual steps (widgets, controls, zones, HUD
  and debug toggles, error-bar toggle), and the demo section now documents both the
  generated illustration and the real-recording path.

### Fixed

- `updateHud()` assumed both the HUD and the Debug panel existed; with either switched
  off it threw on `clear(undefined)`. It now renders whichever half is enabled and
  returns when both are off.
- The debug-panel preference would have left a half-built panel behind: the input,
  list, watch and signal containers are now created only when the panel is.

### Tests

- 140 total (up from 137): the three new editor tests switch each preference off, on
  and on its own, then assert the live nodes, the console lines, the error bar state
  and the hitbox start state.

## [3.14] — 2026-12-18

The object library grows from 15 placeable types to **45**. Every new type is a
real type — defaults, Inspector fields, renderer, runtime behaviour, export and
tests — and they are grouped in Create so the list stays usable.

### Added

- **30 object types, declared once.** `js/object-kinds.js` is a registry: one record
  per type with `{ label, icon, kind, defaults, fields, hint }`. `model.js` merges
  it into `TYPE_DEFS`, the palette groups it, the Inspector generates its fields and
  the runtime dispatches on the `kind` tag. Adding a type is one edit, not five
  files that can drift.
  - **Form widgets** — `dropdown` (click cycles, writes the option index),
    `listbox` (click a row), `radio` (dot rows), `checkbox` (boolean toggle, also
    works unbound) and `textarea` (a real textarea writing a text variable).
  - **Readouts** — `progressring` (conic ring from a variable), `spinner` (CSS arc),
    `clock` (stopwatch/countdown in `mmss`, `hms`, `mmss.t` or seconds).
  - **Animated text** — `marquee`, `typewriter` (reveal, hold, restart), `badge`
    and `icon` (74 built-in glyphs).
  - **Decoration** — `divider`, `frame`, `gradient`, `glow`, `light`, `vignette`,
    `frosted`, `gridoverlay`, `tooltip`. Pure CSS, nothing per frame.
  - **Controls** — `dial` (270° knob: min lower-left, max lower-right, dead gap at
    the bottom, `step` rounding) and `joystick` (unit-circle `x`/`y` scaled by
    `range`).
  - **Gameplay zones** — `windzone`, `conveyor`, `ladder`, `spring`, `teleport`,
    `hazard`, `magnet`. They act on any object with `gravity` that overlaps them,
    and contact fires the zone's **enter** events.
- **`js/render-kinds.js`** draws all 30 (and returns `false` for anything unknown,
  so a project from a newer version degrades to an empty box, not a crash).
- **`js/runtime/zones.js`** — the zone maths as pure functions (`applyZones`,
  `formatClock`, `typewriterCount`) so they can be tested without a browser.
- **Runtime behaviour** — click handling for the four click widgets, live textarea
  input, pointer drag for dial/joystick (multi-touch aware, released with the same
  pointer bookkeeping as object dragging), per-frame zone pass and in-place text
  updates for clock/typewriter. `WIDGET_TYPES` is built from the registry.
- **Inspector generated from the registry** — `text | area | num | color | bool |
  select | var | object | list | icon` fields, plus a **Create a variable for it**
  shortcut on an unbound control.
- **Create palette grouping** — base types, then six “new in v3.14” headings with
  icons; search matches the new labels and types. The Explorer's context menu keeps
  its short list and adds one “More objects…” entry.

### Fixed

- `tools/verify.mjs` ignored every hyphenated filename when checking exporter
  coverage: `js/object-kinds.js` and `js/render-kinds.js` were reported as “omitted”
  while sitting in the inline list. The regex now accepts `-`.
- A magnet's pull radius collided with the shared `radius` (corner) property — the
  duplicated key silently meant 180 px *and* a corner radius. It is now
  `pullRadius`.
- Hazard damage subtracted nothing: it **added** `damageAmount`. Damage subtracts.
- Dial angles beyond ±180° were not wrapped, so the lower-left quarter read as
  maximum.

### Tests

- 137 total (up from 118): runtime 64 (+7), editor 26 (+3), subsystems 28 (+9).
  New coverage: all 30 types render a non-empty node (with and without variables),
  registry/category/icon consistency, widget clicks and textarea input writing
  variables, dial/joystick maths including the dead gap and clamping, wind/spring/
  teleport/hazard behaviour and cooldowns, zone skipping of static objects, clock
  formatting and typewriter looping, generated Inspector fields and the palette
  groups.

### Docs

- `docs/objects.md` has a section per new type (properties, behaviour, the traps).
- README “What's new in 3.14”, roadmap counts, banner version, `diagnostics.html`
  probes all 43 modules, and `index.html` bumps to `?v=47`.

## [3.13] — 2026-12-18

Signals, custom modules, code suggestions and the debugger upgrade (part 2 of 2),
each covered by tests.

### Added

- **`js/runtime/signals.js` — a signal bus with rules.** `on(name, fn, { priority })`
  delivers in priority order (insertion order breaks ties), `once(name, fn)` runs
  exactly one time even under re-entrant fires, `off`/`unsubscribe` is idempotent,
  and a throwing listener is reported and skipped instead of silencing the ones
  after it. `listenerCount()`, `names()` and a fire history make the bus
  inspectable; the play **Debug** panel lists every live signal and fires one with
  an optional typed payload.
- **Custom modules** — `project.modules` plus a **Modules** tab in the bottom dock.
  Any script calls `const util = require("util")`; the module body runs once per
  Play in the same sandbox as a script and returns `module.exports`. Modules can
  require modules (cached, so one exports object per run), a missing name lists
  what *is* available, a circular chain names the loop, and a throwing module is
  wrapped with its own name. Renaming a module rewrites every `require()` call it
  had. Synchronous by design — no top-level `await` inside a module.
- **Real code suggestions** in the script editor: API entries carry a one-line
  signature, project variables insert `get("Score")`, objects insert `obj("Name")`,
  modules insert `require("util")`, and snippet names insert the whole snippet.
  Suggestions open after two letters (or `Ctrl+Space`) and accepting a call puts
  the caret inside the parentheses.
- **Debugger upgrades** — breakpoints can be disabled without deleting, count their
  hits and keep the last five in a history, and `addBreakpoint(expr, label, { once:
  false })` keeps a breakpoint armed instead of consuming it. A watch-expression
  editor (up to eight per project, persisted in localStorage) evaluates anything —
  `HP * 2`, `objects`, `time` — against the breakpoint scope and shows errors
  inline.

### Changed

- The runtime's old `_listeners` Map is now a read-only view over the signal bus,
  so older call sites and tests still count listeners correctly.
- `sig`/signature list, module cache and watch list are all reset with the run:
  a Reset never carries listeners or compiled modules from the dead session.

### Known limits

- Script debugging is still **conditional, not line-level**: scripts compile to
  functions, so a breakpoint stops the loop on the frame a condition becomes true;
  there is no per-line stepping and no call stack. The row in
  [limitations.md](docs/limitations.md) says so.
- Module bodies are synchronous; `require()` returns a value, so a module cannot
  `await` at the top level.

## [3.12] — 2026-12-18

A ready-made object library, 134 code snippets, a typed zoom field, a quieter
inspector and Explorer, and six runtime settings read by the game loop (part 1 of 2).

### Added

- **43 ready-made objects** (`js/editor/presets.js`) in six categories — Player,
  Enemies, World, UI, Effects, Logic. Each one is an ordinary object of an existing
  type with useful defaults and a working script: a platformer hero that jumps,
  a chaser, a turret, a moving platform, a coin, a locked door (with the `HasKey`
  variable it reads), a health bar, a mute button, a burst emitter, a victory
  check. `createFromPreset()` also creates the variables the script reads, because
  `get("Score")` on an undeclared variable used to disable the whole script.
- **134 code snippets** (`js/editor/snippets.js`) in 14 categories, reachable from
  a new **Snippets** panel inside the script editor: search, filter by category,
  click to insert at the caret. Every snippet is compiled and API-checked by the
  runtime suite on every push.
- **A Create panel with two libraries** — *Ready-made* and *Objects*, with search,
  category headings and drag-to-canvas. The same library opens as a searchable
  "Add to the scene" dialog from the top bar (＋ Add, `Ctrl+Shift+A`) and from the
  Explorer's ＋ button.
- **A typed zoom field** — type `137` and press Enter. Out-of-range values clamp to
  10–600 %, junk snaps back to the real zoom, and the old presets survive as
  suggestions. The zoom step size is a preference now.
- **Six runtime settings, wired into the loop** — Show FPS counter, frame cap
  (0/30/60/120/144/240), physics on/off, pause when the tab is hidden, game speed
  (0.25×–2×) and the largest time step (a hitch can no longer teleport objects
  through walls).
- **Eight editor preferences** (`js/editor/prefs.js`) stored per browser and
  separate from the project, because a preference must never travel into the
  exported game: autosave interval, undo depth, zoom step, zoom on open, duplicate
  offset, confirm-delete, hitboxes on open, and wheel-zooms-canvas.

### Changed

- **The Inspector remembers.** Collapsed sections stay collapsed across renders and
  selections, a filter box hides every property that does not match, "Collapse all"
  tidies the whole panel, and a selected object finally shows its type plus
  Duplicate / Lock / Hide / Focus / Delete without a right-click.
- **The Explorer's ＋ is a real menu** — "Add anything…" opens the full library,
  with the raw types below it.
- **`autoPauseOnBlur` is on by default**: a background tab no longer keeps the game
  running.

### Fixed

- **Zoom animation could invert.** The easing mixed `performance.now()` with the
  animation-frame timestamp; in any environment where those clocks do not share
  an origin, the eased value went negative and the canvas zoomed to a nonsense
  value. The animation now derives its own start time from the first frame.
- **The FPS badge vanished on any full rebuild**, because `render()` emptied the
  stage — it is now restored with it.
- **The Delete key ignored the confirm preference** and threw when pressed after
  the editor had closed; both paths now go through one guarded `requestDeleteSelection()`.
- **Preset scripts that read a variable could disable themselves at frame one**
  (`Unknown variable: Score`); presets now declare the variables they read.

## [3.11] — 2026-12-18

Playable example games, one-click deep links, and browser-level checks.

### Added

- **Four showcase projects in `examples/`** — `sky-hop` (platformer: gravity, solid
  ledges, a timed jump, pickups, a finish line), `cookie-forge` (clicker: variables,
  `{{name}}` labels, a cost-bound button), `star-patrol` (top-down shooter: spawned
  bullets and enemies, tags, shape collision, lives) and the existing
  `catch-the-star` starter. All four are ordinary JSON projects you can open, read
  and edit.
- **`examples/index.html`** — a gallery whose preview iframe runs the real runtime
  (`?example=…&embed=1`), so "play it" means playing it, not watching a video.
- **Deep links** — `index.html?example=<slug>`, `&play=1` (straight into Play) and
  `&embed=1` (runtime only). Names are validated as slugs, so a crafted link cannot
  fetch a path that is not an example.
- **`tools/example-check.mjs`** — boots the studio four ways and asserts the editor
  opens the project, Play starts, embed mounts only the runtime, and a bad name is
  refused.
- **`tools/smoke.mjs`** — a real-Chromium smoke test: desktop boot, a touch drag on
  a 390×844 viewport, a held key across a tab switch, export, and opening the
  exported `.html` from `file://` with no server.
- **`tools/record-demo.mjs`** — records the README demo GIF from a real browser.
- **`docs/CROSS-BROWSER.md`** — the risk table (iOS audio, pointer/touch fallback,
  passive listeners, Firefox `pointercancel`, private-mode IndexedDB, background
  tabs), the automated Chromium pass, and the manual matrix for Firefox, Safari and
  real devices. Its results table starts empty until runs are recorded.

### Fixed

- **Sounds were silent on iOS and Safari until you tapped something.** `AudioContext`
  is handed back `suspended` and nothing ever resumed it, so a game that beeped on
  start made no noise. The context is now created lazily, resumed by the first
  `pointerdown`/`touchstart`/`keydown`, retried on every beep, and closed on
  unmount — with a regression test that fails if the resume disappears.
- **Example links resolved against the wrong base.** `?example=` fetches now go
  through `document.baseURI`, so they work when the studio is served from a
  subpath — and in the check tools, which run the modules outside a browser page.

### Known gaps

- The README's demo **GIF is not committed** in this release: recording it needs a
  browser, and this repository's CI has none. `tools/record-demo.mjs` produces it
  in one command on any machine with Chrome; the README links the live, playable
  gallery meanwhile. (A generated illustration was added in 3.15.)
- **No real Firefox/Safari/phone run has been recorded yet.** `docs/CROSS-BROWSER.md`
  is the procedure, `tools/smoke.mjs` automates the Chromium half, and the results
  table waits for a real run.

## [3.10] — 2026-12-18

Bug sweep: 24 fixes across input, physics, storage, the crash panel, the Variables
panel and the exporter, each with a regression test. The suites went from 81 to 98
tests.

### Fixed — input

- **Touch start could never work.** `js/runtime/runtime.js` registered the
  `touchstart` listener *above* the `_onTouchStart` assignment, so the stage
  listened with `undefined` — touch drag and tap were dead on every phone. The
  same mistake existed for `mouseup` on the stage; both now register after their
  handlers exist, and a test asserts every registered handler is the one removed.
- **One mouse press counted as two pointers.** Pointer Events and the legacy
  mouse path were both registered unconditionally, so `pointerCount()` saw a
  phantom finger and multitouch logic (pinch, two-finger drags) misbehaved. The
  mouse path is now only wired where `window.PointerEvent` is missing.
- **Alt-tab left the player running forever.** `window` `blur` and
  `visibilitychange` now clear held keys, the pressed edge set and `mouse.down`.
- **Keys typed into a `<select>` drove the game.** The guard checked `INPUT` and
  `TEXTAREA` but not `SELECT` (or `isContentEditable`).
- **`gotoScene` kept the old scene's input.** Held pointers, drag grabs and the
  hover target all survived a scene change, so a finger on a now-hidden object
  kept dragging it; all three are cleared, and pending `wait()`s are cancelled
  by bumping the wait generation.
- **`unmount()` left listeners behind.** Window/document listeners for pointer,
  blur, visibility and key events are now all removed, and `mouseup` is removed
  under the same function it was added with.

### Fixed — physics, hitboxes

- **A body without `vx` became `NaN` on its first frame** (`undefined * dt`), and
  a numeric-string velocity concatenated instead of adding. Velocities are
  coerced once and written back, so `obj.vx` is a number after every step.
- **Edge-to-edge boxes were "not touching".** `aabbOverlap` used strict `<`, so a
  player standing exactly on a platform failed the classic ground check. Overlap
  is now inclusive with an epsilon: resting contact counts, a 1 px gap does not.
- **`hitboxOf(null)` threw.** It now returns a zero box. `scale`/`scaleX`/
  `scaleY` are intentionally **not** applied — the renderer does not scale, so a
  scaled-up hitbox would describe art nobody can see; resize `w`/`h` instead.
- **Collinear segment hits were missed** in polygon tests; `segmentIntersects`
  now handles touching endpoints and collinear overlaps explicitly.

### Fixed — storage

- **A quota-aborted transaction never settled**, so autosave hung forever with no
  error. Every transaction now has `onabort`, rejecting like `onerror`.
- **Writes could go to memory while reads came from IndexedDB.** The fallback is
  now latched for the session: once memory mode starts, every read and write uses
  it. `isPersistent()` and `storageWarning()` let the UI report it.
- **`dbPromise` cached a rejected open** for the whole session; it is cleared on
  failure, and `onversionchange` closes the handle so another tab's upgrade is
  not blocked.
- Non-serialisable projects are caught before the write instead of throwing
  inside the transaction.

### Fixed — boot panel (`index.html`)

- **The crash reporter could execute markup.** `panel()` built an `innerHTML`
  string out of the failing URL and the error message — a DOM-XSS hole on the one
  page whose job is to report errors, reachable by any URL with markup in it. It
  is now built with `createElement`/`textContent` only.
- **A later error re-opened the panel over a healthy studio.** `__bootOk()` now
  clears the ten-second watchdog and removes its `error`/`unhandledrejection`
  listeners under the same references it added them with; the "already reported"
  latch also stops a second repaint.

### Fixed — Variables panel

- **"unused" was wrong for anything built with Blocks.** The Used-in column only
  scanned hand-written scripts, so a counter or progress bar bound through
  `variableId`/`valueVarId`/`maxVarId`/`costVariableId`/`targetVarId`, `{{name}}`
  text, game scripts or events reported "unused" — which is what a clicker game is
  made of. It now finds all of them, the badge sits in the Used-in column, and
  clicking a widget hit selects the object instead of doing nothing.

### Fixed — exporter

- **The exported game shipped a stale engine.** The bundle had no cache buster;
  it now reads the `?v=` from `index.html` and re-fetches with `cache: 'no-store'`.
- **`import`/`export` stripping was regex-based** and broke on multi-line imports,
  re-exports and `export default`. It is a line scanner now, and
  `tools/export-check.mjs` builds an export containing every object type and boots
  it in jsdom.
- Missing CSS for upgrade/tilemap/video objects and tilemap cells, plus a
  duplicated `.ui-object-shape` rule.

## [3.9] — 2026-12-18

### Added

- **The renderer ceiling, measured.** `benchmark.html` was run in a
  real browser: **2,000 moving sprites (2,003 DOM nodes) = 37.1 fps** over 118 frames
  / 3.18 s, against 0.9 ms of logic per frame. `docs/limitations.md` now carries that
  measurement, the arithmetic behind the ~1,200-node 60 fps estimate, and why the
  runtime HUD read 41 fps in the same run (500 ms windows, lagging on a heavy scene).
  The "a few hundred are comfortable" bullet in the same file is now quantified
  instead of vague.

## [3.8] — 2026-12-18

Fixes for `benchmark.html`, plus a page check that runs it.

### Fixed

- **`benchmark.html` could show a flat `0.0 fps` and look broken.** It only sampled
  `runtime.stats()`, so in a background tab — where browsers pause
  `requestAnimationFrame` — it reported zero instead of saying why. The page now
  counts its own frames, prints a progress line every second, and when no frame
  arrives says so explicitly ("this tab is hidden" / "the loop never ran") instead
  of pretending to measure.
- **Opening it from `file://` gave a blank page.** ES modules are blocked there, so
  the module never ran and nothing said so. A classic script now watches for the
  module and, if it does not appear, explains that the page must be served over
  http(s) — with the live URL and the one-line local server command.
- **Errors were swallowed.** A scene builder that threw left the panel stuck on two
  lines. Every failure now prints the actual message from the runtime, the module
  import, or the scene builder.
- **The tilemap scene needed a canvas and never said so.** It now reports "this
  browser has no 2D canvas" rather than silently doing nothing.
- One `normalizeProject` reference survived the rewrite without being imported —
  caught by the new page check on its first run, which is the point of it.

### Added

- **`tools/page-check.mjs`** — loads `benchmark.html`'s real inline module under
  jsdom, clicks a sprite scene and the tilemap scene, and fails unless the panel
  reaches a verdict. A page can no longer rot silently.
- 250 / 500 / 1000 / 2000 sprites and the 40×30 tilemap are also reachable as
  `benchmark.html?scene=500` / `?scene=tilemap`, so a measurement is one URL.

## [3.7] — 2026-12-18

Runtime modularization, documentation verification against the source, and
measured performance limits.

### Changed

- **`js/runtime/runtime.js` split into subsystems: 1,959 lines → 1,405 (−28%).**
  `physics.js` (integration, bounce, world size), `collision.js` (the solver, pair
  separation, overlap), `camera.js` (follow, clamp, shake, culling margin),
  `timers.js`, `animation.js`, `particles.js`, `debugger.js` (`BreakpointSet`),
  `api.js` (the ~420-line script surface: `self`, `obj()`, `set()`, `tween`, camera,
  storage, audio) and `constants.js` are plain modules with explicit parameters —
  no `this`, no DOM in the pure ones. `GameRuntime` stays the orchestrator: mount,
  loop, scenes, events, public API. `runtime._breakpoints` still works (a getter
  over the new set), so the editor panel and the existing tests were untouched.

### Added

- **`tests/subsystems-regressions.html`** — 15 tests that import the subsystems
  *without* a `GameRuntime`, so a failure points at the module instead of the loop.
- **`tools/bench.mjs`** — milliseconds per frame for physics, solver and particles
  at 100 / 500 / 2,000 bodies, with the measured numbers written into
  `docs/limitations.md`.
- **`benchmark.html`** — the renderer half: 250–2,000 sprites or a 1,200-cell
  tilemap, FPS read from the runtime after three seconds, so the DOM ceiling is a
  measurement anyone can repeat.
- **`tests/` grew a fourth suite** (15 tests) and `tools/run-suites.mjs` runs it
  with the rest: 39 runtime, 12 editor, 15 blocks, 15 subsystems = 81.
- **`js/dom.js`** — the hyperscript `el` helper had two copies (editor + exporter
  shim); one module now, re-exported by `ui.js` so nothing else moved.

### Fixed

- **Documentation could drift and CI could not see it.** `tools/verify.mjs` now
  computes the real block count, test count, module list and version from the code
  and fails when `README.md`, `docs/getting-started.md`, `docs/CHEATSHEET.md`,
  `docs/roadmap.md` or `diagnostics.html` disagree. It found five stale numbers on
  its first run: "52 regression tests" (really 66), "150 blocks" (really 153),
  "no automatic sprite-sheet slicing" (shipped in 3.6), "61 tests: 36 runtime, 10
  editor" (really 81 / 39 / 12), and a roadmap limits row that still said strips
  were not sliced.
- **`diagnostics.html` only checked 20 of the 32 modules.** It now lists every
  file under `js/`, and `verify.mjs` fails when a new module is not added to it.
- **A loop-generated test made the test count uncountable.** The two grid-background
  cases are now literal `await test(` calls, so the number in the docs is the number
  the suite runs (81).
- **The exporter carried its own copy of `el`.** `js/exporter.js` inlined a
  hand-written DOM shim instead of the real helper, so the two could drift — and
  the split would have left the export without `physics.js` at all. `el` now lives
  in `js/dom.js` (re-exported by `ui.js`), the exporter inlines the real file, and
  `verify.mjs` walks the runtime's import graph and fails if any module the
  standalone export needs is not inlined. Verified by building an export that boots
  in jsdom: 3 objects, 2 tile cells, `onStart` ran, no errors.

## [3.6] — 2026-12-18

Tilemaps, sheet slicing, conditional breakpoints, an automatic collision solver
and prefabs.

### Added

- **Tilemap painter.** New `tilemap` object: a grid of tile indices into an image
  sheet (`tiles`, `cols`, `rows`, `tileW`, `tileH`, `sheetCols`), sized from the
  grid. Paint on the canvas with an 8-wide tile palette, Shift-click to erase, one
  history entry per stroke. Resizing copies the overlapping cells. `setTile()` /
  `tileAt()` and two blocks drive tiles from code.
- **Sprite-sheet slicing.** `js/sheet.js` (pure `sliceRects` + canvas cutting) and
  an Inspector dialog: image, columns, rows, optional max count, margin, spacing →
  frames become assets on the object. Fails with a readable message where there is
  no canvas instead of producing nothing.
- **Automatic collision resolution.** Objects opt in with `collides` (Inspector →
  Physics) and can be pinned with `solid`; the solver runs after physics with an
  AABB broad phase and a per-frame pair budget. `resolveCollisions()` on demand.
- **Conditional breakpoints + watches.** `addBreakpoint("HP <= 7")` freezes the run
  on the frame the expression is true, once, and records the hit. The play view has
  a Debug panel: expression box, active breakpoints, live variable watch list.
  Line breakpoints are not claimed — scripts are compiled functions.
- **Prefabs.** `project.prefabs` holds named templates; `savePrefab`,
  `placePrefab`, `applyPrefab`, `detachPrefab`, `deletePrefab` plus `spawnPrefab()`
  at runtime and a "create prefab … at x y" block. Pushing a template keeps each
  instance's position, name, scene and script ids.

### Changed

- Blocks 150 → 153 (create prefab, set tile, tile at column/row).
- Docs: roadmap, scripting API, limits tables, README badges.
- `tools/run-suites.mjs` runs the browser suites in Node (dev-only jsdom), one
  process per page.

### Fixed

- The solver's first version pushed overlapping pairs *toward* each other; the new
  test caught the inverted sign before it shipped.
- `unmount()` clearing pointer maps it did not own (fixed in 3.5) has a sibling
  here: tilemap and prefab fields are normalized on load, so projects saved by an
  older build open with exactly the behaviour they had.

## [3.5] — 2026-12-18

Sprite animation, a pause/step debugger, drag and multi-touch, an event bus,
collision resolution, and a search box over 150 blocks.

### Added

- **Sprite animation.** Objects carry `frames` (asset ids), `frameIndex`,
  `frameFps`, `frameLoop` and `animPlaying`. `tickAnimations()` advances them,
  patches the `<img>` in place and holds the last frame for one-shot animations.
  API: `setFrame`, `nextFrame`, `prevFrame`, `playAnim`, `stopAnim`, `frameOf`,
  `frameCount`. Inspector gets an **Animation** filmstrip (tick assets, see their
  order and loop duration).
- **Debugger.** `pause()` / `resume()` / `step()` plus `stats()`; pause and step
  buttons in the play controls, `Shift+P` and `F10`, and a live HUD (fps or
  *paused*, objects, scripts, variables, run time) in the Game view and preview.
- **Drag & multi-touch.** Per-pointer records for mouse, pen and touch; a press
  grabs the topmost hitbox and holds it. API: `dragging`, `pointerCount`,
  `pointer`, `objectAt`.
- **Event bus.** `on(name, fn)`, `off`, `fire(name, ...args)`; listeners are
  dropped on Reset and a throwing listener is reported without stopping dispatch.
  Blocks: **send event** stack and **when I receive** hat.
- **Collision resolution.** `pushApart(a, b, opts)` separates a pair along the
  axis of least penetration and respects `solid` objects.
- **Block palette search** across every category, results tagged by category.
- **`tools/verify.mjs`** and a GitHub Actions workflow: parses every module,
  resolves every relative import, checks every `<script src>`/`<link href>`, looks
  for duplicate block types and enforces the `?v=` cache-buster. No dependencies.

### Changed

- Blocks 135 → 150 (six animation blocks, `pause the game`, `resume the game`,
  `game is paused?`, `send event`, `when I receive`, `drag … with the pointer`,
  `is … being dragged?`, `number of fingers down`, `push … out of …`).
- Docs rewritten where 3.5 changed the truth: roadmap limits and the "next" list,
  the scripting API (animation, events, collision resolution, debugger, drag),
  limitations checklist rows 27/32, README limits table and badges.

### Fixed

- **The game loop used two clocks.** It mixed the `requestAnimationFrame`
  timestamp with `performance.now()`, so `dt` could be negative — countdown
  timers grew instead of ticking down and update scripts ran backwards for a
  frame. The loop now trusts the rAF timestamp only and clamps `dt` at zero.
- **`unmount()` crashed on a runtime that never mounted**, because it cleared
  pointer maps that only existed after `mount()`. Runtime state now lives on the
  object, not the mount.

## [3.4] — 2026-12-18

GitHub Pages deployment fix: one module URL was undeliverable and broke the
import graph.

### Fixed

- **`js/hitbox.js` → `js/hitboxes.js`.** Every other file served `200
  application/javascript`, but that one URL failed at the network layer
  ("Failed to fetch") from a clean browser, so the browser could not link the
  module graph that `main.js` imports — and an ES module graph fails as a whole.
  A renamed path sidesteps the poisoned CDN object and is the only change the
  code needed. All five importers, the exporter's file map, the test suite and
  the docs follow the rename.
- **`diagnostics.html`** reports this class of failure directly: per-file HTTP
  status and `Content-Type` from a classic script (so it runs when no module
  does), then loads `index.html` in a hidden frame and says whether the splash
  cleared and the dashboard rendered — the verdict the user actually sees.

## [3.3] — 2026-12-18

Startup-failure reporting (the app diagnoses its own boot), and a GitHub Pages
deployment fix.

### Added

- **Boot splash** in `index.html` — visible before a single module downloads, so
  a slow or failed load never looks like an empty document.
- **Boot failure panel** — a classic inline script (it runs even when the ES
  modules don't) that catches a `<script>`/`<link>` that never arrives, an
  uncaught error, an unhandled rejection, a `file://` launch, and a dashboard
  that still hasn't rendered after ten seconds. It prints the failing URL, the
  error text, likely causes and a Reload button instead of white nothing.
- **`.nojekyll`** — GitHub Pages serves the repository verbatim; no Liquid pass,
  no Jekyll exclusions in the middle of a static app.

### Changed

- `js/main.js` removes the splash itself when startup succeeds, and renders an
  error card if `app.start()` rejects — previously a failure was only written to
  the console, leaving the page blank.
- Asset versions bumped (`?v=35`) so browsers holding a cached copy of the old
  shell fetch the new one.

### Fixed

- **Blank page on the GitHub Pages deployment.** `https://nardjay.github.io/2d-engine-studio/`
  served a document whose body stayed empty: the app is a JavaScript shell, so a
  module that fails to arrive leaves nothing on screen and nothing to debug. The
  page now always renders either the studio or the reason it could not.

## [3.2] — 2026-12-18

The Blocks palette grows from 103 to 135 blocks, and every definition is now
covered by a test that runs it.

### Added

- **Motion:** set rotation, turn by, move by x and y, set gravity, switch bounce
  on or off, "make … point towards …", and a generic "set *property* of *object*
  to *value*" writer covering x/y/w/h/rotation/vx/vy/gravity/layer/opacity/…
- **Looks:** toggle visibility, set text color, send to back, create a shape at
  x/y with a size, color and tag, delete every object with a tag, and set an
  object's hitbox.
- **Control:** "stop this script" (returns from the current hook only) and
  "log … to the console".
- **Variables:** multiply a variable by a value.
- **Operators:** smaller/larger of two values, powers, square root, sin and cos
  in degrees, "chance N%", "pick random from A or B", and "keep V between min
  and max".
- **Sensing:** property of an object, distance between two objects, object count,
  tagged-object count, "mouse over …?" (uses the object's hitbox), and camera x/y.
- **Conditions:** *if* blocks accept "mouse over *object*" and "chance N%"
  alongside the existing variable/key/mouse/touching/number tests.
- **`listBlocks()` and `sampleBlock()`** exports: the block inventory and its
  default values, used by the new test suite and safe for tooling.

### Changed

- Reporters look objects up with `objects().find(...)` instead of `obj(...)`:
  renaming or deleting an object no longer kills a script that reads it.
- A value field now keeps `cam.x` / `cam.y` as expressions instead of turning
  them into the string `"cam.x"` (the ▾ picker offers both).
- Rendered blocks carry `data-blk="<type>"`, so tests and inspection tools can
  identify a block without parsing its label.

### Fixed

- The `spawn`-style blocks that emitted `spawn(...)` options now pass a `tags`
  array, so spawned objects can be counted and cleaned up by tag.

### Tests

- New `tests/blocks-regressions.html` (15 tests): every definition compiles,
  every statement block executes in the real runtime, every reporter returns a
  usable value, loops terminate, the palette renders every category and block,
  and the newest blocks are pinned down behaviourally.

## [3.1] — 2026-12-18

Hitboxes become real shapes, with overrides and a debug view.

### Added

- **Shape-accurate collision.** `ellipse` collides as a circle, `triangle`,
  `diamond`, `pentagon`, `hexagon`, `star` and `arrow` collide as their exact
  outline (concave points included), everything else as a box. Used by
  `touching()`, trigger zones and hover.
- **Per-object hitbox overrides** — `hitShape` (`auto`/`box`/`circle`/`polygon`),
  `hitW`/`hitH` (0 = full size), `hitOffsetX`/`hitOffsetY`, and `hitboxRotate`
  for rotation-aware collision (off by default). Inspector → **Hitbox**.
- **`F2` debug overlay** — every hitbox outlined in the Scene view and during
  Play, colour-coded (box / circle / polygon / trigger). The selected object
  always shows a dashed hitbox preview while editing.
- **API:** `hitbox(sel)`, `pointIn(sel, x, y)`, `setHitbox(sel, {...})`, and
  `touching(a, b, "boxes")` for the legacy test. All three new names are in
  autocomplete and the script scope.

### Changed

- `js/render.js` no longer owns the clip-path polygon literals; they moved to the
  new `js/hitbox.js`, which the renderer and the runtime both read. The shape you
  see and the shape that collides are now one definition.
- `touching()` and trigger zones use the accurate shapes by default. Games that
  tuned collisions around bounding boxes can pass `"boxes"` as the third
  argument to get the old behaviour back per call.
- The exporter inlines `hitbox.js`; exported games get the same collision.

### Fixed

- Hover ignored the drawn shape: a star's empty corners hovered, and a shrunken
  hitbox had no effect on hover. Both now use the resolved hitbox.

## [3.0] — 2026-12-18

Bug-fix release across the runtime and the editor.

### Fixed — runtime

- Camera no longer forgets its follow target when that object is destroyed.
- Spawned objects keep their draw order (spawn order now matches DOM order).
- Variables created by `set()` resolve immediately in `{{labels}}` and counters.
- Counter repaints when `costAmount`, `prefix` or `suffix` changes.
- Unhover fires when the pointer leaves the stage, not just the object.
- `setVideo()` is now actually in script scope — it existed in the API object,
  autocomplete, block generator and docs, but was missing from the wrapper's
  destructuring list, so every call threw `ReferenceError`.

### Fixed — editor

- Ungrouping from the group menu no longer throws.
- Renaming the active scene keeps it active and rewrites `startScene`, object and
  group references.
- Duplicating a scene no longer adds its objects twice; ids stay unique and
  `groupId` is cleared.
- Inspector edits (radius, border, shadow, cursor, …) repaint the canvas instantly.
- Marquee selection skips locked objects.
- Editor shortcuts are inert while a game is running — no nudging, deleting or
  autosaving behind Play.
- **Events → Script** emits runnable, named code.

### Changed — docs

- README rebuilt as a front page; `docs/banner.svg` added.
- New: [docs/architecture.md](docs/architecture.md), [docs/CHEATSHEET.md](docs/CHEATSHEET.md),
  [docs/README.md](docs/README.md), [CONTRIBUTING.md](CONTRIBUTING.md), this file.
- Scripting API reorganized by task and completed against the runtime source.
- Object reference corrected to 8 shape kinds and the full property set.
- Limits, undo depth (60) and version markers corrected everywhere.

## [2.9] — 2026-12

### Fixed — Lua compiler

- Anonymous functions (`local f = function(x) … end`) compile correctly.
- Nested tables (`{ {1,2}, {3,4} }`) convert recursively.

## [2.5 – 2.8] — 2026-12

Incremental builds released together; listed as one band.

### Added

- **On hover / On unhover** script hooks, hit-tested from the stage so they survive
  physics rebuilds; `changed()` for variable-change edges.
- **Save system:** `save`, `load`, `hasSave`, `clearSave` (per project, in
  `localStorage`).
- **`clone()`** — deep copy including scripts.
- **Autocomplete** in the script editor (`Ctrl+Space`): API, keywords, your
  variables and object names.
- **Sound assets** — import mp3/wav and play by name; `beep()` stays for synth tones.
- **`touching()`** with circle math for ellipses, plus gravity / velocity / bounce
  fields integrated by the runtime.
- **Self-serve scenes** — per-scene size and background, scene chips, persist
  objects, `gotoScene` / `nextScene` / `previousScene`.
- **Touch input** mapped onto `mouse.x/y/down`.
- `tagged()`, `setVideo()`, `timerReset()`, `timerChange()`, `len()`, exported
  Code tab, Events → Script.

### Fixed

- Camera releases a destroyed target; spawn order matches draw order.
- Runtime console dedupe (`×N`) and throttled re-render.
- Explorer windowing for very large projects (300 rows, then "Show all").

## [2.4] — 2026-11-26

### Changed

- **Documentation rebuilt as The Handbook**, 22 chapters in 9 parts, generated from
  the real API instead of memory. Every field, hook payload and limit re-verified.
- Credit to Jaynard (@nardjay) in the docs header, footer, license chapter, README
  and `LICENSE`.
- Publishing chapter added: itch.io, GitHub Pages, file distribution.

### Fixed

- Documented functions that did not exist (`collide`, `hits`, `onGround`, `vel`,
  JS `print`) were removed; the real names (`touching`, `log`) documented.

## [2.3] — 2026-11-26

### Added

- 3D easter egg restored: Konami code spins a CSS-3D cube and documents the real
  `rotX`/`rotY`/`z` object fields.

### Fixed

- `serve.ps1` rejects drive-letter/colon paths and NUL bytes, blocks encoded
  traversal — tested against nine attack patterns.
- Runtime error-spam guard: threshold can no longer be skipped, and `resetState()`
  clears broken-script flags so "press Reset" really re-arms scripts.
- Prototype-pollution audit of project import documented (no global vector found).

## [2.2] — 2026-11-24

### Added

- `serve.ps1` — dependency-free PowerShell static server (PowerShell first, Python
  fallback in `start.bat`), no-store caching, traversal and `.git` blocking.
- Dashboard **Data** menu: download all projects, import a JSON backup (fresh ids,
  never clobbers), delete all.
- **Download Game** on every project card.

## [2.1] — 2026-11-24

### Added

- MIT `LICENSE`, `.gitignore`, first commit.

### Fixed

- Number-bound toggles flip `0 ⇄ 1` instead of erroring.
- Explorer windowing for projects with more than 300 loose objects.

## [2.0] — 2026-11-24

### Removed

- All 26 built-in game templates and the hidden Warp Zone. The editor is the
  deliverable; docs re-aimed at building your own games.

### Fixed

- Group rotation no longer poisons members with `NaN` on fresh objects.
- `rotation` / `z` / `rotX` / `rotY` default to 0 on creation.
- Scene boot filter, scene-entry depenetration and spawn-into-scene verified.

## [1.9] — 2026-11

### Added

- Game-level scripts: On start, On update, On click, On key, On scene.
- Object extras: Tags, blend mode, shadow, cursor.
- Editable scene backgrounds; scenes up to 8192×8192.
- Explorer search, resizable divider, group folders, layer badges.
- Console dedupe; Events → Script.

## [1.8] — 2026-11

### Added

- Real scenes with their own name, size and background; scene chips.
- Groups (`Ctrl+G` / `Ctrl+Shift+G`) and folder view.
- Layer buttons and badges.
- Touch events feeding the mouse API.

### Fixed

- Multi-delete from the Explorer row and the context menu honors the whole selection.

## [1.7] — 2026-11

### Added

- Camera follow/unfollow/moveTo/shake, world larger than the view, viewport culling.
- Trigger zones with On enter / On exit and the `other` handle.
- Emitters and `emit()` particle bursts, pooled, capped at 260.
- `view()`.

## [1.6] — 2026-11

### Changed

- `obj()` is O(1) via a rebuild-on-change name/id index (0.12 ms per 20k lookups).
- Inspector shows "Editing: Canvas" context; bottom dock 216 → 150 px; status bar
  trimmed to selection + mode.
- Docs: perf caching, shadowing warning, JS vs Lua examples, async `wait()`,
  live `spawn()` handles, `pcall`.

## [1.5] — 2026-11

### Added

- Save slots, standalone export, asset drag-and-drop, text styling (7 font
  families, outline, shadow, spacing, line height).

### Fixed

- Grid disappearing after `render()` (background shorthand wiped `backgroundImage`).
- Refresh returning to the dashboard; unsaved edits lost on refresh.
- Export stripped from ~130 KB to ~90 KB and verified booting in an iframe.
- Runtime incremental refresh: 400 objects 2.7 → 1.8 ms/frame, DOM nodes == objects.

## [1.4] — 2026-11

### Added

- 8 shape kinds (rect, ellipse, triangle, diamond, pentagon, hexagon, star, arrow).
- Circle-accurate collision for ellipse pairs.

### Fixed

- Triangle existed in the model but never rendered.
- Lua `math.random(a, b)` compiles to `randInt(a, b)`; positional
  `table.insert` / `table.remove` work.
- Dashboard hero layout on narrow screens.
