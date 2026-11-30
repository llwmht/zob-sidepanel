// Claude Code: subscription usage bars and one row per open session. Display only; data comes from
// the app (`pc.state`, docs/bridge.md) and the widget polls only while it is on screen.
import { fitText } from '../fit.js';
import { pcView, pollWhileActive, isBridgeUnavailable } from '../pc-shared.js';
import { sessionLine, usageBar, usageStale, usageWindows, formatAge, formatTokens } from './format.js';

const POLL_MS = 2000;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function bar(name, u, stale, age) {
  const b = usageBar({ ...u, stale });
  const row = el('div', 'cc-bar' + (b.stale ? ' cc-stale' : ''));
  const track = el('div', 'cc-track');
  const fill = el('div', 'cc-fill');
  fill.style.width = b.percent + '%';
  track.appendChild(fill);
  row.append(el('span', 'cc-name', name), track, el('span', 'cc-pct', b.percent + ' %'),
    el('span', 'cc-reset w-muted', b.stale ? age : b.label));
  return row;
}

function tokenRow(name, u) {
  return el('div', 'cc-bar', name + ' · ' + formatTokens(u.tokens) + ' tokens');
}

export function mount(cell, ctx) {
  const root = el('div', 'w cc');
  cell.appendChild(root);
  const unfit = fitText(cell, root, 0.06);
  const message = el('div', 'cc-message w-muted', 'Loading…');
  const bars = el('div', 'cc-bars');
  const list = el('div', 'cc-list');
  root.append(message, bars, list);

  const render = (state) => {
    const v = pcView(state);
    const c = v.kind === 'ok' ? state.claude : null;
    const sessions = (c && c.sessions) || [];
    const empty = !!c && sessions.length === 0;
    message.textContent = v.kind !== 'ok' ? v.message : !c ? 'No data' : empty ? 'No Claude Code sessions' : '';
    message.hidden = !message.textContent;
    bars.textContent = '';
    list.textContent = '';
    if (!c) return;
    const now = Date.now();
    if (c.usage && c.usage.source === 'tokens') {
      for (const [name, u] of usageWindows(c.usage)) bars.appendChild(tokenRow(name, u));
      bars.appendChild(el('div', 'cc-reset w-muted', 'this PC'));
    } else if (c.usage) {
      const stale = usageStale(c.usage, now);
      const age = formatAge(now - Date.parse(c.usage.updatedAt));
      for (const [name, u] of usageWindows(c.usage)) bars.appendChild(bar(name, u, stale, age));
    }
    for (const s of sessions) {
      const l = sessionLine(s, now);
      const row = el('div', 'cc-row');
      row.append(el('span', 'cc-dot cc-' + l.dot));
      const mid = el('div', 'cc-mid');
      const head = el('div', 'cc-head');
      head.append(el('span', 'cc-project', l.title), el('span', 'cc-state cc-st-' + l.dot, l.text));
      mid.appendChild(head);
      if (l.detail) mid.appendChild(el('div', 'cc-detail w-muted', l.detail));
      row.append(mid, el('span', 'cc-age w-muted', l.age));
      list.appendChild(row);
    }
  };

  let stop = () => {};
  stop = pollWhileActive(ctx, POLL_MS, async () => {
    try {
      render(await ctx.bridge.call('pc.state', { claude: true }));
    } catch (e) {
      if (isBridgeUnavailable(e)) {
        // Editor preview in a desktop browser: no app, so a placeholder.
        stop();
        root.textContent = '';
        root.appendChild(el('div', 'w-muted', 'Claude Code (shows on the device)'));
        return;
      }
      render({ online: false, error: 'PC unavailable' });
    }
  });
  return () => { stop(); unfit(); };
}
