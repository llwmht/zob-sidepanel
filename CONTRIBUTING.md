# Contributing

Thanks for helping! The easiest way in is a **new widget**: a folder of plain JavaScript, no build, no Android code.

## For every pull request

- Everything is written in English: UI text, code, comments, commit messages, docs.
- Commit subjects follow Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`), in the imperative, under 72
  characters. One concern per pull request.
- New logic comes with a unit test. Anything that can only be checked on a device goes into
  [docs/device-checks.md](docs/device-checks.md) with the steps to check it.
- Widget code is plain ES2019 with no build step and no framework.
- Do not add a dependency without saying in the pull request why the platform or an existing dependency does not
  cover it (widgets take none).

## Add a widget

1. Fork the repository and copy [docs/widget-template/](docs/widget-template/) to `web/widgets/<your-widget>/`.
2. Write it, following [docs/widgets.md](docs/widgets.md), and look at it without a tablet:
   `python -m http.server --directory web`, then `http://localhost:8000/dev/preview.html?type=<your-widget>`.
3. Add its folder name to `web/dev/widget-list.js`, a test in `tests/web/`, and run `node --test tests/web/`.
4. Open a pull request with a screenshot of the preview. Not sure where to start? Open a **Widget idea** issue first.

Widgets ship in the next release once merged.

## The rules a widget follows

The panel runs every widget with the app's full trust, so each pull request is read with these in mind:

- **Plain code:** ES2019 JavaScript modules, no build step, no dependency, no script loaded from another site, no
  `eval`. UI text in English.
- **Untrusted text stays text:** settings and fetched data go in with `textContent` or `esc`, never as raw HTML.
- **Data only from where it says:** `ctx.fetch`, `net.fetch` or the app's existing methods, for what the widget shows.
  No tracking, no analytics, nothing sent about the user.
- **Acting needs a reason:** methods that do something (`pc.action`, `pc.select`, `openUrl`, `spotify.*` controls) only
  when that is the widget's stated purpose, and only on a tap.
- **Light on the tablet:** refresh and animate only while `ctx.active()`, stop everything in the returned function,
  reasonable refresh rates.
- **Sizes:** usable at its `defaultSize` and at the sizes it claims; tested in the preview.
- **License:** your contribution is under the project's [MIT license](LICENSE); credit yourself with `author` in the
  manifest.

## Android code

Pull requests to the app itself (`app/`, Kotlin) are welcome too: a new data source, a device feature, a fix. Keep them
focused, add JVM tests next to the code (`app/src/test/`), document new bridge methods in
[docs/bridge.md](docs/bridge.md), and say which device you tried it on. They are reviewed with extra care: the app's
code reaches the network, the device and the paired PCs.

Build and run:

```powershell
.\gradlew :app:testDebugUnitTest
.\gradlew :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

## What the review checks

- The rules above, line by line, including every network call and every bridge method used.
- The preview at the widget's sizes and styles, and the tests passing in CI.
- Nothing personal in the pull request: no tokens, private links or screenshots of private data.
