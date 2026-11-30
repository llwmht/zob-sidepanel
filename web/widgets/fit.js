// Scales a widget's base font size with its cell, so the same widget reads well at any size.
// minVmin (optional): floor in vmin, for widgets whose body text must stay legible in small cells.
export function fitText(cell, el, ratio, minVmin) {
  const apply = () => {
    const floor = minVmin ? Math.min(window.innerWidth, window.innerHeight) * minVmin / 100 : 0;
    el.style.fontSize = Math.max(8, floor, Math.min(cell.clientHeight, cell.clientWidth * 0.6) * ratio) + 'px';
  };
  apply();
  const ro = new ResizeObserver(apply);
  ro.observe(cell);
  return () => ro.disconnect();
}
