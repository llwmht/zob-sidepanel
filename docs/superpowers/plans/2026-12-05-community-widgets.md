# Community Widgets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let people contribute widgets by PR: docs, a starter, a preview page, an author credit, and a safe `net.fetch`.

**Architecture:** `net.fetch` is a new shell bridge method (`NetFetch.kt`) on its own pool; everything else is web and
docs. Widgets stay folders under `web/widgets/`, found by the app without registration.

**Tech Stack:** Kotlin (JVM tests with JUnit), plain ES2019 modules (`node --test`), Markdown.

**Spec:** `docs/superpowers/specs/2026-12-05-community-widgets-design.md`

## Global Constraints

- Widgets: ES2019, no build, no dependency, English UI. No cleartext traffic in the app.
- `net.fetch`: https only, public addresses only, GET, ≤ 3 redirects, ≤ 2 MiB, connect/read timeouts 4 s, UA
  `zob-sidepanel (widget)`, no cookies or cache, logs host only. Errors exactly: "Only https", "Private address",
  "Too large", "Too many redirects", "Offline".
- Shortcut comment on the address check (DNS rebinding), as the spec words it.

## Review Focus

- A redirect from a public https host to `https://127.0.0.1/` or to a private name: refused ("Private address") (Task 1 test).
- A host with one public and one private address: refused, every address must be public (Task 1 test).
- IPv4-mapped IPv6 (`::ffff:192.168.1.1`) judged as its IPv4 (Task 1 test).
- A slow or huge response cannot hold a bridge thread past the bridge's 5 s or fill memory (timeouts, 2 MiB cap) (Task 1 test for the cap).
- A manifest with no author, a string author, an object author, or garbage: the card shows nothing or "by Name", never markup (Task 2 test).

---

### Task 1: `net.fetch` in the shell

**Files:**
- Create: `app/src/main/kotlin/io/github/llwmht/sidepanel/NetFetch.kt`
- Create: `app/src/test/kotlin/io/github/llwmht/sidepanel/NetFetchTest.kt`
- Modify: `app/src/main/kotlin/io/github/llwmht/sidepanel/App.kt` (`executorFor`: `net.` → `netBackground`, 2 threads; `backgroundHandlers`: `"net.fetch"`)
- Modify: `docs/bridge.md` (methods table: `net.fetch`)

**Interfaces:**
- Produces: `fun isPublicAddress(a: InetAddress): Boolean`;
  `class NetFetch(resolve: (String) -> List<InetAddress>, open: (String) -> HttpURLConnection, log: (String) -> Unit)`
  with `fun fetch(url: String): JSONObject` → `{status, contentType, text}`, throwing `NetException(message)` with the
  spec's messages. Production wiring: `resolve = { InetAddress.getAllByName(it).toList() }`, `open = { URL(it).openConnection() as HttpURLConnection }`.

- [ ] **Step 1: Write the failing tests** — `isPublicAddress` false for 127.0.0.1, ::1, 0.0.0.0, 10.1.2.3, 172.16.0.1, 172.31.255.255, 192.168.1.62, 169.254.1.1, 100.64.0.1, 224.0.0.1, fd00::1, fe80::1, ::ffff:192.168.1.1; true for 8.8.8.8, 172.32.0.1, 100.128.0.1, 2606:4700::1111. `fetch`: `http://x` → "Only https"; host resolving to [public, 10.0.0.1] → "Private address"; `localhost` → "Private address"; 302 to `https://127.0.0.1/` → "Private address"; 302 to `http://…` → "Only https"; 4 redirects → "Too many redirects"; 2 MiB + 1 byte body → "Too large"; 404 → `{status: 404}`; ISO-8859-1 charset decoded; User-Agent sent; log lines never contain the path. Use a fake `HttpURLConnection` subclass in the test.
- [ ] **Step 2: Run** `.superpowers/sdd/gradle.sh :app:testDebugUnitTest --tests '*NetFetchTest*'` — Expected: FAIL (unresolved reference).
- [ ] **Step 3: Implement `NetFetch.kt`** (mirror `fetchFeed`'s loop: `instanceFollowRedirects = false`, resolve with `URI.resolve`), and wire `App.kt`.
- [ ] **Step 4: Run** the same command — Expected: PASS; then `:app:testDebugUnitTest` all pass.
- [ ] **Step 5: Commit** `feat(bridge): net.fetch, a public https GET for widgets`

### Task 2: Author credit and the sample bridge

**Files:**
- Modify: `web/editor/gallery.js` (export `authorOf(manifest)`; card shows it)
- Modify: `web/editor/sample-bridge.js` (`'net.fetch'`: browser `fetch`, same result shape)
- Modify: `web/editor/editor.css` (`.card .by`)
- Test: `tests/web/gallery-author.test.js`, `tests/web/sample-bridge.test.js` (create or extend)

**Interfaces:**
- Produces: `export function authorOf(manifest) -> string` — `"by Name"` for `author: "Name"` or `{name: "Name"}` (trimmed, ≤ 60 chars), else `""`.

- [ ] **Step 1: Failing tests** — `authorOf({})` → `''`; `authorOf({author: ' Ada '})` → `'by Ada'`; `authorOf({author: {name: 'Ada', url: 'https://a'}})` → `'by Ada'`; `authorOf({author: 42})` → `''`; 80-char name cut to 60. Sample bridge `net.fetch` with a stubbed `globalThis.fetch` returns `{status, contentType, text}`; `http://` rejects with "Only https".
- [ ] **Step 2: Run** `node --test tests/web/` — Expected: FAIL.
- [ ] **Step 3: Implement**; the card appends `el('div', 'by', authorOf(m))` only when non-empty (textContent, never HTML).
- [ ] **Step 4: Run** `node --test tests/web/` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(editor): widget authors on gallery cards; sample net.fetch`

### Task 3: Preview page and starter widget

**Files:**
- Create: `web/dev/preview.html`, `web/dev/preview.js`
- Create: `docs/widget-template/manifest.json`, `docs/widget-template/widget.js`, `docs/widget-template/README.md`

**Interfaces:**
- Consumes: `editor/frame.html` (`window.frame.render`), `shared/look.js` `DEFAULT_LOOK`.

- [ ] **Step 1: Preview page** — reads `type`, optional `w`, `h`; loads the manifest; one card per style option (or one card), each an iframe of `../editor/frame.html` at 1920 × 1200 scaled to 480 × 300, rendering `{id: 'w', type, x: 0, y: 0, w, h, settings: {...defaults, style}}` with `DEFAULT_LOOK`; captions with the style name; an error line if the manifest is missing.
- [ ] **Step 2: Starter widget** — "Quote of the moment": a `title` string and two styles (`card`, `big`), renders a fixed list of quotes turning every minute while `ctx.active()`, shows how to use `ctx.bridge.call('net.fetch', …)` in a comment; README: copy to `web/widgets/<name>/`, add CSS under a `.<prefix>-` class to `web/widgets/widgets.css`.
- [ ] **Step 3: Check by hand** — serve `web/`, open `/dev/preview.html?type=clock` and `?type=news`: all styles render; copy the starter to `web/widgets/quote/`, preview it, then delete the copy.
- [ ] **Step 4: Commit** `feat(dev): widget preview page and a starter widget`

### Task 4: Contributor docs and GitHub templates

**Files:**
- Create: `CONTRIBUTING.md`, `docs/widgets.md`, `.github/pull_request_template.md`, `.github/ISSUE_TEMPLATE/widget-idea.yml`
- Modify: `README.md` (a "Contributing" section before Credits)

- [ ] **Step 1: Write the docs** — `docs/widgets.md`: folder, manifest (`name`, `description`, `defaultSize`, `settings`, `glass`, `author`), setting types (`string`, `number`, `boolean`, `choice` with `preview`, `place`, `cities`, `symbols`, `feeds`, `when`), `mount(cell, ctx)` returning an unmount, `ctx` (`settings`, `fetch`, `bridge.call`, `active`, `onWarm`, `onShow`, `overlay`, `mini`), helpers (`draw.js`, `fit.js`, `pollWhileActive`), `net.fetch`, styles, sizes, tests. `CONTRIBUTING.md`: steps, rules (no external scripts, data only through `ctx.fetch`/`net.fetch`/existing methods, refresh only while active, acting methods `pc.action`, `openUrl`, `spotify.*` only for the widget's stated purpose, English UI, MIT), Android PRs welcome with tests, the review checklist.
- [ ] **Step 2: Run** `node --test tests/web/` — Expected: PASS (docs only).
- [ ] **Step 3: Commit** `docs: contributing widgets`
