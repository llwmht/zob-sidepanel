// The JSON value widget without the screen: reading the number, formatting it, and asking for it gently
// (tested in tests/web/json-value.test.js).

const REFRESH_MS = 5 * 60000;
const OFFLINE_RETRY_MS = 60000;
const MAX_POINTS = 288; // a day of answers when the page stays on screen, longer when it does not

/** The value at a dotted path ("data.0.value"; numbers index lists), undefined when absent. An empty path is the whole answer. */
// shortcut: a key that contains a dot cannot be reached; add an escape if an API needs it.
export function pick(json, path) {
  let v = json;
  for (const key of path ? path.split('.') : []) {
    if (v === null || typeof v !== 'object' || !Object.prototype.hasOwnProperty.call(v, key)) return undefined;
    v = v[key];
  }
  return v;
}

/** The number at `path` in a `net.fetch` reply; numbers sent as text ("40") count. Throws the message to show. */
export function readNumber(reply, path) {
  if (reply.status < 200 || reply.status > 299) throw new Error('HTTP ' + reply.status);
  let json;
  try { json = JSON.parse(reply.text); } catch (e) { throw new Error('The answer is not JSON'); }
  const v = pick(json, path);
  if (v === undefined) throw new Error('Nothing at this path');
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  if (typeof n !== 'number' || !isFinite(n)) throw new Error('Not a number at this path');
  return n;
}

/** With `decimals` when set, else at most 2, or 3 significant digits below 1 so a small number never reads 0. */
export function formatNumber(n, decimals) {
  let o = Math.abs(n) < 1 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 2 };
  if (typeof decimals === 'number') {
    const d = Math.min(10, Math.max(0, Math.round(decimals)));
    o = { minimumFractionDigits: d, maximumFractionDigits: d };
  }
  return n.toLocaleString('en-US', o).replace(/^-(?=[0.]+$)/, '').replace('-', '−'); // -0.4 without decimals is 0, not −0
}

/** For a number too wide for its cell, so no digit is cut off: "123.46M", "8.1E20". */
export function shortNumber(n) {
  const a = Math.abs(n), notation = a === 0 || (a >= 0.01 && a < 1e15) ? 'compact' : 'scientific';
  return n.toLocaleString('en-US', { notation, maximumFractionDigits: 2 }).replace(/-/g, '−');
}

/** 'high' at or above `high`, 'low' at or below `low`, else ''. A threshold that is not a number is not set. */
export function levelOf(n, low, high) {
  if (typeof high === 'number' && n >= high) return 'high';
  return typeof low === 'number' && n <= low ? 'low' : '';
}

function messageOf(e) {
  // Only a browser's own fetch (editor, preview) fails with a TypeError, and never says why: often a site that
  // refuses browsers, which the tablet can read, but also a wrong address.
  if (e instanceof TypeError || e.message === 'bridge unavailable') return 'Check it on the tablet';
  return e.message.startsWith('bridge timeout') ? 'Too slow' : e.message;
}

// Shared by every mount: a page drawn again asks nothing new and keeps its curve.
const replies = new Map(); // by address, so widgets that read several numbers of one answer make one call
// shortcut: in memory only, so the curve starts again when the panel loads (the app starting, a Save or a Preview); store it if a longer history is wanted.
const entries = new Map(); // by address and path

/**
 * Asks for the number at most every 5 minutes (a minute after "Offline") and resolves to
 * {points, error}: the numbers read so far, the latest last, and why the last call failed ('' when it did not).
 */
export function load(bridge, url, path, now = Date.now()) {
  let r = replies.get(url);
  if (!r || now - r.at >= r.wait) {
    r = { at: now, wait: REFRESH_MS, answer: bridge.call('net.fetch', { url }) };
    r.answer.catch((err) => { if (err.message === 'Offline') r.wait = OFFLINE_RETRY_MS; });
    replies.set(url, r);
  }
  const key = url + '\n' + path;
  let e = entries.get(key);
  if (!e) entries.set(key, e = { points: [], error: '', reply: null, answer: null });
  if (e.reply === r) return e.answer; // this reply is already on the curve
  e.reply = r;
  e.answer = r.answer.then((reply) => {
    e.points = e.points.concat(readNumber(reply, path)).slice(-MAX_POINTS);
    e.error = '';
  }).catch((err) => { e.error = messageOf(err); }).then(() => e);
  return e.answer;
}
