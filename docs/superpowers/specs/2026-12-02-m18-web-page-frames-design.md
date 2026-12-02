# M18 — Web page frames and display options

Status: draft for the owner, 2026-12-02.

**Prototype:** `protos/liquid-glass/web-page.html` with its sample page `protos/liquid-glass/wp-sample.html` (not in
git). The owner kept all 4 frames (Bare, Card, Browser, Caption) and all 3 options (zoom, dark, locked), and the
message for a site that refuses to be framed. Each is shown at 4×4, 8×4, 3×4, 6×2, 3×2, 6×1, 3×1 and 9×1.

## Intent

Web page is the last widget to get styles. It shows a page from another site in an iframe, so its content cannot be
restyled: the "styles" are frames around the page, plus three ways to show the page itself. Today a site that refuses
to be framed leaves an empty frame with no word why; the widget should say so.

**Goals**
- A `style` setting with 4 frames (default `bare`, today's look) and 3 display options (zoom, dark, locked).
- "Can't show <host>" instead of an empty frame when the site refuses to be framed.
- A visible last-load time and a reload button in the Browser frame.

**Non-goals**
- Reading or changing the page's content; logging in to sites; scrolling the page to a position.

**Anti-goals**
- The native bridge reachable from the framed page (today's rule: it is injected only into the panel's own origin).
- A frame that stays blank with no explanation when the site refuses framing.
- Live editor thumbnails that load the site once per thumbnail.

## Settings

| Key | Type | Default | Meaning |
|---|---|---|---|
| `url` | string | `""` | Unchanged |
| `reloadMinutes` | number | `0` | Unchanged |
| `style` | choice, `preview: false` | `bare` | `bare` Bare, `card` Card, `browser` Browser, `caption` Caption |
| `zoom` | number, unit `%` | `100` | Clamped to 50–150; the page is laid out at `100/zoom` times the cell's size, then scaled down (or up) to fit |
| `dark` | boolean | `false` | Inverts the page's colours with the hues kept (`invert(1) hue-rotate(180deg)`); photos also invert |
| `locked` | boolean | `false` | The page takes no touch (`pointer-events: none`): no scrolling, no links, and swipes go to the panel |
| `title` | string | `""` | Caption's title; empty → the site's host |

Description: "A web page in a frame, with zoom, dark and locked options".

## The 4 frames

| Frame | Layout |
|---|---|
| **Bare** (default) | The page edge to edge, no glass (today). |
| **Card** | Glass, the page in a card with rounded corners inside it (the glass shows as a margin). |
| **Browser** | Glass; a thin bar on top: a globe, the host, a lock when `locked`, "Loaded 14:32" when wide, a round reload button when there is an https page (not in thumbnails); the page under it. Below 2 cells high: Card. |
| **Caption** | Glass; the page in a card, a caption under it: the title (600) and the host (muted), a lock when `locked`. Below 2 cells high: Card. |

**Refused:** when the app says the site refuses framing, the frame shows, in place of the page, a blocked-circle icon
and "Can't show <host>", with "The site doesn't allow being framed" under it when there is room; one line (icon and
words side by side) when the space is under about 9vmin high. The Browser bar and Caption stay.

**Owner's answer, https only:** the app keeps refusing cleartext traffic, so an `http://` address shows "Only https pages can be shown" (centred, like the refused message) instead of an empty frame, with no framing call; any other non-https value keeps "Set an https address in the editor" (the word "http or" goes).

**Unchanged:** `reloadMinutes`; the reload
5 s after the network comes back; the sandbox (`allow-scripts allow-same-origin allow-forms`) and
`referrerpolicy="no-referrer"`.

## Data: the framing check (app)

New bridge call `web.framing {url}` → `{framing: "allowed" | "refused" | "unknown"}`:
- Only `https` URLs; anything else → an error reply.
- The app sends one `GET` with no cookies and reads the reply's headers only (the body is not read past the
  headers), following up to 3 redirects as the frame would.
- `refused` when `X-Frame-Options` holds `DENY` or `SAMEORIGIN` (any case, one of its comma-separated values;
  Chromium ignores the values it does not know, such as `ALLOWALL`, `ALLOW-FROM …` or an empty one), or when a
  `Content-Security-Policy` has a `frame-ancestors` directive that lists none of `*`, `http:`, `http://*`,
  `http://127.0.0.1:*` and the panel's origin `http://127.0.0.1:8770` (any case); otherwise `allowed`. A network error, timeout or a status ≥ 400 → `unknown`.
- Answers are cached per URL for 10 minutes in the app process.

The widget asks once per mount (not in `ctx.mini`) and on each reload; `refused` shows the message, `allowed` and
`unknown` show the frame (an `unknown` must not hide a page that would work).

## Code shape

- App: a pure `framingOf(headers: Map<String, List<String>>): String` (unit-tested: no headers → allowed; XFO DENY /
  SAMEORIGIN / lowercase → refused; CSP `frame-ancestors 'none'` / `'self'` / `https://x.com` → refused; `*` or
  `http://127.0.0.1:8770` → allowed; several CSP headers; a CSP without `frame-ancestors` → allowed); a small
  `WebFraming` class doing the request, redirects and cache with `Http` faked in tests. `HttpResult` gains the
  reply's headers if it does not have them. `docs/bridge.md` row.
- Web: `web/widgets/web-page/frames.js` (pure: `FRAMES[name](opts, box, view) → {html}` and `refusedHtml(host, box)`,
  `zoomOf(n)`), `widget.js` mounting the iframe once per mount into the frame's slot so that a resize never reloads
  the page. Glass: the manifest drops `"glass": false`; the widget sets `cell.dataset.glass = 'off'` for Bare (and
  removes it otherwise) and dispatches `glasschange`, the event `web/shared/render.js` already uses.
- `ctx.mini` (editor thumbnails, and the M8 picker if it ever previews): the frame's chrome with a plain fill where
  the page would be; no iframe, no framing call.
- Node tests: each frame × sizes 2×1 … 12×8 × {plain, zoom 50, dark, locked, refused} clean; zoom clamping;
  `refusedHtml` short and long forms; the host and title escaped.
- Docs: `docs/device-checks.md` M18 (each frame; zoom 50 on a desktop page; dark; locked lets the panel swipe; a site
  that refuses framing — e.g. a big search engine's home page — says "Can't show …"; the reload button reloads).

## Calls made after the builder check (owner may override)

- **CSP before XFO:** when a `Content-Security-Policy` has `frame-ancestors`, it decides alone (as Chromium does);
  `X-Frame-Options` decides only when no `frame-ancestors` is present. Several CSP headers: refused if any one's
  `frame-ancestors` excludes the panel.
- **Time budget:** the check reads headers only (it closes the connection after the status line and headers; `Http`
  gains a headers-only request or `WebFraming` uses its own connection with the same timeouts), and the whole check,
  redirects included, ends within 4 s (under the bridge's 5 s); past that → `unknown`. A bridge error or timeout in the
  widget → `unknown` (the frame shows). Only `allowed` and `refused` are cached (10 min); `unknown` is never cached.
- **Reloads:** the reload button, the `reloadMinutes` timer and the online retry each ask `web.framing` again; the
  reload button bypasses the cache. While refused the iframe stays mounted but hidden, so a later `allowed` does not
  reload it twice.
- **"Loaded HH:MM":** the time of the iframe's last `load` event while not refused; nothing before the first load.
- **Locked:** only the page takes no touch; the Browser bar's reload button stays tappable.
- **Zoom:** clamped to 50–150 in the widget (`zoomOf`), not in the editor's number field; a missing or invalid value
  → 100.
- **Editor:** the sample bridge answers `web.framing` with `{framing: "allowed"}`; the editor's stage keeps a real
  iframe as today; mini thumbnails draw the chrome with a plain fill.
- **Glass:** the widget sets or removes `cell.dataset.glass = 'off'` synchronously at the start of `mount`, before
  the first glass draw it can affect, and dispatches `glasschange`; the off → on direction (Bare changed to Card)
  is checked in the panel and the editor, and `render.js` / the redraw paths are fixed if they only handle "off".

## Left to the builder

- Exact vmin sizes as long as the prototype's look holds.

## Risks

- **Header check vs the frame:** a site may decide per request (cookies, user agent); the check can say `allowed`
  for a page that still refuses in the frame. The frame then shows the WebView's own error, as today.
- **Dark inverts images** (photos, logos); it is meant for text-heavy light pages.
