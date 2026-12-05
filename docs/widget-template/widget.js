// Starter widget: copy this folder to web/widgets/<your-widget>/ (the folder name is the widget's type: lowercase
// letters, digits and dashes) and its CSS from README.md into web/widgets/widgets.css. See docs/widgets.md.

const QUOTES = [
  ['Luck is what happens when preparation meets opportunity.', 'Seneca'],
  ['The best way out is always through.', 'Robert Frost'],
  ['Simplicity is the ultimate sophistication.', 'Clare Boothe Luce'],
  ['Well begun is half done.', 'Aristotle'],
  ['The secret of getting ahead is getting started.', 'Mark Twain'],
];
const STYLES = ['card', 'big'];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text; // text, never HTML: settings and fetched data are not trusted
  return e;
}

/** Draws the widget in `cell` and returns what stops it. `ctx` is described in docs/widgets.md. */
export function mount(cell, ctx) {
  const style = STYLES.includes(ctx.settings.style) ? ctx.settings.style : 'card';
  const root = el('div', 'w qt qt-' + style);
  cell.appendChild(root);
  let i = Math.floor(Date.now() / 60000) % QUOTES.length;

  const draw = () => {
    const [text, who] = QUOTES[i];
    const parts = [el('div', 'qt-text', text), el('div', 'qt-who', who)];
    if (ctx.settings.title) parts.unshift(el('div', 'w-title', ctx.settings.title));
    root.replaceChildren(...parts);
  };
  draw();

  // Change only while the page is on screen: nothing runs on hidden pages, at night or with the screen off.
  const timer = setInterval(() => {
    if (!ctx.active()) return;
    i = (i + 1) % QUOTES.length;
    draw();
  }, 60000);

  // Reading data from a site: ctx.fetch(url) when the site allows browsers (CORS), else ask the tablet:
  //   const r = await ctx.bridge.call('net.fetch', { url: 'https://api.example.com/today' });
  //   if (r.status === 200) { const data = JSON.parse(r.text); ... }
  // Ask only while ctx.active(), and not more than every few minutes.

  return () => clearInterval(timer);
}
