# M20 — News widget (RSS)

Status: draft for the owner, 2026-12-04.

**Mockups:** `.superpowers/brainstorm/838-1796338993/content/news-styles.html` and `news-styles-3.html` (not in git):
styles A–D and the reader, then E–H.

## Intent

The owner wants **news in continuous flow** on the tablet, and to **read an article** by touching it. Their sources
today live in Feedly: about 45 feeds in three themes (cars, motorcycles, watches). They also want new themes:
US and European markets, investing, crypto and AI (25 verified feeds, listed below).

**Goals**
- A `news` widget: one widget per theme, each listing the latest articles of its feeds.
- Eight styles, in the owner's order: `list` (default), `cards`, `hero`, `ticker`, `mosaic`, `headlines`, `photo`,
  `bysource`.
- Touching an article opens a **reader** over the panel with the article as the feed gives it; when the feed has only a
  summary, the reader shows it with **Read on the site**, which opens the tablet's browser.
- Feeds are added by **importing an OPML file** (Feedly exports one at feedly.com/i/opml) or by pasting feed URLs.
- Works standalone: no PC, no account.

**Non-goals**
- Fetching and extracting an article from its web page (reader mode); signing in to paywalled sites.
- Marking articles read across devices, starring, sharing. Notifications.
- Discovering a feed from a site's home page.

**Anti-goals**
- Feed content (untrusted HTML) reaching the native bridge or running script in the panel.
- The tablet re-downloading 45 feeds every few minutes.
- A feed that fails silently: a failing feed is named in the widget.

## Constraints

- Shield K1, Android 7.0, 2 GB RAM, Chrome 101 WebView; widget code ES2019, no build step, no new dependency.
- Most news sites do not send CORS headers: feeds are fetched by the shell, as the calendar's links are.
- The panel's bridge listens only to the panel's own origin (`addWebMessageListener` with `server.baseUrl`).
- UI text in English.

## Approaches

1. Open every article in the tablet's browser. Simplest, but always leaves the panel. Not chosen.
2. **A reader in the panel from the feed's own content — chosen by the owner.** Full article when the feed carries it
   (`content:encoded`, Atom `content`), else its summary and **Read on the site**.
3. A reader that fetches the article page and extracts the text. Works with summary-only feeds, but guesses at every
   site's layout, breaks often, and cannot pass paywalls. Not chosen.

## Settings (per widget)

| Key | Type | Default | Meaning |
|---|---|---|---|
| `style` | choice, `preview: true` | `list` | `list` List, `cards` Cards, `hero` Hero, `ticker` Ticker, `mosaic` Mosaic, `headlines` Headlines, `photo` Photo, `bysource` By source |
| `title` | string | `""` | Shown on the widget (e.g. "Motorcycles"); empty → no title |
| `feeds` | feed list | `[]` | Feed URLs, at most 40. Editor: add by URL, remove, and **Import OPML**: pick a file, then one of its folders (or all) |
| `maxAgeDays` | number | `7` | Older articles are not shown |

Description: "Latest articles from your RSS feeds, readable on the tablet". Default size 8×4.

The repository ships `docs/feeds/suggested.opml`: the 25 verified feeds below in five folders, importable the same way.

## Data: `news.items` (shell)

Bridge method on its own pool, shaped like `calendar.events`:

- Params `{feeds: string[]}` (≤ 40). Answers at once from the cache; a feed missing or older than **15 minutes** is
  fetched in the background (one at a time per URL, a failure retried after 5 minutes); a feed not yet fetched is
  `{loading: true}`.
- Result: one row per feed, in order: `{title, items: [...], fetchedAt}`, `{loading: true}` or
  `{error, items?, fetchedAt?}`. Item: `{id, title, link, published (epoch ms), summary, image?, hasContent}`; at most
  30 items per feed, newest first.
- `news.article {feed, id, link}` → `{title, link, published, source, html, image?}`: the item (matched by id, else by
  link: some feeds change their ids on every refresh), its content (or summary) **sanitized by the shell** (see
  Security). Kept apart so the list stays small.
- `openUrl {url}` (https only) → opens the tablet's browser (`ACTION_VIEW`). The panel stays the launcher; Home brings
  it back.
- Parsing: RSS 2.0, Atom, RSS 1.0/RDF; dates RFC 822 and ISO 8601; image from `media:content`/`media:thumbnail`,
  `enclosure` (image types), else the first `<img>` of the content. Body capped at 4 MB.
- The fetch sends an honest user agent (`zob-sidepanel`), follows up to 3 https redirects. A site that refuses
  automated readers (403) is reported as such.

## Security

Feed HTML is untrusted. Two layers:

1. **Sanitize in the shell**: keep only `p, br, h2–h4, ul, ol, li, blockquote, em, strong, b, i, figure, figcaption,
   img (https src, alt), a (https href)`; drop every attribute but those; drop `script, style, iframe, object, embed,
   form, svg` with their content.
2. **Render in a sandboxed iframe** (`srcdoc`, `sandbox=""`): no script, an opaque origin the bridge does not listen
   to, no top navigation. Links in the article do nothing; **Read on the site** is the way out.

## Widget

`web/widgets/news/` (manifest, model, styles, widget), like the calendar.

- Asks `news.items` when shown and every 5 minutes while active; nothing while another page shows, at night or with
  the screen off. Merges all feeds, newest first, drops items older than `maxAgeDays`, de-duplicates by link.
- **New dot**: an article is new until the widget has been on screen with it once; kept per widget in `localStorage`
  (last-seen time).
- Images load from the article's own image URL; none → a gradient in the source's colour.
- States: no feeds → "Add feeds in the editor"; loading; a failing feed → a note `<feed>: <error>`; all failing →
  the error in the middle.
- **Styles** (mockups): `list` thumbnail + title + source · age; `cards` photo grid; `hero` the newest large with its
  photo, turning every 10 s, the next ones listed beside; `ticker` one scrolling line (runs only while shown, like the
  markets Ticker); `mosaic` one large + four small photos, titles on the images; `headlines` 4–5 large titles, no
  image; `photo` one full-bleed photo with its title, turning every 10 s, swipe for the next; `bysource` one column per
  feed with its 2–3 latest titles. Each degrades with size like the other widgets.
- **Reader**: an overlay over the panel (rotation paused while it is open): source and time, title, image, the article
  in large type, scrolling with the finger; **Close**, **Previous**, **Next** (within the widget's list) and **Read on
  the site**. Summary-only articles show the summary and make **Read on the site** the main button.

## Suggested feeds (verified 2026-12-04)

| Folder | Feeds |
|---|---|
| Markets US | CNBC Top News, CNBC Markets, MarketWatch Top Stories, Seeking Alpha Market Currents, Yahoo Finance (S&P 500 headlines) |
| Markets Europe | Financial Times (paywalled), BFM Bourse, Investing.com France, ABC Bourse |
| Investing | Kiplinger, Café de la Bourse |
| Crypto | CoinDesk, Cointelegraph, Decrypt, The Block, Cryptoast, Journal du Coin |
| AI | TechCrunch AI, The Verge AI, MIT Technology Review AI, Hacker News, Simon Willison, Numerama, Frandroid, Journal du Geek |

Refused to automated readers (403) or without a feed: Les Échos, Investir, Zonebourse, Boursier.com, Boursorama,
Morningstar, Moneyvox, Yahoo Finance's general feed.

## Testing

- JVM: RSS/Atom/RDF parsing on hand-written fixtures; dates; image picking; sanitizer (script, `onerror`, `javascript:`
  links, `style`, nested `svg` all removed; allowed tags kept); cache and retry timing; 403 → error text; OPML parsing
  (folders, nested outlines, `xmlUrl`).
- Node: merge, de-dup, age filter, new-dot logic; each style × sizes × {busy, empty, one feed failing, loading}.
- K1: import the owner's Feedly OPML; three themes plus the suggested ones; open full-content and summary-only articles.

## Calls made after the builder check (owner may override)

- **Reader overlay:** the panel gives widgets `ctx.overlay(el)` → `close()`. It shows `el` in a layer above the pages,
  the glass and the page dots; while open, rotation is paused, the edge swipes are off, and touches stay in the
  reader. The night dim, the screen turning off, or 5 minutes without a touch close it.
- **OPML import runs in the editor** (a file picker in the PC's browser; the file is parsed there with `DOMParser`), so
  the import needs no bridge method. The editor's sample bridge answers `news.items` and `news.article` for the
  miniatures, as it does for the calendar.
- **`feeds` is a new setting type** built on the editor's chip list (`max` 40); a chip shows the feed's host. The
  builder checks the layout's size limits with 40 feeds × several widgets.
- **Threads:** `news.*` gets its own pool (a route in `App.executorFor`), so slow sites never hold up Spotify, markets
  or the calendar. `openUrl` runs on the main thread with the other activity handlers.
- **Cache:** in memory only, one entry per feed URL shared by every widget; at most 30 items per feed, an article body
  kept up to 200 KB, all bodies together up to 10 million characters (the oldest dropped first). `news.article` for an item no longer
  cached → "Article no longer available", and the reader offers **Read on the site**.
- **New dot:** per widget (its layout id); the widget stores the time it was last on screen for 2 s or more; an article
  published after that time is new.
- **http:** feeds are fetched over https only: the app allows no cleartext, so an `http://` feed link is upgraded to
  https (in the editor and in the shell) and a redirect to http is refused with "http-only feed (not supported)".
  Article links may be http or https; `openUrl` accepts both (it opens the browser, not the app's network).

## Left to the builder

- Exact sizes, turning speed and fallbacks of each style within the mockups' look.
- XML parser choice (SAX or `XmlPullParser`) as long as JVM tests run.

## Risks

- Some feeds' images are hot-link protected and will not load; the gradient placeholder covers it.
- Feeds the shell can read today may start refusing automated readers.
- 45+ feeds every 15 minutes is ~180 small requests an hour while a news page is shown; only shown widgets refresh.
