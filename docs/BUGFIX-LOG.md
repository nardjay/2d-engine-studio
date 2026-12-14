# Bug Hunt — December 2026

Every item below was **reproduced live in the browser or with executed test
cases** (ESM-parse fuzz, runtime fixtures, DOM inspection), not by eyeballing.
Status ticks update as each fix lands and is verified.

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
