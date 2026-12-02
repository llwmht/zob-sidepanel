# M17 Computers Styles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** `pc.list` carries a summary per PC (load, music, last seen, error); the Computers widget gets 8 styles,
each PC tappable to select it.

**Architecture:** Kotlin `PcLink.list()` adds fields from each link's cached `/state` answer (a pure summary
function, a `seenAt` and a failure kind per link); the web side adds pure `web/widgets/computers/styles.js`
(`STYLES[name](list, box, view) → {html, charts}`) rendered like the other styled widgets, with one delegated tap
handler on `data-pc`.

**Tech Stack:** Kotlin/Android (JUnit JVM tests, `.\gradlew.bat testDebugUnitTest`), vanilla ES modules (`node --test
tests/web/`).

**Spec:** `docs/superpowers/specs/2026-12-02-m17-computers-styles-design.md` ("Calls made after the builder check"
binds). **Prototype:** `C:\Projects\zob-sidepanel\protos\liquid-glass\computers.html` (outside git; its `STYLES`
are the approved look).

## Global Constraints

- English everywhere; commits in the owner's name, no Co-Authored-By, no AI signature; keep line endings; no new deps.
- `pc.list` entry: `{id, name, online, selected}` unchanged, plus `cpu` (`stats.cpu.load` rounded, 0–100), `ram`
  (`usedGB / totalGB` rounded %, absent when `totalGB` is 0 or missing), `playing` `{title, artist}` (when
  `media.playing` and `media.title` not empty; `artist` may be `""`) — these three only while `online`; `seenAt`
  (epoch ms of the last answer with `online: true`, absent if none since the app started); `error` (the stored words
  of a failure that was not a network failure, absent otherwise). No new network request.
- Words: "Connected" (selected and online), "Online", "Offline · 2 h ago" (`min` / `h` / `d` rounded down, at least
  "1 min ago"), "Offline" (no `seenAt`), the `error` words; "CPU 23% · RAM 58%"; "2 / 3" + "computers online"
  ("computer online" for 1) in Status; "2 of 3 online" in Strip; "+N" / "+N more".
- Colours: online green `#30d158`, offline `rgba(235,235,245,.32)`, error orange `#ff9f0a`; selected on a lighter
  fill; Switcher's selected segment white with black text.
- Text ≥ 2vmin, weights 300–600; names, error words and music escaped (`esc` from `web/widgets/draw.js`).
- One-line rows keep, in order: the name, the state (short "Offline" when the long one does not fit), the count or
  "+N", the load; what does not fit is dropped.
- Every PC drawn carries `data-pc="<escaped id>"`; every PC is either drawn or counted in a "+N".
- `style` choice, `preview: true`, default `list`; options `list` List, `cards` Cards, `tiles` Tiles, `status` Status,
  `switcher` Switcher, `focus` Focus, `dots` Dots, `strip` Strip; description "Your paired PCs, which ones answer and
  what they do, in 8 styles".

## Review Focus

- An older app sending only `{id, name, online, selected}`: every style renders, no "undefined", no "CPU %".
- 8 paired PCs in a 2×1 or 3×1 cell: nothing overflows, "+N" counts the rest.
- A PC that answered then went offline: no load or music shown, "Offline · n min ago".
- A 401 from a PC: "Pair again (Settings)" in orange, not "Offline".
- A tap while a poll is in flight: the tapped PC shows selected at once and stays selected when the poll answers.

## Tasks

### Task 1: App — a summary per computer in `pc.list`
Files: modify `app/src/main/kotlin/io/github/llwmht/sidepanel/PcLink.kt`, `docs/bridge.md` (`pc.list` row); test
`app/src/test/kotlin/io/github/llwmht/sidepanel/PcLinkTest.kt` (uses `FakeHttp`).
- `internal fun summaryOf(state: JSONObject): JSONObject` (companion or top-level, pure) → `{cpu?, ram?, playing?}`
  from a `/state` body.
- `Link` gains `@Volatile var seenAt: Long?` (set in `record` when `online` is true) and `@Volatile var netFailure:
  Boolean` (true when the failure came from an `IOException`); `list()` adds `cpu`/`ram`/`playing` from
  `summaryOf(result)` while online, `seenAt` when set, `error` = `result.optString("error")` when offline, not a
  network failure and not empty. `errorOf` callers pass the kind to `record`.
- Tests: `summaryOf` — full state → cpu 23, ram 49 (15.7/32), playing title/artist; `cpu.load` null → no cpu;
  `totalGB` 0 → no ram; `media` null / `playing` false / title "" → no playing; artist missing → `""`. `list()` —
  online PC with stats → fields present, `seenAt` = fake now; same PC then an `IOException` → online false, no
  cpu/ram/playing, `seenAt` kept, no `error`; a 401 → `error` "Pair again (Settings)"; a never-answered PC → no
  `seenAt`, no `error`.
- Commit `feat(app): pc.list carries load, music, last seen and error per computer`.

### Task 2: Web — words, fitting and the List, Cards, Tiles and Status styles
Files: create `web/widgets/computers/styles.js`; test `tests/web/computers-styles.test.js`.
- Exports: `words(pc, now) → string`, `shortWords(pc, now) → string`, `gridFor(n, W, H, gap, minW, minH) →
  {cols, rows, w, h} | null` (the prototype's `fitGrid`, renamed: `draw.js` already has a different `fitGrid`), `oneLine(pc, W, lead, tail, tailW, view, nameSize?) → html` (the prototype's `keep`
  rule), and `STYLES` with `list`, `cards`, `tiles`, `status` ported from the prototype. `view = {now, idPrefix}`;
  box from `boxFor` (`{w, h, u}`), text widths with `textW` from `web/widgets/draw.js`.
- Tests: `words` (selected online → "Connected"; online → "Online"; seenAt 2 h 10 min ago → "Offline · 2 h ago";
  30 s ago → "Offline · 1 min ago"; 3 days → "Offline · 3 d ago"; no seenAt → "Offline"; error → its words); the
  four styles × sizes `[[2,1],[3,1],[6,1],[9,1],[2,2],[3,2],[6,2],[3,4],[4,4],[8,4],[12,8],[2,8]]` × {1, 2, 4, 8 PCs,
  selected offline, an error, old shape `{id, name, online, selected}` only} — no NaN/undefined/null, every id in a
  `data-pc` or counted in "+N", no "CPU" for an offline or old-shape PC; a name and id with `<"&` escaped.
- Commit `feat(computers): words, grid fitting and the List, Cards, Tiles and Status styles`.

### Task 3: Web — Switcher, Focus, Dots, Strip, manifest, samples
Files: `web/widgets/computers/styles.js`, `web/widgets/computers/manifest.json`, `web/editor/sample-bridge.js`
(`pc.list`: the spec's 3 PCs, `seenAt` from `Date.now()`); tests in `tests/web/computers-styles.test.js`.
- The four styles from the prototype; `STYLE_NAMES` in manifest order. Tiles falls back to Dots and Cards to List
  as in the prototype.
- Tests: the same matrix for all 8; manifest order, default, description; Strip with 3 PCs (2 online) at 9×1 has
  "2 of 3 online"; Status has "computers online"; Switcher marks the selected segment.
- Commit `feat(computers): Switcher, Focus, Dots and Strip styles, the style setting`.

### Task 4: Widget, CSS, docs
Files: rewrite `web/widgets/computers/widget.js`; `web/widgets/widgets.css` (drop `.w.cmp` and `.cmp-*`, add what
the markup needs); `docs/device-checks.md` M17 section (CRLF).
- Render path as `web/widgets/claude-code/widget.js` (box `{w, h, u}`, ResizeObserver once per frame while active,
  idPrefix, dead guard); `pollWhileActive(ctx, 5000, …)` on `pc.list`, each answer redrawn; `ctx.mini` one poll, no
  taps.
- One delegated handler on the body: `closest('[data-pc]')`; click and Enter/Space; the selected PC → nothing;
  another → mark it selected in the last list and redraw at once, `pc.select {id}`, then `stop.now()`; an answer
  that arrives before the select settles keeps the tapped PC selected (pure `applySelect(list, id) → list`, tested).
- States: loading; `[]` → "Pair a computer in Settings"; bridge unavailable → "Computers show on the tablet" and
  stop; other errors → "Computers unavailable".
- Device checks: each style; a tap switches the PC and Now Playing / PC stats follow within 5 s; a PC switched off
  reads "Offline · n min ago"; thumbnails draw once.
- Commit `feat(computers): widget renders the chosen style`.
