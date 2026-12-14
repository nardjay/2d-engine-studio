# Honest Limitations & Roadmap

You asked: *as a tester, what would I need, and why does this take long when
other engines make it easy?* Here is the honest answer.

## What the engine can NOT do yet (today's limits — updated 2026-12)

> Previous rows for gravity/`vx`/`vy`, `touching()` + trigger zones, sound
> assets, camera & world sizes, and touch input were **false** — all shipped
> in v1.7–v2.8. Removed from this table.

| Limitation | Why it hurts | Workaround now |
|---|---|---|
| No rigid-body physics engine (joints, friction, rotation inertia) | complex platformer/puzzle feel is hand-written | `vx/vy/gravity/bounce` fields + per-frame code |
| No rigid-body response (overlap tests only) | stacked/rolling bodies tunnel | `touching()` + manual depenetration (the engine does one lift-out on scene entry) |
| No sprite sheets / animation | character games look static | swap `image` objects with timers |
| No multi-player, no leaderboards | social games impossible | export is single-player only |
| No drag API (touch works as one pointer, `mouse.x/y/down`) | multitouch gestures | button/widget widgets cover taps |
| Undo history is capped (50 snapshots) | deep undo lost | save often (Ctrl+S) |
| No debugger/breakpoints | bigger scripts get hard to trace | Console + auto-disable + error lines |
| No custom event bus | named script broadcasts require polling or shared state | variables, `changed()`, and update hooks |

## Why features take longer here than in Godot/Unity

- **Zero dependencies, zero build tools.** Everything is plain ES modules you
  can read and edit. Godot ships a compiled engine + editor; here the *engine,
  editor, renderer, runtime, exporter and docs are all hand-written JS* — a
  feature usually touches 5–7 of those files (model → inspector → hierarchy →
  runtime → render → export → docs).
- **Everything must survive three paths**: editor canvas, live Play, and the
  standalone export. A property added only to the inspector is a bug factory.
- Browser regression fixtures are in `tests/runtime-regressions.html`; they cover
  runtime, assets, Blocks, events, and editor behavior. They complement live
  testing rather than replacing it.

That's the cost. The benefit: you can open any file and change *any* part of
the engine itself — impossible in closed engines.

## Already shipped

- Gravity, velocity, and bounce fields
- Touch/pointer coordinates and box collision
- Trigger zones, emitters, particle bursts, camera, and world sizes
- Uploaded sound/video/image assets
- Save/load API and persistent browser storage
- Real scenes, scene backgrounds, and persistent objects
- Groups, folders, layers, and multi-object editing
- JavaScript, Lua, visual Blocks, Events, and standalone HTML export
- A responsive Blocks workspace and complete Operators block category

## Roadmap (next → later)

1. **Sprite animation** — flipbook assets and a timed animation API
2. **Drag/multitouch gestures** — explicit dragging and pointer-capture helpers
3. **Tile-map painter** — platformer grids and collision layers
4. **Debugger** — breakpoints, pause, and watched variables
5. **Custom event bus** — named broadcasts and listeners
6. **Rigid-body features** — friction, rotation inertia, joints, and constraints
7. **More Lua coverage** — multi-return values, modules, and additional libraries
