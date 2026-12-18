# Security policy

## Threat model, in plain words

2D Engine Studio is a **local, single-user tool**. It has no server, no accounts
and no backend to attack. The security-relevant surfaces are:

1. **Project scripts.** They run in the page via `new Function`, with access to
   the same origin as the app. A malicious project can therefore read or overwrite
   your other projects in IndexedDB. **Only import projects you trust.**
2. **Imported assets.** Images, sounds and videos are stored as data URLs inside
   the project; videos from external sites are limited to an allowlist
   (YouTube, Vimeo, direct `.mp4/.webm/.ogg/.m4v`) and rendered in sandboxed
   iframes.
3. **The local server.** `serve.ps1` binds to `127.0.0.1` only, sends
   `Cache-Control: no-store`, and rejects traversal (including URL-encoded and
   double-encoded forms), drive-letter/colon paths, NUL bytes and `.git` requests.
4. **Exported games.** A single `.html` file containing your scripts. Serving it
   from a strict CSP requires `script-src 'unsafe-eval'`.

There is no authentication, so there is nothing to steal credentials for; there is
no telemetry, so nothing is collected.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem. Use GitHub's
**private vulnerability reporting** on this repository (Security → Report a
vulnerability) with:

- what you were able to do,
- the steps to reproduce,
- which surface it affects (script sandbox, import path, `serve.ps1`, export),
- browser/OS.

You can expect an acknowledgement and a fix or an explanation of why the behaviour
is by design. Credit is given in the changelog unless you prefer otherwise.

## What is not a vulnerability

- A project script reading or modifying other projects — documented design: there
  is no sandbox between your own projects.
- An exported game needing `unsafe-eval` — inherent to running user scripts.
- The local server being reachable only from your own machine.
- `localStorage` / IndexedDB data being readable by the same origin.
