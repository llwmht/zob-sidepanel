// The article reader: items[index] over the panel through ctx.overlay.
// Security: the sanitized article HTML goes only into a sandboxed iframe's srcdoc (empty sandbox, set before srcdoc,
// plus a CSP meta); titles, sources and summaries are text. The wrapper below is fixed, the HTML is inserted as given.
import { age } from './model.js';

const CSP = "default-src 'none'; img-src http: https: data:; style-src 'unsafe-inline'";
const STYLE = 'html{background:#0f141d}body{margin:0;padding:0 .4em 2em;color:#e8edf5;font:28px/1.6 Georgia,serif;overflow-wrap:break-word}'
  + 'img,video,iframe{max-width:100%;height:auto}a{color:#7fb2ff;text-decoration:underline;pointer-events:none}'
  + '.nr-lead{display:block;width:100%;max-height:45vh;object-fit:cover;border-radius:16px;margin:0 0 .8em}'
  + 'h1,h2,h3{line-height:1.25}blockquote{margin:1em 0;padding-left:1em;border-left:4px solid #3a4558;color:#b8c2d3}pre{white-space:pre-wrap}';
const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// The picture opens the article and scrolls away with it; skipped when the article already shows it.
const lead = (url, html) => (url && !html.includes(url) && !html.includes(attr(url)) ? `<img class="nr-lead" alt="" src="${attr(url)}">` : '');
const wrap = (html) => `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${STYLE}</style></head><body>${html}</body></html>`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function openReader(ctx, items, index) {
  if (!ctx.overlay || !items || !items[index]) return;
  let i = index;
  let turn = 0;
  const root = el('div', 'nr');
  const meta = el('div', 'nr-meta');
  const title = el('div', 'nr-title');
  const img = el('img', 'nr-img');
  const text = el('div', 'nr-text'); // scrolls: the picture, then the summary or message
  const body = el('div', 'nr-body');
  text.append(img, body);
  const frame = el('iframe', 'nr-frame');
  frame.setAttribute('sandbox', ''); // nothing allowed: no scripts, no same-origin; before any srcdoc
  const bar = el('div', 'nr-bar');
  const mk = (label, cls, fn) => { const b = el('button', 'nr-btn ' + cls, label); b.addEventListener('click', fn); bar.appendChild(b); return b; };
  let close = () => {};
  mk('Close', '', () => close());
  const prev = mk('Previous', '', () => go(-1));
  const next = mk('Next', '', () => go(1));
  const site = mk('Read on the site', '', () => ctx.bridge.call('openUrl', { url: items[i].link }).catch(() => {}));
  root.append(meta, title, text, frame, bar);

  const show = (msg, main) => { // msg: text for the text area, or null for the iframe
    text.style.display = msg === null ? 'none' : '';
    frame.style.display = msg === null ? '' : 'none';
    if (msg !== null) body.textContent = msg;
    site.className = 'nr-btn' + (main ? ' nr-main' : '');
  };
  const picture = (url) => { img.style.display = url ? '' : 'none'; if (url) img.src = url; };
  img.addEventListener('error', () => { img.style.display = 'none'; });

  const load = async () => {
    const it = items[i];
    const mine = ++turn;
    meta.textContent = it.source + (it.published ? ' · ' + age(it.published, Date.now()) + ' ago' : '');
    title.textContent = it.title;
    picture(it.image);
    prev.className = 'nr-btn' + (i > 0 ? '' : ' nr-off');
    next.className = 'nr-btn' + (i < items.length - 1 ? '' : ' nr-off');
    if (!it.hasContent) return show(it.summary || '', true);
    show('Loading…', false);
    try {
      const a = await ctx.bridge.call('news.article', { feed: it.feed, id: it.id, link: it.link });
      if (mine !== turn) return;
      if (!a || typeof a.html !== 'string') throw new Error((a && a.error) || 'Article no longer available');
      if (a.image) picture(a.image);
      show(null, false);
      frame.srcdoc = wrap(lead(a.image || it.image, a.html) + a.html);
    } catch (err) {
      if (mine === turn) show(String((err && err.message) || err || 'Article no longer available'), true);
    }
  };
  const go = (step) => {
    const n = i + step;
    if (n < 0 || n >= items.length) return;
    i = n;
    load();
  };

  close = ctx.overlay(root);
  load();
}
