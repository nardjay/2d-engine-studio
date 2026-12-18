# 2D Engine Studio

Make and play 2D games in your browser. Build scenes with a visual editor, add
behavior with Scratch-style Blocks or JavaScript/Lua, then export a game as a
standalone HTML file.

The app runs locally in your browser: no account, installer, or build step is
needed. Your projects are saved in your browser.

## Open the app

On Windows, double-click **`start.bat`**. It starts a small local web server
and opens the app at <http://127.0.0.1:8000>.

On macOS or Linux, start a local server from the project folder:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open <http://127.0.0.1:8000> in a modern browser.

> Don't open `index.html` directly from your files. Browsers block the app's
> JavaScript modules on `file://`; use the local server instead.

## Make a game

1. Click **New Project** and give your game a name.
2. Drag an object from the palette onto the canvas. Select it to change its
   size, color, position, and other properties.
3. Add behavior with **Blocks**. Choose a category, add blocks, and edit their
   fields. The **Code** tab shows the JavaScript generated for you. Empty
   movement scripts also offer a ready-made arrow-key example.
4. Press **Play** to try your game. Use the **Console** to see errors and
   plain-language suggestions when something goes wrong.
5. Use the export button to download a standalone `.html` game you can open or
   share.

You can also write scripts in JavaScript or Lua when you want more control.
Projects autosave in browser storage; use the dashboard's data tools to import
or download project files.

## Try a sample game

Import [`examples/catch-the-star.json`](examples/catch-the-star.json) from the
dashboard using **Data → Import projects (.json)…**. Open **Catch the Star**,
press **Play**, and click the star before time runs out. The example uses
Blocks for scoring, random movement, sound, timers, and scene changes.

## What you can build

- Interactive games with scenes, buttons, text, shapes, images, and video
- Keyboard and touch controls, timers, triggers, and sound
- Moving objects, camera effects, particles, and basic physics
- Standalone browser games exported as a single HTML file

## Guides

- [Full in-app documentation](docs.html)
- [Getting started](docs/getting-started.md)
- [Blocks, scripts, and the Console](docs/getting-started.md#4-add-behavior-with-code)
- [Scripting API](docs/scripting-api.md)
- [Object types](docs/objects.md)
- [Lua guide](docs/lua.md)
- [Known limitations](docs/limitations.md)

## Your projects and safety

Projects are stored in your browser, not uploaded to a project account. Exported
games are standalone HTML files. Project scripts run in your browser when you
play them, so only import projects from sources you trust.

2D Engine Studio is MIT licensed. Games you create are yours.

## Recent updates

- The Blocks workspace now adapts to narrow editor panes, with horizontal
  category scrolling, a compact block palette, and an independently scrollable
  canvas.
- The Operators category includes arithmetic, comparisons, logical operators,
  text operations, and math helpers such as round, absolute, floor, and ceiling.
- Imported images can be assigned as the active scene background directly from
  the Assets panel or its context menu.
- Block and event regressions are covered by `tests/runtime-regressions.html`,
  including operators, timer/purchase/broken-purchase hats, backgrounds, and
  runtime update behavior. Editor flows have their own suite in
  `tests/editor-regressions.html` (groups, scenes, canvas repainting, Play-mode
  shortcuts, event → script conversion).
- Play mode takes over the keyboard: editor shortcuts no longer nudge, delete,
  or autosave objects while a game is running.
- Spawned objects keep their draw order, the camera releases a destroyed follow
  target, hover ends when the pointer leaves the stage, and variables created by
  `set()` resolve in `{{labels}}` immediately.
- Ungrouping from a group menu no longer throws, renaming the active scene keeps
  it active, and duplicating a scene no longer doubles its objects.
- Inspector edits such as corner radius, border, shadow, and cursor repaint on
  the canvas immediately.
