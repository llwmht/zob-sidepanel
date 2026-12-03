// Liquid glass renderer. The wallpaper is a known static image, so there is no page snapshot:
// one WebGL canvas draws the wallpaper and every glass pane over it, once per change (never on a timer).
// Panes: rounded-rect SDF, refraction that grows toward the rim, chromatic split at the rim,
// frosted (pre-blurred) body, a soft specular rim lit from the top left, a contact shadow.

// shortcut: panes past 24 are drawn as plain wallpaper; raise MAX if a page ever holds more widgets.
const MAX = 24;

const DEFAULTS = { refraction: 0.75, edge: 32, fringe: 0.1, highlight: 0.12, blur: 0.8, saturation: 1.1, dim: 0.16, shadow: 0.28 };

/** A copy of `src` blurred and saturated with the 2D canvas filter, the same size as `src`. */
function blurred(doc, src, px, sat) {
  const c = doc.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d');
  g.filter = 'blur(' + px + 'px) saturate(' + sat + ')';
  // Draw with a margin so edges don't fade to transparent.
  g.drawImage(src, -px * 2, -px * 2, c.width + px * 4, c.height + px * 4);
  return c;
}

const VS = `attribute vec2 a; varying vec2 v; void main(){ v = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }`;
const FS = `
precision highp float;
varying vec2 v;
uniform sampler2D sharp, frost;
uniform vec2 res;
uniform int n;
uniform vec4 rects[${MAX}];   // x, y, w, h in device px, origin top left
uniform vec4 shape[${MAX}];   // radius, dim (0..1), unused, unused
uniform float refr, bevel, aber, rim, shadowK;
uniform vec4 warp;   // ripple reach x, y (device px), waves across, phase (radians); no reach: still

float box(vec2 p, vec2 c, vec2 h, float r){ vec2 q = abs(p - c) - (h - r); return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }

vec3 tex(sampler2D s, vec2 px){
  vec2 u = px / res;
  px += vec2(sin(u.y * warp.z * 6.2832 + warp.w), sin(u.x * warp.z * 4.4 - warp.w * .8)) * warp.xy;
  return texture2D(s, vec2(px.x / res.x, 1. - px.y / res.y)).rgb;
}

void main(){
  vec2 p = vec2(v.x, 1. - v.y) * res;
  vec3 col = tex(sharp, p), pane = col;
  float shadow = 0., cover = 0.;
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= n) break;
    vec4 R = rects[i]; vec4 S = shape[i];
    vec2 c = R.xy + R.zw * .5, h = R.zw * .5;
    float d = box(p, c, h, S.x);
    // Contact shadow below the panel.
    float ds = box(p - vec2(0., bevel * .35), c, h, S.x);
    shadow = max(shadow, (1. - smoothstep(0., bevel * 1.6, ds)) * step(0., d) * shadowK);
    if (d > .5) continue;
    // Normal from the SDF gradient.
    // The bend uses a rounder copy of the shape (radius >= bevel): with a tight corner the inner
    // contours turn sharp and the corner shows a diagonal crease.
    float rr = max(S.x, bevel);
    float d2 = box(p, c, h, rr);
    vec2 e = vec2(1., 0.);
    vec2 nrm = normalize(vec2(box(p + e.xy, c, h, rr) - box(p - e.xy, c, h, rr), box(p + e.yx, c, h, rr) - box(p - e.yx, c, h, rr)) + 1e-5);
    float t = clamp(1. + d2 / bevel, 0., 1.);         // 1 at the rim, 0 inside the flat body
    float bend = pow(t, 1.6) * refr * bevel;
    // Rim bends hard toward the centre; the flat body magnifies a little, like a thick lens.
    vec2 off = -nrm * bend - (p - c) * .04;
    vec3 g;
    g.r = tex(frost, p + off * (1. + aber)).r;
    g.g = tex(frost, p + off).g;
    g.b = tex(frost, p + off * (1. - aber)).b;
    // Lift: clear glass brightens slightly, then the legibility dim.
    g = mix(g, vec3(1.), .01 + .05 * t * t);
    g *= 1. - S.y;
    // Specular rim: thin bright line, strongest facing the light (top left) and its opposite.
    float edge = 1. - smoothstep(0., 1.6, -d);
    float lit = abs(dot(nrm, normalize(vec2(-.6, -.8))));
    g += edge * rim * (.25 + .75 * lit);
    // Inner glow just inside the rim.
    g += (1. - smoothstep(0., bevel * .9, -d)) * .015;
    // Antialiased rim: the pixel the edge crosses blends glass and wallpaper by how much of it is inside.
    pane = g;
    cover = max(cover, clamp(.5 - d, 0., 1.));
  }
  // A pane is never darkened by another pane's contact shadow.
  col = mix(col * (1. - shadow), pane, cover);
  gl_FragColor = vec4(col, 1.);
}`;

export class Glass {
  /** Throws when WebGL is missing or the shader does not build; the caller then draws solid panes. */
  constructor(canvas, options) {
    this.canvas = canvas;
    this.opts = Object.assign({}, DEFAULTS, options);
    const gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('no webgl');
    this.gl = gl;
    const sh = (t, s) => {
      const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      return o;
    };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.u = (name) => gl.getUniformLocation(pr, name);
    this.texs = [gl.createTexture(), gl.createTexture()];
    gl.uniform1i(this.u('sharp'), 0); gl.uniform1i(this.u('frost'), 1);
  }

  /** Blur and saturation re-blur the wallpaper; the other options are uniforms. */
  setOptions(o) {
    const reblur = ('blur' in o && o.blur !== this.opts.blur) || ('saturation' in o && o.saturation !== this.opts.saturation);
    Object.assign(this.opts, o);
    if (reblur && this.src) this.setWallpaper(this.src);
  }

  /** `src`: a canvas or a loaded image. Keeps the blurred copy in `this.frost` (the layer reads it for auto dim). */
  setWallpaper(src) {
    const gl = this.gl;
    this.src = src;
    this.frost = blurred(this.canvas.ownerDocument, src, this.opts.blur * (src.width / 1920) * 2, this.opts.saturation);
    [src, this.frost].forEach((img, i) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.texs[i]);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    });
  }

  /** An animated wallpaper's ripple (ANIMATED in wallpapers.js) at `t` seconds; null for a still one. */
  setWarp(m, t) { this.warp = m ? [m.ax, m.ay, m.k, t * m.speed] : null; }

  /** panes: [{x, y, w, h, r, dim}] in CSS px relative to the canvas; dim defaults to the dim option. */
  draw(panes) {
    const gl = this.gl, dpr = this.canvas.width / (this.canvas.clientWidth || this.canvas.width), o = this.opts;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const rects = new Float32Array(MAX * 4), shape = new Float32Array(MAX * 4);
    panes.slice(0, MAX).forEach((q, i) => {
      rects.set([q.x * dpr, q.y * dpr, q.w * dpr, q.h * dpr], i * 4);
      shape.set([q.r * dpr, typeof q.dim === 'number' ? q.dim : o.dim, 0, 0], i * 4);
    });
    gl.uniform2f(this.u('res'), this.canvas.width, this.canvas.height);
    gl.uniform1i(this.u('n'), Math.min(panes.length, MAX));
    gl.uniform4fv(this.u('rects'), rects); gl.uniform4fv(this.u('shape'), shape);
    gl.uniform1f(this.u('refr'), o.refraction); gl.uniform1f(this.u('bevel'), o.edge * dpr);
    const wp = this.warp || [0, 0, 0, 0];
    gl.uniform4f(this.u('warp'), wp[0] * this.canvas.width, wp[1] * this.canvas.height, wp[2], wp[3]);
    gl.uniform1f(this.u('aber'), o.fringe); gl.uniform1f(this.u('rim'), o.highlight); gl.uniform1f(this.u('shadowK'), o.shadow);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
