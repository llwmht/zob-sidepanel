# Starter widget

1. Copy this folder to `web/widgets/<your-widget>/` (lowercase letters, digits and dashes; it becomes the widget's type).
2. Add its CSS to `web/widgets/widgets.css`, under a short prefix of your own (`qt-` here):

```css
/* Quote (starter widget) */
.qt { display: flex; flex-direction: column; justify-content: center; gap: 1vmin; height: 100%; }
.qt-text { font-size: 2.6vmin; line-height: 1.3; }
.qt-who { font-size: 1.8vmin; color: var(--label-2); }
.qt-big .qt-text { font-size: 4vmin; font-weight: 600; }
```

3. Preview it without a tablet: `python -m http.server --directory web`, then open
   `http://localhost:8000/dev/preview.html?type=<your-widget>`.
4. Change the name, description and author in `manifest.json`, write your widget, add a test under `tests/web/`, and
   send a pull request. Everything is explained in [docs/widgets.md](../widgets.md) and
   [CONTRIBUTING.md](../../CONTRIBUTING.md).
