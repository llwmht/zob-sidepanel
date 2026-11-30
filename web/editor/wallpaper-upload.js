// Your own wallpaper: the picked image is scaled to cover the tablet's screen, encoded as JPEG (0.92, lower
// for a busy photo that would not fit) and sent as raw bytes to PUT /wallpaper (one file, at most 3 MiB).

export const MAX_WALLPAPER = 3 * 1024 * 1024;
export const QUALITIES = [0.92, 0.85, 0.75];

/**
 * The first encoding of `encode(quality)` (a Promise of a Blob or null) that fits in `max` bytes, best
 * quality first; the last one tried when none fits, null when the browser cannot encode.
 */
export function encodeToFit(encode, max = MAX_WALLPAPER, qualities = QUALITIES) {
  const attempt = (i) => encode(qualities[i]).then((blob) =>
    (blob && blob.size > max && i + 1 < qualities.length ? attempt(i + 1) : blob));
  return attempt(0);
}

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
    return encodeToFit((q) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', q))).then((blob) => {
      if (!blob) return { ok: false, message: 'This image cannot be read' };
      if (blob.size > MAX_WALLPAPER) return { ok: false, message: 'Image too large' };
      return sendWallpaper(blob, (url, opts) => fetch(url, opts));
    });
  });
}
