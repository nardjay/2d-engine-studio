# Contributing

Thanks for helping. This project is deliberately small and dependency-free, so
the rules are short.

## Ground rules

1. **No dependencies.** No npm packages, no bundler, no transpiler, no CDN
   scripts. Plain ES modules the browser can load directly.
2. **No build step.** If a change requires a build, it is not going in.
3. **Three paths or it doesn't ship.** Anything you add must work in the editor
   canvas, in live Play, *and* in the exported `.html`.
4. **Docs are part of the feature.** A change that alters behaviour updates
   `docs.html`, the matching `docs/*.md` page, and `CHANGELOG.md`.
5. **Keep prose factual.** No "coming soon", no documented functions that do not
   exist. If something is rough, say it is rough.

## Run it

```bash
start.bat                          # Windows
python3 -m http.server 8000        # macOS / Linux
```

Open <http://127.0.0.1:8000>. Never test from `file://` — ES modules are blocked.

## Test it

Open all three suites through the local server and check that every test is green:

- <http://127.0.0.1:8000/tests/runtime-regressions.html> — 29 tests
- <http://127.0.0.1:8000/tests/editor-regressions.html> — 8 tests
- <http://127.0.0.1:8000/tests/blocks-regressions.html> — 15 tests

The blocks suite is the safety net for the palette: it walks every definition in
`DEFS`, compiles the generated code, runs every statement block in a real
runtime and evaluates every reporter. If you add a block, it is covered
automatically — no test list to update.

Two Catch-the-Star runtime tests fetch `examples/catch-the-star.json` and only
pass over HTTP.

Before opening a PR, also do this manual pass:

1. Create a project, add a shape, drag/resize/rotate it, undo and redo.
2. Add an **Every frame** script, press Play, move with the arrow keys, stop.
3. Break a script on purpose: the Console should explain it, the game should keep
   running, and Reset should re-arm it.
4. Export, open the `.html` directly from disk, confirm it plays.
5. Check the Console is free of errors on a fresh load.

## Code conventions

- ES modules with named exports; no default exports except where a single class is
  the whole file.
- DOM via `el(tag, props, children)` from `js/ui.js` — no HTML strings for user
  data, no `innerHTML` with untrusted content.
- Numbers from storage or input go through `toNumber(value, fallback)`.
- Mutations to the project go through a history commit point, or undo breaks.
- Keep modules under ~600 lines; each editor panel owns its own DOM.
- Comment the *why* (ordering, browser quirks, workarounds), not the *what*.

## Recipes

### Add a scripting API function

1. Add it to the `api` object in `js/runtime/runtime.js`.
2. **Add it to the destructuring list in `runScript`'s `new Function` wrapper** —
   a missing name there throws `ReferenceError` at runtime while everything else
   (autocomplete, blocks, docs) appears fine. This has bitten the project before.
3. Add it to the autocomplete list in `js/editor/scriptEditor.js`.
4. Document it in `docs/scripting-api.md` and `docs/CHEATSHEET.md`.
5. Add a regression test.

### Add an object type

`js/model.js` (`TYPE_DEFS`) → `js/editor/inspector.js` (section) →
`js/render.js` (`buildObjectElement`) → `js/runtime/runtime.js` (click/hover/
physics) → palette icon in `js/icons.js` → `docs/objects.md`.

### Add or change a collision shape

Collision lives in `js/hitboxes.js`, not in the runtime. Add the outline to
`SHAPE_POINTS` (normalized 0..1 of the object box) and to
`resolveHitShape`/`shapeClipPath`; `render.js` paints it and `hitboxesOverlap`
tests it with no further wiring. Add a regression test that checks a point
inside the art and a point inside the bounding box but outside the art.

### Add a block

One entry in `DEFS` inside `js/editor/blocks.js`, and nothing else wires it up:
the palette lists it under its `cat`, the generator emits its `gen()` lines (or
its `snippet()` for a reporter), and `tests/blocks-regressions.html` picks it up
automatically.

The contract, which the suite enforces:

- every `{ f: 'key' }` in `label` names a field in `fields`, and every field
  appears in the label (otherwise it is unreachable in the UI);
- a `select` field's default is one of its `opts`;
- a statement has `gen()`, a reporter has `snippet()`, and a hat lists the
  `hooks`/`gameKeys` it may be dropped into;
- the generated text only calls API that exists in `runtime.js` — the suite runs
  it for real, so a typo fails the build rather than a user's game.

Generate code that keeps working after the object is renamed or deleted:
reporters should look objects up with `objects().find(...)` rather than `obj()`,
which throws on an unknown name.

### Fix a bug

1. Reproduce it in a browser (not only in a harness).
2. Write the failing test first if it is API-level.
3. Fix it, then re-run **all three** suites.
4. Add an entry to `docs/BUGFIX-LOG.md` with the symptom, the cause and the test
   that now covers it.

## Documentation rules

- Every API name must exist in `js/runtime/runtime.js`. Verify, do not remember.
- Every number (caps, sizes, counts) comes from source — `model.js`,
  `history.js`, `assets.js`, `dashboard.js`, `runtime.js`.
- Prefer rewriting a stale section over appending "update: …" beneath it.
- Version markers (`v3.0`) belong where behaviour changed, not on every page.
- No quizzes, no filler, no marketing claims the code does not back up.

## Pull request checklist

- [ ] Works in editor, Play and export
- [ ] Both test suites green
- [ ] No console errors on load
- [ ] `CHANGELOG.md` updated
- [ ] Matching docs updated (`docs.html` + `docs/*.md`)
- [ ] No new dependencies, no build step
- [ ] Diff is scoped — one concern per PR

## Reporting a bug

Include: what you did, what happened, what you expected, browser and version,
and whether it reproduces after a refresh. If you can, attach the exported
`.html` or a project JSON — both reproduce the problem far faster than prose.
Do not attach projects containing media you do not have the right to share.

## License

By contributing you agree that your work is licensed under the project's MIT
license.
