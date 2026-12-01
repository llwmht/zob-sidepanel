# M13 Claude Code Styles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** 11 selectable Claude Code styles, and every usage window Claude reports (including Fable) forwarded by
the agent.

**Architecture:** the C# agent keeps all `unifiedWindows` entries and rotates the probe model (Haiku, every fourth run
Fable); the web side adds pure `limits()` and `styles.js` and renders like Weather/Clock.

**Spec:** `docs/superpowers/specs/2026-12-01-m13-claude-code-styles-design.md`. **Prototype:**
`C:\Projects\zob-sidepanel\protos\liquid-glass\claude-code.html` (outside git; read the source).

## Global Constraints

- English everywhere; commits in the owner's name, no Co-Authored-By, no AI signature; keep line endings; no new deps.
- Text ≥ 2vmin, weights 300–600, nothing clips 2×1–12×8 (`textW` from `web/widgets/draw.js`); project names,
  tools and details escaped.
- `style` choice, `preview: true`, default `overview`; options in order `overview` Overview, `gauges` Gauges,
  `sessions` Sessions, `attention` Attention, `timeline` Timeline, `budget` Budget, `compact` Compact, `board` Board,
  `rings` Rings, `ringsOnly` Rings only, `dials` Dials. Description "Claude Code usage and sessions on your PC, in 11
  styles".
- Limits: `five_hour` "Current session"/"5 h" `#d97757`; `seven_day` "This week"/"7 d" `#64d2ff`;
  `seven_day_overage_included` "Fable"/"Fable" `#bf5af2`, note "Up to 50% of your weekly limit"; unknown keys in words,
  grey `#8e8e93`. ≥ 75 % orange `#ff9f0a`, ≥ 90 % red `#ff453a`.
- Session states: permission `#ff453a` "Needs permission", waiting `#ffd60a` "Waiting for you", working `#30d158`
  "Working"; order permission, waiting, working.
- Probe: Haiku as today; Fable (`--model claude-fable-5-2`) when there is no Fable reading or the last is >= 2 h old,
  never twice in a row after a failed Fable attempt; the Fable window is kept for every percentage reading (hud too,
  with `windows` built from its two limits), stale after 4 h or after its `resetsAt`; at most every 30 min while shown (unchanged).

## Tasks

### Task 1: Agent — all windows and the Fable probe
Files: `agent/ZobAgent/Claude/{UsageProbe,UsageReader,UsageSources}.cs`, `Program.cs`/wiring if the run delegate
changes, `docs/agent.md`; tests `agent/ZobAgent.Tests/{UsageProbeTests,UsageSourcesTests}.cs`.
- `Parse` returns `fiveHour`, `sevenDay` (unchanged) plus `windows: [{key, percent, resetsAt}]` for every
  `unifiedWindows` entry in order.
- The probe takes the model per run (e.g. `Args(model)`); a counter makes every fourth successful-or-failed attempt use
  Fable; the run delegate receives the args.
- `UsageSources` output gains `windows`; when the chosen reading lacks the Fable key but an earlier Fable reading is
  < 4 h old, its window is appended with `updatedAt` and `stale: false` (≥ 4 h: `stale: true`; > 24 h: dropped).
- hud and tokens sources unchanged (no `windows` → web falls back).
- Tests: three windows parsed in order; model rotation (attempts 1–3 Haiku, 4 Fable, 5 Haiku); Fable merged from an
  earlier probe, stale at 4 h, gone at 24 h; old fields unchanged. `dotnet test agent/ZobAgent.sln`.
- Commit `feat(agent): forward every Claude usage window, refresh the Fable limit`.

### Task 2: Web — limits, sample data, styles Overview … Board
Files: `web/widgets/claude-code/format.js` (`limits(usage) → [{key, name, short, percent, resetsAt, colour, note,
stale}]`, falling back to `fiveHour`/`sevenDay`; tokens source → `[]` and the styles show token rows as today),
`web/widgets/claude-code/styles.js` (`STYLES[name](claude, box, view) → {html, charts}`, `view = {now, idPrefix,
stale, agentName}`), `web/editor/sample-bridge.js` (three limits incl. Fable, four sessions as the prototype); tests
`tests/web/claude-code-styles.test.js` (+ `limits` tests).
- Styles: Overview, Gauges, Sessions, Attention, Timeline, Budget, Compact, Board from the prototype.
- Tests: every style × sizes `[[2,1],[5,1],[2,2],[3,2],[6,2],[9,2],[2,3],[4,3],[12,3],[3,4],[4,4],[8,4],[4,5],[3,6],
  [5,7],[2,8],[12,8]]` × {3 limits, 2 limits, tokens only, no usage} × {4 sessions, none} — no NaN/undefined/null;
  escaping of project/detail; Attention "All clear" with only working sessions; `limits` mapping incl. unknown key.
- Commit `feat(claude-code): Overview, Gauges, Sessions, Attention, Timeline, Budget, Compact and Board styles`.

### Task 3: Web — Rings, Rings only, Dials and the manifest
- The three styles from the prototype; manifest per Global Constraints; manifest-order test.
- Commit `feat(claude-code): Rings, Rings only and Dials styles`.

### Task 4: Widget, CSS, docs
- Rewrite `web/widgets/claude-code/widget.js` on the Weather/Clock render path (style fallback `overview`, 2 s poll
  while active as today, `claude: true` on `pc.state`, ResizeObserver once per frame while active, dead guard,
  per-mount idPrefix, unmount cleanup); keep the existing states (agent offline, no PC, desktop browser).
- CSS for any new classes; drop unused `cc-*` rules; `docs/device-checks.md` M13 section (CRLF): each style; Fable %
  against the Claude app; a permission prompt shows in Attention within 2 s.
- Commit `feat(claude-code): widget renders the chosen style`.
