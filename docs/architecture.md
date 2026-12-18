# Architecture

How ~9,000 lines of dependency-free JavaScript become an editor, a runtime and a
single-file game. Read this before changing engine code — it explains which files
a feature has to touch.

**Contents:** [Design constraints](#design-constraints) · [Boot path](#boot-path) ·
[Modules](#module-map) · [Model](#the-project-model) · [Editor](#editor-state-and-rendering) ·
[Loop](#runtime-mount-and-loop) · [Renderer](#renderer) · [Scripts](#scripting-pipeline) ·
[Export](#export-pipeline) · [Add a feature](#where-to-add-a-feature) · [Tests](#tests)

## Design constraints

1. **Zero dependencies, zero build.** ES modules loaded straight by the browser.
   No bundler, no transpiler, no `node_modules`. Anything that needs installing
   is out of scope.
2. **Three paths or it doesn't ship.** Every feature must work in the editor
   canvas, in live Play, and in the exported `.html`. The renderer is shared for
   exactly this reason.
3. **The source is the product.** Files are short and commented so a user can
   open `runtime.js` and change the engine.

## Boot path

```
index.html
  └─ js/main.js          App: purge legacy storage, restore last project, route
       ├─ dashboard.js   project gallery, import/export, data tools
       └─ editor/editor.js
            ├─ workspace.js     canvas: pan/zoom/select/drag/marquee/snap
            ├─ hierarchy.js     Explorer tree, groups, folders, search
            ├─ inspector.js     property panel for the selection
            ├─ blocks.js        block palette → code generator
            ├─ scriptEditor.js  JS/Lua editor tabs, hooks, autocomplete
            ├─ events.js        visual event blocks
            ├─ variables.js     variable list
            ├─ assets.js        images/sounds/videos, backgrounds
            ├─ presets.js       43 ready-made objects (type + defaults + script)
            ├─ snippets.js      134 code snippets, grouped by category
            ├─ prefs.js         per-browser editor preferences
            ├─ bottomPanel.js   dock tabs
            └─ debug.js         Console
```

`window.__app` exposes the app instance for debugging and automation;
`window.__rt` exposes the runtime during Play.

## Module map

| File | Role |
|---|---|
| `js/model.js` | Schema, defaults (`TYPE_DEFS`), factories, `normalizeProject` migration |
| `js/object-kinds.js` | The 30 types added in 3.14 — one record each (`label`, `icon`, `kind`, `defaults`, `fields`, `hint`) plus the behaviour sets and Create-panel groups |
| `js/render-kinds.js` | Drawing for those 30 types; returns `false` for an unknown type so `render.js` can fall back |
| `js/runtime/zones.js` | Zone maths (`applyZones`), plus `formatClock` / `typewriterCount` — pure functions, tested without a browser |
| `js/hitboxes.js` | Shape outlines + hit testing: `SHAPE_POINTS`, `hitboxOf`, `pointInHitbox`, `hitboxesOverlap`, debug drawing |
| `js/render.js` | `createRenderContext`, `buildObjectElement`, transforms — one renderer for editor, Play and export |
| `js/runtime/runtime.js` | `GameRuntime`: mount, loop, scenes, triggers, events, script API — the orchestrator |
| `js/runtime/physics.js` | gravity, integration, bounce, effective world size |
| `js/runtime/collision.js` | overlap, pair separation, the AABB-broad-phase solver |
| `js/runtime/camera.js` | follow, clamp, shake, culling margin |
| `js/runtime/timers.js` | countdown/stopwatch state and labels |
| `js/runtime/animation.js` | frame stepping (looping and one-shot) |
| `js/runtime/particles.js` | emitter maths, bursts, particle integration |
| `js/runtime/debugger.js` | `BreakpointSet`: compile, one-shot fire, error handling |
| `js/runtime/api.js` | the object every user script receives (`self`, `obj()`, `set()`, `tween`, camera, storage, audio) |
| `js/runtime/constants.js` | number props, widget types, the event-cascade guard |
| `js/dom.js` | the one `el()` hyperscript helper (editor, runtime and exporter share it) |
| `js/runtime/luac.js` | Lua → JavaScript compiler (no VM) |
| `js/editor/*` | Editor panels; each owns its DOM and reads/writes the project object |
| `js/exporter.js` | Inlines engine source + project data into one HTML file |
| `js/storage.js` | IndexedDB with localStorage and memory fallbacks |
| `js/history.js` | Snapshot undo/redo |
| `js/ui.js` | `el()` DOM helper, toasts, modals, context menus |
| `js/util.js` | ids, numbers, debounce, interpolation |

## The project model

A project is a plain JSON object — that is why export, import and undo are cheap.

```js
{
  id, name, createdAt, updatedAt,
  settings: { width, height, background, showGrid, gridSize, snap,
              volume, gravityScale, startScene, worldWidth, worldHeight },
  scenes:   [{ name, width, height, background }],
  variables:[{ id, name, type, value }],
  assets:   [{ id, name, kind, dataUrl }],
  objects:  [{ id, type, name, x, y, w, h, layer, scene, persist,
               gravity, vx, vy, bounce, rotation, z, rotX, rotY,
               tags, blend, cursor, groupId, folderId, locked, visible, opacity,
               codeScripts: [{ id, name, hook, lang, code, tree? }],
               events: [...],   // visual event blocks
               ...type-specific fields from TYPE_DEFS }],
  events:   [...]            // game-level visual events
}
```

`normalizeProject(raw)` is the only loader: it fills defaults, clamps scene sizes
(160×120 → 8192×8192), migrates old scene-name strings to scene records, and
repairs missing fields. **Anything reading stored data goes through it.**

## Editor: state and rendering

- One mutable `project` object; panels re-read it instead of subscribing to
  events. `editor.refreshAll()` re-renders workspace, hierarchy and inspector.
- **History is snapshot based.** `history.commit()` stores `JSON.stringify(project)`
  in a ring of 60; undo/redo swap whole objects. Simple, exact, and the reason
  every mutation must go through a commit point.
- **Canvas coordinates:** the stage is drawn inside a viewport with
  `panX`, `panY` and `zoom`. `clientToStage()` converts pointer coordinates;
  pointer-move handlers take **client** coordinates while drag records hold
  **stage** coordinates — mixing them is the classic editor bug in this codebase.
- Snapping compares edges/centres of the dragged selection against other objects,
  and is bypassed while `Alt` is held.

## Runtime: mount and loop

`runtime.mount(host)` builds the stage, one DOM node per visible object, and starts
one `requestAnimationFrame` loop. Frame order matters:

| # | Tick | Why the order is what it is |
|---|---|---|
| 1 | `tickTimers` | Timers must be able to fire their hook before scripts read them |
| 2 | `tickPhysics` | Gravity/velocity/bounce integration and world clamp |
| 3 | `runUpdateScripts` | Scripts see post-physics positions for this frame |
| 4 | `tickCamera` | Camera follows the object after it moved |
| 5 | `tickTriggers` | Enter/exit using final positions |
| 6 | `tickEmitters` | Spawn particles at emitter positions |
| 7 | `tickParticles` | Integrate + expire particles |
| 8 | clear `_pressed` | `pressed()` is edge-triggered for exactly one frame |
| 9 | `refreshDynamic` if dirty | One DOM pass per frame, only when something changed |

`dt` is clamped to 0.1 s so a backgrounded tab does not teleport objects on
return. `restart()` re-runs the mount path, which is why state resets cleanly.

## Renderer

`buildObjectElement(obj, ctx)` turns one object into one element: type-specific
structure, inline styles, text (`{{Variable}}` interpolation via `ctx.values`),
images, shape clip-paths, transitions.

`refreshDynamic()` is the performance core:

- Computes a **content signature** per object (transform, colours, text, radius,
  border, shadow, cursor, kind, scripts, …). Unchanged signature = no DOM writes.
- Style-only changes take a fast path; structural changes replace the node.
- Off-screen objects (camera culling) are hidden, not destroyed.

That is why a bug in the signature (a field missing from it) shows up as "the
inspector changed but the canvas didn't" — a repeat offender in the bug log.

## Scripting pipeline

```
script.code ──(lang==='lua' ? luac.js ──► JS)──► new Function('api', …)
                                                        │
                                    destructured API names in scope
                                                        │
                    (async () => { …user code… })()  ← compile cache keyed by code
```

- Scripts are compiled **once** and cached (`_fnCache`), so editing is the only
  compile cost.
- The wrapper destructures every API name into scope — adding an API function
  requires updating **both** the `api` object and that destructuring list (a
  missing name throws `ReferenceError` only at runtime).
- Scripts are async IIFEs: sync errors are caught by `runScript`, rejections by
  `.catch`. Update scripts that fail 5 frames in a row are disabled.
- Live handles are **proxies** that coerce numeric fields and mark the frame dirty
  on any write.
- `obj()` uses a name/id index rebuilt when objects spawn, die or rename.

**Collision lives in `hitboxes.js`, not in the runtime.** `hitboxOf(obj)` resolves
an object to a world-space descriptor — `shape: 'circle' | 'box' | 'polygon'`,
centre, half-size, rotation, outline points, AABB — and the runtime only asks
`hitboxesOverlap(a, b)` / `pointInHitbox(hb, x, y)`. The renderer paints the same
`SHAPE_POINTS` outlines via `shapeClipPath()`, so the shape you see and the shape
that collides cannot drift apart. Broad phase is the AABB; narrow phase is exact
circle math, then vertex/edge tests that also handle concave outlines (the star),
which SAT cannot.

## Blocks and events

Blocks are data (`tree`) and `generateBlocksCode(tree)` is the **only** generator,
so the Code tab, Play and export can never disagree. `EventsPanel.toScriptCode()`
does the same for visual events; its output is ordinary named code that can be
copied into a script tab.

The palette, the generator and the tests all read one table, `DEFS` in
`js/editor/blocks.js`. Two read-only exports keep that consistent:

- `listBlocks()` — every definition with its category, shape, label, hooks and
  field descriptors. `tests/blocks-regressions.html` walks it to prove every
  block generates valid JavaScript, every statement block runs in the real
  runtime, and every reporter returns a value.
- `sampleBlock(type, project)` — a block with the same default field values the
  palette would produce, so tests exercise the real defaults, not hand-written
  ones.

Rendered blocks carry `data-blk="<type>"`, which is how the palette test maps DOM
back to definitions. Generated code never calls anything the runtime does not
provide: a block's `gen()`/`snippet()` is just API text, and the suite executes
all of it.

## Scenes, groups, folders

- Scenes are records with their own size and background. At boot and on
  `gotoScene`, `visible` is recomputed: objects belong to their scene unless
  `persist === true`.
- Groups are **not** containers: members keep their own coordinates plus a
  `groupId`; group drag/rotate applies a delta to each member.
- Folders are editor-only objects (`type: 'folder'`), stripped by the exporter.

## Assets and storage

- Assets are `{ id, name, kind, dataUrl }` inside the project JSON, which makes
  export trivial and projects portable — and is why imports are capped
  (8 MB image/sound, 12 MB video, images downscaled to ≤1024 px).
- IndexedDB (`2dengine-studio` / `projects`) stores whole project records;
  `localStorage` holds the last-open project id and script save slots. Both have
  guarded fallbacks: private mode degrades to localStorage and then to a memory
  store, each with a visible warning.
- Autosave is debounced; `beforeunload` flushes a pending save.

## Export pipeline

1. `fetchEngineSources()` reads `util`, `render`, `model`, `luac`, `runtime`.
2. `stripModuleSyntax()` removes import/export lines and column-0 comment blocks.
3. Project JSON is cloned, folders dropped, `_broken` flags cleared, `<` escaped.
4. Sources are concatenated **in dependency order** into one classic `<script>`.
5. A minimal `el()` shim replaces `ui.js`.
6. A click-to-start overlay unlocks WebAudio on first gesture.
7. `fit()` scales the stage to the window on load and resize.

Caveats: export needs the app served over HTTP (it fetches its own sources), and
the output uses `new Function` — a strict CSP needs `unsafe-eval`.

## Where to add a feature

| Feature kind | Files to touch |
|---|---|
| New object property | `model.js` (defaults) → `inspector.js` (field) → `render.js` (draw) → runtime `NUMBER_PROPS`/signature if numeric → `exporter` (nothing, it shares render) |
| New collision shape | `hitboxes.js` (`SHAPE_POINTS` + `resolveHitShape`) → `render.js` paints it automatically → `inspector.js` kind list → tests |
| New object type (3.14+) | One record in `object-kinds.js` → a `case` in `render-kinds.js` → an icon in `icons.js` → behaviour by `kind` (`widget`/`input`/`drag`/`tick`/`zone`/`render`), already wired in `runtime.js` → a test |
| New object type (pre-3.14 style) | `model.js` `TYPE_DEFS` → `inspector.js` section → `render.js` builder → `runtime.js` interaction (click/hover/physics) → palette icon in `icons.js` → docs |
| New API function | `runtime.js` `api` object **and** the destructuring list → autocomplete list in `scriptEditor.js` → `scripting-api.md` + `CHEATSHEET.md` → a regression test |
| New block | `blocks.js` `DEFS` entry (label + fields + `gen`/`snippet`) → `CATEGORIES` if it needs a new one → a test in `tests/blocks-regressions.html` |
| New editor tool | the owning panel + `editor.js` wiring + a keyboard shortcut if needed |
| New asset kind | `assets.js` import/validate → `render.js` consumer → export path |
| Anything stored | `normalizeProject` migration, or old projects break |

Rule of thumb: a feature that touches fewer than three of *model, inspector,
render, runtime, exporter* is probably only half-wired.

## Tests

| Suite | Covers |
|---|---|
| `tests/runtime-regressions.html` | API surface, blocks, events, physics, camera, scenes, hover, hitboxes, timers, plus widget clicks, dial/joystick drag, zones and the clock/typewriter text (64 tests) |
| `tests/editor-regressions.html` | Groups, scene rename/duplicate, canvas repaint, Play-mode shortcuts, Events → Script, hitbox overlay, generated Inspector fields and the Create palette groups (26 tests) |
| `tests/blocks-regressions.html` | Every block definition: valid code, runs in the runtime, reporters return values, palette completeness, plus behaviour of the newest blocks (15 tests) |
| `tests/subsystems-regressions.html` | The pure modules, including `object-kinds` inventory, `zones` maths and "all 30 types render a non-empty node" (28 tests) |

Suites are plain HTML files with no runner: they import the modules, mount the
real runtime/editor into a container, and print pass/fail. Serve them over HTTP so
fixtures can be fetched.
