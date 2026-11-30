// Paired computers: online dot per PC, tap selects the one the other PC widgets follow (`pc.list`, `pc.select`).
import { fitText } from '../fit.js';
import { pollWhileActive, isBridgeUnavailable } from '../pc-shared.js';

const POLL_MS = 5000;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const root = el('div', 'w cmp');
  cell.appendChild(root);
  const unfit = fitText(cell, root, 0.075, 2.2);
  let stop = () => {};

  const render = (list) => {
    root.textContent = '';
    if (list.length === 0) {
      root.appendChild(el('div', 'w-muted', 'Pair a computer in Settings'));
      return;
    }
    for (const pc of list) {
      const b = el('button', 'cmp-row' + (pc.selected ? ' cmp-selected' : ''));
      b.type = 'button';
      const text = el('span', 'cmp-text');
      text.append(el('span', 'cmp-name', pc.name), el('span', 'cmp-state w-muted', pc.online ? (pc.selected ? 'Connected' : 'Online · tap to switch') : 'Offline'));
      b.append(el('span', 'cmp-dot ' + (pc.online ? 'cmp-on' : 'cmp-off')), text);
      b.addEventListener('click', async () => {
        try { await ctx.bridge.call('pc.select', { id: pc.id }); } catch (e) { /* the next poll shows the real state */ }
        stop.now();
      });
      root.appendChild(b);
    }
  };

  const refresh = async () => {
    try {
      render(await ctx.bridge.call('pc.list'));
    } catch (e) {
      if (isBridgeUnavailable(e)) {
        stop();
        root.textContent = '';
        root.appendChild(el('div', 'w-muted', 'Computers (shows on the device)'));
      } else {
        root.textContent = '';
        root.appendChild(el('div', 'w-muted', 'Computers unavailable'));
      }
    }
  };

  stop = pollWhileActive(ctx, POLL_MS, refresh);
  return () => { stop(); unfit(); };
}
