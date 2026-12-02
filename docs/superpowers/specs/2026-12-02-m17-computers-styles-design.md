# M17 — Computers styles and a summary per computer

Status: draft for the owner, 2026-12-02.

**Prototype:** `protos/liquid-glass/computers.html` (not in git). The owner kept all 8 styles: List, Cards, Tiles,
Status, Switcher, Focus, Dots and Strip, each shown at 4×4, 8×4, 3×4, 6×2, 3×2, 6×1, 3×1 and 9×1 with 1 to 4
computers (one offline seen 2 h ago, one with "Pair again", the selected one offline).

## Intent

Computers is the tenth widget to get styles. It lists the paired PCs, says which ones answer, and a tap picks the one
the other PC widgets follow. Today it only knows each PC's name and whether it answers; the owner chose to also show,
for each PC, its CPU and RAM load, what it plays and, when offline, since when. The owner picks a style per instance
in the editor (M8 picker); every style adapts to any cell and to 1 to 8 computers.

**Goals**
- `style` setting with live thumbnails (default `list`), 8 pure style functions like the other styled widgets.
- `pc.list` carries a short summary per PC, taken from the answer the app already keeps for it.
- A tap on a PC selects it, in every style.

**Non-goals**
- Waking a PC (Wake-on-LAN), pairing or renaming from the widget; anything the PC stats or Now Playing widgets show
  beyond the one-line summary.

**Anti-goals**
- An extra network request per PC: the summary comes only from the answers the app already gets.
- "Online" with a stale load: a PC that stopped answering shows no load.
- Text that clips from 2×1 to 12×8, or a PC that cannot be reached by a tap without a "+N".

## Data

**Today:** `pc.list` → `[{id, name, online, selected}]` (docs/bridge.md). `PcLink` keeps each PC's last `/state`
answer; PCs not asked for 30 s are probed in the background.

**Change (app, `PcLink.list`):** each entry also carries, from that PC's last answer, with no network on the call:
- `cpu`: `stats.cpu.load` rounded (0–100), or absent.
- `ram`: `stats.ram.usedGB / stats.ram.totalGB` as a rounded %, or absent.
- `playing`: `{title, artist}` when `media.playing` is true and `media.title` is not empty, else absent.
- `seenAt`: epoch ms of the PC's last successful answer since the app started, or absent (never answered).
- `error`: the PC's error words when its last answer was not a plain network failure ("Pair again", the unexpected
  reply words), else absent.

`cpu`, `ram` and `playing` are present only while `online` is true. `id`, `name`, `online`, `selected` are unchanged.

## Words and colours

- State: selected and online → "Connected"; online → "Online"; offline → "Offline · 2 h ago" (`min`, `h`, `d`,
  rounded down, "1 min ago" at least) or "Offline" without `seenAt`; `error` → the error words.
- Load: "CPU 23% · RAM 58%"; music: a note icon, the title, " · ", the artist.
- Colours: online dot and lit screen green `#30d158`; offline grey (`rgba(235,235,245,.32)`); error orange `#ff9f0a`;
  the selected PC on a lighter fill (white text on `rgba(255,255,255,.1)`–`.16`, the Switcher's segment white with
  black text).
- Counts: "2 / 3 computers online" (Status), "2 of 3 online" (Strip); "+N" for PCs that do not fit.

## The 8 styles

| Style | Layout |
|---|---|
| **List** (default) | Today's rows: dot, name, state under it (beside it when short), the selected row on a lighter band, "CPU n%" at the right when wide; "+N more" when cut; one cell high: the selected row alone with "+N". |
| **Cards** | A card per PC in the largest grid that fits: dot and name, state, CPU and RAM meters when the card is tall, the music when taller; the selected card outlined; List when no card fits. |
| **Tiles** | A monitor per PC, screen lit green when online, orange on an error, dark when offline, a tick on the selected one; the name under it (state too when tall), or beside it when the tile is flat; Dots when tiles cannot hold a whole name. |
| **Status** | The count online large and thin, "computers online" under it, the PCs as chips under or beside it. |
| **Switcher** | A segmented switch of the PCs (only the selected one named when they do not fit), the selected PC's state, load meters and music under it as room allows. |
| **Focus** | The selected PC large: monitor, name, state in green, CPU and RAM meters (or the one-line load), music; the others as chips at the bottom; one cell high: one line with "+N". |
| **Dots** | Every PC as a dot and its name in chips that wrap, the selected one on a pill; chips grow with the cell up to 3.4vmin; "+N" when full. |
| **Strip** | One line: a small monitor, the selected PC, its state, its load, "2 of 3 online", the music when very wide. |

Rules for every style:
- **One line:** the name keeps its room first, then the state (short "Offline" when the long one does not fit), then
  the count or "+N", then the load; what does not fit is dropped, never squeezed.
- **Tap:** every PC drawn (row, card, tile, chip, segment) carries `data-pc="<escaped id>"`; a tap selects it.
- **States:** loading; "Pair a computer in Settings" with no PC; "Computers unavailable" on a bridge error;
  "Computers show on the tablet" in a desktop browser; the editor shows the sample computers.
- **Text** ≥ 2vmin, weights 300–600, PC names and music escaped.

## Code shape

- App: `PcLink` keeps `seenAt` per link and a summary function from a `/state` JSON to `{cpu, ram, playing}`
  (pure, unit-tested: missing stats, `totalGB` 0, `media` null or not playing, empty title); `list()` adds the fields
  and `error` (unit-tested with `FakeHttp`: online with stats, offline after an answer, 401 → "Pair again").
- Web: `web/widgets/computers/styles.js` (`STYLES[name](list, box, view) → {html, charts}`, helpers `words`,
  `fitGrid`, `oneLine`), `widget.js` rendering like the other styled widgets.
- Manifest: `style` choice, `preview: true`, default `list`; options `list` List, `cards` Cards, `tiles` Tiles,
  `status` Status, `switcher` Switcher, `focus` Focus, `dots` Dots, `strip` Strip; description "Your paired PCs,
  which ones answer and what they do, in 8 styles".
- Node tests: every style × sizes 2×1 … 12×8 × {1, 2, 4, 8 PCs, selected offline, an error, the old shape
  `{id, name, online, selected}` only} clean (no NaN/undefined), every PC reachable by `data-pc` or counted in "+N",
  names escaped; `words` cases.
- Docs: `docs/bridge.md` (`pc.list` shape), `docs/device-checks.md` M17 (each style; a tap switches the PC and Now
  Playing / PC stats follow within 5 s; a PC switched off reads "Offline · n min ago").

## Calls made after the builder check (owner may override)

- **Error vs offline:** `Link` records whether its last failure was a network failure (`IOException`, words "<name> is
  offline"); `error` is the stored words for any other failure, shown in full ("Pair again (Settings)", "Unexpected
  answer from the computer", a `PcException`'s own words). No string matching.
- **`seenAt`:** set only on an answer with `online: true`, from `PcLink.now` (`System::currentTimeMillis` in the app,
  so epoch ms like the web's `Date.now()`). A failed `/action` or cover still marks the PC offline, as today.
- **`/state` fields** (agent `StatsSampler`, `MediaSource`): `stats.cpu.load` 0–100 or null; `stats.ram.usedGB` and
  `totalGB` numbers (0 when unknown → no `ram`); `media.title`, `media.artist` strings, `media.playing` boolean.
  `playing.artist` may be `""`; the styles then show the title alone.
- **Samples:** the sample bridge's `pc.list` grows to 3 PCs: "Desk PC" selected, online, CPU 23 %, RAM 58 %, playing;
  "Laptop" online, idle; "Studio" offline with `seenAt` 2 h before now. Thumbnails use it.
- **Tap:** one delegated listener on the body via `closest('[data-pc]')` (click and Enter/Space); a tap on the
  selected PC does nothing; any other PC, online or not, is selected as today (`pc.select`, then an immediate poll),
  drawn selected at once (optimistic) until the poll answers. `ctx.mini`: no taps, one poll.
- **Render path:** the Claude Code widget's (`box = {w, h, u}`, ResizeObserver once per frame while active,
  idPrefix, dead guard); a 5 s `pc.list` poll while active redraws each answer; `fitText` and today's `.cmp-*` CSS go.

## Left to the builder

- Exact vmin sizes and the fitting thresholds, as long as the prototype's look holds.

## Risks

- **Load up to 30 s old** for PCs no widget polls: it is the last probe's answer; acceptable for a summary.
- **`seenAt` lost on an app restart:** the PC reads "Offline" until it answers again.
