// Generated wallpapers in the style of the owner's references: dark ground, one luminous subject.
// Drawn on a canvas at the tablet's resolution: no licence, no network. The seed shapes each variant (curves, sizes,
// a mirror, the colours), so Shuffle shows a different wallpaper every time.

export const WALLPAPER_NAMES = ['strands', 'chrome', 'bloom', 'frames', 'orbs', 'dunes', 'rings', 'prism', 'waves', 'horizon', 'nebula',
  'shards', 'lines', 'aurora', 'mesh', 'ribbon', 'lava', 'caustics'];
/** The wallpapers that move, and how: drawn once, then the glass shader ripples them on the GPU (Glass.setWarp).
 * ax, ay: the ripple's reach as a share of the width and height; k: waves across the screen; speed: radians a second. */
export const ANIMATED = {
  aurora: { ax: .012, ay: .05, k: 1.4, speed: .45 },
  mesh: { ax: .06, ay: .06, k: .6, speed: .25 },
  ribbon: { ax: .01, ay: .06, k: 1.1, speed: .35 },
  lava: { ax: .04, ay: .07, k: .8, speed: .2 },
  caustics: { ax: .02, ay: .02, k: 2.2, speed: .6 },
};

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

// Glossy dark spheres with coloured rims and a specular arc, the larger in front.
function orbs(g, w, h, r, v) {
  const m = Math.max(w, h), n = 3 + Math.floor(v() * 3), hue = 210 + (v() - .5) * 80;
  const REF = [[.72, .38, .16], [.2, .7, .1], [.45, .2, .06], [.88, .82, .07], [.1, .18, .045]];
  const list = REF.slice(0, n).map(([x, y, R]) => ({ x: w * (x + (v() - .5) * .3), y: h * (y + (v() - .5) * .3), R: m * R * (.7 + v() * .6) })).sort((a, b) => a.R - b.R);
  for (const o of list) {
    g.filter = `blur(${m * .02}px)`; g.fillStyle = `hsla(${hue + 40}, 100%, 50%, .35)`;
    g.beginPath(); g.arc(o.x, o.y, o.R * 1.08, 0, 7); g.fill();
    const body = g.createRadialGradient(o.x - o.R * .35, o.y - o.R * .4, o.R * .05, o.x, o.y, o.R);
    body.addColorStop(0, `hsl(${hue}, 80%, 32%)`); body.addColorStop(.6, `hsl(${hue + 20}, 90%, 8%)`);
    body.addColorStop(.93, `hsl(${hue + 40}, 100%, 28%)`); body.addColorStop(1, `hsl(${hue + 60}, 100%, 62%)`);
    g.filter = 'none'; g.fillStyle = body; g.beginPath(); g.arc(o.x, o.y, o.R, 0, 7); g.fill();
    g.filter = `blur(${m * .002}px)`; g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = o.R * .05;
    g.beginPath(); g.arc(o.x, o.y, o.R * .8, -2.6, -1.6); g.stroke();
  }
  g.filter = 'none';
}

// Night dunes, layer behind layer, each crest lit by a low warm glow.
function dunes(g, w, h, r, v) {
  const hue = 20 + (v() - .5) * 40, sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#000'); sky.addColorStop(.42, `hsl(${hue + 290}, 60%, 6%)`); sky.addColorStop(.6, `hsl(${hue + 330}, 80%, 22%)`); sky.addColorStop(.7, `hsl(${hue}, 90%, 30%)`);
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 5; k++) {
    const y0 = h * (.5 + k * .1), amp = h * (.05 + v() * .06), f = 1 + k * .45 + v(), ph = k * 1.9 + v() * 6.3, pts = [];
    for (let x = 0; x <= w + 1; x += w / 80) { const u = x / w; pts.push([x, y0 + Math.sin(u * f * Math.PI + ph) * amp + Math.sin(u * 7 + ph * 2) * amp * .2]); }
    g.beginPath(); g.moveTo(0, h); pts.forEach(([x, y]) => g.lineTo(x, y)); g.lineTo(w, h); g.closePath();
    const fill = g.createLinearGradient(0, y0 - amp, 0, h);
    fill.addColorStop(0, `hsl(${hue + k * 8}, 55%, ${9 - k * 1.4}%)`); fill.addColorStop(1, '#000');
    g.fillStyle = fill; g.fill();
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = `hsla(${hue + k * 12}, 100%, ${66 - k * 7}%, ${1 - k * .15})`;
    g.filter = `blur(${h * .012}px)`; g.lineWidth = Math.max(2, h * .014); g.stroke();
    g.filter = `blur(${h * .0015}px)`; g.lineWidth = Math.max(1, h * .004); g.stroke(); g.filter = 'none';
  }
}

// Thin neon rings around a point off the screen's centre, fading round each circle.
function rings(g, w, h, r, v) {
  const m = Math.max(w, h), cx = w * (.15 + v() * .7), cy = h * (.25 + v() * .9), n = 14 + Math.floor(v() * 10), hue = 190 + (v() - .5) * 80;
  g.globalCompositeOperation = 'lighter';
  for (const blur of [m * .006, 0]) {
    g.filter = blur ? `blur(${blur}px)` : 'none';
    for (let i = 0; i < n; i++) {
      const R = m * (.07 + i * .034), gr = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      gr.addColorStop(0, `hsla(${hue}, 100%, 60%, 0)`); gr.addColorStop(.5, `hsla(${hue + i * 6}, 100%, 62%, ${.6 - i * .018})`);
      gr.addColorStop(1, `hsla(${hue + 70}, 100%, 60%, 0)`);
      g.strokeStyle = gr; g.lineWidth = Math.max(1, m * (blur ? .006 : .002)); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
    }
  }
  g.filter = 'none'; g.globalCompositeOperation = 'source-over';
}

// A white beam meets a point and opens into a fan of spectral rays.
function prism(g, w, h, r, v) {
  const m = Math.max(w, h), px = w * (.3 + v() * .25), py = h * (.5 + (v() - .5) * .35), tilt = (v() - .5) * .5, spread = .3 + v() * .3;
  g.globalCompositeOperation = 'lighter';
  for (const blur of [m * .01, m * .0015]) {
    g.filter = `blur(${blur}px)`;
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = m * .004;
    g.beginPath(); g.moveTo(-10, py - (px + 10) * Math.tan(tilt - .3)); g.lineTo(px, py); g.stroke();
    for (let i = 0; i < 48; i++) {
      const s = i / 47, a = tilt + (s - .5) * spread;
      g.strokeStyle = `hsla(${s * 290}, 100%, 60%, .3)`; g.lineWidth = m * .007;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * w * 1.3, py + Math.sin(a) * w * 1.3); g.stroke();
    }
  }
  g.filter = 'none'; g.globalCompositeOperation = 'source-over';
  const glow = g.createRadialGradient(px, py, 0, px, py, m * .05);
  glow.addColorStop(0, 'rgba(255,255,255,.9)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow; g.fillRect(px - m * .05, py - m * .05, m * .1, m * .1);
}

// Deep translucent waves stacked to the bottom, each with a lit crest.
function waves(g, w, h, r, v) {
  const hue = 230 + (v() - .5) * 60;
  for (let k = 0; k < 6; k++) {
    const y0 = h * (.3 + k * .11), amp = h * (.04 + v() * .05), f = .8 + k * .3 + v() * .8, ph = k * 1.3 + v() * 6.3, pts = [];
    for (let x = 0; x <= w + 1; x += w / 80) pts.push([x, y0 + Math.sin(x / w * f * 6.28 + ph) * amp]);
    g.beginPath(); g.moveTo(0, h); pts.forEach(([x, y]) => g.lineTo(x, y)); g.lineTo(w, h); g.closePath();
    const gr = g.createLinearGradient(0, y0 - amp, 0, y0 + h * .3);
    gr.addColorStop(0, `hsla(${hue + k * 12}, 90%, ${40 - k * 5}%, .92)`); gr.addColorStop(1, `hsla(${hue + k * 12}, 90%, 4%, .96)`);
    g.fillStyle = gr; g.fill();
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = `hsla(${hue + k * 12 - 20}, 100%, 75%, ${.6 - k * .08})`; g.lineWidth = Math.max(1, h * .002); g.stroke();
  }
}

// Animated (t in seconds): curtains of light that sway slowly.
function aurora(g, w, h, r, v) {
  const cols = 110, base = v() * 6.3;
  g.globalCompositeOperation = 'lighter';
  for (let b = 0; b < 3; b++) {
    const hue = [150, 175, 285][b] + (v() - .5) * 30, y0 = h * (.32 + b * .12 + (v() - .5) * .1);
    const amp = h * (.07 + v() * .06), k = 1.2 + v() * 1.6, ph = base + b * 1.7;
    for (let i = 0; i < cols; i++) {
      const u = (i + .5) / cols, x = u * w;
      const y = y0 + Math.sin(u * k * 6.28 + ph) * amp + Math.sin(u * 11 + ph * 1.7) * amp * .25;
      const len = h * (.18 + .22 * (.5 + .5 * Math.sin(i * .37 + ph * 1.3)));
      const gr = g.createLinearGradient(0, y - len, 0, y + len * .12);
      gr.addColorStop(0, `hsla(${hue + 40}, 100%, 60%, 0)`); gr.addColorStop(.8, `hsla(${hue}, 100%, 55%, .16)`); gr.addColorStop(1, `hsla(${hue}, 100%, 75%, 0)`);
      g.fillStyle = gr; g.fillRect(x - w / cols, y - len, w / cols * 2, len * 1.12);
    }
  }
  g.globalCompositeOperation = 'source-over';
}

// Animated: big soft colour fields that drift round each other over black, darker at the edges.
function mesh(g, w, h, r, v) {
  const m = Math.max(w, h), hue0 = 200 + (v() - .5) * 120;
  g.filter = `blur(${m * .07}px)`; g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6 + v() * 2, s = (.025 + v() * .03) * (i % 2 ? 1 : -1), R = m * (.17 + v() * .14);
    const cx = w * (.5 + .36 * Math.cos(a + s)), cy = h * (.5 + .36 * Math.sin(a * 1.3 + s * 1.2));
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R);
    gr.addColorStop(0, `hsla(${hue0 + i * 50}, 100%, 55%, .95)`); gr.addColorStop(1, `hsla(${hue0 + i * 50}, 100%, 40%, 0)`);
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
  }
  g.filter = 'none'; g.globalCompositeOperation = 'source-over';
  const vg = g.createRadialGradient(w / 2, h / 2, m * .18, w / 2, h / 2, m * .7);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.88)');
  g.fillStyle = vg; g.fillRect(0, 0, w, h);
}

// Animated: a silk ribbon of fine threads that twists and undulates.
function ribbon(g, w, h, r, v) {
  const N = 70, ph = v() * 6.3, amp = h * (.16 + v() * .1), hue = 200 + (v() - .5) * 80;
  const y0 = h * (.45 + (v() - .5) * .2), width = h * (.16 + v() * .1), f = 3.2 + v() * 2;
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < N; i++) {
    const s = i / (N - 1), off = (s - .5) * width;
    g.beginPath();
    for (let x = -w / 60; x <= w + w / 60; x += w / 60) {
      const u = x / w, y = y0 + Math.sin(u * f + ph) * amp + Math.sin(u * 2.1 - ph * .7) * amp * .35 + off * Math.cos(u * 3 + ph);
      if (x < 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.strokeStyle = `hsla(${hue + s * 50}, 95%, ${32 + 42 * Math.pow(Math.sin(s * Math.PI), 3)}%, .38)`;
    g.lineWidth = Math.max(1, h * .0016); g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
}

// A planet's dark limb from orbit: a thin bright atmosphere arc, a glow above it, the night side below.
function horizon(g, w, h, r, v) {
  const m = Math.max(w, h), R = m * (1.1 + v() * .5), cx = w * (.5 + (v() - .5) * .4), cy = h * (.72 + v() * .25) + R;
  const hue = 205 + (v() - .5) * 50;
  const sky = g.createRadialGradient(cx, cy, R, cx, cy, R + m * .35);
  sky.addColorStop(0, `hsla(${hue}, 100%, 55%, .55)`); sky.addColorStop(.08, `hsla(${hue + 20}, 100%, 35%, .25)`); sky.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const planet = g.createRadialGradient(cx, cy - R * .4, R * .2, cx, cy, R);
  planet.addColorStop(0, '#000'); planet.addColorStop(.97, `hsl(${hue + 10}, 60%, 6%)`); planet.addColorStop(1, `hsl(${hue}, 80%, 18%)`);
  g.fillStyle = planet; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
  g.globalCompositeOperation = 'lighter';
  for (const [blur, lw, a] of [[m * .012, m * .012, .5], [m * .002, m * .003, .9]]) {
    g.filter = `blur(${blur}px)`; g.strokeStyle = `hsla(${hue - 10}, 100%, 70%, ${a})`; g.lineWidth = lw;
    g.beginPath(); g.arc(cx, cy, R, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
  }
  g.filter = 'none'; g.globalCompositeOperation = 'source-over';
  // A sunrise point on the limb.
  const sx = cx + Math.cos(Math.PI * (1.25 + v() * .5)) * R, sy = cy + Math.sin(Math.PI * (1.25 + v() * .5)) * R;
  const sun = g.createRadialGradient(sx, sy, 0, sx, sy, m * .12);
  sun.addColorStop(0, 'rgba(255,250,235,.95)'); sun.addColorStop(.15, `hsla(${hue + 160}, 100%, 70%, .35)`); sun.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sun; g.fillRect(sx - m * .12, sy - m * .12, m * .24, m * .24);
}

// A deep-space nebula: soft coloured clouds, a dark dust lane, fine stars.
function nebula(g, w, h, r, v) {
  const m = Math.max(w, h), hue = 280 + (v() - .5) * 100;
  g.globalCompositeOperation = 'lighter';
  const clouds = [[.35, .45, .32], [.6, .55, .28], [.5, .35, .2], [.72, .4, .16], [.25, .6, .18]];
  clouds.forEach(([x, y, R], i) => {
    const cx = w * (x + (v() - .5) * .25), cy = h * (y + (v() - .5) * .25), rr = m * R * (.8 + v() * .5);
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rr);
    gr.addColorStop(0, `hsla(${hue + i * 35}, 90%, 55%, .38)`); gr.addColorStop(.5, `hsla(${hue + i * 35 + 20}, 90%, 35%, .16)`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  g.globalCompositeOperation = 'source-over';
  g.filter = `blur(${m * .03}px)`; g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = m * .05;
  g.beginPath(); g.moveTo(-w * .1, h * (.3 + v() * .4)); g.bezierCurveTo(w * .3, h * v(), w * .6, h * (.4 + v() * .5), w * 1.1, h * (.3 + v() * .4)); g.stroke();
  g.filter = 'none';
  for (let i = 0; i < 260; i++) {
    const x = r() * w, y = r() * h, s = r(), size = Math.max(.6, m * .0011 * (s < .97 ? s : 3));
    g.fillStyle = `rgba(255,255,255,${.25 + s * .6})`; g.fillRect(x, y, size, size);
  }
}

// Sharp shards of dark glass at angles, each edge catching a coloured light.
function shards(g, w, h, r, v) {
  const m = Math.max(w, h), hue = 190 + (v() - .5) * 120;
  const REF = [[.15, .2, .3, .5], [.55, .1, .35, .45], [.35, .55, .4, .4], [.75, .5, .3, .45], [.05, .65, .25, .3]];
  REF.forEach(([x, y, sw, sh], i) => {
    const X = w * (x + (v() - .5) * .15), Y = h * (y + (v() - .5) * .15), W = w * sw, H = h * sh, a = (v() - .5) * 1.2;
    g.save(); g.translate(X + W / 2, Y + H / 2); g.rotate(a);
    const pts = [[-W / 2, -H / 2 + H * .2 * v()], [W / 2, -H / 2], [W / 2 - W * .3 * v(), H / 2], [-W / 2, H / 2 - H * .1]];
    const path = () => { g.beginPath(); pts.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); };
    const fill = g.createLinearGradient(-W / 2, -H / 2, W / 2, H / 2);
    fill.addColorStop(0, `hsla(${hue + i * 25}, 60%, 14%, .85)`); fill.addColorStop(1, 'rgba(4,4,8,.92)');
    g.fillStyle = fill; path(); g.fill();
    g.globalCompositeOperation = 'lighter';
    g.filter = `blur(${m * .004}px)`; g.strokeStyle = `hsla(${hue + i * 25}, 100%, 60%, .55)`; g.lineWidth = m * .004; path(); g.stroke();
    g.filter = 'none'; g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = Math.max(1, m * .0008); path(); g.stroke();
    g.globalCompositeOperation = 'source-over'; g.restore();
  });
}

// Hundreds of fine parallel lines bent by a smooth swell, brightest where they bunch.
function lines(g, w, h, r, v) {
  const n = 90, hue = 210 + (v() - .5) * 140, k = 1 + v() * 1.5, ph = v() * 6.3, amp = h * (.12 + v() * .1), cx = .3 + v() * .4;
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1), y0 = h * (-.1 + s * 1.2);
    g.beginPath();
    for (let x = 0; x <= w + 1; x += w / 120) {
      const u = x / w, bump = Math.exp(-Math.pow((u - cx) / .22, 2));
      const y = y0 + Math.sin(u * k * 3.14 + ph + s * 2) * amp * .3 + bump * amp * Math.sin(s * 3.14);
      if (x) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.strokeStyle = `hsla(${hue + s * 70}, 100%, ${42 + 30 * Math.sin(s * Math.PI)}%, .8)`; g.lineWidth = Math.max(1, h * .0016); g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
}

// Animated (rippled by the GPU): warm blobs like a lava lamp, rising in the dark.
function lava(g, w, h, r, v) {
  const m = Math.max(w, h), hue = 15 + (v() - .5) * 40;
  g.filter = `blur(${m * .02}px)`;
  const REF = [[.3, .7, .14], [.55, .45, .11], [.7, .75, .17], [.42, .25, .08], [.82, .3, .1], [.15, .4, .07]];
  REF.forEach(([x, y, R], i) => {
    const cx = w * (x + (v() - .5) * .2), cy = h * (y + (v() - .5) * .2), rr = m * R * (.8 + v() * .4);
    const gr = g.createRadialGradient(cx - rr * .3, cy - rr * .3, rr * .1, cx, cy, rr);
    gr.addColorStop(0, `hsl(${hue + 30 + i * 4}, 100%, 62%)`); gr.addColorStop(.7, `hsl(${hue + i * 4}, 100%, 42%)`); gr.addColorStop(1, `hsla(${hue - 10}, 100%, 25%, 0)`);
    g.fillStyle = gr; g.beginPath(); g.ellipse(cx, cy, rr, rr * (1.1 + v() * .4), (v() - .5) * .8, 0, 7); g.fill();
  });
  g.filter = 'none';
  const vg = g.createRadialGradient(w / 2, h / 2, m * .2, w / 2, h / 2, m * .7);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.8)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
}

// Animated (rippled by the GPU): light netting on the floor of a deep pool.
function caustics(g, w, h, r, v) {
  const m = Math.max(w, h), hue = 190 + (v() - .5) * 40;
  const deep = g.createLinearGradient(0, 0, 0, h);
  deep.addColorStop(0, `hsl(${hue + 20}, 90%, 4%)`); deep.addColorStop(1, `hsl(${hue}, 90%, 12%)`);
  g.fillStyle = deep; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  const cells = 9 + Math.floor(v() * 5), cw = w / cells;
  for (let j = 0; j < cells * h / w + 2; j++) for (let i = 0; i < cells + 1; i++) {
    const x = (i + (j % 2) * .5) * cw + (r() - .5) * cw * .5, y = j * cw * .85 + (r() - .5) * cw * .5, R = cw * (.35 + r() * .2);
    const lit = .25 + .75 * (y / h);
    for (const [blur, lw, a] of [[m * .006, m * .006, .18], [m * .0012, m * .0018, .35]]) {
      g.filter = `blur(${blur}px)`; g.strokeStyle = `hsla(${hue - 10}, 100%, 70%, ${a * lit})`; g.lineWidth = lw;
      g.beginPath(); g.ellipse(x, y, R, R * .8, r() * 3, 0, 7); g.stroke();
    }
  }
  g.filter = 'none'; g.globalCompositeOperation = 'source-over';
}

const WALLPAPERS = { strands, chrome, bloom, frames, orbs, dunes, rings, prism, waves, horizon, nebula, shards, lines, aurora, mesh, ribbon, lava, caustics };

/** A wallpaper canvas of w x h device pixels; deterministic for a given name, seed and time, grain included.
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
