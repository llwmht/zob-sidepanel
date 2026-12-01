# M13 — Claude Code styles and the Fable limit

Status: draft for the owner, 2026-12-01.

**Prototype:** `protos/liquid-glass/claude-code.html` (not in git). The owner kept all 11 styles: Overview, Gauges,
Sessions, Attention, Timeline, Budget, Compact, Board, Rings, Rings only and Dials, each shown at 4×4, 8×4, 3×4,
6×2, 3×2 and 9×2. `?calm` shows a single working session.

## Intent

Claude Code is the sixth widget to get styles. The owner picks a style per instance in the editor (M8 picker) and
every style adapts to any cell. The owner's Claude app shows three limits ("Current session", "This week", and
"Fable — up to 50% of your weekly limit"); the widget shows the same three, with the same names.

**Goals**
- `style` setting with live thumbnails (default `overview`), 11 pure style functions like the other styled widgets.
- The agent forwards every usage window Claude reports, not only 5 h and 7 days, so the Fable limit appears.
- Overview uses one colour per limit, like the other styles.

**Non-goals**
- Acting on sessions from the tablet (approving a permission, answering): display only, as today.
- New session data beyond what the hooks already send.

**Anti-goals**
- Text that clips or overlaps at any size from 2×1 to 12×8 (`textW` fit, as in M9).
- Spending noticeably more of the owner's usage on the probe.

## Data

**Today:** `claude.usage` is `{source: "probe"|"hud", fiveHour: {percent, resetsAt}, sevenDay, updatedAt, stale}`
or `{source: "tokens", …}`; `claude.sessions` is `[{id, project, state, tool?, detail?, since}]`.

**Found while designing:** the probe (`claude -p` with Haiku, at most every 30 min while the widget is shown) gets
`unifiedWindows` with `five_hour` and `seven_day` only. The same probe run with the Fable model also gets
`seven_day_overage_included` (5 % when the Claude app showed Fable at 6 %): that is the Fable window.

**Changes (agent, `UsageProbe` / `UsageReader` / `UsageSources`):**
- `usage` gains `windows: [{key, percent, resetsAt}]`: every entry of `unifiedWindows`, in Claude's order.
  `fiveHour` and `sevenDay` stay for older tablets.
- The probe runs with Haiku as today; the Fable model runs when there is no Fable reading or the last one is at
  least 2 h old (so at most every 2 h while the widget is shown, and the first probe after a start), and never twice
  in a row after a failed Fable attempt (Haiku then). The last Fable value is kept, with its own `updatedAt`, and
  marked stale after 4 h or once its `resetsAt` has passed.
- The hud snapshot (claude-hud) has no Fable window and no `windows`: the agent builds `windows` from its two
  limits and appends the kept Fable window, so the widget keeps showing three limits.

**Names and colours (widget):** `five_hour` → "Current session" (short "5 h"), orange `#d97757`;
`seven_day` → "This week" ("7 d"), blue `#64d2ff`; `seven_day_overage_included` → "Fable", purple `#bf5af2`, with the
note "Up to 50% of your weekly limit" where there is room. Unknown keys are shown with their key turned into words
("Seven day opus") in grey. Any limit at 75 % turns orange `#ff9f0a`, at 90 % red `#ff453a`, whatever its colour.

**Session states:** permission red `#ff453a` "Needs permission", waiting yellow `#ffd60a` "Waiting for you", working
green `#30d158` "Working"; sorted permission, waiting, working.

## The 11 styles

| Style | Layout |
|---|---|
| **Overview** (default) | A bar per limit in its colour with "Resets in …" (and Fable's note when wide), then session rows (dot, project, tool · detail, age), "+N more" when cut. Strip: bars side by side, dots when wide. |
| **Gauges** | A ring per limit in its colour, the % and name inside, the time to reset under it. Strip: ring with name and reset beside. |
| **Sessions** | A card per session tinted by its state: project, state words, tool · detail, age. Strip: cards side by side. |
| **Attention** | The most urgent waiting session large ("Needs permission" / "Waiting for you", project, tool: detail), others under it; "All clear · N sessions working · 5 h at X%" when none waits. |
| **Timeline** | Each session as a bar over the last hour from when its current state began; minute ticks thinned when narrow. |
| **Budget** | Current-session % used against % of its 5 h gone, a marker on the bar, and the verdict ("On pace to last the window" or "At this pace you hit the limit in …"); this week's % at the bottom. |
| **Compact** | One line: the limits' % and a dot per session (names when wide). |
| **Board** | A tile per project, the state in large type in its colour (PERMISSION / YOUR TURN / WORKING), sized to fit. |
| **Rings** | Nested rings (session outside, week, Fable inside) with the legend beside or under. |
| **Rings only** | The nested rings filling the cell; a wide strip shows one ring per limit with its %. |
| **Dials** | A 240° dial per limit like PC stats' Gauges, the % and name inside, the reset under it. |

Rules for every style:
- **States:** not connected / agent offline / no usage yet as today; no session → the session parts say "No open
  sessions"; stale usage → the % in grey with "Updated N min ago".
- **Two or three limits:** every limit style adapts to the number present (2 without Fable).
- **Text** ≥ 2vmin, weights 300–600, project names and details escaped.

## Editor

`style` choice with `preview: true`, default `overview`; options in order: `overview` Overview, `gauges` Gauges,
`sessions` Sessions, `attention` Attention, `timeline` Timeline, `budget` Budget, `compact` Compact, `board` Board,
`rings` Rings, `ringsOnly` Rings only, `dials` Dials. The sample bridge returns three limits and four sessions as in
the prototype. Description: "Claude Code usage and sessions on your PC, in 11 styles".

## Code shape

- Agent (C#): `UsageProbe.Parse` keeps all windows; a probe counter picks the model; `UsageSources` merges the last
  Fable window; xUnit tests for parsing three windows, the model rotation, keeping and staling the Fable value.
- Web: `web/widgets/claude-code/styles.js` (`STYLES[name](claude, box, view) → {html, charts}`), `limits(usage)` in
  `format.js` (windows → ordered `[{key, name, short, percent, resetsAt, colour, note}]`, falling back to
  `fiveHour`/`sevenDay` for an older agent), `widget.js` rendering as Weather/Clock do (2 s poll as today).
- Node tests: every style at every size clean, escaping, two and three limits, no sessions, stale, `limits()` mapping.
- Docs: `docs/agent.md` (`windows`, the Fable probe), `docs/device-checks.md` M13 (each style; the Fable % against the
  Claude app; a permission prompt shows in Attention within 2 s).

## Left to the builder

- Exact vmin sizes as long as the prototype's look holds.

## Risks

- **Fable probe cost:** one tiny "ok" request with the Fable model at most every 2 h while the widget is shown.
- **Window keys:** Claude's `unifiedWindows` names are undocumented and may change; unknown keys still show.
- **5 % vs 6 %:** the probe's value may differ by a point from the Claude app (rounding or timing).
