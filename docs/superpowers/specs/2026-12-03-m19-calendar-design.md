# M19 — Calendar widget

Status: draft for the owner, 2026-12-03.

**Mockup:** `.superpowers/brainstorm/1609-1796291986/content/week-layout.html` (not in git): the four layouts with the
owner's three calendars and sample events.

## Intent

The owner wants to see **their week** when they look up at the tablet. Their events live in three services:

- **iCloud**: the calendar shared with their partner;
- **Google**: personal;
- **Outlook** (Microsoft 365, work): work.

The widget merges them in one view, one colour per calendar. It is the first item of the "Later, not planned" list
the owner picked (calendar, then RSS; Linux/macOS agents later).

**Goals**
- A new `calendar` widget that reads up to four calendars from their private iCal (ICS) links and shows the week.
- Four styles, like every other widget, in the owner's order: `today` (default), `columns`, `agenda`, `grid`.
- Recurring events, all-day and multi-day events, and time zones (including Outlook's Windows zone names) come out
  right for the owner's three feeds.
- Works standalone: no PC, no account, no sign-in.

**Non-goals**
- Creating, editing or answering events. Reminders or alerts (M7 territory).
- Signing in to Google, Microsoft or Apple (OAuth). CalDAV.
- A month view. Event details on tap.

**Anti-goals**
- A calendar link reaching anything but the shell: widget code never sees the URLs' replies raw, and the links are
  never written to logs.
- Parsing multi-megabyte feeds on the K1 on every page show: a feed is fetched and parsed at most once per refresh.
- A recurring event silently missing or shown at the wrong hour. A rule the parser does not support shows its first
  occurrence and is logged, so it is noticed.

## Constraints

- Reference device: Shield K1, Android 7.0 (API 24), 2 GB RAM, WebView = Chrome 101. `java.time` is API 26 and the
  app has no desugaring: use `java.util.TimeZone`/`Calendar`, or plain arithmetic on epoch ms.
- No new dependency (the app has two: nanohttpd and androidx.webkit). Widget code ES2019, no build step.
- UI text in English, day names Monday first, as the clock and weather widgets do.
- The feeds as the owner gets them:
  - Google: "Secret address in iCal format" (`https://calendar.google.com/calendar/ical/.../basic.ics`).
  - iCloud: "Public Calendar" link, `webcal://pXX-caldav.icloud.com/published/2/...`. iCloud has no private link: anyone
    holding the URL can read it. On a calendar shared with them the owner may need their partner (the calendar's
    owner) to turn it on.
  - Outlook: Settings → Calendar → Shared calendars → Publish a calendar, level **"Can view titles and locations"**
    (owner's choice), ICS link (`https://outlook.office365.com/owa/calendar/.../calendar.ics`). Outlook feeds use
    Windows zone names (`TZID:Romance Standard Time`) and can carry years of history.

## Approaches

1. **Kotlin in the shell — chosen by the owner.** The app fetches each link, parses it, expands recurrences for the
   asked window and hands the widget a short list of events. Same shape as `markets.quotes`. The K1 does the heavy
   work once per refresh and the four styles share one cached result; the parser is JVM-tested. Cost: the parsing is
   Kotlin, not widget JS.
2. Shell fetches only, JS parses in the widget. Truer to "widgets are plain JS", but megabytes cross the bridge and
   the K1 re-parses on every show. Rejected for speed.
3. As 2 with ical.js (MPL-2.0, ~200 KB). Robust, but the first web dependency, and still slow on the K1. Rejected.

## Settings

| Key | Type | Default | Meaning |
|---|---|---|---|
| `style` | choice, `preview: true` | `today` | `today` Today, `columns` Columns, `agenda` Agenda, `grid` Grid |
| `cal1Url` … `cal4Url` | string | `""` | ICS link; `webcal://` is read as `https://`; any other scheme is refused in the editor and by the shell |
| `cal1Name` … `cal4Name` | string | `""` | Shown in a feed's error note and the legend; empty → the link's host (`calendar.google.com`) |
| `cal1Color` … `cal4Color` | choice | pink, blue, amber, green | `pink` `blue` `amber` `green` `violet` `teal` `red` |

Description: "Your week from up to four calendar links (Google, iCloud, Outlook)". Default size 8×4.

The links are stored in `layout.json` like any setting. They are bearer secrets; the editor is already behind the
pairing token. (There is no layout export today, so nothing else carries them.)

## Data: `calendar.events` (shell)

Bridge method, background thread pool of its own (like `web.*`: a slow feed must not hold up Spotify or markets).

- Params: `{feeds: string[] (at most 4), from: epoch ms, to: epoch ms}`; `to - from` at most 31 days.
- **Never waits on the network** (the bridge gives up after 5 s, `web/shared/bridge.js`): the call answers at once
  from the cache and starts a background fetch for any feed that is missing or older than 15 minutes, like
  `pc.state`. A feed with nothing cached yet answers `{loading: true}`; the widget asks again after 3 s while any
  feed is loading.
- Result: one row per feed, in order: `{events: [{start, end, allDay, title, location?}], fetchedAt, skipped}`,
  `{loading: true}`, or `{error, fetchedAt?, events?, skipped?}` (last good events kept with the error when there
  are some). `skipped`: how many events of that feed could not be read right (unsupported rule, unknown zone).
  `start`/`end`: epoch ms; all-day events: local midnight to local midnight, `end` exclusive. Sorted by start.
- Fetch: GET, 15 s timeout, up to 3 redirects, body capped at 8 MB; cached per URL for 15 minutes; a failed fetch
  retried at most every 2 minutes. The parsed feed (not the raw text) is cached, so expanding another window costs
  no fetch. Not through `Http.kt` as it is: its debug log prints the URL path, which holds the link's secret.
- The builder measures the owner's Outlook feed size once the link exists; if it is near the cap, the parse streams
  line by line instead of holding the text.
- Errors, short and human: `Link not found (404)`, `Not a calendar`, `Offline`, `Too large`. The URL is never put in
  an error or a log line; logs name the feed by host.

### Parsing (RFC 5545 subset)

- Line unfolding, `\n \, \; \\` escapes, parameters (`TZID=`, `VALUE=DATE`), UTF-8.
- `VEVENT`: `UID`, `SUMMARY`, `LOCATION`, `DTSTART`, `DTEND` or `DURATION`, `STATUS:CANCELLED` (skipped),
  `RRULE`, `EXDATE` (several lines, comma lists), `RECURRENCE-ID` (an override replaces that occurrence).
- Times: UTC (`Z`), floating (device zone), `TZID` resolved by `TimeZone.getTimeZone`; a Windows name goes through
  a mapping table (CLDR `windowsZones`, at least the European and North American zones); unknown → the `VTIMEZONE`'s
  `X-LIC-LOCATION` if present, then iCloud's `GMT+0100` / `UTC-04:00` as a fixed offset, else the device zone, logged
  once per feed.
- `RRULE`: `FREQ` DAILY/WEEKLY/MONTHLY/YEARLY, `INTERVAL`, `COUNT`, `UNTIL`, `BYDAY` (with ordinals for monthly and
  yearly: `2MO`, `-1FR`), `BYMONTHDAY` (negatives too), `BYMONTH`, `WKST`. Expansion in the event's own zone so
  "every Tuesday 09:30 Paris" stays 09:30 across DST. Anything else (`BYSETPOS`, `BYWEEKNO`, `BYYEARDAY`, hourly…):
  first occurrence only, counted in `skipped` and logged once per feed. An unknown zone also counts.
- Events wholly outside `[from, to)` are dropped before the reply; an expansion stops at `to`.

## Widget

`web/widgets/calendar/` with `manifest.json`, `widget.js`, `styles.js`, `model.js` (pure: windows, day buckets,
overlap columns), `sample.js` (editor preview, `ctx.mini`, no fetch), like weather.

- Asks `calendar.events` when shown and every 5 minutes while active (the shell's cache absorbs it), and on
  `onWarm`. Nothing while another page shows, at night or with the screen off.
- Window: Monday of the current week to 14 days ahead covers every style.
- Colour per calendar; the legend lists names only where a style has room.
- Today's finished events dim; an event in progress is marked.
- States: no link set → "Add a calendar link in the editor"; a feed failing → a small note `<name>: <error>` and the
  others still show; all failing with nothing cached → the error in the middle; first load → "Loading calendars…".
  Data older than 1 hour shows its age. A feed with `skipped > 0` adds a small note `<name>: 2 events may be
  missing`, so a missing event is never silent (logcat is not seen on a wall tablet).

### The four styles (mockup)

- **today** (default): left, today: the next or current event large ("10:00 Client Durand", "in 47 min"), then
  today's other events; right, the next 6 days in a 3×2 grid, each with its events. Rolls: it starts today.
- **columns**: Monday to Sunday of the current week, 7 columns, events stacked with their time, today's column
  highlighted.
- **agenda**: the next 7 days as a list in two columns, empty days skipped, multi-day events once with "2 days".
- **grid**: current week, Monday to Sunday, a time grid with all-day events in a row on top, the hours fitted to the
  week's events (at least 08–20), a red line for now, overlapping events side by side.

Each style degrades with size like the others (fewer days or fewer events, then "+3 more"); readable from two
metres at the default 8×4.

## Testing

- JVM (`:app:testDebugUnitTest`): unfolding and escapes; `VALUE=DATE` and multi-day; UTC/floating/TZID/Windows
  zone; weekly `BYDAY` across the DST change in Paris (time stays 09:30); monthly `-1FR` and `2MO`; `COUNT` and
  `UNTIL`; `EXDATE`; `RECURRENCE-ID` override moved to another day; cancelled event skipped; unsupported rule → one
  occurrence; window clipping; an 8 MB cap; cache hit within 15 min, retry spacing after a failure; URL absent from
  errors. Fixtures: small hand-written samples shaped like each provider's feed (no real data in git).
- Node (`tests/web`): model buckets and overlap columns; each style × sizes 4×2 … 12×8 × {empty, one feed error,
  busy week} renders without overflow.
- On the K1: the owner's three real links, compared with each provider's own week view for one week.

## Calls made after the builder check (owner may override)

- The bridge call answers from the cache at once and fetches in the background (bridge 5 s limit), with a
  `loading` state.
- Events the parser cannot read right show as a note in the widget, not only in logcat.
- No layout export is added (none exists); the links stay behind the editor's pairing token.

## Left to the builder

- Exact table of Windows zone names, as long as the owner's (`Romance Standard Time`) and the common ones are in.
- Visual details of each style within the mockup's look and the panel's glass theme.
- Thread pool size for `calendar.*`; size thresholds for each style's fallbacks.

## Risks

- **iCloud "Public Calendar" on a shared calendar** may only be possible for its owner (the partner). If neither can
  turn it on, that calendar stays out until a CalDAV path is designed.
- **Work policy**: the owner's tenant allows publishing today; an admin could turn it off, and the link then 404s.
- **Feed lag**: Google's secret address is cached by Google for up to several hours; Outlook's published feed also
  lags. A just-added event may show late. The widget cannot fix this; the docs say so.
