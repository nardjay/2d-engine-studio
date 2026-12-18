# Roadmap & honest limits

*Last updated for v3.5 — December 2026.*

This page answers two questions: **what is missing today**, and **why doesn't it
ship faster**? It is written for someone deciding whether to build with the
engine, not for a release announcement.

## Today's real limits

| Limitation | What it means in practice | What you can do now |
|---|---|---|
| DOM rendering, not canvas/WebGL | A few hundred moving objects are fine; thousands are not | Keep visible object counts modest, use culling (automatic with the camera), avoid per-frame `setProperty` spam |
| Shapes collide exactly; resolution is opt-in | Overlap is reported (`touching`, triggers, hover) and `pushApart()` separates a pair, but there is no automatic solver across many bodies; rotated art needs **Rotate hitbox** ticked per object | Call `pushApart()` where it matters, use `hitW/hitH`+offsets, or `touching(a,b,"boxes")` for the old boxy feel |
| Gravity/velocity/bounce, not rigid bodies | No joints, friction, torque, stacking or rolling contact | Hand-roll movement in an update script (`docs/scripting-api.md#patterns`) |
| Frame animation, no sheet slicing | Objects play a list of images at a chosen fps (`playAnim`); a single strip image is not sliced for you | Use one asset per frame, or slice the strip in an image editor first |
| No tilemap editor | Platformer levels are placed object by object | Duplicate a tile, then `Ctrl+D` and nudge; multi-select and align |
| Drag and multi-touch, no gestures | `dragging()` and `pointerCount()` exist; pinch/rotate gestures do not | Two pointers cover simple two-finger logic; buttons cover the rest |
| Pause and step, no breakpoints | You can freeze the loop, step a frame and read the HUD; you cannot break on a line or watch an expression | Pause, step, `log(vars())`, and the live HUD |
| Event bus without schemas | `on()` / `fire()` carry any value; no typed payloads, no queueing across scenes, and listeners are dropped on Reset | Re-register in `onStart`; shared variables and `changed()` still work |
| No networking | Single-player only | — |
| Undo capped at 60 snapshots | Deep history is lost | `Ctrl+S` often; exports and JSON backups for milestones |
| Assets capped (8 MB images/audio, 12 MB video) | Big media libraries make big exports | Compress, or host video externally and embed a URL |
| Scripts run via `new Function` | Hosting exports on a strict CSP needs `unsafe-eval` | Ship the file, or relax CSP for the export only |

Full detail, plus the 55-point scripting checklist, is in
[limitations.md](limitations.md).

## Next (targeting v3.x)

Ordered by "how many games does this unblock per week of work".

Shipped in 3.5, so no longer "next": frame animation (`playAnim`, `setFrame`, the
inspector filmstrip), drag and multi-touch (`dragging`, `pointer`, `objectAt`), the
pause/step debugger with a live HUD, the event bus (`on` / `fire`) and
`pushApart()` collision resolution.

Still next:

1. **Tilemap painter** — grid placement, auto-tiling and collision layers. Large,
   but it changes what kinds of games are practical to build.
2. **Sprite-sheet slicing** — drop one strip, cut it into frames in a dialog, then
   hand the result to the existing animation system. Cheap now that frames are
   just a list of assets.
3. **Breakpoint debugger** — pause on a specific line and watch expressions, built
   on today's pause/step.
4. **Automatic collision solver** — broad-phase every overlapping pair each frame
   and call `pushApart` per pair, for platformer crowds.
5. **Prefab / template objects** — edit once, instances follow.
6. **Canvas conveniences** — grid snapping, align/distribute, multi-scene paste.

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
  or copied from source, and each shipped release gets a browser regression suite (61 tests today: 36 runtime, 10 editor, 15 blocks) plus `node tools/verify.mjs`, which needs no browser at all.

The benefit of all that friction: you can open any file and change any part of the
engine. That is not possible in a closed engine.

## How to influence it

Open an issue describing the game you are trying to build and where the engine
stops you. Concrete "I wanted to make X and could not do Y" reports carry more
weight than feature votes.

See [limitations.md](limitations.md) for what is already promised and
[CHANGELOG.md](../CHANGELOG.md) for what shipped when.
