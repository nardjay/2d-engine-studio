# Getting Started — 5 minutes to your first game

## 1. Open the engine
Double-click **`start.bat`** — it starts a tiny built-in server (PowerShell, ships
with Windows — no Python or installs needed) and opens your browser at
<http://127.0.0.1:8000>. To stop, close the server window.

*(Opening `index.html` directly from disk does NOT work in Chrome/Edge — browsers
block ES modules on `file://`. Always use `start.bat`, or any static server.)*

## 2. Create a project
Click **New Project**, name it, and you are in the editor with a blank canvas.
The palette on the left has every object type — drag one onto the canvas.

## 3. Build the scene
- Drag objects from the palette onto the canvas (or use the + buttons).
- Click an object to select; drag to move; Shift+click to multi-select.
- Right-click anything for actions (duplicate, rename, delete, align…).
- The Properties panel on the right edits the selected object: size, colors,
  rotation, bold/italic, text, and type-specific settings.
- Mouse wheel zooms smoothly at your cursor; the dropdown sets exact zoom %.
  Drag the thin dividers to resize the panels (double-click = reset).

## 4. Add behavior with code
In the Explorer, click **+** on an object → **Add Script**:

| Hook | When it runs |
|---|---|
| **On create** | once, when Play starts |
| **Every frame** | ~60×/s — use `dt` for smooth motion |
| **On click** | when clicked in the Game tab |

The **Game** node has **On start** / **On update** for game-wide logic.

### Use Scratch-style Blocks

New or empty scripts open in **Blocks**. Pick a colored category, then click a
block to add it. Drag blocks to reorder them or place them inside an open Control
block such as **if** or **repeat**. Click the white fields to change values;
the small arrow beside a value opens choices for variables and ready-made
inputs. Press **Play** to try your script. The **Code** tab shows the JavaScript
generated from your blocks.

The **Operators** category contains arithmetic, comparisons, logical
operators, text operations, and math helpers such as round, absolute, floor,
and ceiling. Drag reporter blocks into value fields to use their calculated
results. In narrow editor panes, category tabs and the palette remain accessible
and the Blocks canvas scrolls independently.

An empty **Every frame** script also offers a ready-made arrow-key example.
Click **Add arrow-key example**, press **Play**, and hold **Right Arrow** to
move the object.

To try a complete Blocks mini-game, choose **Data → Import projects (.json)…**
and select [`examples/catch-the-star.json`](../examples/catch-the-star.json).
Open **Catch the Star**, press **Play**, then click the star before the timer
runs out. Its scripts use Blocks for clicks, score, random movement, sound,
the timer, and switching scenes.

Example — a bouncing ball (shape called "Ball", hook *Every frame*):

```js
self.x += self.vx * dt;
self.y += self.vy * dt;
if (self.x < 0 || self.x > 900) self.vx = -self.vx;
if (self.y < 0 || self.y > 500) self.vy = -self.vy;
```

…with On create: `self.vx = 220; self.vy = 160;`

You don't need to pre-create variables: `set("Score", 0)` makes the variable.
Show it anywhere: a text object with `Score: {{Score}}`, or a counter object.

## 5. Play, test, share
- **▶** runs the game in the Game tab; **Console** shows `log()` and errors.
- Console errors include the technical details plus a plain-language **Try this**
  suggestion. Fix the first error first; later ones may be side effects. Errors
  in an *Every frame* script disable only that script, not your game.
- The **upload** button in the top bar exports a **single standalone .html file**
  — send it to anyone, it runs in any browser with no server.

## Manage assets and scene backgrounds

- Import images and videos from **Assets**.
- Right-click an image and choose **Set as scene background**, or use the
  **Background** button on its asset tile.
- The image is applied to the active scene. The **main** scene also updates the
  project-wide fallback background.

Next: read [scripting-api.md](scripting-api.md) — every command in one page.
