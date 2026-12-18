# Object types

Everything on the canvas is an object. There are 14 playable types plus an
editor-only **Folder**, and they all share the same coordinate system: the
scene origin `(0, 0)` is the **top-left corner**, `x` grows right, `y` grows
down, and every position is in **scene pixels** — the same units you set in
**Scene → Size**.

**Jump to:** [button](#button) · [text](#text) · [image](#image) · [video](#video) ·
[panel](#panel) · [shape](#shape) · [progressbar](#progressbar) · [counter](#counter) ·
[timer](#timer) · [input / slider / toggle](#input--slider--toggle) · [trigger](#trigger) ·
[emitter](#emitter) · [folder](#folder) · [script hooks](#script-hooks-per-type)

## Common properties (every object)

| Property | Meaning |
|---|---|
| `name` | Unique name used by scripts (`obj("Ball")`). Renaming updates nothing automatically — check your scripts. |
| `x` / `y` | Top-left position in scene coordinates |
| `w` / `h` | Width and height in pixels |
| `layer` | Draw order: higher draws in front. Defaults to "one above the current top". |
| `scene` | Which scene owns the object. `gotoScene()` shows only matching (and persistent) objects. |
| `persist` | Travels across scene changes (players, HUD, brains). Off by default. |
| `visible` | Shown or hidden. `hide()/show()` write this. |
| `opacity` | 0–1 |
| `rotation` | Degrees, clockwise |
| `z`, `rotX`, `rotY` | CSS-3D transforms. `z` moves forward/back, `rotX/rotY` tilt. Pairs with `cam.persp()` for a fake-3D stage. |
| `locked` | Editor-only: cannot be dragged or marquee-selected |
| `tags` | Comma list, queried with `tagged("enemy")` |
| `blend` | CSS `mix-blend-mode` (multiply, screen, overlay…) |
| `shadow` / `shadowColor` | Any CSS box-shadow on the object box |
| `cursor` | CSS cursor while hovering in Play |
| `gravity`, `vx`, `vy`, `bounce` | Built-in physics, auto-integrated each frame |
| `groupId` | Set by grouping (`Ctrl+G`); groups move and rotate as one |
| `hitShape` | Collision shape: `auto` (follows the art), `box`, `circle`, `polygon` |
| `hitW` / `hitH` | Hitbox size; **0 = the full object size** — shrink it to make a boss fair |
| `hitOffsetX` / `hitOffsetY` | Nudge the hitbox from the object's centre |
| `hitboxRotate` | Rotate the hitbox with the object (off by default — opt in per object) |

**Physics, no code required:** set `gravity` (px/s²) and `bounce`, and the object
falls, hits the world floor, and bounces with 62% energy on the floor and 80% on
walls. Add `vx/vy` to launch it. Below 25 px/s of vertical speed the bounce
settles to rest instead of jittering forever.

**Draw order:** paint order is `layer`, then creation order within the same
layer. There is no separate z-index list — `bring("Ball")` raises an object to
the top layer.

---

## button

Clickable box. In Play, clicking runs every **On click** script child.

| Property | Notes |
|---|---|
| `text`, `fontSize`, `color`, `align` | Label and typography |
| `bg`, `borderColor`, `borderWidth`, `radius` | Box styling |
| `costVariableId` + `costAmount` | Shop behaviour: the click checks the variable, deducts the cost, and fires **purchase** events. If the player can't afford it, **broke** fires and the click scripts are skipped. |
| `assetId` + `fit` | Picture behind the label (icon buttons, cards) |

`cancel()` inside an On click script skips the purchase and stops later click
scripts for that click.

## text

Rich text, Roblox-Studio style, rendered identically in the editor, in Play and
in exports.

| Property | Notes |
|---|---|
| `text` | Supports `{{Variable}}` interpolation, refreshed every frame |
| `fontFamily` | Default, Arcade (pixel), Rounded, Serif, Monospace, Impact, Cursive |
| `bold`, `italic`, `underline`, `strike` | Style toggles |
| `shadow` + `shadowColor` | Drop shadow |
| `strokeWidth` + `strokeColor` | Outline, 0–6 px |
| `letterSpacing`, `lineHeight`, `align`, `fontSize`, `color` | Typography |

## image

| Property | Notes |
|---|---|
| `assetId` | An imported image asset (PNG/JPG/SVG/GIF) |
| `fit` | `cover`, `contain` or `fill` (stretch) |

Images are downscaled to ≤1024 px on import and stored inside the project, so
exports stay self-contained.

## video

An embedded player with a strict source allowlist. Anything not on the list —
plain `http`, unknown sites, `javascript:` — is rejected and **no iframe is
created**.

Accepted sources:

- **YouTube** — watch, `youtu.be` and Shorts links (converted to the embed form)
- **Vimeo** — `player.vimeo.com/video/…`
- **Imported files** — Assets → *Import Video*, mp4/webm ≤ 12 MB, stored in the project so it works offline
- **Direct https files** ending in `.mp4`, `.webm`, `.ogg`, `.m4v`

| Property | Notes |
|---|---|
| `url` | Embed URL for YouTube/Vimeo/direct files |
| `videoSrc` | Imported asset name — set it from code with `setVideo("TV", "clip")` |
| `loop`, `muted`, `autoplay` | File videos only; autoplay requires muted (browser rule) |

Embeds are sandboxed (`allow-scripts allow-same-origin allow-presentation
allow-popups`). The editor lets clicks pass through so you can drag the object;
Play and exports are interactive.

## panel

A box for backgrounds and UI frames: `bg`, `borderColor`, `borderWidth`,
`radius`. Cheapest way to build menus and HUD cards.

## shape

The workhorse: players, balls, enemies, bullets, UI icons.

| Property | Notes |
|---|---|
| `kind` | `rect`, `ellipse`, `triangle`, `diamond`, `pentagon`, `hexagon`, `star`, `arrow` |
| `bg` | Fill colour (any CSS colour) |
| `assetId` + `fit` | Picture clipped by the shape — perfect for circular avatars or star tokens |

Collision follows the art: an `ellipse` collides as a circle, and the six clipped
kinds (triangle, diamond, pentagon, hexagon, star, arrow) collide as their exact
outline — including the concave star. See [Hitboxes](#hitboxes) below.

## progressbar

| Property | Notes |
|---|---|
| `valueVarId`, `maxVarId` or `maxValue` | Fill = value ÷ max, clamped 0–1 |
| `fillColor`, `bg`, `radius` | Styling |

HP bars, XP bars, loading bars — bound straight to a variable, no code.

## counter

| Property | Notes |
|---|---|
| `variableId` | The variable to display |
| `prefix`, `suffix` | e.g. `"Score: "` / `" pts"` |
| `text` | Optional override — `setText("Label", "GAME OVER")` replaces the whole readout |

## timer

| Property | Notes |
|---|---|
| `mode` | `countdown` or `stopwatch` |
| `seconds` | Starting value (countdown) |
| `autoStart` | Starts running when Play begins |
| `running` | Live state — `timerStart/Stop` |

Displayed as `m:ss`. Code: `timerSet`, `timerChange`, `timerReset`,
`obj("Clock").seconds`, or an **On timer** script child that fires when a
countdown reaches zero.

## input / slider / toggle

Three ways for the player to write a variable. All bind to `variableId`.

| Type | Writes | Extra fields |
|---|---|---|
| `input` | Text, on every keystroke | `placeholder` |
| `slider` | Number between `min` and `max` in `step` increments | `fillColor` |
| `toggle` | Boolean; bound to a **number** variable it flips `0 ⇄ 1` | `text` label |

Read the value like any other variable: `get("PlayerName")`.

## trigger

An invisible box with a target. It does not collide — it **notices**.

| Property | Notes |
|---|---|
| `targetName` | The object to watch (empty = any object) |
| **On enter** / **On exit** script children | Fire on crossing; inside them `other` is the crossing object |

Spikes, checkpoints, doors, kill zones, boss arenas. Combine with
`gotoScene()` for portals.

## emitter

A continuous particle fountain.

| Property | Notes |
|---|---|
| `rate` | Particles per second |
| `life`, `speed`, `angle`, `spread`, `size`, `gravity` | Particle motion |
| `colors` | Comma-separated list, picked at random |
| `running` | On/off |

Particles are pooled DOM dots with a hard cap of **260** across the whole game.
For a one-shot burst from any script, use `emit(x, y, count, opts)`.

## Hitboxes

Every object has a hitbox derived from its art, used by `touching()`, trigger
zones, and hover events (clicks use the drawn shape, so a star's arm is
clickable too).

| Object | Default hitbox |
|---|---|
| `ellipse` | Circle (radius = half the shorter side) |
| `triangle`, `diamond`, `pentagon`, `hexagon`, `star`, `arrow` | Its exact polygon, concave points included |
| Everything else, and every non-shape object | Box |

**Overrides** (Inspector → Hitbox, or `setHitbox()` from code):

- **Shape** — force `box`, `circle` or `polygon`, or leave `auto`.
- **Hit W / Hit H** — `0` means the full size. Set `40×40` on a `200×200` sprite
  and only the middle collides.
- **Off X / Off Y** — move the hitbox away from the object's centre (heads that
  sit high in their sprite, car hitboxes that should ignore the roof).
- **Rotate with object** — off by default: a rotated sprite still collides as an
  upright box unless you tick this. Turn it on and the hitbox turns with it.

Press **F2** in the editor (or during Play) to outline every hitbox: blue = box,
green = circle, amber = polygon, purple = trigger zone. The selected object always
shows its hitbox as a dashed outline, so you can tune it without leaving the
canvas.

> Need the old behaviour? `touching(a, b, "boxes")` forces the axis-aligned box
> test that earlier versions used.

## folder

Editor-only organizer. Never renders, never exports, never runs physics — it
just groups rows in the Explorer so a 200-object scene stays readable.

---

## Script hooks per type

| Hook | Fires |
|---|---|
| **On create** (`init`) | Once, when Play starts (after scene filtering) |
| **Every frame** (`update`) | ~60×/s with `dt` — the only hook with per-frame cost |
| **On click** | Clicked in Play — works on any object, not just buttons |
| **On hover** / **On unhover** | Pointer enters/leaves the object's box |
| **On purchase** / **When unaffordable** | A button's cost check succeeds / fails |
| **When timer ends** | A timer object's countdown reaches 0 |
| **On enter** / **On exit** | Only on trigger zones |

All of them also exist as game-level hooks on the **Game** node in the Explorer:
On start, On update, On click, On key, On scene.

See [scripting-api.md](scripting-api.md) for the API these hooks can call.
