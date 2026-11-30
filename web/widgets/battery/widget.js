import { fitText } from '../fit.js';

const REFRESH_MS = 60000;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const root = el('div', 'w bt');
  // The ring is drawn once; pathLength 100 lets the fill be a plain percentage.
  const wrap = el('div', 'bt-ring');
  wrap.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="bt-track" cx="50" cy="50" r="44" pathLength="100"/>' +
    '<circle class="bt-fill" cx="50" cy="50" r="44" pathLength="100" transform="rotate(-90 50 50)"/></svg>';
  const fill = wrap.querySelector('.bt-fill');
  const pct = el('div', 'bt-pct w-big');
  wrap.appendChild(pct);
  const state = el('div', 'bt-state w-muted');
  root.append(wrap, state);
  cell.appendChild(root);

  const refresh = async () => {
    try {
      const b = await ctx.bridge.call('battery');
      const low = !b.charging && b.level <= 20;
      pct.textContent = b.level + '%';
      // A style, not the attribute: the stylesheet's 0 100 would win over an attribute.
      fill.style.strokeDasharray = Math.max(0, Math.min(100, b.level)) + ' 100';
      wrap.classList.toggle('w-warn', low);
      state.textContent = b.charging ? 'Charging' : low ? 'On battery · low' : 'On battery';
    } catch (e) {
      pct.textContent = '';
      fill.style.strokeDasharray = '0 100';
      state.textContent = 'Battery unavailable';
    }
  };
  refresh();
  const timer = setInterval(refresh, REFRESH_MS);
  const unfit = fitText(cell, root, 0.2);
  return () => { clearInterval(timer); unfit(); };
}
