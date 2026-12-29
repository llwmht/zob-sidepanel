// Web page: a page from another site in one of 4 frames (frames.js), zoomed, darkened or locked as set. The page
// cannot navigate the panel or open popups, and the native bridge is never injected into it (other origin).
// The iframe is created once per mount and never leaves the DOM (taking an iframe out reloads it): it sits in its
// own holder, placed over the frame's slot after each draw, so a resize or a redraw never reloads the page.
import { FRAMES, pageStyle, pageBackdrop, messageHtml } from './frames.js';

const RETRY_MS = 5000; // after the network comes back: give DNS and routes a moment
const pad = (n) => String(n).padStart(2, '0');

function el(tag, cls) {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

/** What an address leads to: an https page (shown), an http one (refused by the app) or nothing. */
export function addressOf(raw) {
  let u = null;
  try { u = new URL(typeof raw === 'string' ? raw.trim() : ''); } catch (e) { /* not an address */ }
  const kind = u && u.host && (u.protocol === 'https:' ? 'https' : u.protocol === 'http:' ? 'http' : '');
  return kind ? { kind, url: u.href, host: u.host } : { kind: 'none', url: '', host: '' };
}

/**
 * Calls `reload` every `minutes` while the page is on screen. One that falls due while it is not waits until it is about
 * to be. 0 = never. Returns a stop function.
 */
export function autoReload(ctx, minutes, reload) {
  if (!(minutes > 0)) return () => {};
  let due = false;
  const catchUp = () => { if (due) { due = false; reload(); } };
  const timer = setInterval(() => { due = true; if (ctx.active()) catchUp(); }, minutes * 60000);
  const off = [ctx.onWarm?.(catchUp), ctx.onShow?.(catchUp)];
  return () => { clearInterval(timer); off.forEach((f) => f?.()); };
}

export function mount(cell, ctx) {
  const s = ctx.settings;
  const style = Object.prototype.hasOwnProperty.call(FRAMES, s.style) ? s.style : 'bare';
  const { kind, url, host } = addressOf(s.url);
  const opts = { host, title: typeof s.title === 'string' ? s.title.trim() : '', locked: s.locked === true, loaded: '', reload: kind === 'https' && !ctx.mini };
  const root = el('div', 'w wp'), body = el('div', 'wp-body'), holder = el('div', 'wp-page');
  root.append(body, holder);
  cell.appendChild(root);

  let dead = false;
  let refused = false; // the last framing answer
  let answered = false; // the page shows once the first answer is in, so a refused site never flashes its error
  let reloading = false; // refused, then allowed: hidden until the page loads again, so the old error page never flashes
  let frame = null;
  let glassOn;
  const lines = () => (kind === 'http' ? ['Only https pages can be shown']
    : kind === 'none' ? ['Set an https address in the editor']
    : refused ? [`Can't show ${host}`, "The site doesn't allow being framed"] : null);

  const draw = () => {
    if (dead) return;
    const u = Math.min(innerWidth, innerHeight) / 100;
    const { html, glass } = FRAMES[style](opts, { w: body.clientWidth, h: body.clientHeight, u }, {});
    if (glass !== glassOn) {
      glassOn = glass;
      if (glass) delete cell.dataset.glass;
      else cell.dataset.glass = 'off';
      cell.dispatchEvent(new Event('glasschange', { bubbles: true }));
    }
    const focused = body.contains(document.activeElement) && document.activeElement.matches('[data-reload]');
    body.innerHTML = html;
    if (focused) body.querySelector('[data-reload]')?.focus(); // the redraw replaces the button
    const slot = body.querySelector('[data-slot]'), m = lines();
    if (m) slot.innerHTML = messageHtml(m, { w: slot.clientWidth, h: slot.clientHeight, u });
    holder.hidden = !frame || !answered || refused || reloading;
    if (holder.hidden) return;
    // Offsets from the root, the holder's containing block (nothing between them is scaled).
    const r = root.getBoundingClientRect(), b = slot.getBoundingClientRect();
    Object.assign(holder.style, { left: b.left - r.left + 'px', top: b.top - r.top + 'px', width: b.width + 'px', height: b.height + 'px', borderRadius: slot.style.borderRadius });
  };

  let raf = 0;
  const ro = new ResizeObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); });
  ro.observe(cell);
  const stop = () => { dead = true; cancelAnimationFrame(raf); ro.disconnect(); };
  if (kind !== 'https' || ctx.mini) { // editor thumbnails: the frame with a plain fill, no page, no framing call
    draw();
    return stop;
  }

  frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.style.cssText = pageStyle({ zoom: s.zoom, dark: s.dark === true, locked: opts.locked });
  holder.style.backgroundColor = pageBackdrop(s.dark === true);
  frame.addEventListener('load', () => {
    if (dead || refused) return;
    reloading = false;
    const d = new Date();
    opts.loaded = pad(d.getHours()) + ':' + pad(d.getMinutes());
    draw(); // the Browser bar shows it
  });
  frame.src = url;
  holder.appendChild(frame);

  // Asks the app whether the site allows being framed; no answer shows the page. Only the latest question counts.
  let asked = 0;
  const check = async (fresh) => {
    if (dead) return false;
    const n = ++asked;
    let framing = 'unknown';
    try { framing = (await ctx.bridge.call('web.framing', fresh ? { url, fresh: true } : { url })).framing; } catch (e) { /* unknown */ }
    if (dead || n !== asked) return false;
    if (refused && framing !== 'refused') {
      reloading = true; // reload() sets the src next
      // A load that never fires (same-page #fragment, a stalled page) must not hide the page for good.
      setTimeout(() => { if (reloading && !dead) { reloading = false; draw(); } }, RETRY_MS);
    }
    refused = framing === 'refused';
    if (refused) opts.loaded = ''; // a load seen before the answer was the browser's error page
    answered = true;
    draw();
    return !refused;
  };
  // While refused the page stays loaded but hidden; it loads again only once the site allows it.
  const reload = (fresh) => check(fresh).then((ok) => { if (ok) frame.src = url; });

  draw();
  check(false);
  body.addEventListener('click', (e) => { if (e.target.closest('[data-reload]')) reload(true); });
  const stopReload = autoReload(ctx, Number(s.reloadMinutes) || 0, () => reload(false));
  // A load that failed while offline leaves an error page in the frame: reload when the network is back.
  let retry = 0;
  const onOnline = () => { clearTimeout(retry); retry = setTimeout(() => reload(false), RETRY_MS); };
  window.addEventListener('online', onOnline);
  return () => { stop(); stopReload(); clearTimeout(retry); window.removeEventListener('online', onOnline); };
}
