# M18 Web Page Frames Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the app tells whether an https page may be framed (`web.framing`); the Web page widget gets 4 frames,
zoom / dark / locked options, and clear messages for a refused site or an http address.

**Architecture:** Kotlin pure `framingOf(headers)` plus a `WebFraming` class (headers-only GET, redirects, 4 s
budget, 10 min cache) behind a new bridge method; the web side adds pure `web/widgets/web-page/frames.js` and a
rewritten `widget.js` that mounts the iframe once per mount into the frame's slot and switches the cell's glass.

**Tech Stack:** Kotlin/Android (JUnit JVM tests, `.\gradlew.bat testDebugUnitTest`), vanilla ES modules (`node --test
tests/web/`).

**Spec:** `docs/superpowers/specs/2026-12-02-m18-web-page-frames-design.md` ("Calls made after the builder check" and
"Owner's answer, https only" bind). **Prototype:** `C:\Projects\zob-sidepanel\protos\liquid-glass\web-page.html`
(outside git; its `STYLES`, `frame` and `refused` are the approved look).

## Global Constraints

- English everywhere; commits in the owner's name, no Co-Authored-By, no AI signature; keep line endings; no new deps.
- Settings: `url` and `reloadMinutes` unchanged; `style` choice `preview: false`, default `bare`, options `bare` Bare,
  `card` Card, `browser` Browser, `caption` Caption; `zoom` number unit `%` default 100 (clamped 50–150 in the widget,
  invalid → 100); `dark` boolean false (`filter: invert(1) hue-rotate(180deg)`); `locked` boolean false
  (`pointer-events: none` on the iframe only); `title` string "" (Caption; empty → host). Description "A web page in a
  frame, with zoom, dark and locked options". The manifest drops `"glass": false`.
- Words: "Can't show <host>" + "The site doesn't allow being framed" (when room); "Only https pages can be shown";
  "Set an https address in the editor"; "Loaded HH:MM".
- `web.framing {url}` → `{framing: "allowed" | "refused" | "unknown"}`; https only (else an error reply); CSP
  `frame-ancestors` decides alone when present (refused unless it lists `*`, `http:`, `http://127.0.0.1:*` or
  `http://127.0.0.1:8770`; several CSP headers → refused if any excludes the panel); else `X-Frame-Options` holding
  `DENY` or `SAMEORIGIN` → refused (other values ignored, as in Chromium); else allowed; network error,
  status ≥ 400 or past the 4 s budget → unknown; up to 3 redirects; only allowed/refused cached 10 min.
- The iframe keeps today's `sandbox="allow-scripts allow-same-origin allow-forms"` and `referrerpolicy="no-referrer"`;
  the native bridge is never injected into it.
- Text ≥ 2vmin, weights 300–600; host and title escaped.

## Review Focus

- A resize, or the glass redraw, must never reload the page (the iframe is created once per mount).
- Bare → Card in the editor: the glass pane comes back; Card → Bare: it goes.
- A refused site after a reload that now allows: the page shows without loading twice.
- A slow site (headers after 3 s, then a redirect): the call answers `unknown` within 4 s, the page shows.
- `ctx.mini` thumbnails: no iframe, no `web.framing` call.

## Tasks

### Task 1: App — the framing check
Files: create `app/src/main/kotlin/io/github/llwmht/sidepanel/WebFraming.kt`; modify `App.kt` (register
`"web.framing"` on the background pool like `pc.*`), `docs/bridge.md` (a row); test
`app/src/test/kotlin/io/github/llwmht/sidepanel/WebFramingTest.kt`.
- `internal fun framingOf(headers: Map<String, List<String>>): String` — header names case-insensitive, values
  case-insensitive for XFO and directive names.
- `data class HeadReply(val status: Int, val headers: Map<String, List<String>>)`;
  `class WebFraming(private val fetch: (url: String, timeoutMs: Int) -> HeadReply, private val now: () -> Long)` with
  `fun framing(url: String, fresh: Boolean = false): String` (redirects via `Location`, resolved against the current
  URL, https only; budget 4000 ms from the first request using `now`; cache map with expiry 600 000 ms; `fresh`
  skips the cache read). The production `fetch` opens an `HttpURLConnection` GET (no cookies,
  `instanceFollowRedirects = false`, connect/read timeouts = remaining budget), reads `responseCode` and
  `headerFields` only, then disconnects; any exception → `unknown`.
- Bridge: `web.framing {url, fresh?}`; a non-https URL → error reply "Only https pages can be shown".
- Tests (`framingOf`): no headers → allowed; XFO DENY / SAMEORIGIN / `deny` lowercase → refused; CSP
  `frame-ancestors 'none'` / `'self'` / `https://x.com` → refused; `frame-ancestors *` / `http://127.0.0.1:8770` →
  allowed; XFO DENY + `frame-ancestors *` → allowed; two CSP headers, one excluding → refused; CSP without
  `frame-ancestors` + no XFO → allowed. (`WebFraming`, fake fetch + fake clock): 301 → 200 followed; 4 redirects →
  unknown; http Location → unknown; fetch throws → unknown and not cached; 500 → unknown; allowed cached (second call
  no fetch), expires after 10 min; `fresh = true` fetches again; clock past 4000 ms between redirects → unknown.
- Commit `feat(app): web.framing tells whether an https page may be framed`.

### Task 2: Web — frames, zoom and messages
Files: create `web/widgets/web-page/frames.js`; test `tests/web/web-page-frames.test.js`.
- Exports: `zoomOf(v) → number` (50–150, invalid → 100); `FRAMES` with `bare`, `card`, `browser`, `caption`:
  `FRAMES[name](opts, box, view) → {html, glass: boolean}` where `opts = {host, title, locked, loaded}` (`loaded` an
  "HH:MM" string or ""), `box = {w, h, u}`; the html holds one empty slot element `data-slot` where the widget puts the
  iframe or a message, plus the chrome (Browser bar with a reload button `data-reload`, Caption line); Browser and
  Caption fall back to Card below 12vmin of height; `messageHtml(lines, box)` for the refused / https-only / empty
  states (icon + first line; the second line only from 16vmin high; one row under 9vmin); `pageStyle(opts) → string`
  (the iframe's inline style for zoom, dark, locked).
- Tests: `zoomOf` (undefined, "abc", 30, 200, 75); each frame × sizes `[[2,1],[3,1],[6,1],[9,1],[2,2],[3,2],[6,2],
  [3,4],[4,4],[8,4],[12,8],[2,8]]` × {plain, locked, long title, host with `<&"`} has exactly one `data-slot`, no
  NaN/undefined, text ≥ 2vmin; `glass` false only for bare; Browser has `data-reload` from 12vmin high and a lock
  only when locked; `pageStyle` for zoom 50 (width 200%, scale(0.5)), dark (filter), locked (pointer-events none);
  `messageHtml` short and long forms; host and title escaped.
- Commit `feat(web-page): frames, zoom and messages`.

### Task 3: Widget, manifest, samples, docs
Files: rewrite `web/widgets/web-page/widget.js`; `web/widgets/web-page/manifest.json`; `web/editor/sample-bridge.js`
(`web.framing` → `{framing: "allowed"}`); `web/widgets/widgets.css` (drop `.wp-empty` if unused, add what the markup
needs); `docs/device-checks.md` M18 section (CRLF); fix `web/shared/render.js` / the glass redraw paths only if the
off → on direction does not work.
- Mount: read settings; set or remove `cell.dataset.glass = 'off'` synchronously from the frame's `glass` and
  dispatch `glasschange`; draw the frame's html (redrawn on resize, once per frame, like other widgets) and move the
  one iframe created at mount into the current `data-slot` — keep the same iframe element across redraws (re-append
  the element; do not change its `src`).
- `https:` URL → iframe + `web.framing {url}` (not in `ctx.mini`): `refused` → hide the iframe, show the refused
  message in the slot; `allowed` / `unknown` / bridge error → show the iframe. `http:` → "Only https pages can be
  shown", no iframe. Anything else → "Set an https address in the editor".
- Reload (button `data-reload`, `reloadMinutes` timer, online retry after 5 s): ask `web.framing` again (`fresh: true`
  for the button) and set `frame.src = url` if not refused. "Loaded HH:MM" from the iframe's `load` events while not
  refused (the Browser bar redraws).
- `ctx.mini`: the frame's chrome with a plain fill in the slot; no iframe, no bridge call.
- Device checks: each frame; zoom 50 on a desktop page; dark; locked lets the panel swipe; a site that refuses framing
  says "Can't show …"; an http address says "Only https pages can be shown"; the reload button reloads and updates
  "Loaded"; Bare ↔ Card in the editor switches the glass.
- Commit `feat(web-page): widget renders the chosen frame and options`.
