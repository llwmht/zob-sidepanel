// The Calendar widget's pure model: the window, the feeds' settings, the merged rows and the day/lane helpers.
export const DAY = 864e5;
export const COLORS = { pink: '#f06292', blue: '#4fa3ff', amber: '#ffb74d', green: '#66bb6a', violet: '#9575cd', teal: '#4db6ac', red: '#ef5350' };
const SLOT_COLORS = ['pink', 'blue', 'amber', 'green'];

export const startOfDay = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const addDays = (ms, n) => { const d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime(); };
export const mondayOf = (ms) => addDays(startOfDay(ms), -((new Date(ms).getDay() + 6) % 7));
export const windowFor = (now) => ({ from: mondayOf(now), to: addDays(startOfDay(now), 15) });

// A link is a secret: a calendar with no name shows its host, else "Calendar N", never the link. Chrome before ~130
// gives no hostname for webcal://.
const hostOf = (url) => { try { return new URL(url.replace(/^webcal:/i, 'https:')).hostname || null; } catch { return null; } };

// Settings are cal1Url / cal1Name / cal1Color … cal4*.
export function calendarsOf(settings) {
  const s = settings || {}, out = [];
  for (let n = 1; n <= 4; n++) {
    const url = String(s[`cal${n}Url`] || '').trim();
    if (!url) continue;
    out.push({ url, name: String(s[`cal${n}Name`] || '').trim() || hostOf(url) || `Calendar ${n}`, color: COLORS[s[`cal${n}Color`]] || COLORS[SLOT_COLORS[n - 1]] });
  }
  return out;
}

export function merge(rows, cals, now) {
  const events = [], notes = [], fetched = [];
  let loading = false, firstError = null;
  (rows || []).forEach((r, i) => {
    const c = cals[i] || {};
    if (!r) return;
    if (r.loading) { loading = true; return; }
    if (r.error) { notes.push(`${c.name}: ${r.error}`); firstError = firstError || r.error; }
    else if (r.skipped > 0) notes.push(`${c.name}: ${r.skipped} event${r.skipped === 1 ? '' : 's'} may be missing`);
    if (r.fetchedAt != null) fetched.push(r.fetchedAt);
    for (const e of r.events || []) events.push({ start: e.start, end: e.end, allDay: !!e.allDay, title: e.title, location: e.location || '', color: c.color });
  });
  events.sort((a, b) => a.start - b.start);
  const age = fetched.length ? Math.floor((now - Math.min(...fetched)) / 60000) : 0;
  return { events, notes, loading, error: events.length || loading ? null : firstError, ageMin: age > 60 ? age : null };
}

export function dayEvents(events, dayStart) {
  const end = addDays(dayStart, 1);
  return events
    .filter((e) => e.start < end && Math.max(e.end, e.start + 1) > dayStart)
    .sort((a, b) => (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0) || a.start - b.start);
}

// Overlapping events share a cluster; each takes the first free column, `cols` is the cluster's width.
export function lanes(timed) {
  const out = [];
  let cluster = [], ends = [], clusterEnd = -Infinity;
  const close = () => { for (const l of cluster) l.cols = ends.length; cluster = []; ends = []; };
  for (const e of [...timed].sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (e.start >= clusterEnd) close();
    let col = ends.findIndex((x) => x <= e.start);
    if (col < 0) col = ends.length;
    ends[col] = e.end;
    clusterEnd = Math.max(clusterEnd, e.end);
    const l = { e, col, cols: 1 };
    cluster.push(l); out.push(l);
  }
  close();
  return out;
}

const pad = (n) => String(n).padStart(2, '0');
export const fmtTime = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

export function untilLabel(start, end, now) {
  if (start <= now) return now < end ? 'now' : '';
  const min = Math.ceil((start - now) / 60000);
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  if (h > 12) return '';
  return h < 3 && m ? `in ${h} h ${m} min` : `in ${h} h`;
}
