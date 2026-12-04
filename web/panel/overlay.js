// One reader overlay at a time over the panel: while it is open the rotation is held and onChange(true) lets the panel disable the swipe edges.
// Left untouched for 5 minutes it closes by itself, so a forgotten reader cannot hold the rotation forever.

const IDLE_MS = 5 * 60 * 1000;

export function createOverlay({ host, rotation, onChange = () => {}, now = Date.now }) {
  let current = null;
  let touchedAt = 0;

  function close() {
    if (!current) return;
    const el = current;
    current = null;
    if (el.parentNode === host) host.removeChild(el);
    host.hidden = true;
    rotation.hold(false);
    onChange(false);
  }

  function open(el) {
    close();
    current = el;
    touchedAt = now();
    host.appendChild(el);
    host.hidden = false;
    rotation.hold(true);
    onChange(true);
    return () => { if (current === el) close(); };
  }

  return {
    open,
    close,
    isOpen: () => current !== null,
    touch: () => { touchedAt = now(); },
    /** Call every second or so: closes after IDLE_MS without a touch. */
    tick: () => { if (current && now() - touchedAt >= IDLE_MS) close(); },
  };
}
