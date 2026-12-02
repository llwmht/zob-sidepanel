// Generated wallpapers in the style of the owner's references: dark ground, one luminous subject.
// Drawn on a canvas at the tablet's resolution: no licence, no network. The seed shapes each variant (curves, sizes,
// a mirror, the colours), so Shuffle shows a different wallpaper every time.

export const WALLPAPER_NAMES = ['strands', 'chrome', 'bloom', 'frames'];

/** Seeded generator of numbers in [0, 1) (a 32-bit LCG): the same seed draws the same wallpaper. */
export function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
const lerp = (a, b, t) => a + (b - a) * t;
const lerpP = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

// Thin lines fanned between two S-curves, cyan to deep blue (first reference).
function strands(g, w, h, r, v) {
  const j = (x) => x + (v() - .5) * .34; // each control point moves by up to a sixth of the screen
  const A = [[-.05, j(1.05)], [j(.25), j(-.05)], [j(.62), j(1.25)], [1.05, j(.02)]];
  const B = [[-.05, j(.45)], [j(.32), j(1.1)], [j(.52), j(-.25)], [1.05, j(.75)]];
  const N = 48 + Math.floor(v() * 33), twist = .05 + v() * .1;
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i <= N; i++) {
    const t = i / N, tw = Math.sin(t * Math.PI) * twist * (r() * .3 + .85);
    const p = A.map((a, k) => lerpP(a, B[k], t)).map(([x, y], k) => [x * w, (y + (k % 2 ? tw : -tw)) * h]);
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, `hsla(${lerp(175, 200, t)}, 100%, ${lerp(55, 45, t)}%, .75)`);
    grad.addColorStop(.55, `hsla(${lerp(195, 228, t)}, 100%, 50%, .8)`);
    grad.addColorStop(1, `hsla(232, 100%, ${lerp(48, 30, t)}%, .75)`);
    g.strokeStyle = grad; g.lineWidth = 1.2 + (i % 8 === 0 ? 1 : 0);
    g.beginPath(); g.moveTo(...p[0]); g.bezierCurveTo(...p[1], ...p[2], ...p[3]); g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
}

// A glossy liquid tube with iridescent fringes and white specular streaks (second reference).
function chrome(g, w, h, r, v) {
  const tube = (pts, width) => {
    const path = () => { g.beginPath(); g.moveTo(pts[0][0] * w, pts[0][1] * h); g.bezierCurveTo(pts[1][0] * w, pts[1][1] * h, pts[2][0] * w, pts[2][1] * h, pts[3][0] * w, pts[3][1] * h); };
    const m = Math.max(w, h);
    g.lineCap = 'round';
    g.filter = `blur(${m * .02}px)`; g.strokeStyle = 'rgba(40,60,120,.5)'; g.lineWidth = width * m * 1.3; path(); g.stroke();
    g.filter = 'none'; g.strokeStyle = '#07070b'; g.lineWidth = width * m; path(); g.stroke();
    const hues = [[200, 100, 60], [285, 90, 60], [20, 100, 58], [190, 100, 70], [320, 95, 62]];
    g.globalCompositeOperation = 'screen';
    hues.forEach(([hh, s, l], j) => {
      g.save(); g.translate((r() - .5) * width * m * .5, (r() - .5) * width * m * .5);
      g.filter = `blur(${m * (.0015 + j * .001)}px)`;
      g.strokeStyle = `hsla(${hh}, ${s}%, ${l}%, .5)`; g.lineWidth = width * m * (.7 - j * .13); path(); g.stroke(); g.restore();
    });
    g.globalCompositeOperation = 'source-over';
    g.save(); g.translate(-width * m * .12, -width * m * .18);
    g.filter = `blur(${m * .0015}px)`; g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = width * m * .045; path(); g.stroke();
    g.filter = `blur(${m * .006}px)`; g.strokeStyle = 'rgba(190,235,255,.35)'; g.lineWidth = width * m * .16; path(); g.stroke();
    g.restore();
    // Dark core: liquid glass reads as glass because its middle is darker than its rims.
    g.filter = `blur(${m * .006}px)`; g.strokeStyle = 'rgba(5,5,10,.7)'; g.lineWidth = width * m * .28; path(); g.stroke();
    g.save(); g.translate(width * m * .14, width * m * .1);
    g.filter = `blur(${m * .001}px)`; g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = width * m * .02; path(); g.stroke();
    g.restore(); g.filter = 'none';
  };
  const j = ([x, y]) => [x + (v() - .5) * .3, y + (v() - .5) * .4];
  tube([[-.05, .25], [.35, -.1], [.3, 1.0], [.72, .62]].map(j), .09 * (.775 + v() * .45));
  tube([[.55, .95], [.75, .3], [1.0, .9], [1.08, .25]].map(j), .06 * (.775 + v() * .45));
}

// Two red glossy petals with layered rims and a soft specular arc (third reference).
function bloom(g, w, h, r, v) {
  const m = Math.max(w, h);
  const petal = (cx, cy, rad, rot) => {
    g.save(); g.translate(cx, cy); g.rotate(rot); g.scale(1, .78);
    const fill = g.createRadialGradient(-rad * .25, 0, rad * .1, 0, 0, rad);
    fill.addColorStop(0, '#120004'); fill.addColorStop(.7, '#6a0018'); fill.addColorStop(.92, '#c4002f'); fill.addColorStop(1, '#ff2d55');
    g.fillStyle = fill; g.beginPath(); g.arc(0, 0, rad, 0, Math.PI * 2); g.fill();
    [['#ff3b1f', .985, .012], ['#ff1f6b', .94, .02], ['#e0002e', .88, .01]].forEach(([c, k, lw]) => {
      g.filter = `blur(${m * .003}px)`; g.strokeStyle = c; g.globalAlpha = .85; g.lineWidth = m * lw;
      g.beginPath(); g.arc(rad * (1 - k) * .6, 0, rad * k, -1.2, 1.2); g.stroke();
    });
    g.filter = `blur(${m * .004}px)`; g.globalAlpha = .55; g.strokeStyle = '#ffd9d2'; g.lineWidth = m * .006;
    g.beginPath(); g.arc(-rad * .05, 0, rad * .72, -.75, .55); g.stroke();
    g.restore(); g.filter = 'none'; g.globalAlpha = 1;
  };
  const vv = (x, k) => x + (v() - .5) * k;
  petal(w * vv(.08, .16), h * vv(.3, .3), h * .62 * vv(1, .4), vv(-.25, .8));
  petal(w * vv(.95, .16), h * vv(.92, .2), h * .55 * vv(1, .4), Math.PI + vv(-.35, .8));
}

// Lit rounded frames with spectral highlights on the curves (fourth reference, turned sideways).
function frames(g, w, h, r, v) {
  const m = Math.max(w, h);
  const rr = (x, y, ww, hh, rad) => { g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + ww, y, x + ww, y + hh, rad); g.arcTo(x + ww, y + hh, x, y + hh, rad); g.arcTo(x, y + hh, x, y, rad); g.arcTo(x, y, x + ww, y, rad); g.closePath(); };
  const n = 2 + Math.floor(v() * 3), gap = .025, bw = (.92 - gap * (n - 1)) / n, bh = .76 + v() * .16, by = (1 - bh) / 2;
  const boxes = Array.from({ length: n }, (_, i) => [.04 + i * (bw + gap), by, bw, bh]);
  const shift = (v() - .5) * .6;
  boxes.forEach(([x, y, ww, hh], i) => {
    const X = x * w, Y = y * h, W = ww * w, H = hh * h, R = m * .06;
    g.filter = `blur(${m * .012}px)`; g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = m * .02; rr(X, Y, W, H, R); g.stroke();
    g.filter = `blur(${m * .0012}px)`; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = m * .003; rr(X, Y, W, H, R); g.stroke();
    // Spectral bands hugging the frame, offset per box.
    const sp = g.createLinearGradient(X, Y, X + W, Y + H);
    const off = ((i * .15 + shift) % .45 + .45) % .45;
    [[0, '#00000000'], [.12 + off * .3, '#3a7bff'], [.2 + off * .3, '#ffd23f'], [.28 + off * .3, '#ff5a1f'], [.36 + off * .3, '#00000000'],
     [.62, '#00000000'], [.7, '#ff3fb4'], [.78, '#2fd6ff'], [.86, '#00000000'], [1, '#00000000']].forEach(([s, c]) => sp.addColorStop(Math.min(1, s), c));
    g.globalCompositeOperation = 'lighter'; g.filter = `blur(${m * .003}px)`;
    g.strokeStyle = sp; g.lineWidth = m * .012; rr(X + m * .006, Y + m * .006, W - m * .012, H - m * .012, R * .9); g.stroke();
    g.globalCompositeOperation = 'source-over';
    // Dark inside so the frame reads as raised.
    g.filter = `blur(${m * .01}px)`; g.fillStyle = 'rgba(0,0,0,.85)'; rr(X + m * .02, Y + m * .02, W - m * .04, H - m * .04, R * .7); g.fill();
  });
  g.filter = 'none';
}

const WALLPAPERS = { strands, chrome, bloom, frames };

/** A wallpaper canvas of w x h device pixels; deterministic for a given name and seed, grain included.
 * `doc` is the document to draw with (defaults to the global one). */
export function makeWallpaper(name, w, h, seed, doc) {
  const c = (doc || document).createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const r = rng(seed === undefined ? 7 : seed);
  // v draws the variant: seed 7 (the default) keeps every choice in the middle, which is the reference picture.
  const v = seed === undefined || seed === 7 ? () => .5 : r;
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  // Every other seed draws a variant: mirrored or not on each axis, then in its own colours (a third keep the reference's).
  const fx = v() < .5, fy = v() < .5, k = v(), hue = Math.abs(k - .5) < .17 ? 0 : 30 + Math.floor(k * 300);
  g.save(); g.translate(fx ? w : 0, fy ? h : 0); g.scale(fx ? -1 : 1, fy ? -1 : 1);
  (WALLPAPERS[name] || strands)(g, w, h, r, v);
  g.restore();
  if (hue) { g.filter = `hue-rotate(${hue}deg)`; g.drawImage(c, 0, 0); g.filter = 'none'; }
  // Fine grain so dark gradients don't band on the tablet's panel.
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 4; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  return c;
}
