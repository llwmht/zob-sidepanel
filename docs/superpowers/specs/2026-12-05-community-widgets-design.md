# Community widgets

Status: approved in advance by the owner (2026-12-05: "do what you think is best; people can also send Android code
by PR and we review it").

## Intent

Anyone should be able to **contribute a widget by pull request**: copy a starter, see it in a browser without a
tablet, send a PR; the owner reviews, merges, and it ships in the next release. Most widgets should need **no Android
code**, so the app gains one safe, generic way to fetch data that browsers cannot (CORS).

**Goals**
- `CONTRIBUTING.md`: how to propose a widget (and Android code), the rules, what the review checks.
- `docs/widgets.md`: the reference for writing a widget (folder, manifest, setting types, `mount(cell, ctx)`, `ctx`,
  shared helpers, styles, sizes, tests).
- A starter widget to copy, kept out of the app (`docs/widget-template/`).
- A preview page to develop without a tablet: one widget in all its styles, with the sample data.
- `net.fetch`: a bridge method that fetches a public https URL for a widget (no CORS), with strict limits.
- An optional `author` in a widget's manifest, shown on its card in the Add Widget sheet.
- GitHub templates: a PR checklist and a "Widget idea" issue form. A "Contributing" section in the README.

**Non-goals**
- Installing widgets from a link or a catalog at run time; sandboxing widgets (review is the protection).
- Per-widget CSS files (widgets keep adding their rules to `web/widgets/widgets.css` under their own prefix).

**Anti-goals**
- `net.fetch` reaching the owner's network: no loopback, private, link-local or CGNAT address, no plain http.
- A contributed widget acting without reason (macros, opening links, Spotify control) slipping through review: the
  rules name these bridge methods.

## Constraints

- Widgets: plain ES2019 modules, no build step, no dependency, UI text in English. The app lists every folder of
  `web/widgets/` as a widget (no registration needed).
- The app allows no cleartext traffic; the bridge gives up on a call after 5 s (so `net.fetch` keeps a short timeout).

## Approaches

1. **Folder in the repo, contributions by PR — chosen by the owner.** Review is the security; widgets ship with releases.
2. Install from a link in the editor: needs a sandbox and permissions. Not now.
3. A browsable catalog: useful once there are many community widgets. Not now.

For data, a generic `net.fetch` (chosen, owner left it to me) rather than a Kotlin data source per widget: one place to
secure, and contributors stay in JavaScript. Android code stays welcome by PR, with tests.

## `net.fetch` (shell)

- Params `{url}`; GET only. Result `{status, contentType, text}` for any final HTTP status (a widget handles its 404).
- `https://` only; up to 3 redirects, each https. Before each request the host's addresses are resolved and every one
  must be public: not loopback, any-local, link-local, site-local (10/8, 172.16/12, 192.168/16), CGNAT (100.64/10),
  multicast, IPv6 unique-local (fc00::/7), or a literal `localhost`. Else error "Private address".
- Body at most 2 MiB ("Too large"); decoded with the Content-Type charset, else UTF-8. One deadline of 4.5 s for the
  whole call, checked before each hop and after each read ("Too slow"); connect and read timeouts are what is left of it.
- No cookies, no cache, User-Agent `zob-sidepanel (widget)`. Logs carry the host only, on failure.
- Its own pool (`net.` prefix in `App.executorFor`, 2 threads).
- Errors: "Only https", "Private address", "Too large", "Too slow", "Too many redirects", "Offline".
- IPv6 forms that carry an IPv4 (IPv4-compatible, NAT64 64:ff9b::/96, 6to4 2002::/16) are judged by that IPv4.
- The editor's sample bridge answers `net.fetch` with the browser's own `fetch` (works for CORS-open APIs).

Shortcut (in the code): the address check resolves the host before the connection resolves it again, so a DNS answer
that changes in between (rebinding) is not caught; acceptable because widgets are reviewed; upgrade by connecting to the
checked address if widgets ever come from outside review.

## Preview page

`web/dev/preview.html?type=<widget>`: the widget in each of its styles (or once, without a `style` setting) at its
default size, on the default look, drawn by `editor/frame.html` with the sample bridge, scaled to cards; `&w=&h=` picks
another size; settings start from the manifest defaults. Run with `python -m http.server --directory web` and open
`http://localhost:8000/dev/preview.html?type=clock`.

## Gallery credit

`"author": "Name"` or `{"name": "Name", "url": "https://…"}` in a manifest; the Add Widget card shows "by Name" under
its description (text only, no link inside the sheet).

## Testing

- JVM: the address check (each blocked range, public v4 and v6 allowed, IPv4-mapped v6 judged by its v4), https only,
  redirect to http refused, redirect to a private host refused, size cap, charset, status passed through, host-only logs.
- Node: the sample bridge's `net.fetch`; the gallery's author line text (`authorOf(manifest)`).
- By hand: the preview page with two widgets; the starter widget copied into `web/widgets/` shows in the gallery.

## Left to the builder

- Wording of the docs; the exact starter widget (small, one setting, two styles); the preview page's look.
