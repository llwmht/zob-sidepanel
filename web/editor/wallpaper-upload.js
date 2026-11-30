// Your own wallpaper: the picked image is scaled to cover the tablet's screen, encoded as JPEG 0.92 and sent
// as raw bytes to PUT /wallpaper (the device keeps one file, at most 3 MiB, JPEG only).

export const MAX_WALLPAPER = 3 * 1024 * 1024;

/** The draw box that covers a sw x sh screen with an iw x ih image, keeping its aspect and centred. */
export function coverSize(iw, ih, sw, sh) {
  const k = Math.max(sw / iw, sh / ih);
  const w = iw * k, h = ih * k;
  return { w, h, x: (sw - w) / 2, y: (sh - h) / 2 };
}

/** The screen in real pixels: /api/device gives CSS px (dp) and the density. */
export function uploadSize(device) {
  const k = device.density > 0 ? device.density : 1;
  return { width: Math.round(device.width * k), height: Math.round(device.height * k) };
}

/** Sends a JPEG blob; resolves {ok, message} (and paired: false on 401). */
export function sendWallpaper(blob, fetchFn) {
  const opts = { method: 'PUT', headers: { 'Content-Type': 'image/jpeg', 'X-Sidepanel': '1' }, body: blob, credentials: 'same-origin' };
  return fetchFn('/wallpaper', opts).then((res) => {
    if (res.status === 204 || res.status === 200) return { ok: true, message: 'Wallpaper uploaded' };
    if (res.status === 413) return { ok: false, message: 'Image too large' };
    if (res.status === 415) return { ok: false, message: 'Not a JPEG image' };
    if (res.status === 401) return { ok: false, paired: false, message: 'Not paired' };
    return { ok: false, message: 'Upload failed (HTTP ' + res.status + ')' };
  }, () => ({
    // The device answers 413 before reading a big body, which the browser may report as a network error.
    ok: false, message: blob.size > MAX_WALLPAPER ? 'Image too large' : 'Cannot reach the tablet',
  }));
}

/** Decodes an image file; resolves null when the browser cannot read it. */
function decode(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

/** Scales `file` to cover the screen of `device` (from /api/device), encodes it and sends it. */
export function uploadWallpaper(file, device) {
  const screen = uploadSize(device);
  return decode(file).then((img) => {
    if (!img || !img.naturalWidth) return { ok: false, message: 'This image cannot be read' };
    const canvas = document.createElement('canvas');
    canvas.width = screen.width;
    canvas.height = screen.height;
    const c = coverSize(img.naturalWidth, img.naturalHeight, screen.width, screen.height);
    canvas.getContext('2d').drawImage(img, c.x, c.y, c.w, c.h);
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92)).then((blob) =>
      (blob ? sendWallpaper(blob, (url, opts) => fetch(url, opts)) : { ok: false, message: 'This image cannot be read' }));
  });
}
