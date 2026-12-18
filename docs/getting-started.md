# Getting started — your first game in five minutes

You need a browser and the folder. No install, no account, no build step.

**Contents:** [Open](#1-open-the-engine) · [Project](#2-create-a-project) ·
[Scene](#3-build-the-scene) · [Behavior](#4-add-behavior) · [Play & share](#5-play-test-share) ·
[Assets](#assets-and-scene-backgrounds) · [Shortcuts](#keyboard-shortcuts) ·
[Troubleshooting](#troubleshooting) · [Next](#where-to-go-next)

## 1. Open the engine

**Windows** — double-click **`start.bat`**. It launches a tiny built-in server
(PowerShell, already on Windows) and opens <http://127.0.0.1:8000>. Close the
server window to stop it.

**macOS / Linux** — serve the folder:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

then open <http://127.0.0.1:8000>.

> **Opening `index.html` from disk does not work.** Chrome and Edge block ES
> modules on `file://`, so the app loads an empty page. Always go through a server.

## 2. Create a project

Click **New Project**, name it, press **Create**. You land in the editor with a
960×600 scene, a 10 px grid and snapping on.

The editor is five regions:

| Region | What it does |
|---|---|
| **Palette** (left) | Drag any object type onto the canvas |
| **Explorer** (left, below) | Object tree, groups, folders, scripts, **Game** node |
| **Canvas** (center) | Scene view — drag, select, align, zoom |
| **Properties** (right) | Every field of the selected object |
| **Dock** (bottom) | Variables, Assets, Events, Console, Blocks/Code |

Panels are resizable — drag the dividers, double-click a divider to reset it.

## 3. Build the scene

- **Add objects** by dragging from the palette, or with the **+** buttons.
- **Select** with a click; **Shift+click** adds to the selection; **drag** on
  empty canvas draws a marquee (locked objects are skipped).
- **Move** by dragging. Snapping aligns edges and centres against other objects;
  hold **Alt** to bypass it while dragging.
- **Resize** with the corner handles. **Arrows** nudge 1 px, **Shift+Arrows** 10 px.
- **Zoom** with the mouse wheel (zooms at the cursor), with the zoom dropdown, or
  with **Shift+wheel** to pan horizontally. **Middle-drag** pans.
- **Right-click** anything for duplicate, rename, delete, layer and align actions.
- **Group** with `Ctrl+G` (all members must share a scene); ungroup with
  `Ctrl+Shift+G`. Groups move and rotate as one and appear as folders.
- **Lock** (`Ctrl+L`) protects an object from dragging and marquee selection —
  perfect for backgrounds.

The **Properties** panel edits everything: position, size, colours, typography,
rotation, corner radius, border, shadow, blend mode, cursor, tags, and per-type
settings such as shape kind or image fit.

## 4. Add behavior

There are three ways to script, and they can be mixed on the same object.

### Hooks

Click **+** on an object in the Explorer → **Add Script**. Each script picks a
hook:

| Hook | When it runs |
|---|---|
| **On create** | Once, when Play starts |
| **Every frame** | ~60×/s — multiply movement by `dt` |
| **On click** | Clicked in Play |
| **On hover** / **On unhover** | Pointer enters/leaves |
| **On enter** / **On exit** | Trigger zones only |
| **When timer ends** | Timer objects |
| **On purchase** / **When unaffordable** | Buttons with a cost |

The **Game** node has game-wide versions: **On start**, **On update**,
**On click** (anywhere), **On key**, **On scene**.

### Blocks

New scripts open in **Blocks**. Click a category, click a block to add it, drag
to reorder, and nest blocks inside **if** / **repeat**. The **Code** tab shows the
JavaScript your blocks generated — so Blocks teaches the real API rather than
hiding it.

Twelve categories ship — Motion, Looks, Sound, Events, Control, Operators,
Sensing, Variables, Timer, Scene, Data, Camera — holding **153 blocks**, and a
search box that filters all of them at once. Recent additions cover sprite frames
(`set frame`, `next frame`, `play frames at N fps`), `pause`/`resume`, `send event`
with a **when I receive** hat, `drag … with the pointer`, `push … out of …`, plus
the earlier rotation, gravity, bounce, "point towards", tag and hitbox blocks.

Reporters (operators and sensing) are dragged into white value fields rather than
onto the stack; the little ▾ button next to a value field offers the same list.
If a block stops doing what its label says, `tests/blocks-regressions.html`
checks every definition — it runs each statement block in the real runtime and
each reporter against real objects. In a narrow pane the category
tabs scroll horizontally and the block canvas scrolls on its own.

An empty **Every frame** script offers **Add arrow-key example** — press Play and
hold the right arrow.

### JavaScript / Lua

Switch the language dropdown in the script tab. A bouncing ball (shape named
"Ball", *Every frame*):

```js
self.x += self.vx * dt;
self.y += self.vy * dt;
if (self.x < 0 || self.x > 900) self.vx = -self.vx;
if (self.y < 0 || self.y > 500) self.vy = -self.vy;
```

with **On create**: `self.vx = 220; self.vy = 160;`

…or skip the code entirely: set **Gravity** and **Bounce** in the Inspector and
the engine integrates it for you.

Variables don't need declaring: `set("Score", 0)` creates one. Show it in a text
object as `Score: {{Score}}` or bind a **counter** to it.

Full command list: [scripting-api.md](scripting-api.md) ·
one-page version: [CHEATSHEET.md](CHEATSHEET.md) ·
Lua details: [lua.md](lua.md).

### A complete Blocks example

**Data → Import projects (.json)…** → [`examples/catch-the-star.json`](../examples/catch-the-star.json).

Four finished games ship in [`examples/`](../examples/) — a platformer, a clicker, a
top-down shooter and that starter. The one-click way in is the gallery at
[`examples/index.html`](../examples/index.html), or link straight to one:

```
index.html?example=sky-hop            open the platformer in the editor
index.html?example=sky-hop&play=1     open it and start playing
index.html?example=sky-hop&embed=1    the game alone, no editor chrome
```

`&embed=1` is what the gallery's preview iframe uses: the real runtime in a box,
no chrome, no video.
Open **Catch the Star**, press **Play**, click the star before the timer runs out.
Its scripts cover clicks, score, random movement, sound, timers and scene changes.

## 5. Play, test, share

- **▶ Play** runs the game in the Game tab. Editor shortcuts are inert while a
  game is running, so you cannot nudge or delete objects behind the scene.
- **Console** shows `log()`, warnings and errors, with a plain-language *Try this*
  hint next to the technical message. Fix the first error first — later ones are
  often side effects.
- A script that throws every frame disables itself after 5 frames instead of
  killing the game. Press **Reset** to re-arm it.
- **Export** downloads one standalone `.html` containing the project, runtime and
  imported assets. Send it to anyone; it runs offline in any modern browser.

## Assets and scene backgrounds

- Import images, sounds and videos from the **Assets** panel (or drop files on
  it). Images are downscaled to ≤1024 px and re-compressed automatically.
- Drag an asset card onto the canvas to create an image object.
- Right-click an image asset → **Set as scene background**, or use the
  **Background** button on its tile. The `main` scene also updates the
  project-wide fallback background.
- Videos: YouTube/Vimeo links or imported files (≤12 MB). Everything else is
  rejected — see [objects.md](objects.md#video).

## Keyboard shortcuts

| Keys | Action |
|---|---|
| `Ctrl+S` | Save now (autosave also runs while you edit) |
| `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` | Undo / redo |
| `Ctrl+C` `Ctrl+X` `Ctrl+V` `Ctrl+D` | Copy / cut / paste / duplicate |
| `Delete` / `Backspace` | Delete selection |
| `Ctrl+G` / `Ctrl+Shift+G` | Group / ungroup |
| `Ctrl+L` | Lock / unlock selection |
| `Arrows` / `Shift+Arrows` | Nudge 1 px / 10 px |
| `Esc` | Deselect |
| `Ctrl+Space` | Autocomplete in the script editor (API, keywords, your names) |
| `Alt` (dragging) | Temporarily disable snapping |
| `Shift+wheel` | Pan horizontally |
| `F2` | Show / hide every hitbox |

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Blank page, console mentions modules/CORS | Opened via `file://` | Use `start.bat` or a local server |
| "Port 8000 already in use" | Another server is running | Close it, or serve on another port and open that |
| Play shows nothing | Objects are in another scene | Check each object's **Scene** field, or tick **Persist** |
| Game froze after switching tabs | Background tabs pause `requestAnimationFrame` | Click back into the tab |
| Keyboard input does nothing | Focus is in a text field or the editor | Click the Game tab, then press Play |
| Console spams one error | A script throws every frame | Fix the first error; press Reset afterwards |
| Projects "disappeared" | Different browser/profile or private mode | Use **Data → Import** from a JSON backup |
| Exported file is huge | Large imported assets are inlined | Compress media or link video instead of importing |

## Where to go next

- [objects.md](objects.md) — every object and property
- [scripting-api.md](scripting-api.md) — everything a script can call
- [CHEATSHEET.md](CHEATSHEET.md) — the same knowledge on one page
- [limitations.md](limitations.md) — know the boundaries before you design
- [The Handbook](../docs.html) — the full manual, in the app
