# Cross-browser & mobile smoke test

The engine is plain ES modules, DOM nodes and CSS 3D — there is no canvas API, no
WebGL and no framework between your game and the browser. That means the places
real browsers break are predictable, and they are exactly the five below.

This page is the **procedure**. It is also the honest status: a run counts as a
result only if a human or a script actually did it on that engine, so nothing in
this file claims a pass that has not been recorded.

## Where the risk actually is

| Engine | What bites | What the engine does about it |
|---|---|---|
| **iOS Safari** | `AudioContext` starts `suspended`; sounds are silent until a gesture | the context is created lazily and resumed on the first `pointerdown` / `touchstart` / `keydown` (`GameRuntime.audioContext`, regression-tested) |
| **iOS Safari** | touch events instead of pointer events on old versions | `touchstart/move/end` are wired *and* `pointerdown/move/up`, never both registering the same finger (`pointerCount()` stays 1) |
| **Safari desktop** | `touchstart` listeners that call `preventDefault()` must be non-passive | every touch listener is registered with `{ passive: false }` on purpose |
| **Firefox** | `pointerId` reuse and `pointercancel` on drag-out | `pointercancel` releases the finger; a `blur` clears held keys and `mouse.down` |
| **Any private mode** | IndexedDB refuses to open, or a transaction aborts on quota | the store latches into memory mode for the session and `isPersistent()` / `storageWarning()` say so instead of pretending to save |
| **Background tab** | animation frames stop, keys stay "held" | `visibilitychange` and `blur` clear keys, pressed edges and `mouse.down`; the loop's `dt` is clamped so the game does not teleport on return |

## Automated pass (Chromium)

```bash
npm install puppeteer-core      # dev-only
CHROME_PATH=/usr/bin/google-chrome node tools/smoke.mjs
```

`tools/smoke.mjs` drives a real browser through:

1. the studio boots and a game runs (desktop, 1280×860)
2. a **touch drag** on a 390×844 `hasTouch` viewport reaches the runtime, is one
   pointer, and releases cleanly
3. holding `ArrowLeft` and then **switching tabs** clears the held key
4. **Export** downloads a standalone `.html` that boots from `file://` with the
   server switched off, logging no page errors

Status: **not run in this repository's CI** — CI has no browser, and a jsdom pass is
not a browser pass. Run it before a release.

## Manual matrix (the part a script cannot do)

Do these six, in this order, on each engine. Ten minutes per device.

| # | Step | Expected |
|---|---|---|
| 1 | Open `/` → the dashboard renders | no blank splash, no console errors |
| 2 | `?example=sky-hop&play=1` → arrow keys / on-screen | the hero runs, jumps on the ledges, stars score, the flag finishes |
| 3 | `?example=star-patrol&embed=1` → drag a finger | the ship follows the finger, taps fire, `pointerCount` stays 1 |
| 4 | Hold a direction, switch apps/tabs, come back | the player is **not** still running |
| 5 | Editor → Export, then open the downloaded file with Wi-Fi off | the game runs from the file, no network, no errors |
| 6 | Open `tests/runtime-regressions.html` and the other four suites | every suite reports `n/n passed` |

Engines to cover: **Chrome desktop**, **Firefox desktop**, **Safari desktop**,
**Safari iOS (real device)**, **Chrome Android (real device)**.

### Recorded results

| Engine | Version | Date | Result | Notes |
|---|---|---|---|---|
| — | — | — | *not run yet* | fill a row per engine when you run the matrix |

Nobody has run the manual matrix on real hardware yet, so this table is empty on
purpose. When you do, add a row — the review that asked for this file was right
that a claim without a run is just a sentence.

## Recording the README demo

The GIF at the top of the README is a recording of the real studio, made with the
browser you already have:

```bash
npm install puppeteer-core pngjs gifenc
CHROME_PATH=/usr/bin/google-chrome node tools/record-demo.mjs --seconds 18 --fps 10
```

It writes `docs/media/demo.gif` (open a game → press Play → export) and prints the
README snippet to paste. It needs a real browser for the same reason the smoke test
does: only a browser can paint the frames.
