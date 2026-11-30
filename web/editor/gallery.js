// Add Widget: a sheet with one card per widget type, each with a live miniature (the widget at its default
// size, drawn by frame.html with the sample bridge, cropped to its cell and scaled), its name and description.
// The miniatures are unmounted and their frames removed when the sheet closes.

// Settings a miniature needs to show something real (the weather widget has no place by default).
const SAMPLE_SETTINGS = { weather: { label: 'Paris', latitude: 48.85, longitude: 2.35 } };

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Mounts a miniature of a `type` widget, `w` × `h` cells with `settings`, in `pv` once its frame has loaded. Returns its unmount. */
export function miniature(ed, pv, type, w, h, settings) {
  const { width, height } = ed.state.device;
  const iframe = el('iframe', 'mini');
  iframe.tabIndex = -1;
  iframe.title = '';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.width = width + 'px';
  iframe.style.height = height + 'px';
  iframe.src = 'frame.html?mini';
  iframe.addEventListener('load', () => {
    const frame = iframe.contentWindow.frame;
    frame.render({ widgets: [{ id: 'mini', type, x: 0, y: 0, w, h, settings }] });
    const r = frame.cellRect();
    if (!r) return;
    // Fit the cell inside the preview box, centred.
    const k = Math.min(pv.clientWidth / r.width, pv.clientHeight / r.height) * 0.9;
    const x = (pv.clientWidth - r.width * k) / 2 - r.left * k;
    const y = (pv.clientHeight - r.height * k) / 2 - r.top * k;
    iframe.style.transform = 'translate(' + x + 'px, ' + y + 'px) scale(' + k + ')';
    iframe.classList.add('ready');
  });
  pv.appendChild(iframe);
  return () => { try { iframe.contentWindow.frame.destroy(); } catch (e) { /* not loaded yet */ } iframe.remove(); };
}

export function openGallery(ed) {
  if (document.querySelector('.sheet')) return;
  const opener = document.activeElement;
  const scrim = el('div', 'scrim');
  const sheet = el('div', 'sheet mat');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'sheet-title');
  const header = el('header');
  const title = el('h2', '', 'Add Widget');
  title.id = 'sheet-title';
  const cancel = el('button', 'tb', 'Cancel');
  cancel.type = 'button';
  header.append(title, cancel);
  const gallery = el('div', 'gallery');
  sheet.append(header, gallery);
  document.body.append(scrim, sheet);

  const unmounts = [];
  const close = () => {
    for (const u of unmounts) u();
    scrim.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey, true);
    if (opener && opener.focus) opener.focus();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    // Keep Tab inside the sheet.
    if (e.key === 'Tab') {
      const items = sheet.querySelectorAll('button');
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener('keydown', onKey, true);
  scrim.addEventListener('click', close);
  cancel.addEventListener('click', close);

  for (const entry of ed.state.catalog) {
    const m = entry.manifest;
    const card = el('button', 'card');
    card.type = 'button';
    const pv = el('div', 'pv');
    card.append(pv, el('div', 'n', m.name), el('div', 'd', m.description || ''));
    card.addEventListener('click', () => { close(); ed.addWidget(entry.type); });
    gallery.appendChild(card);
    const size = m.defaultSize || { w: 4, h: 2 };
    unmounts.push(miniature(ed, pv, entry.type, size.w, size.h, Object.assign(ed.defaultSettings(m), SAMPLE_SETTINGS[entry.type])));
  }
  const firstCard = gallery.querySelector('.card');
  if (firstCard) firstCard.focus();
}
