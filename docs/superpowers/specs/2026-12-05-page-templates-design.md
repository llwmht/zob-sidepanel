# Page templates

Status: draft for the owner, 2026-12-05.

**Mockups:** the seven new pages were rendered in the editor's frame with the sample bridge and shown to the owner
(not in git).

## Intent

Someone who installs the app should **start from ready pages** instead of empty ones. In the editor, **Add Page** offers
a choice: an empty page, or a template. The templates are the owner's own pages, cleaned of anything private, plus seven
new ones. The owner chose all of them.

**Goals**
- Add Page opens a sheet: **Blank page** first, then one card per template with a live miniature of the whole page,
  its name and a one-line description. A click adds that page at the end and selects it; it is then edited like any
  page. One undo step.
- Thirteen templates (list below), shipped with the editor, the same for everyone.

**Non-goals**
- Saving your own pages as templates; templates stored on the tablet; sharing templates.
- New widgets or widget styles: templates only use what exists.
- Page wallpapers in templates (pages keep "Same as the tablet").

**Anti-goals**
- Anything private in a template: the repository is **public**. No calendar links or calendar names, no web-page
  URLs, no coordinates or city of the owner, no personal symbols that reveal holdings.
- A template that the panel refuses (`parseLayout`) or that overlaps or leaves the 12 × 8 grid.
- Losing the empty page: Blank page stays, first.

## Constraints

- Editor code: plain ES2019 modules, no build step, no new dependency. UI text in English.
- Grid 12 × 8 (`web/panel/layout.js` `GRID`); a page needs at least one widget, widget ids unique within the page.
- The editor runs in the PC's browser; the miniatures use `frame.html?mini` and the sample bridge, as the Add Widget
  gallery does (`web/editor/gallery.js`, `miniature`).

## Approaches

1. **Templates shipped with the editor, live miniatures — chosen by the owner.** A module of templates next to the
   editor; the sheet draws each page with the sample data. No shell change, reuses the gallery, previews stay right
   when widgets change. Cost: opening the sheet draws 14 small pages.
2. Same, with fixed screenshots. Opens instantly, but the images go stale whenever a widget changes and add weight.
   Not chosen.
3. Templates stored and served by the tablet, which would allow "Save as template" later. Android work for a need not
   asked for; approach 1 does not prevent it later. Not chosen.

## The templates

Location-based widgets use **Paris** (`latitude: 48.8566, longitude: 2.3522`, plus `label: 'Paris'` on weather, whose
manifest has a label; the clock has none), changeable in the editor.
Positions are `x, y, w, h`. Durations: 30 s unless stated.

**From the owner's pages, cleaned**

| Template | Widgets | Cleaned |
|---|---|---|
| **Home** | clock `dayRing` 0,0,5,5 (seconds, date) · clock `moon` 5,0,5,2 (Paris) · battery `gauge` 10,0,2,2 · clock `year` 0,5,5,3 · calendar `today` 5,2,7,6 | No calendar links or names: the calendar shows "Add a calendar link in the editor" |
| **Weather** | weather `band` 0,0,12,4 · `heatmap` 0,4,8,4 · `clock` 8,4,4,4 | Paris instead of the owner's city |
| **Markets** (60 s) | markets `ticker` 0,0,12,1 · `spotlight` 0,1,12,3 · `compare` 0,4,8,4 (1mo) · `range` 8,4,4,4 | One page instead of three, classic symbols (below) |
| **News** (60 s) | news `ticker` "Markets" 0,0,12,1 · `hero` "Tech & AI" 0,1,8,4 · `list` "Motorcycles" 8,1,4,7 · `headlines` "Watches" 0,5,4,3 · `cards` "Cars" 4,5,4,3 | Feeds: the owner's working feeds plus the suggested AI feeds (appendix) |
| **PC** (45 s) | claude-code `ringsOnly` 0,0,4,4 · claude-code `sessions` 4,0,4,4 · pc-media `ring` 8,0,4,4 · pc-stats `ringsOnly` 0,4,4,4 · macros `grid` 4,4,8,4 | Nothing private (macros live on the PC). Needs the PC agent |
| **Spotify** (45 s) | spotify `queue` 0,0,4,8 · `bars` 4,0,8,4 · `ring` 4,4,4,4 · `recent` 8,4,4,4 | Nothing private. Needs a Spotify sign-in |

Markets symbols (Yahoo):
- ticker: `^GSPC, ^NDX, ^DJI, ^FCHI, ^STOXX50E, ^GDAXI, ^N225, BTC-USD, ETH-USD, GC=F, EURUSD=X, AAPL, MSFT, NVDA, AMZN, GOOGL, META, TSLA`
- spotlight: `^GSPC, ^NDX, ^FCHI, BTC-USD, AAPL, MSFT, NVDA, AMZN, GOOGL, TSLA`
- compare: `^GSPC, ^NDX, ^FCHI, BTC-USD`
- range: `AAPL, MSFT, NVDA, AMZN, GOOGL, META, TSLA`

The owner's second web page and bot dashboard are **not** templates (owner's call).

**New**

| Template | Widgets | For |
|---|---|---|
| **My day** | clock `digital` 0,0,5,3 (date) · weather `hourly` 5,0,7,3 · calendar `agenda` 0,3,5,5 · news `headlines` "Headlines" 5,3,7,5 | Everything for the morning on one page |
| **Bedside** | clock `flip` 0,0,8,5 (date) · clock `moon` 8,0,4,5 · weather `week` 0,5,8,3 · battery `ring` 8,5,4,3 | A tablet in the bedroom, readable from afar |
| **Kitchen** | clock `timer` 0,0,4,4 · clock `countdown` 4,0,4,4 (manifest default: "Weekend", `Fri 18:00`) · weather `now` 8,0,4,4 · calendar `today` 0,4,5,4 · news `photo` 5,4,7,4 (My day's feeds) | On the wall or the worktop |
| **World** | clock `world` 0,0,12,3 (`New York, London, Paris, Tokyo, Sydney`) · clock `timeline` 0,3,12,2 · markets `ticker` 0,5,12,1 · markets `tiles` 0,6,12,2 | Remote teams, travel, market opens |
| **Crypto** (60 s) | markets `ticker` 0,0,12,1 (`BTC-USD, ETH-USD, SOL-USD, XRP-USD, BNB-USD, DOGE-USD, ADA-USD`) · markets `tiles` 0,1,8,4 (first six) · markets `focus` 8,1,4,4 (`BTC-USD`, 1mo) · news `list` "Crypto news" 0,5,12,3 (suggested Crypto feeds) | Crypto only |
| **Gaming setup** (45 s) | pc-stats `gauges` 0,0,6,4 · pc-media `cover` 6,0,6,4 · macros `keycaps` 0,4,8,4 · computers `switcher` 8,4,4,4 | A screen next to the PC. Needs the PC agent |
| **Photo frame** (60 s) | news `photo` 0,0,9,8 (suggested AI feeds) · clock `analog` 9,0,3,4 · weather `now` 9,4,3,4 | An ambient page |

World markets symbols: ticker `^GSPC, ^NDX, ^DJI, ^FTSE, ^FCHI, ^GDAXI, ^N225, ^HSI`; tiles
`^GSPC, ^FCHI, ^GDAXI, ^N225, ^HSI, EURUSD=X`. My day's headlines use the suggested Markets US and AI feeds.

Order in the sheet: Blank page, then Home, My day, Weather, News, Markets, Crypto, World, Bedside, Kitchen, Photo
frame, PC, Gaming setup, Spotify (everyday pages first, then the ones that need the PC or an account).

## How it works

- `web/editor/templates.js` exports the list: `{key, name, description, duration, widgets}`; widgets as in a layout,
  settings complete enough to show something (no reliance on manifest defaults where a template differs from them).
- `model.js` gains `addPageFrom(layout, template)`: a deep copy of the widgets, `duration`, `wallpaper: null`, and an
  id from the template's name, made unique against the layout's page ids (`Weather`, `Weather 2`…). `addPage` keeps
  making the blank page.
- Add Page (sidebar) opens the sheet instead of adding at once. The sheet reuses the gallery's sheet: title "Add Page",
  Cancel, Escape, Tab kept inside, focus back to the opener. Blank page is a card without a miniature; template cards
  show the whole page in a 16:10 miniature (the frame rendering the page's widgets, scaled to the card).
- After a click: one `ed.change` (one undo step), the new page selected, the page panel shown.

## Testing

- Node (`tests/web/`): every template passes `parseLayout` as a one-page layout; inside the grid; no overlaps; widget
  ids unique; every style is one of its manifest's options and every setting key exists in its manifest; no setting
  holds a calendar link, a web-page widget, or coordinates other than Paris; `addPageFrom` copies (editing the new page
  leaves the template intact), names `Weather 2` on a clash, keeps blank `addPage` working.
- Editor, by hand with a stubbed tablet API: the sheet opens, 14 cards, a template adds its page, undo removes it.
- K1: add two templates from the real editor and look with **Preview on Tablet**, not Save (the tablet holds the owner's
  layout); if anything is saved, push the owner's latest layout back afterwards.

## Calls made after the builder check (owner may override)

- **Kitchen's photo news** uses My day's feeds (suggested Markets US and AI): every template's news widget must show
  articles once added, not only in its miniature (`ctx.mini` swaps in sample feeds).
- **Fresh install:** unchanged (owner's call): a new install keeps today's one-page default layout; templates are
  reached only through Add Page.

## Left to the builder

- Card size and the miniatures' loading (all at once, one after another, or when visible), as long as the sheet opens
  without waiting for them.
- Small layout fixes inside a template when a widget reads badly at its size in the miniature (for example World's
  clock showing three cities), keeping each template's content.
- Template descriptions' wording.

## Appendix: feeds

Owner's working feeds (checked 2026-12-05), by News widget:

**Markets** (9)
- https://www.cnbc.com/id/100003114/device/rss/rss.html
- https://www.cnbc.com/id/20910258/device/rss/rss.html
- https://feeds.content.dowjones.io/public/rss/mw_topstories
- https://seekingalpha.com/market_currents.xml
- https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EGSPC&region=US&lang=en-US
- https://www.ft.com/rss/home
- https://www.tradingsat.com/rssbourse.xml
- https://fr.investing.com/rss/news.rss
- https://www.abcbourse.com/rss/displaynewsrss

**Motorcycles** (14)
- https://www.asphaltandrubber.com/feed/
- https://www.lerepairedesmotards.com/rss/actu.xml
- https://www.highside-moto.com/feed/
- https://www.bikeexif.com/feed
- https://feeds.feedburner.com/motorlivetv
- https://www.moto-net.com/rss_actu.xml
- https://www.motoservices.com/lastnews.rss
- https://www.ebike-generation.com/rss/ebike_pushcrew.php
- https://www.motomag.com/feed/
- https://www.ridermagazine.com/feed/
- https://silodrome.com/feed/
- https://www.caradisiac.com/rss.xml?section=moto
- https://www.returnofthecaferacers.com/feed/
- https://www.emoto.com/actualites.rss

**Watches** (16)
- https://www.acollectedman.com/blogs/journal.atom
- https://www.montres-de-luxe.com/xml/syndication.rss
- https://www.hodinkee.com/blog/atom.xml
- https://feeds.feedburner.com/wornandwound
- https://lepetitpoussoir.fr/feed
- https://www.monochrome.nl/feed/
- https://escapementmagazine.com/feed/
- https://watchesbysjx.com/feed
- https://twobrokewatchsnobs.com/feed/
- https://www.fratellowatches.com/feed/
- https://www.my-watchsite.fr/blog/feed/
- https://timeandtidewatches.com/feed/
- https://www.deployant.com/feed/
- https://www.lesrhabilleurs.com/feed/
- https://feeds.feedburner.com/watchreportblog
- https://www.lecalibre.com/feed/

**Cars** (6)
- https://www.caradisiac.com/rss.xml
- https://www.carscoops.com/feed/
- https://feeds.feedburner.com/AutomobilePropre
- https://www.just-auto.com/feed/
- https://feeds.feedburner.com/AutoRentalNews
- https://www.turbo.fr/rss/news.xml

Suggested feeds used by templates come from `docs/feeds/suggested.opml` (folders Markets US, Markets Europe, Crypto, AI).
