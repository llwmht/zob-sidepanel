# Writing a widget

A widget is a folder in `web/widgets/`. The app lists every folder there as a widget: no registration, no build. The
folder's name is the widget's **type** (lowercase letters, digits and dashes), the one layouts store.

```
web/widgets/<type>/
  manifest.json   what the editor shows and lets people change
  widget.js       mount(cell, ctx): draws the widget, returns what stops it
  (more .js files if you like, imported with relative paths)
```

Its CSS goes in `web/widgets/widgets.css`, every rule under a short prefix of your own (`.qt-…` for a widget `quote`).

Start from [docs/widget-template/](widget-template/) and preview your widget without a tablet:

```powershell
python -m http.server --directory web
```

then open `http://localhost:8000/dev/preview.html?type=<type>` (add `&w=6&h=4` for another size). The preview draws the
widget with the tablet's renderer, the default glass and the editor's sample data.

## The manifest

```json
{
  "name": "Quote",
  "description": "A short quote that changes every minute",
  "author": { "name": "Your Name", "url": "https://github.com/your-name" },
  "defaultSize": { "w": 6, "h": 2 },
  "settings": { "style": { "type": "choice", "label": "Style", "default": "card", "preview": true, "options": [["card", "Card"], ["big", "Big"]] } }
}
```

| Field | Meaning |
|---|---|
| `name`, `description` | Shown in the Add Widget sheet. English, short. |
| `author` | Optional: `"Name"` or `{"name", "url"}`. The sheet shows "by Name". |
| `defaultSize` | Cells on the 12 × 8 grid when added. |
| `settings` | What the editor lets people change (below). The widget reads them in `ctx.settings`. |
| `glass` | `false` for a widget that draws its own full-bleed background (no glass pane behind it). |

Each setting has a `type`, a `label`, a `default` (left out of new widgets when empty), and for some types more fields:

| Type | Editor | Extra fields |
|---|---|---|
| `string` | text field | `placeholder` |
| `number` | number field | `unit` |
| `boolean` | switch | |
| `choice` | menu, or with `"preview": true` a row of live miniatures (use it for `style`) | `options`: `[[value, label], …]` |
| `place` | city search | `fields`: where to store `latitude`, `longitude` (and `label`) |
| `cities` | list of cities | |
| `symbols` | market symbol search | |
| `feeds` | feed list with OPML import | |
| `when` | weekly or one-off date and time | |

## `mount(cell, ctx)`

`widget.js` exports `mount(cell, ctx)`. It draws into `cell` (a box already sized and placed on the grid) and returns a
function that stops everything it started (timers, observers, listeners). It may be `async`.

| `ctx` | |
|---|---|
| `settings` | The widget's settings from the layout. Never trust them as HTML: set `textContent`, or escape with `esc` from `web/widgets/draw.js`. |
| `active()` | True while the widget's page is on screen and the screen is on. Refresh and animate only then. |
| `onWarm(fn)` | `fn` runs when the page is about to come on screen; returns a function that removes it. Absent in the editor and the preview: call `ctx.onWarm?.(fn)`. |
| `onShow(fn)` | `fn` runs when the page has landed on screen; returns a function that removes it. Absent in the editor and the preview: call `ctx.onShow?.(fn)`. |
| `fetch(url, opts)` | The browser's `fetch`, for sites that allow browsers (CORS). |
| `bridge.call(method, params)` | Asks the app (a promise). The methods are in [docs/bridge.md](bridge.md). |
| `overlay(el)` | Shows `el` over the whole panel (like the news reader); returns `close()`. Absent in the editor and the preview: check `if (ctx.overlay)`. |
| `mini` | True in the editor's small miniatures (Add Widget, style picker): show something even without data. False on the tablet, on the editor's stage and in the preview page. |

Helpers you can import: `web/widgets/draw.js` (`esc`, `linePath`, `fitGrid`…), `web/widgets/fit.js` (`fitText`), and
`pollWhileActive(ctx, ms, fn)` from `web/widgets/pc-shared.js` (runs `fn` now and every `ms` while active). Base classes
from `widgets.css`: `.w` (the widget's root), `.w-title` (a title line), `.w-muted` (a message such as "Loading…").

## Getting data

- A site that allows browsers: `ctx.fetch(url)`.
- Any other public https site: `ctx.bridge.call('net.fetch', { url })` answers `{status, contentType, text}`. The app
  fetches it for you (GET, https only, public addresses only, at most 2 MiB, within 4.5 s, hosts in ASCII). In the
  preview it falls back to the browser's `fetch`.
- The app's own data (weather, markets, news, calendars, Spotify, the PC): the methods in [docs/bridge.md](bridge.md).

Be gentle with sites: ask only while `ctx.active()`, not more than every few minutes, and show the last answer in between.

## Sizes and styles

Widgets live at many sizes, from 2 × 1 to 12 × 8. Size text with `vmin` units and test the sizes your widget allows in
the preview (`&w=…&h=…`). A `style` setting with `"preview": true` lets people pick a look from live miniatures.

## Tests

Put the logic you can test without a screen (parsing, formatting, choosing what to show) in its own module and test it
in `tests/web/<type>.test.js` with Node's test runner:

```powershell
node --test tests/web/
```

If your widget calls a bridge method, give it an answer in `web/editor/sample-bridge.js` so miniatures show something.
