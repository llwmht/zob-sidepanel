// One reader overlay at a time over the panel: while it is open the rotation is held and onChange(true) lets the panel disable the swipe edges.

export function createOverlay({ host, rotation, onChange = () => {} }) {
  let current = null;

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
    host.appendChild(el);
    host.hidden = false;
    rotation.hold(true);
    onChange(true);
    return () => { if (current === el) close(); };
  }

  return { open, close, isOpen: () => current !== null };
}
