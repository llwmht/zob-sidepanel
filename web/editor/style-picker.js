// The style picker: one live thumbnail per option of a widget's `style` choice (a `choice` with `preview`),
// drawn by frame.html like the Add Widget miniatures. The thumbnails stay mounted across inspector redraws
// while pickerKey is unchanged, so an undo or a field edit does not reload eight frames.
import { miniature } from './gallery.js';

let mount = null; // { key, node, mark(value), onPick, unmounts }

/** What the thumbnails depend on besides the style: the widget, its size and every other setting. */
export function pickerKey(widget, settings) {
  const { style, ...rest } = settings;
  const sorted = Object.fromEntries(Object.keys(rest).sort().map((k) => [k, rest[k]]));
  return widget.id + '|' + widget.w + '×' + widget.h + '|' + JSON.stringify(sorted);
}

function build(ed, widget, key, spec) {
  const settings = Object.assign(ed.defaultSettings(ed.manifestOf(widget.type)), widget.settings);
  const node = document.createElement('div');
  node.className = 'box picker';
  const grid = document.createElement('div');
  grid.className = 'picks';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', spec.label);
  node.appendChild(grid);
  const m = { key, node, onPick: null, unmounts: [] };
  const buttons = spec.options.map(([value, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pick';
    b.id = 'style-' + value;
    const pv = document.createElement('span');
    pv.className = 'pv';
    const name = document.createElement('span');
    name.textContent = label;
    b.append(pv, name);
    b.addEventListener('click', () => { m.onPick(value); m.mark(value); });
    grid.appendChild(b);
    m.unmounts.push(miniature(ed, pv, widget.type, widget.w, widget.h, Object.assign({}, settings, { style: value })));
    return [value, b];
  });
  m.mark = (current) => {
    for (const [value, b] of buttons) {
      b.classList.toggle('on', value === current);
      b.setAttribute('aria-pressed', String(value === current));
    }
  };
  // Two per row: left and right step by one, up and down by a row.
  grid.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }[e.key];
    const i = buttons.findIndex(([, b]) => b === document.activeElement);
    if (!step || i < 0) return;
    e.preventDefault();
    buttons[Math.max(0, Math.min(buttons.length - 1, i + step))][1].focus();
  });
  return m;
}

/**
 * The picker's box for `widget`, its thumbnails showing `current`. The same `key` as the mounted picker returns
 * the mounted node (its frames keep running); another key builds a new one. `onPick(value)` saves a pick.
 */
export function stylePicker(ed, widget, key, spec, current, onPick) {
  if (mount && mount.key !== key) destroyPicker();
  if (!mount) mount = build(ed, widget, key, spec);
  mount.onPick = onPick;
  mount.mark(current);
  return mount.node;
}

/** Unmounts the thumbnails' widgets and removes their frames. */
export function destroyPicker() {
  if (!mount) return;
  for (const u of mount.unmounts) u();
  mount.node.remove();
  mount = null;
}
