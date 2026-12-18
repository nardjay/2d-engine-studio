# Bug Hunt — December 2026

Every item below was **reproduced live in the browser or with executed test
cases** (ESM-parse fuzz, runtime fixtures, DOM inspection), not by eyeballing.
Status ticks update as each fix lands and is verified.

**See also:** [CHANGELOG.md](../CHANGELOG.md) for release history, [limitations.md](limitations.md) for current limits, [roadmap.md](roadmap.md) for what is next.

## Red — confirmed bugs (live-repro'd)

- [x] **B1. One Ctrl+Z can wipe many edits (duplicated key handlers)**
  `js/editor/editor.js`: `buildUI()` adds a fresh `keydown` handler to
  `document` on every editor open; none are ever removed (`close()` sets
  `built=false` → next open re-registers). Proof: after 4 re-opens, one
  synthetic Ctrl+Z undid **3 history steps at once** (index 3→0, objects lost).
  Related leak: `workspace.js` adds `pointermove`/`pointerup` on `window` per
  construction, never removed → one orphan pair per editor re-open.

- [x] **B2. Progress bars freeze during play**
  `runtime.js refreshDynamic()`: the rebuild signature `_dsig` includes each
  object's `variableId` value, but progress bars bind **`valueVarId`/`maxVarId`**
  instead. Proof: Score set to 42 → fill stayed `width: 0%` across frames.
  Repaints only when the bar's own properties change.

- [x] **B3. Button cost readout goes stale after any variable change**
  Same `_dsig` gap: `costVariableId`'s value is not part of a button's
  signature. Proof: var holding 42, button still rendered `Cost: 5 (0)`.

- [x] **B4. Bounce physics traps objects at the top of the canvas**
  `runtime.js tickPhysics()`: new projects ship `worldWidth/worldHeight: 0`;
  `toNumber(0, fallback)` returns `0` (fallback fires only on non-numeric), so
  floor = `0 − h` → bouncing bodies stick at `y ≈ 0` instead of the canvas
  floor. Proof: gravity+bounce ball ended at `y: 0` on a 600 px scene after
  1.2 s. `view()` also reports `0`, and `gotoScene`'s fall-through rescue uses
  scene dims — inconsistent with the physics bound.

- [x] **B5. Lua: anonymous functions compile to invalid JS**
  `luac.js`: the function regex is name-gated, so
  `local f = function(x) return x * 2 end` compiles to
  `let f = function(x) return x * 2 }` — broken (missing `{`).
  Every anonymous callback / function-as-value errors at compile time.

- [x] **B6. Lua: nested table literals break**
  `convertTables()` spans to the matching `}` and never recurses:
  `{ {1,2}, {3,4} }` → `[ {1,2}, {3,4} ]` → SyntaxError.
  Tile grids / matrices (the roadmap's tile map) can't be written in Lua.

- [x] **B7. Exported games lose widget styling (class-name drift)**
  `render.js`/runtime emit `.rt-switch`, `.rt-disabled`, `.rt-input`,
  `.rt-range`, `.up-cost`, `.up-label`, `.img-missing` and
  `.ui-object-image img` — all verified missing from `js/exporter.js`
  `EXPORT_CSS` (textual diff vs `css/styles.css`). The legacy `.tg-box` rules
  in EXPORT_CSS reference an obsolete class (dead CSS).
  Exported toggles/sliders/inputs/buy-buttons render unstyled.

## Yellow — smaller issues

- [x] **S1. Legacy `raw.scripts` migration can double-run scripts**
  `normalizeObject` pushes migrated hook scripts even when a `codeScripts`
  entry already exists for the same object+hook → click hooks fire twice.

- [x] **S2. Async script tail survives Stop**
  `await wait(1)` continuations keep writing variables into the live runtime
  after stopRuntime; `playAsset` Audio objects have no stop-all.
  Users see values/stat text change after pressing Stop.

- [x] **S3. beforeunload autosave is async — can still lose ~1 s of edits**
  The IndexedDB write started during unload may not complete.

- [x] **S4. Beep at master volume 0 still makes a tiny pop**
  `gain.exponentialRampToValueAtTime(0.001, …)` uses an absolute target,
  unscaled by `settings.volume`.

- [x] **S5. `gotoScene("typo")` silently blanks the game**
  Unknown name falls back to main-scene dims but hides every object and
  reports nothing.

- [x] **S6. Dead code**
  `storage.js`: `withStore()`/`memoryRequest()` never used.
  `runtime.js`: `GameRuntime._keyRef` incremented but never read.

- [x] **S7. An object legitimately named "Upgrade Button" gets renamed to the
  type label** by legacy normalization in `normalizeObject`.

## Orange — limitations to document at minimum

- [x] **L1. README claims `index.html` opens directly — false on Chrome/Edge**
  `file://` module scripts are CORS-blocked; only `start.bat` / `serve.ps1`
  work. Fix wording + detect and warn on file:// at boot.

- [x] **L2. Lua table indexing compiles straight to JS semantics**
  `t[1]` returns the first JS array element in Lua terms the *second* one.
  Off-by-one silently. Minimum: document + lint warn on `t[1]`-style reads.

- [x] **L3. Lua `and`/`or` return JS truthiness** (`false`/`""`/`0`) instead of
  Lua semantics; document.

- [x] **L4. `docs/roadmap.md` contradicts `docs/limitations.md`**
  Roadmap "can NOT do yet" still lists sound files and camera, both shipped.

- [ ] **L5. Unimplemented feature matrix gaps** (multi-return, `require`,
  sprite flipbooks, custom event bus, debugger/breakpoints) — already partly
  documented; keep honest.

- [x] **L6. In-browser storage is gone on reload when run from `file://`**
  (fallout of L1; the memory fallback is per-tab — moot once the boot guard steers
  users to the server.)

- [x] **S8. (found during fix verification) Stale ES modules with `py -m http.server`**
  `py` fallback (and `start.bat`'s fallback) serves JS with no cache headers, so
  after an engine update browsers can keep booting OLD modules — verified
  directly during this session (fix present on disk, old behavior in page until
  the server sent `no-store`). `serve.ps1` already sends `Cache-Control:
  no-store`; index.html now also uses `js/main.js?v=30` per the existing
  convention. Remaining gap: nested module-graph imports still follow browser
  heuristics — README now recommends the PowerShell server.

## Verification

- [x] V0. Baseline audit
- [x] V1. All fixes re-verified on a no-store server (deterministic runtime
  fixtures + editor reopen flow): B1 = 1 undo step per Ctrl+Z after 3 re-opens;
  B2 = 42%, B3 = "Cost: 5 (42)", B4 ball rests at y=560 with world 960x600,
  Lua anon fn + nested grid compile & run (Out=6, 0 errors), S2 wait tail
  killed on unmount, S4 silent at volume 0, S5 unknown scene warns + keeps
  scene, S6 dead code gone, S7 names survive, S1 no duplicate click hook,
  B7 export stylesheet contains every live class.
- [x] S3 mitigation only: visibilitychange+beforeunload both flush, but a
  truly instant close can still lose the last sub-second edit (no sync IDB).

## V2 — "Bubble Rush" full-game stress test (tests/bubble-rush.json)

A real 2-scene game (26 objects, JS + Lua + Blocks scripts, triggers, camera,
save/load, timers, audio) was built and verified live to shake out engine
issues the earlier fixtures missed.

- [x] **B6 follow-up: `luac.convertTables` misdetected `{ {id=…} }`** (a list
  wrapped hash) as a hash table → `xs[randInt(1,#xs)]` style idiom crash-proof.
  Fixed with a depth-aware `hasTopLevelAssign()` scanner in `js/runtime/luac.js`;
  the game's Lua spawner (11 bubbles/frame checks, array-of-tables positions)
  now compiles and runs — 0 script errors.
- [x] **Blocks editor drag & drop round** (all verified by simulated pointer
  drags in the live editor over this game's fixtures):
  - [x] Whole canvas accepts drops (root stack filled `.blk-workspace` — a
    short stack used to silently reject releases over empty canvas).
  - [x] Dragging a canvas block over the palette = delete (trash-hot
    highlight + release hint; scratch-style trash without stealing space).
  - [x] Dropping a reporter on a value field REPLACES it (was: insert at
    caret → garbage like `mouse.down15` silently stringified).
  - [x] `wait`/`timer set` fields accept expressions (num inputs silently
    killed `wait (mouse.x)`; num fallback coerced to a constant).
  - [x] Hover/enter/exit trigger scripts are now Blocks-compatible (four new
    event hats matching those hooks — before, such scripts showed an empty
    Events palette and had no usable Blocks at all), plus 14 new blocks: set
    x/y, delete object, clone, particle burst, wait-until, repeat-until
    (auto-yielding), mouse x/y, key down?, clock, value-changed?, Data
    category (save/load all variables to slots), Camera category (follow /
    stop following / shake / warp).
  - [x] Self-subtree drop guard (can't drop a C-block into itself) — verified.
  - [x] Hat replace + hat clamping, unknown-block resilience, Lua-script lock —
    all verified via live simulation.
  - [x] **B8 (found by user, live project): "when touching" hat generated
    `touching(obj("X"))` — missing the `self` operand → runtime threw
    `Unknown object: undefined` and disabled the script every frame.** Also
    every block whose object field was blank generated `hide("")`-style calls
    that throw `Unknown object:`. Both classes fixed: all obj-selector fields
    now emit `self` when unset (`osel()` helper), and Timer blocks got real
    object pickers instead of a hardcoded "timer" name. Verified by
    regenerating the user's project live: clean run, 0 errors.
  - [x] Play mode no longer outlines EVERY clicked object in green
    (`rt-flash` removed from editor.js + css) — console receipt stays.
    Verified: 0 `.rt-flash` nodes after live click; CDP confirmed no
    rt-flash rule remains in any stylesheet.

- [x] S3 mitigation only: visibilitychange+beforeunload both flush, but a
  truly instant close can still lose the last sub-second edit (no sync IDB). on `main` @ `85b0002` (fresh clone state, clean tree).

## V3 — Deep regression pass

- [x] **B9. Saved event triggers were normalized to click**: only `start` was
  preserved; purchase, broke, key, scene, enter, exit, and timer events all
  changed behavior after opening/importing a project. Normalize all supported
  runtime triggers and retain the normalized key filter.
- [x] **B10. Variable interpolation stayed stale during Play**: changing a
  variable updated counters/widgets but not button, text, or toggle labels
  using `{{Variable}}`. Include resolved text in the incremental-render
  signature.
- [x] **B11. Runtime layer changes did not repaint**: `bring()` and scripts
  changing `layer` left the old CSS stacking order because the layer was
  missing from the refresh signature. Include it and update `z-index`.
- [x] **S9. Storage-restricted browsers could fail at startup**: dashboard
  preferences and session restore accessed `localStorage` outside guards.
  Treat those preferences as optional, and show the in-memory warning only
  after IndexedDB has actually failed.
- [x] V3 verification: browser round-trip preserves all 9 event triggers and
  lowercases key filters; blocked `localStorage` no longer prevents startup;
  forced IndexedDB failure displays the in-memory warning. Runtime repros
  confirmed stale interpolation and layer order before the fixes and updated
  values/order afterward.

## V4 — Script-mode audit

- [x] **B12. Async `On update` scripts multiplied every frame**: JS, Lua
  `wait()`, and Blocks `forever`/wait blocks could start another copy while
  the prior run was still awaiting. Update hooks now run single-flight; object
  hooks also release their in-flight guard after completion or error.
- [x] **B13. Lua table conversion rewrote braces in comments**: a comment such
  as `-- example { ...` could be parsed as a table and corrupt following Lua
  code. Protect comments through transpilation, then restore them.
- [x] Corrected the Lua `pcall` guide example: multi-return assignment is not
  supported, so the example now reads the returned array using documented
  JS-compatible indices.
- [x] V4 verification: game-level JS and Lua update hooks held at one active
  run during waits; Blocks `forever` loops ran without multiplying; 61 block
  generators compiled; Lua comment/table/function/loop/pcall samples compiled
  successfully.

## V5 — Operators, scene backgrounds, and narrow panes

- [x] **Operators category expanded**: added `>=`, `<=`, `!=`, contains,
  string length/case conversion, round, absolute, floor, and ceiling reporters.
  Division safely returns `0` for a zero divisor, and text comparisons remain
  string-based where numeric conversion is not valid.
- [x] **Scene background placement**: image asset tiles and context menus expose
  **Set as scene background** / **Background** for the active scene. Setting the
  `main` scene image also updates the project fallback background.
- [x] **Operators styling**: Operators blocks use a distinct green category color.
- [x] **Narrow editor panes**: the Blocks layout switches to category tabs,
  palette, and canvas based on the script-editor container width. The canvas
  scrolls independently and short stacks keep the full drop area.

## V6 — Bug hunt (December 2026)

Same method as V1–V5: every item below was **reproduced before the fix and
re-run after it** (jsdom + the two browser suites) rather than spotted by eye.

### Runtime

- [x] **B14. The camera kept following a destroyed object**
  `runtime.destroy()` removed the object from `project.objects` but never set
  the `__gone` flag that `tickCamera()` reads, and never released
  `camera._target`. Proof: `cam.follow("Runner")` + `destroy("Runner")` left
  `camera._target` pointing at the detached copy forever, so the camera froze at
  the death position and a respawn was never followed. `destroy()` now marks the
  object gone, hides it, clears the camera target and any hover id, and
  `tickCamera()` releases targets that are no longer in the object index.

- [x] **B15. Several spawns in one frame rendered in reverse order**
  `refreshDynamic()` inserted every brand-new node before the same
  `world.lastElementChild`, so three spawns produced DOM order `C,B,A` against
  draw order `A,B,C` (wrong paint order for equal layers). The pass now tracks
  the next node in draw order and inserts before it (or appends for the last
  one). Verified: DOM order equals `orderedObjects()`.

- [x] **B16. Variables created at runtime never resolved**
  The render context (`createRenderContext`) snapshots name → variable maps when
  the runtime resets. `set("Fresh", 7)` created the variable but `{{Fresh}}` in a
  text label stayed a literal token and `ctx().getVarByName("Fresh")` was
  `undefined` until Play was restarted. `set()` now rebuilds the context when it
  creates a variable. Verified: label renders "Hi 7" and counters follow.

- [x] **B17. Cost readout and counter affixes stayed stale during Play**
  The repaint signature `_dsig` omitted `costAmount`, `prefix`, and `suffix`, so
  a button kept showing `Cost: 5` after the amount changed to 9 and a counter
  ignored new affixes. All three are part of the signature now. Verified: the
  cost label and counter text update in place.

- [x] **B18. "On unhover" never fired when the pointer left the stage**
  `mouseleave` only cleared `mouse.down`; the hover id survived, so the object
  stayed "hovered" for the rest of the session. Leaving the stage now sets a
  pointer-outside flag and re-runs the hover hit test (also cleared on Play /
  Reset). Verified: hover then leave fires the unhover hook.

### Editor

- [x] **B19. Ungrouping from a group menu threw `ReferenceError: Ungroup is not defined`**
  `editor.ungroupGroup()` called `commitHistory(Ungroup)` — an undefined
  identifier. The members were already released when it threw, so the panels,
  history, and autosave were never updated (the UI looked untouched). Fixed to
  `commitHistory('Ungroup')`. Verified: no throw, history/Undo update.

- [x] **B20. Renaming the *active* scene jumped the canvas to another scene**
  `sceneMenu()` renamed `sc` first and then checked `if (this._activeScene ===
  sc.name)` — always false, so `_activeScene` kept the old name and
  `activeScene()` fell back to the first scene. Rename is now a real
  `Editor.renameScene()` that captures the active state first and also rewrites
  objects, groups, and `settings.startScene`. Verified.

- [x] **B21. Duplicating a scene added every object twice**
  `cloneObject()` already appends the copy to `project.objects`; the menu pushed
  it again, leaving two references under one id (double painting, broken
  selection). Extracted to `Editor.duplicateScene()`: one entry per clone, fresh
  ids, `groupId` cleared (groups belong to the source scene). Verified: 2 → 4
  objects, all ids unique.

- [x] **B22. Inspector style edits did not repaint the canvas**
  `workspace.updateNode()` compared a narrow signature (`type/text/bg/color/
  fontSize/bold/italic/kind/visible/opacity/rotation`), so corner radius, border
  width/colour, font family, spacing, outline, alignment, fill colour, shadow,
  blend, and cursor changes stayed invisible until an unrelated edit forced a
  full render. The signature now covers every visual property and only excludes
  the ones the fast path writes (plus non-visual data). Verified for radius,
  border, shadow, and cursor.

- [x] **B23. Marquee selection grabbed locked objects**
  Locked objects are supposed to be click-through on the canvas, but dragging a
  selection box over them added them to the selection (and to group moves).
  The marquee now skips locked objects and editor-only folders.

- [x] **B24. Editor shortcuts edited the project while the game was running**
  Both the runtime and the editor listen on `document`, so pressing an arrow key
  during Play nudged (and committed + autosaved) the selected object, and
  `Delete` deleted it. The editor key handler now stops after Ctrl+S while
  `this.runtime` is set. Verified: arrows/Delete are inert during Play and resume
  after Stop.

- [x] **B25. "Event → Script" produced non-working code**
  `EventsPanel.toScriptCode()` emitted `add(undefined, 2)`, `show("")`, and raw
  `// type: {…}` comments because it used ids where the API needs names and read
  fields (`variable`, `target`, `value`) the action model does not have.
  It now resolves ids to names and mirrors `runtime.applyAction` per variable
  type (numeric math, text concat/replace, boolean set). Verified by running the
  generated code in a live runtime and comparing the effects.

### Smaller items

- [x] **S10. Dead code**: `variables.deleteVariable()` contained
  `s.code = s.code` in a loop (no-op, and it implied a rename pass that does not
  exist); removed.
- [x] **S11. Scene size was ignored in three places**: snapping, the inspector's
  "Center H/V" buttons, and the settings dialog's start-scene list all used
  `project.settings` (or object scenes) instead of the real scene list/size, so
  multi-scene projects snapped and centred against the wrong canvas and could
  not pick an empty scene as the start scene.
- [x] **S12. Lint sweep** (`eslint no-undef/no-self-assign/no-dupe-*` over
  `js/`) is clean apart from `ClipboardItem`, a real browser global.

### Verification

- `tests/runtime-regressions.html` — 5 new tests (destroyed camera target,
  spawn order, runtime variables, cost/affix repaint, hover leave). Run under a
  local server (`start.bat`) for all 23; the two Catch-the-Star fixtures
  `fetch()` `examples/catch-the-star.json` and therefore need HTTP, not
  `file://`. All existing tests still pass.
- `tests/editor-regressions.html` — new suite, 7 tests (ungroup, scene rename,
  scene duplicate, canvas repaint, marquee lock, Play-mode shortcuts, event →
  script round trip). 7/7 pass.
- No errors or unhandled rejections were logged by either suite.

## V7 — Documentation audit (December 2026)

Rewriting every `.md` against the source turned up one real engine bug and three
documentation errors.

- [x] **B26. `setVideo()` was never in script scope.** The function existed in the
  runtime's `api` object, in the editor's autocomplete list, in the **Looks → set
  video** block generator and in the docs — but `setVideo` was missing from the
  destructuring list inside the `new Function` wrapper in `runScript`. Every call
  threw `ReferenceError: setVideo is not defined`, including scripts generated by
  the block, so the entire video-from-code path was dead. Fixed by adding the name
  to the wrapper's destructure list. Added to `docs/scripting-api.md` and the A–Z
  index so it cannot quietly disappear again.
- [x] **Docs: undo depth.** Every page said "50 snapshots"; `js/history.js`
  defaults to `limit = 60` and the editor never overrides it. Corrected in README,
  roadmap, limitations and the cheat sheet.
- [x] **Docs: shape kinds.** `docs/objects.md` listed `rect / ellipse / triangle`;
  the inspector and renderer support eight kinds. Corrected, with collision notes.
- [x] **Docs: version drift.** `limitations.md` stopped at v2.4 while `lua.md`
  cited v2.9. Release history moved to a single `CHANGELOG.md`; limitations now
  points at it instead of duplicating dates.
- [x] **Docs: stale roadmap.** The "next candidates" list in `limitations.md` still
  asked for scenes, camera and touch input — all shipped. Replaced by the
  prioritised roadmap in `roadmap.md`.

### Verification

- `tests/runtime-regressions.html` 21/23 and `tests/editor-regressions.html` 7/7
  after the `setVideo` change (the two Catch-the-Star fixtures need HTTP).
- Direct runtime check: a script calling `setVideo("TV", "clip")` now sets
  `videoSrc` and repaints instead of throwing.

### V8 — Blocks expansion (2026-12-18)

Thirty-two new blocks went in with their own test suite. The suite caught one real
editor bug and one design trap.

- [x] **B27. `cam.x` pasted into a value field became the string `"cam.x"`.**
  `valueExpr()` in `js/editor/blocks.js` decides whether a value field holds a
  number, a string or an expression. It whitelisted `mouse.x`, `dt`, `time`,
  `self` and `other` as bare expressions and everything else fell through to
  `JSON.stringify`, so the new **camera x / camera y** reporters — and the ▾
  picker entries that insert them — silently produced text. Screen coordinates
  then compared against a string. Fixed by admitting `cam.<prop>` to the
  expression whitelist; the blocks suite now compiles every reporter through a
  value field so a new snippet cannot repeat this.
- [x] **Design trap: reporters that call `obj(name)`.** `api.obj()` throws
  `Unknown object` when a name no longer exists, and a *reporter* runs inside
  someone else's expression — one renamed object would take down the whole
  script. The new property/distance/mouse-over reporters therefore resolve
  through `objects().find(...)` and return `0`/`false` when the object is gone.
  Older reporters (`timer seconds`, `timer running`) still use `obj()` and keep
  their previous behaviour; the difference is noted here rather than silently
  changed.

### Verification

- `tests/blocks-regressions.html` 15/15 — every definition compiles, every
  statement block runs in the real runtime, every reporter returns a value, the
  palette renders all 135 blocks, and the new blocks are pinned behaviourally.
- `tests/runtime-regressions.html` 27/29 and `tests/editor-regressions.html` 8/8
  (the two Catch-the-Star fixtures need HTTP).
- Export smoke test: a Blocks-generated `onStart` (set variable, spawn a tagged
  shape, log) was exported to a 116 KB standalone HTML, which booted in jsdom,
  ran the script (`[game] booted`) and rendered both objects.

## Found while shipping 3.5 (fixed)

- [x] **The game loop ran on two different clocks.**
  `startLoop()` seeded `last` from `performance.now()` but each frame used the
  `requestAnimationFrame` timestamp, and the two do not share a time origin. `dt`
  came out negative on some frames: countdown timers *grew* instead of ticking,
  and update scripts moved things backwards. The loop now trusts the rAF timestamp
  only (`last = null` on the first frame) and clamps `dt` to `[0, 0.1]`. Caught by
  the timer tests, which is exactly what they were for.

- [x] **`unmount()` crashed on a runtime that never mounted.**
  The new pointer maps were created inside `mount()`, but `destroy()` calls
  `unmount()` first — so every `new GameRuntime(...).destroy()` threw
  `Cannot read properties of undefined (reading 'clear')`, which took 27 of 36
  runtime tests down with it. Runtime state now lives on the object with guarded
  clears.

## Found while shipping 3.10 (fixed before commit)

A review pass scored the project 8.6/10 and listed concrete bugs. Every item
below was fixed with a test that fails on the old code; the suite went from 81 to
98 tests, and two of those tests found bugs the review had not listed.

- [x] **`touchstart` was registered with `undefined`.** `js/runtime/runtime.js`
  added `stage.addEventListener('touchstart', this._onTouchStart)` *above* the
  `this._onTouchStart = …` assignment, so the stage listened with `undefined` and
  touch tap/drag never fired on a phone. The same block still had
  `stage.addEventListener('mouseup', this._onStageUp)` before `_onStageUp`
  existed, and `mousemove` was registered twice. **Found by the new
  "unmount removes every listener it registered" test**, which compares every
  added handler with the one removed — it failed on `mouseup`, which is what led
  back to the ordering bug.

  ```js
  // before: listener registered while the handler was still undefined
  this.stage.addEventListener('mouseup', this._onStageUp);
  …
  this._onStageUp = () => { this.mouse.down = false; … };
  ```

- [x] **Edge-to-edge boxes were "not touching".** `aabbOverlap` used strict `<`,
  so a player standing exactly on a platform (`y + h === platform.y`) failed the
  ground check that every platformer starts with. The new subsystems test
  ("touching and collinear hitbox edges count as touching") failed on its first
  run. Overlap is now inclusive with `EPS = 1e-9`; a 1 px gap still reports false,
  and the solver's `ox/oy <= 0` guard keeps resting contact from jittering.

- [x] **`hitboxOf(null)` threw** a `TypeError` from inside the debug overlay when
  an object was destroyed mid-frame. It returns a zero box now.

- [x] **A body without `vx` turned into `NaN`**, and a string velocity
  concatenated (`'40' * 0.5` is fine, but `x + '40'` is not). `physics.js` coerces
  the velocity once, moves with the coerced number and writes `obj.vx` back.

- [x] **The exporter shipped a stale engine.** The bundle fetched `js/*.js`
  through the browser cache with no version in the URL, so an export could inline
  the previous release. It now reads `?v=` from `index.html` and refetches with
  `cache: 'no-store'`. `tools/export-check.mjs` builds an export with every object
  type and boots it in jsdom to prove the bundle is a valid classic script.

- [x] **`stripModuleSyntax` was a regex.** Multi-line imports, `export default`
  and re-exports broke it; it is a line scanner now, and the export check fails if
  any `import`/`export` survives into the bundle.

- [x] **The Variables panel reported "unused" for Blocks projects.** It only
  scanned hand-written scripts, so anything bound through `variableId`,
  `valueVarId`, `maxVarId`, `costVariableId` or `{{name}}` text — i.e. a whole
  clicker game — read "unused". It also appended the badge to the wrong column.
  Test: "the Used-in column understands Blocks code and widget bindings".

- [x] **`hitboxOf` did *not* get scale support.** The review asked for
  `scale`/`scaleX`/`scaleY` to be applied; a grep proved those fields do not exist
  in the model or the renderer, so applying them would have inflated hitboxes of
  art that is not scaled. The decision is now a comment in `hitboxes.js` (resize
  `w`/`h` instead) rather than a fix that would have been a new bug.

## Found while shipping 3.6 (fixed before commit)

- [x] **The collision solver pushed overlapping pairs *together*.** `pushPairApart`
  rotated the separation vector the wrong way, so a player resting on a wall was
  driven into it frame after frame instead of out. The new runtime test ("the
  solver separates overlapping bodies") failed on the very first run with negative
  separation, which is why it exists. Sign fixed and commented (`dir` points from b
  to a).

- [x] **A duplicate `deepClone` import made the editor un-importable.**
  The prefab work added an import line that already existed at the top of
  `js/editor/editor.js`; the module failed with `Identifier 'deepClone' has
  already been declared`, which in the browser is a blank editor. `node --check`
  on every touched file is now part of the routine.

- [x] **A helper landed inside a class body.** `freshObjectName` was first written
  between two methods, so `class Editor { … }` closed early and the module threw
  `Unexpected identifier`. Moved to module scope, below the class.

- [x] **Prefab UI was rendered in a method with no `project` in scope.**
  The Prefab section was added to `renderScript(obj)`, which never receives the
  project — selecting any object threw `project is not defined`. It now lives at the
  end of `renderObject`, where `project` is a local.

- [x] **The empty-cell tile reporter looked broken in the suite.**
  "Every reporter returns a usable value" flagged `tile_at`, because an empty cell
  honestly returns `''`. The fixture now paints a tile (`Map` at `0,0 = 3`) and the
  block's object field prefers a tilemap, so the test proves a real read instead of
  excusing an empty one. The same test's object count is derived from the fixture
  rather than hard-coded, so adding a fixture object can't silently break it.
