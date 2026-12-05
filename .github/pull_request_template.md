## What

<!-- What does this add or change? For a widget: what it shows, and a screenshot from /dev/preview.html. -->

## Checklist

- [ ] Plain ES2019 modules, no build step, no dependency, no script from another site
- [ ] Settings and fetched text go in as text (`textContent` or `esc`), never raw HTML
- [ ] Data only through `ctx.fetch`, `net.fetch` or existing bridge methods, for what the widget shows
- [ ] Refreshes only while `ctx.active()`; the function returned by `mount` stops everything
- [ ] Acting methods (`pc.action`, `openUrl`, Spotify controls) only for the widget's purpose, on a tap
- [ ] Checked in the preview at its sizes and styles
- [ ] Tests added or updated, `node --test tests/web/` passes (Android: `.\gradlew :app:testDebugUnitTest`)
- [ ] Nothing personal: no tokens, private links or private screenshots
