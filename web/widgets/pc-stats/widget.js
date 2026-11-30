// PC stats: CPU / GPU / RAM tiles and a 5-minute temperature chart. Data comes from the app
// (`pc.state`, docs/bridge.md); the widget only polls while it is on screen.
import { fitText } from '../fit.js';
import { pcView, pollWhileActive, isBridgeUnavailable } from '../pc-shared.js';
import { level, formatTemp, formatGB, cpuNote, sparkPath } from './format.js';

const POLL_MS = 2000;
const SVG = 'http://www.w3.org/2000/svg';
const CHART_W = 300;
const CHART_H = 80;
const CHART_RANGE = [20, 100];
const LOAD_RANGE = [0, 100];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function tile(label) {
  const box = el('div', 'pcs-tile');
  const main = el('div', 'pcs-main w-big w-strong');
  const sub = el('div', 'pcs-sub w-muted');
  const note = el('div', 'pcs-note w-warn');
  box.append(el('div', 'pcs-label w-muted', label), main, sub, note);
  return { box, main, sub, note };
}

function line(cls) {
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('class', 'pcs-line ' + cls);
  p.setAttribute('vector-effect', 'non-scaling-stroke');
  return p;
}

export function mount(cell, ctx) {
  const root = el('div', 'w pcs');
  cell.appendChild(root);
  const unfit = fitText(cell, root, 0.05, 2.2);
  const cpuWarn = Number(ctx.settings && ctx.settings.cpuTempWarn) || 85;
  const gpuWarn = Number(ctx.settings && ctx.settings.gpuTempWarn) || 80;

  const title = el('div', 'w-title', 'PC');
  const message = el('div', 'pcs-message w-muted', 'Loading…');
  const body = el('div', 'pcs-body');
  const tiles = el('div', 'pcs-tiles');
  const cpu = tile('CPU');
  const gpu = tile('GPU');
  const ram = tile('Memory');
  tiles.append(cpu.box, gpu.box, ram.box);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'pcs-chart');
  svg.setAttribute('viewBox', '0 0 ' + CHART_W + ' ' + CHART_H);
  svg.setAttribute('preserveAspectRatio', 'none');
  const cpuLine = line('pcs-cpu');
  const gpuLine = line('pcs-gpu');
  const cpuLoadLine = line('pcs-cpu pcs-load');
  const gpuLoadLine = line('pcs-gpu pcs-load');
  svg.append(cpuLoadLine, gpuLoadLine, cpuLine, gpuLine);
  const legend = el('div', 'pcs-legend w-muted');
  legend.append(el('span', 'pcs-key pcs-cpu-key', 'CPU °C'), el('span', 'pcs-key pcs-gpu-key', 'GPU °C'), el('span', 'w-tertiary', 'Dashed: load, last 5 min'));
  body.append(tiles, svg, legend);
  root.append(title, message, body);
  body.hidden = true;

  // "72 °C" -> 72 with a small unit; a lone "—" stays as it is.
  const setValue = (t, text) => {
    const [num, unit] = text.split(' ');
    t.main.textContent = num;
    if (unit) t.main.appendChild(el('small', 'pcs-unit w-muted', unit));
  };
  const paint = (t, temp, warn, load) => {
    setValue(t, formatTemp(temp));
    t.main.className = 'pcs-main w-big w-strong pcs-' + level(temp, warn);
    t.sub.textContent = typeof load === 'number' ? Math.round(load) + ' %' : '';
  };

  const render = (state) => {
    const v = pcView(state);
    const s = v.kind === 'ok' ? state.stats : null;
    title.textContent = (v.kind === 'ok' && state.name) || 'PC';
    const text = v.kind === 'ok' && !s ? 'No data' : v.message || '';
    message.hidden = !text;
    body.hidden = !s;
    message.textContent = text;
    if (!s) return;
    paint(cpu, s.cpu.tempC, cpuWarn, s.cpu.load);
    cpu.note.textContent = cpuNote(s);
    if (s.gpu) paint(gpu, s.gpu.tempC, gpuWarn, s.gpu.load);
    else { setValue(gpu, '—'); gpu.main.className = 'pcs-main w-big w-strong'; gpu.sub.textContent = ''; }
    // Used on the big line and the total below, like the load under CPU / GPU: "14.5 / 25.9 GB" didn't fit.
    setValue(ram, formatGB(s.ram.usedGB));
    ram.sub.textContent = 'of ' + formatGB(s.ram.totalGB);
    const h = s.history || {};
    cpuLine.setAttribute('d', sparkPath(h.cpuTemp || [], CHART_W, CHART_H, CHART_RANGE));
    gpuLine.setAttribute('d', sparkPath(h.gpuTemp || [], CHART_W, CHART_H, CHART_RANGE));
    cpuLoadLine.setAttribute('d', sparkPath(h.cpuLoad || [], CHART_W, CHART_H, LOAD_RANGE));
    gpuLoadLine.setAttribute('d', sparkPath(h.gpuLoad || [], CHART_W, CHART_H, LOAD_RANGE));
  };

  let stop = () => {};
  stop = pollWhileActive(ctx, POLL_MS, async () => {
    try {
      render(await ctx.bridge.call('pc.state'));
    } catch (e) {
      if (isBridgeUnavailable(e)) {
        // Editor preview in a desktop browser: no app, so a placeholder.
        stop();
        root.textContent = '';
        root.appendChild(el('div', 'w-muted', 'PC stats (shows on the device)'));
        return;
      }
      render({ online: false, error: 'PC unavailable' });
    }
  });
  return () => { stop(); unfit(); };
}
