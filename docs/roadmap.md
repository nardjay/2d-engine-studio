# Roadmap & honest limits

*Last updated for v3.13 — December 2026.*

This page answers two questions: **what is missing today**, and **why doesn't it
ship faster**? It is written for someone deciding whether to build with the
engine, not for a release announcement.

## Today's real limits

| Limitation | What it means in practice | What you can do now |
|---|---|---|
| DOM rendering, not canvas/WebGL | A few hundred moving objects are fine; thousands are not | Keep visible object counts modest, use culling (automatic with the camera), avoid per-frame `setProperty` spam |
| Collision resolution is opt-in per object | `touching` reports, `pushApart()` separates a pair, and the solver (`collides` / `solid` in the Inspector) resolves every ticked pair each frame; nothing resolves slopes and nothing stacks | Tick **Resolve collisions** on the bodies that matter, keep counts sane — the broad phase is AABB with a per-frame pair budget |
| Gravity/velocity/bounce, not rigid bodies | No joints, friction, torque, stacking or rolling contact | Hand-roll movement in an update script (`docs/scripting-api.md#patterns`) |
| Frame animation, no skeletal rigs | Objects play a list of images at a chosen fps (`playAnim`), and a strip can be cut into frames in the Inspector; there are no bones, meshes or blend trees | Use per-frame images; slice a strip with **Animation → Slice sheet…** |
| Tilemaps are painted, not physical | Grid painting on a sheet with `setTile`/`tileAt` at runtime; tiles do not collide on their own and there is no auto-tiling | Give the tilemap (or separate hitbox objects) a Hitbox if a level should block movement |
| Drag and multi-touch, no gestures | `dragging()` and `pointerCount()` exist; pinch/rotate gestures do not | Two pointers cover simple two-finger logic; buttons cover the rest |
| Conditional breakpoints, not line breakpoints | Scripts compile to functions, so `addBreakpoint("HP <= 7")` freezes on the frame a condition is true — there is no per-line stepping and no call stack | Breakpoints (disable/hit counts/history), the watch-expression list and `log(vars())` |
| Signals without schemas | `on()` / `fire()` / `once()` carry any value and deliver in priority order; there are no typed payloads, no queueing across scenes, and listeners are dropped on Reset | Re-register in `onStart`; the Debug panel lists and fires signals live; shared variables and `changed()` still work |
| No networking | Single-player only | — |
| Undo is snapshot-based (60 by default, 10–500 in Preferences) | More undo steps mean more memory, so it is a knob rather than unlimited history | Raise **Undo steps kept** in Settings → Editor; `Ctrl+S` often; exports and JSON backups for milestones |
| Assets capped (8 MB images/audio, 12 MB video) | Big media libraries make big exports | Compress, or host video externally and embed a URL |
| Scripts run via `new Function` | Hosting exports on a strict CSP needs `unsafe-eval` | Ship the file, or relax CSP for the export only |

Full detail, plus the 55-point scripting checklist, is in
[limitations.md](limitations.md).

## Next (targeting v3.x)

Ordered by "how many games does this unblock per week of work".

Shipped and removed from this list: frame animation, drag and multi-touch, the
pause/step debugger with a live HUD, the event bus, `pushApart()`, **tilemaps**,
**sheet slicing**, **conditional breakpoints**, the **automatic collision solver**
and **prefabs** (3.5 and 3.6); **43 ready-made objects**, **134 snippets**, typed
zoom, wired runtime settings and per-browser editor preferences (3.12);
**signals**, **custom modules**, **code suggestions** and the **debugger/watch
upgrade** (3.13).

Still next:

1. **Tile collision layers** — mark tiles solid in the sheet, then let the solver
   treat them as boxes. The painter exists; the physics half does not.
2. **Auto-tiling** — pick the right corner/edge variants while painting.
3. **Line-level debugging** — instrument generated code so a breakpoint can stop on
   a statement and show a stack, on top of today's conditional breaks.
4. **Slopes and stacking** — the solver separates bodies; it does not rest them on
   each other or climb ramps.
5. **Canvas conveniences** — grid snapping, align/distribute, multi-scene paste.
6. **Prefab overrides** — today a re-sync pushes the whole template; per-instance
   field overrides would let one instance differ on purpose.

## Later (v4 and beyond)

- Slope handling and a full solver on top of the shape hitboxes
- Rigid-body features: friction, rotation inertia, joints, stacking
- More Lua: multi-return values, modules, `string.*` helpers
- Typed event payloads and cross-scene event queueing
- Project cloud sync (this would break the "no account" promise — opt-in only)

## Deliberately not planned

- **Multiplayer / leaderboards.** Needs a server, accounts and moderation — the
  opposite of a zero-dependency offline tool.
- **A visual shader or material system.** DOM rendering has no shader stage.
- **A 3D engine.** The `z`/`rotX`/`rotY` fields and `cam.persp()` are a 3D *look*,
  not a 3D pipeline.
- **Plugin marketplace.** The whole codebase is meant to be read and edited
  directly; a plugin API would be a second, weaker way to do that.

## Why features take longer here

- **Zero dependencies, zero build tools.** The engine, editor, renderer, runtime,
  Lua compiler, exporter and docs are all hand-written. A feature usually touches
  5–8 files: model → inspector → hierarchy → runtime → render → exporter → docs →
  tests.
- **Everything must survive three paths**: the editor canvas, live Play, and the
  standalone export. A property wired into only one of them is a bug factory.
- **Honest limits beat optimistic ones.** Every number on this page was measured
  or copied from source, and each shipped release gets a browser regression suite (118 tests today: 57 runtime, 23 editor, 15 blocks, 19 subsystems, plus 4 storage) plus `node tools/verify.mjs`, which needs no browser at all — and which now reads those same numbers out of the code, so this sentence cannot go stale silently.

The benefit of all that friction: you can open any file and change any part of the
engine. That is not possible in a closed engine.

## How to influence it

Open an issue describing the game you are trying to build and where the engine
stops you. Concrete "I wanted to make X and could not do Y" reports carry more
weight than feature votes.

See [limitations.md](limitations.md) for what is already promised and
[CHANGELOG.md](../CHANGELOG.md) for what shipped when.
