# Documentation index

Everything about 2D Engine Studio, in reading order. All guides target
**v3.0 (December 2026)** and are checked against the source — if a function is
documented here, it exists in `js/runtime/` — the API surface is still `runtime.js`.

## Start here

| Guide | Read it when |
|---|---|
| [Getting started](getting-started.md) | You just opened the app and want a game on screen |
| [Object types](objects.md) | You need to know what a *trigger*, *emitter* or *shape kind* does |
| [Cheat sheet](CHEATSHEET.md) | You know the basics and want one page of everything |
| [The Handbook](../docs.html) | You want the full manual, chapter by chapter, inside the app |

## Reference

| Guide | Contents |
|---|---|
| [Scripting API](scripting-api.md) | Variables, objects, input, timers, saves, scenes, camera, particles |
| [Lua guide](lua.md) | Supported syntax, compile errors, and the honest differences from Lua |
| [Object reference](objects.md) | Every property of every object type, with defaults |
| [Limitations](limitations.md) | Hard limits, the 55-point scripting checklist, lessons learned |
| [Roadmap](roadmap.md) | Priorities, effort estimates, and what is deliberately not planned |

## For people changing the code

| Guide | Contents |
|---|---|
| [Architecture](architecture.md) | Module map, game-loop order, render pipeline, export pipeline |
| [Contributing](../CONTRIBUTING.md) | Setup, tests, conventions, feature recipes, PR checklist |
| [Changelog](../CHANGELOG.md) | Release history |
| [Bug log](BUGFIX-LOG.md) | Bug-hunt rounds V1–V6 with reproduction notes |

## Reading paths

**"I want to make a game."**
[Getting started](getting-started.md) → [Cheat sheet](CHEATSHEET.md) →
[Scripting API](scripting-api.md) → [Objects](objects.md)

**"I want to understand the engine."**
[Architecture](architecture.md) → [Scripting API](scripting-api.md) →
the source in `js/runtime/` — the files are commented and short.

**"I want to know what it can't do before I invest time."**
[Limitations](limitations.md) → [Roadmap](roadmap.md)

## How these docs stay honest

- Every API name is verified against the runtime's `scriptApi` object, not written from memory.
- Version markers (`v3.0`) appear only where behaviour changed; stale sections are rewritten, not appended to.
- When a documented function turned out not to exist, the incident and its cause were recorded in
  [Limitations](limitations.md#lessons-learned) rather than quietly deleted.
- Numbers (limits, caps, sizes) are copied from source: `js/model.js`, `js/history.js`,
  `js/editor/assets.js`, `js/dashboard.js`, `js/runtime/runtime.js`.

Spotted a doc that contradicts the app? That is a bug — see
[Contributing](../CONTRIBUTING.md#documentation-rules).
