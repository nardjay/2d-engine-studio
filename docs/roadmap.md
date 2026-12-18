# Roadmap & honest limits

*Last updated for v3.0 — December 2026.*

This page answers two questions: **what is missing today**, and **why doesn't it
ship faster**? It is written for someone deciding whether to build with the
engine, not for a release announcement.

## Today's real limits

| Limitation | What it means in practice | What you can do now |
|---|---|---|
| DOM rendering, not canvas/WebGL | A few hundred moving objects are fine; thousands are not | Keep visible object counts modest, use culling (automatic with the camera), avoid per-frame `setProperty` spam |
| Shapes collide exactly, but nothing resolves | Overlap is reported (`touching`, triggers, hover); rotated art needs **Rotate hitbox** ticked per object | Use `hitW/hitH`+offsets, or `touching(a,b,"boxes")` for the old boxy feel |
| Gravity/velocity/bounce, not rigid bodies | No joints, friction, torque, stacking or rolling contact | Hand-roll movement in an update script (`docs/scripting-api.md#patterns`) |
| No sprite-sheet animation | Characters don't animate from a strip | Swap `image` objects on a timer, or move/scale/rotate shapes |
| No tilemap editor | Platformer levels are placed object by object | Duplicate a tile, then `Ctrl+D` and nudge; multi-select and align |
| One pointer, no drag API | No pinch, rotate or multi-touch gestures | Buttons/sliders/toggles cover most mobile UI |
| No debugger | No breakpoints, pause or watch window | Console + auto-disable of failing scripts + `log(vars())` |
| No custom event bus | No `fire("enemy-died")` broadcast | Shared variables, `changed()`, and one Game update script |
| No networking | Single-player only | — |
| Undo capped at 60 snapshots | Deep history is lost | `Ctrl+S` often; exports and JSON backups for milestones |
| Assets capped (8 MB images/audio, 12 MB video) | Big media libraries make big exports | Compress, or host video externally and embed a URL |
| Scripts run via `new Function` | Hosting exports on a strict CSP needs `unsafe-eval` | Ship the file, or relax CSP for the export only |

Full detail, plus the 55-point scripting checklist, is in
[limitations.md](limitations.md).

## Next (targeting v3.x)

Ordered by "how many games does this unblock per week of work".

1. **Sprite animation** — flipbook assets, `playAnim("run", 12)` API, per-object
   frame timing. The single most requested feature; needs an asset type, an
   inspector section, a runtime ticker and export support.
2. **Drag & multitouch** — `dragging()`, pointer capture, per-pointer tracking.
   Turns point-and-click prototypes into touch-native games.
3. **Tilemap painter** — grid placement, auto-tiling and collision layers. Large,
   but it changes what kinds of games are practical to build.
4. **Debugger** — pause the loop, step a frame, inspect variables and scripts.
   High value for big projects, no visual payoff.
5. **Event bus** — `on("score", fn)` / `fire("score", value)` with cleanup on scene
   change.

## Later (v4 and beyond)

- Collision resolution (pushing apart, slope handling) on top of the shape hitboxes
- Rigid-body features: friction, rotation inertia, joints, static bodies
- More Lua: multi-return values, modules, `string.*` helpers
- Sprite-sheet importer with slicing UI
- Prefab / template objects that can be instanced and edited once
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
  or copied from source, and each shipped release gets a browser regression suite (52 tests today).

The benefit of all that friction: you can open any file and change any part of the
engine. That is not possible in a closed engine.

## How to influence it

Open an issue describing the game you are trying to build and where the engine
stops you. Concrete "I wanted to make X and could not do Y" reports carry more
weight than feature votes.

See [limitations.md](limitations.md) for what is already promised and
[CHANGELOG.md](../CHANGELOG.md) for what shipped when.
