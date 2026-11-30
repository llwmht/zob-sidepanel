import { fitText } from '../fit.js';
import { batteryLine } from './format.js';

const pad = (n) => String(n).padStart(2, '0');
const BATTERY_MS = 60000;

export function mount(cell, ctx) {
  const seconds = ctx.settings.seconds === true;
  const showDate = ctx.settings.date !== false;
  const showBattery = ctx.settings.battery === true;

  const root = document.createElement('div');
  root.className = 'w ck';
  const date = document.createElement('div');
  date.className = 'ck-date w-muted';
  const time = document.createElement('div');
  time.className = 'w-big';
  const battery = document.createElement('div');
  battery.className = 'ck-line w-muted';
  root.append(date, time, battery);
  cell.appendChild(root);

  const tick = () => {
    const now = new Date();
    time.textContent = pad(now.getHours()) + ':' + pad(now.getMinutes()) + (seconds ? ':' + pad(now.getSeconds()) : '');
    date.textContent = showDate ? now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  };
  tick();
  const timer = setInterval(tick, 1000);

  // The bridge is missing in a desktop browser (editor preview): the line stays empty.
  const refreshBattery = async () => {
    try { battery.textContent = batteryLine(await ctx.bridge.call('battery')); } catch (e) { battery.textContent = ''; }
  };
  let batteryTimer = null;
  if (showBattery) { refreshBattery(); batteryTimer = setInterval(refreshBattery, BATTERY_MS); }

  const unfit = fitText(cell, root, seconds ? 0.32 : 0.42);
  return () => { clearInterval(timer); clearInterval(batteryTimer); unfit(); };
}
