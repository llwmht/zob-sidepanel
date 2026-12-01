// A `when` setting (Clock "Countdown to"): "Every week" picks a day and a time, "Once" a date and a time.
// It writes the string the widget's parseCountdown reads ("Fri 18:00" or "2026-12-24 18:00").
import { parseCountdown } from '../widgets/clock/time.js';

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

/**
 * The parts of a countdown string: {mode: 'weekly' | 'once', day: 'Mon'…'Sun', date: 'YYYY-MM-DD', time: 'HH:MM'}.
 * Every part is filled in, so switching mode keeps the same moment: a weekly one's date is its next occurrence,
 * a once one's day is its date's weekday.
 * Unreadable text gives Fri 18:00, weekly.
 */
export function parseWhen(text, now = new Date()) {
  const s = String(text ?? '').trim();
  const cd = parseCountdown(s, now);
  const parts = { mode: 'weekly', day: 'Fri', date: ymd((cd || parseCountdown('Fri 18:00', now)).at), time: '18:00' };
  if (!cd) return parts;
  let m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/);
  // "Every week" then starts on the date's own weekday.
  if (m) return { ...parts, mode: 'once', day: DAYS[(cd.at.getDay() + 6) % 7], date: m[1], time: pad(m[2]) + ':' + m[3] };
  m = s.match(/^([a-z]{3})[a-z]*\.? +(\d{1,2}):(\d{2})$/i);
  return { ...parts, day: m[1][0].toUpperCase() + m[1].slice(1, 3).toLowerCase(), time: pad(m[2]) + ':' + m[3] };
}

/** The countdown string for parts, as parseCountdown reads it. */
export const formatWhen = (p) => (p.mode === 'once' ? p.date : p.day) + ' ' + p.time;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** The control; `onChange(text)` is called with the new string after every complete edit. Returns {node, input}. */
export function whenPicker(text, onChange) {
  const now = new Date(), p = parseWhen(text, now);
  const wrap = el('div', 'when');
  const modes = el('div', 'presets');
  modes.setAttribute('role', 'group');
  modes.setAttribute('aria-label', 'Repeat');
  const day = el('select');
  day.setAttribute('aria-label', 'Day');
  for (const d of DAYS) { const o = el('option', '', d); o.value = d; day.appendChild(o); }
  day.value = p.day;
  const date = el('input');
  date.type = 'date';
  date.value = p.date;
  date.setAttribute('aria-label', 'Date');
  const time = el('input');
  time.type = 'time';
  time.value = p.time;
  time.setAttribute('aria-label', 'Time');
  const buttons = [['weekly', 'Every week'], ['once', 'Once']].map(([mode, label]) => {
    const b = el('button', '', label);
    b.type = 'button';
    b.addEventListener('click', () => { if (p.mode !== mode) { p.mode = mode; sync(); send(); } });
    modes.appendChild(b);
    return [mode, b];
  });
  const sync = () => {
    for (const [mode, b] of buttons) { b.classList.toggle('on', mode === p.mode); b.setAttribute('aria-pressed', String(mode === p.mode)); }
    day.hidden = p.mode !== 'weekly';
    date.hidden = p.mode !== 'once';
  };
  // Unreadable: the fields show Fri 18:00 but nothing is saved until one changes; a passed "Once" says so.
  const note = el('p', 'when-note', parseCountdown(text, now) ? '' : 'Not a valid time, pick one');
  const past = () => p.mode === 'once' && new Date(p.date + 'T' + p.time) < new Date();
  if (!note.textContent && past()) note.textContent = 'In the past';
  const send = () => { note.textContent = past() ? 'In the past' : ''; onChange(formatWhen(p)); };
  day.addEventListener('change', () => { p.day = day.value; send(); });
  // A half-typed date or time reads as empty: nothing is written until it is complete.
  date.addEventListener('change', () => { if (date.value) { p.date = date.value; send(); } });
  time.addEventListener('change', () => { if (time.value) { p.time = time.value; send(); } });
  const fields = el('div', 'when-fields');
  fields.append(day, date, time);
  wrap.append(modes, fields, note);
  sync();
  return { node: wrap, input: time }; // the row's label focuses the time; on a mode button a click would switch mode
}
