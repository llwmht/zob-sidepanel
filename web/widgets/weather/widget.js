// Current weather and a 3-day outlook from Open-Meteo (no key needed).
import { fitText } from '../fit.js';
import { icon } from '../../shared/icons.js';
import { describeCode } from './weather-codes.js';

const REFRESH_MS = 15 * 60 * 1000;
const RETRY_MS = 2 * 60 * 1000;

const deg = (v) => Math.round(v) + '°';

function icoEl(name, cls) {
  const s = el('span', cls);
  s.innerHTML = icon(name);
  return s;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const { latitude, longitude, label } = ctx.settings;
  const root = el('div', 'w wx');
  const title = () => el('div', 'w-title', label || 'Weather');
  cell.appendChild(root);
  const unfit = fitText(cell, root, 0.14);

  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    root.append(title(), el('div', 'w-muted', 'Set a location in the editor'));
    return unfit;
  }

  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + latitude + '&longitude=' + longitude +
    '&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min' +
    '&forecast_days=4&timezone=auto';
  let timer = null;

  const render = (data) => {
    const now = describeCode(data.current.weather_code);
    const d = data.daily;
    root.textContent = '';
    root.appendChild(title());
    const top = el('div', 'wx-now');
    top.appendChild(el('span', 'w-big', deg(data.current.temperature_2m)));
    top.appendChild(icoEl(now.icon, 'wx-icon'));
    root.appendChild(top);
    const cond = el('div', 'wx-cond');
    cond.appendChild(el('span', 'wx-text', now.text));
    cond.appendChild(el('span', 'w-muted', 'H ' + deg(d.temperature_2m_max[0]) + ' · L ' + deg(d.temperature_2m_min[0])));
    root.appendChild(cond);
    const days = el('div', 'wx-days');
    // The bars share one scale, so a longer bar is a wider range.
    const lo = Math.min(...d.temperature_2m_min.slice(1));
    const span = Math.max(...d.temperature_2m_max.slice(1)) - lo || 1;
    for (let i = 1; i < d.time.length; i++) {
      const name = new Date(d.time[i] + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' });
      const bar = el('div', 'wx-bar');
      const fill = el('b');
      fill.style.left = ((d.temperature_2m_min[i] - lo) / span * 100) + '%';
      fill.style.right = ((1 - (d.temperature_2m_max[i] - lo) / span) * 100) + '%';
      bar.appendChild(fill);
      const row = el('div', 'wx-day');
      row.append(el('span', '', name), icoEl(describeCode(d.weather_code[i]).icon, 'wx-dayicon'), bar);
      const temps = el('span', 'wx-temps', deg(d.temperature_2m_min[i]));
      temps.appendChild(el('span', 'w-muted', ' ' + deg(d.temperature_2m_max[i])));
      row.appendChild(temps);
      days.appendChild(row);
    }
    root.appendChild(days);
  };

  const refresh = async () => {
    try {
      const res = await ctx.fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      render(await res.json());
      timer = setTimeout(refresh, REFRESH_MS);
    } catch (e) {
      root.textContent = '';
      root.append(title(), el('div', 'w-muted', 'Weather unavailable'));
      timer = setTimeout(refresh, RETRY_MS);
    }
  };
  refresh();
  return () => { clearTimeout(timer); unfit(); };
}
