// The time in one of 18 styles (styles.js). Ticks on the next whole second when the style shows seconds (or a Timer
// runs), else on the next whole minute. The editor's thumbnails (ctx.mini) tick once a minute and show a sample timer.
import { STYLES, STYLE_NAMES } from './styles.js';
import { sunTimes, parseCountdown } from './time.js';
import { createTimer } from './timer.js';

const MINUTE = 60000;
// The styles that draw seconds when the setting is on.
const SECONDS_STYLES = ['digital', 'analog', 'flip', 'arcs', 'binary', 'stack', 'dots'];
// manifest.json's defaults (a test keeps them equal): saved clocks only hold the settings they had when created.
export const DEFAULTS = {
  style: 'digital', seconds: false, date: true, battery: false, latitude: null, longitude: null,
  cities: 'London, New York, Tokyo', countdownLabel: 'Weekend', countdownAt: 'Fri 18:00',
};
let mounted = 0; // gives each widget its own svg ids

/** The view the styles take, from the settings (defaults filled in) at `now`; timer and battery come from the widget. */
export function clockView(s, now, timer, battery, idPrefix) {
  const located = Number.isFinite(s.latitude) && Number.isFinite(s.longitude);
  const cd = parseCountdown(s.countdownAt, now);
  return {
    seconds: s.seconds === true, date: s.date !== false, battery, timer, idPrefix,
    cities: String(s.cities ?? '').split(',').map((c) => c.trim()).filter(Boolean),
    sun: located ? sunTimes(now, s.latitude, s.longitude) : null,
    countdown: cd && { label: s.countdownLabel || '', ...cd },
  };
}

export function mount(cell, ctx) {
  const s = { ...DEFAULTS, ...ctx.settings };
  const style = STYLE_NAMES.includes(s.style) ? s.style : 'digital';
  const wantBattery = s.battery === true && style === 'digital';
  const idPrefix = 'ck' + mounted++ + '-';
  const timer = createTimer();

  const root = document.createElement('div');
  root.className = 'w ck';
  const body = document.createElement('div');
  body.className = 'ck-body';
  root.appendChild(body);
  cell.appendChild(root);

  let dead = false;
  let battery = null;
  const timerView = (now) => (ctx.mini
    ? { state: 'running', total: 1500, left: 1068, endsAt: new Date(now.getTime() + 1068000) }
    : timer.state(now.getTime()));
  const render = () => {
    if (dead) return;
    const now = new Date();
    const view = clockView(s, now, timerView(now), battery, idPrefix);
    const box = { w: body.clientWidth, h: body.clientHeight, u: Math.min(innerWidth, innerHeight) / 100 };
    const { html, charts } = STYLES[style](now, box, view);
    body.innerHTML = html;
    // Measure every chart before writing any, so the layout is computed once.
    const sized = [...body.querySelectorAll('.mk-chart')].map((d) => [d, d.clientWidth, d.clientHeight]);
    for (const [d, w, h] of sized) {
      if (w && h) d.innerHTML = `<svg viewBox="0 0 ${w} ${h}">${charts[d.dataset.c](w, h)}</svg>`;
    }
  };

  // The bridge is missing in a desktop browser: the battery stays null.
  let batteryAt = -Infinity;
  const refreshBattery = async () => {
    batteryAt = Date.now();
    try {
      const b = await ctx.bridge.call('battery');
      battery = typeof b?.level === 'number' ? b.level : null;
    } catch (e) { battery = null; }
    if (!dead && ctx.active()) render();
  };

  // Hidden pages wake each second without drawing, so a page that comes back is right within a second.
  let timeout = 0;
  const perSecond = () => !ctx.active() || (s.seconds === true && SECONDS_STYLES.includes(style)) || (style === 'timer' && timer.state(Date.now()).state === 'running');
  const schedule = () => {
    clearTimeout(timeout);
    const step = ctx.mini ? MINUTE : perSecond() ? 1000 : MINUTE;
    timeout = setTimeout(tick, step - (Date.now() % step) + 5);
  };
  const tick = () => {
    if (dead) return;
    if (ctx.active()) {
      render();
      if (wantBattery && Date.now() - batteryAt >= MINUTE) refreshBattery();
    }
    schedule();
  };

  const onClick = (e) => {
    const t = e.target.closest('[data-timer]');
    if (!t || ctx.mini) return;
    if (t.dataset.timer === 'toggle') timer.tap(Date.now());
    else timer.pick(Number(t.dataset.timer), Date.now());
    render();
    schedule();
  };
  body.addEventListener('click', onClick);

  let frame = 0;
  const ro = new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (ctx.active()) render(); }); });
  ro.observe(cell);
  tick();
  const offWarm = ctx.onWarm?.(render); // drawn before the page shows, not when its next second comes

  return () => {
    dead = true;
    offWarm?.();
    clearTimeout(timeout);
    cancelAnimationFrame(frame);
    ro.disconnect();
    body.removeEventListener('click', onClick);
  };
}
