// Kart Circuit's cursor: a racing kart as a small 3D model, built here from curves. An original design
// from what any go-kart has (low nose, bumper bar, four fat slicks, side pods, bucket seat, steering
// wheel, engine and pipes at the back); no badge, no number, nothing taken from a game.
//
// Same unit space as the other cursors in js/locmark.js: +y is the way you face, x to the right, z up,
// the whole kart about -1 to 1.
import { raster, pictures, viewFrom } from './raster.js';

// What the parts are made of: colour (body, trim and accent come from js/cursorcolors.js), gloss (0 matt
// to 1 lacquer) and kind (0 paint, up to 1 metal that mirrors the sky, 2 a lamp that shines at night).
const PARTS = {
  body: ['', 0.85, 0], trim: ['', 0.7, 0], accent: ['', 0.7, 0], seat: ['#26272d', 0.25, 0], rubber: ['#1c1d21', 0.12, 0], rim: ['#f2f3f7', 0.6, 0.35],
  steel: ['#7d828c', 0.5, 0.55], chrome: ['#dfe4ea', 0.95, 1], lamp: ['#fff3c4', 0.6, 2], tail: ['#ff3b30', 0.6, 2], hole: ['#08080a', 0, 0], shadow: ['#000000', 0, 3],
};
const ID = Object.fromEntries(Object.keys(PARTS).map((k, i) => [k, i]));
const FLOATS = 8; // per vertex: x y z, nx ny nz, part, light that reaches it (0 to 1)
const NIGHT = [0.78, 0.82, 0.95]; // moonlight on the paint

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const unit = (n) => { const l = Math.hypot(n[0], n[1], n[2]); return l > 1e-9 ? [n[0] / l, n[1] / l, n[2] / l] : null; };
const TAU = Math.PI * 2;

class Model {
  constructor() { this.v = []; this.of = []; this.points = new Map(); } // of: which point a vertex shares its light with
  vert(p, n, part) {
    let i = this.points.get(p); if (i === undefined) this.points.set(p, (i = this.points.size));
    this.of.push(i); this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], ID[part], 1);
  }
  tri(a, b, c, na, nb, nc, part) { this.vert(a, na, part); this.vert(b, nb, part); this.vert(c, nc, part); }
  // Skin over rings of points (each ring counter-clockwise seen from the end), smooth in both directions.
  // `part` is one part, or picks one for the patch between ring i and i + 1, point j and j + 1.
  loft(rings, part, { loop = false, start = true, end = true } = {}) {
    const m = rings.length, n = rings[0].length, of = typeof part === 'function' ? part : () => part;
    const at = (i, j) => rings[loop ? (i + m) % m : Math.max(0, Math.min(m - 1, i))][(j + n) % n];
    const middle = (r) => r.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]);
    const N = rings.map((r, i) => r.map((p, j) => unit(cross(sub(at(i, j + 1), at(i, j - 1)), sub(at(i + 1, j), at(i - 1, j)))) || unit(sub(p, middle(r))) || [0, 0, 1]));
    for (let i = 0; i < (loop ? m : m - 1); i++) for (let j = 0; j < n; j++) {
      const k = (i + 1) % m, l = (j + 1) % n, w = of(i, j);
      if (!w) continue;
      this.tri(rings[i][j], rings[i][l], rings[k][l], N[i][j], N[i][l], N[k][l], w);
      this.tri(rings[i][j], rings[k][l], rings[k][j], N[i][j], N[k][l], N[k][j], w);
    }
    const lid = (r, face, w) => { const c = middle(r); for (let j = 0; j < n; j++) this.tri(c, r[j], r[(j + 1) % n], face, face, face, w); };
    if (!loop && start) lid(rings[0], unit(sub(middle(rings[0]), middle(rings[1]))) || [0, -1, 0], typeof start === 'string' ? start : of(0, 0));
    if (!loop && end) lid(rings[m - 1], unit(sub(middle(rings[m - 1]), middle(rings[m - 2]))) || [0, 1, 0], typeof end === 'string' ? end : of(m - 2, 0));
    return this;
  }
  // Pipe along a path of points; the radius may change along it.
  pipe(path, radius, part, { n = 10, loop = false, ...rest } = {}) {
    const m = path.length, R = typeof radius === 'function' ? radius : () => radius; let u = null;
    return this.loft(path.map((p, i) => {
      const t = unit(sub(path[loop ? (i + 1) % m : Math.min(m - 1, i + 1)], path[loop ? (i + m - 1) % m : Math.max(0, i - 1)]));
      const seed = u || (Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]), v = unit(cross(t, seed)); u = cross(v, t);
      return Array.from({ length: n }, (_, j) => { const a = (j / n) * TAU, c = Math.cos(a) * R(i / (m - 1)), s = Math.sin(a) * R(i / (m - 1)); return [0, 1, 2].map((k) => p[k] + u[k] * c + v[k] * s); });
    }), part, { loop, ...rest });
  }
  // A turned shape round an axle along x: profile of [x, radius].
  wheel(cx, cy, cz, profile, part, n = 28, opts = {}) {
    return this.loft(profile.map(([x, r]) => Array.from({ length: n }, (_, j) => { const a = (j / n) * TAU; return [cx + x, cy + Math.cos(a) * r, cz + Math.sin(a) * r]; })), part, opts);
  }
  // The other half: everything since vertex `from`, mirrored left to right.
  mirror(from = 0) {
    for (let i = from, end = this.count; i < end; i += 3) for (const k of [i, i + 2, i + 1]) { const q = this.v.slice(k * FLOATS, (k + 1) * FLOATS); q[0] = -q[0]; q[3] = -q[3]; this.v.push(...q); this.of.push(this.of[k]); }
    return this;
  }
  get count() { return this.v.length / FLOATS; }
}

// A smooth line through the points, `k` steps between two of them.
function curve(pts, k = 5) {
  const out = [], p = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < k; s++) {
    const t = s / k, [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    out.push(b.map((_, q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)));
  }
  out.push(pts[pts.length - 1]);
  return out;
}
// Cross-section of the bodywork at y: a rounded box, w to each side of cx, from z0 to z1. e: 2 round, 4 boxy.
const pow = (v, e) => Math.sign(v) * Math.abs(v) ** (2 / e);
const section = (y, w, z0, z1, e, turns, cx = 0) => turns.map((a) => [cx + pow(Math.sin(a), e) * w, y, (z0 + z1) / 2 + pow(Math.cos(a), e) * (z1 - z0) / 2]);
const even = (n) => Array.from({ length: n }, (_, j) => (j / n) * TAU);

function build() {
  const k = new Model();
  const box = (y0, y1, w, z0, z1, part, cx = 0) => k.loft([[y0, w * 0.86, 0.012], [y0 + 0.015, w, 0], [y1 - 0.015, w, 0], [y1, w * 0.86, 0.012]].map(([y, q, d]) => section(y, q, z0 + d, z1 - d, 6, even(12).map((a) => a + 0.26), cx)), part);

  // Everything on the right side first; mirror() adds the left.
  // Wheels: fat slicks with round shoulders, a bright rim and a coloured hub.
  const slick = (y, r, w, x) => {
    k.wheel(x, y, r, [[-w, r * 0.45], [-w, r * 0.78], [-w * 0.84, r * 0.94], [-w * 0.5, r], [w * 0.5, r], [w * 0.84, r * 0.94], [w, r * 0.78], [w, r * 0.62]], 'rubber', 22, { end: false });
    k.wheel(x, y, r, [[w, r * 0.66], [w * 1.04, r * 0.6], [w * 0.98, r * 0.54], [w * 0.6, r * 0.44], [w * 0.55, r * 0.2]], 'rim', 22, { start: false });
    k.wheel(x, y, r, [[w * 0.5, r * 0.22], [w * 0.96, r * 0.2], [w * 1.02, r * 0.1]], 'accent', 10, { start: false });
  };
  slick(0.57, 0.25, 0.135, 0.605);
  slick(-0.55, 0.3, 0.175, 0.62);
  k.pipe([[0.2, 0.57, 0.24], [0.5, 0.57, 0.24]], 0.036, 'steel', { n: 7 }); // axles
  k.pipe([[0.2, -0.55, 0.26], [0.5, -0.55, 0.28]], 0.05, 'steel', { n: 7 });

  // Side pods between the wheels: body colour, a coloured flash on top, a white bar outside.
  const pod = [[-0.22, 0.05, 0.12, 0.21], [-0.2, 0.1, 0.09, 0.275], [-0.12, 0.13, 0.07, 0.305], [0.06, 0.13, 0.07, 0.3], [0.2, 0.115, 0.07, 0.27], [0.27, 0.085, 0.09, 0.225], [0.295, 0.04, 0.12, 0.18]];
  const podTurns = [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6, 0.95, 1.4, 1.75, 2.4, 3.14, 3.9, 4.55, 4.9, 5.33];
  k.loft(pod.map(([y, w, a, b]) => section(y, w, a, b, 3.2, podTurns, 0.49)), (i, j) => (j >= 1 && j < 4 && i > 0 && i < 5 ? 'accent' : 'body'));
  k.pipe(curve([[0.46, -0.27, 0.12], [0.61, -0.22, 0.12], [0.65, 0.03, 0.12], [0.61, 0.27, 0.12], [0.46, 0.33, 0.12]], 3), 0.036, 'trim', { n: 8 });

  // Pipes: out of the engine, over the tail, up and back, wide open at the end.
  k.pipe(curve([[0.1, -0.6, 0.33], [0.2, -0.68, 0.36], [0.27, -0.84, 0.38], [0.29, -0.98, 0.43], [0.3, -1.08, 0.5]], 4), (t) => 0.05 + 0.034 * Math.max(0, (t - 0.68) / 0.32) ** 1.5, 'chrome', { n: 12, end: 'hole' });
  // Front lamp, set into the nose.
  k.pipe([[0.215, 0.76, 0.235], [0.22, 0.87, 0.22]], 0.056, 'trim', { n: 12, end: 'lamp' });
  k.mirror();

  // Floor.
  k.loft([[-0.8, 0.27], [-0.3, 0.33], [0.4, 0.33], [0.7, 0.24]].map(([y, w]) => section(y, w, 0.06, 0.13, 4, even(12))), 'seat');

  // Nose: one low, round shell from the dashboard to the tip, a stripe down the middle.
  const half = [0.11, 0.18, 0.32, 0.52, 0.78, 1.08, 1.36, 1.57, 1.85, 2.3, 2.8], turns = [0, ...half, Math.PI, ...half.map((a) => TAU - a).reverse()], last = turns.length - 1;
  const striped = (i, j) => { const s = Math.min(j, last - j); return s < 1 ? 'trim' : s < 2 ? 'accent' : 'body'; };
  const shell = (rows, part, opts) => k.loft(rows.map(([y, w, a, b]) => section(y, w, a, b, 2.7, turns)), part, opts);
  shell([[0.1, 0.22, 0.14, 0.35], [0.12, 0.3, 0.1, 0.44], [0.2, 0.345, 0.07, 0.47], [0.34, 0.36, 0.06, 0.45], [0.5, 0.36, 0.06, 0.405], [0.66, 0.345, 0.06, 0.35], [0.8, 0.31, 0.06, 0.3], [0.91, 0.245, 0.07, 0.255], [0.98, 0.16, 0.09, 0.22], [1.015, 0.06, 0.13, 0.18]], (i, j) => (i < 1 ? 'seat' : striped(i, j)), { start: 'seat' });
  // Tail: the same shape, lower, round the engine.
  shell([[-0.97, 0.06, 0.16, 0.22], [-0.94, 0.19, 0.11, 0.265], [-0.86, 0.275, 0.08, 0.305], [-0.72, 0.315, 0.07, 0.33], [-0.55, 0.325, 0.07, 0.33], [-0.42, 0.31, 0.08, 0.31], [-0.39, 0.25, 0.1, 0.27]], 'body');

  // Bumpers: a white bar round the nose and one behind the tail.
  k.pipe(curve([[-0.4, 0.74, 0.14], [-0.4, 0.9, 0.14], [-0.27, 1.04, 0.14], [0, 1.1, 0.14], [0.27, 1.04, 0.14], [0.4, 0.9, 0.14], [0.4, 0.74, 0.14]], 4), 0.058, 'trim', { n: 9 });
  k.pipe(curve([[-0.33, -0.86, 0.14], [-0.3, -0.98, 0.14], [-0.17, -1.03, 0.14], [0.17, -1.03, 0.14], [0.3, -0.98, 0.14], [0.33, -0.86, 0.14]], 3), 0.05, 'trim', { n: 9 });
  box(-1.095, -1.06, 0.1, 0.115, 0.17, 'tail');

  // Bucket seat: a side view swept across, its edges pulled up and forward.
  const side = curve([[0.05, 0.16], [0.03, 0.2], [-0.1, 0.185], [-0.22, 0.2], [-0.3, 0.29], [-0.34, 0.45], [-0.375, 0.62], [-0.42, 0.67], [-0.465, 0.62], [-0.44, 0.42], [-0.4, 0.2], [-0.34, 0.13], [-0.1, 0.12]], 2);
  k.loft([-1, -0.93, -0.75, -0.5, 0, 0.5, 0.75, 0.93, 1].map((x) => {
    const e = Math.abs(x) ** 4, r = Math.abs(x) ** 8;
    return side.map(([y, z]) => [x * 0.25 * (1 - 0.18 * Math.max(0, z - 0.4) / 0.27), y + 0.09 * e * (z > 0.25 ? 1 : 0.2), z + 0.06 * e * (z < 0.3 && z > 0.17 ? 1 : 0) - 0.1 * r * Math.max(0, z - 0.45) / 0.2]).reverse();
  }), (i, j) => { const q = side.length - 2 - j; return q >= 14 && q < 22 ? 'body' : 'seat'; });

  // Steering wheel, facing the driver, on its column.
  const wc = [0, 0.015, 0.52], tilt = 0.62, face = [0, -Math.cos(tilt), Math.sin(tilt)], up = [0, Math.sin(tilt), Math.cos(tilt)];
  const on = (a, r, d = 0) => [wc[0] + Math.cos(a) * r, wc[1] + up[1] * Math.sin(a) * r + face[1] * d, wc[2] + up[2] * Math.sin(a) * r + face[2] * d];
  k.pipe(even(20).map((a) => on(a, 0.14)), 0.026, 'seat', { n: 7, loop: true });
  for (const a of [0.2, Math.PI - 0.2, -Math.PI / 2]) k.pipe([on(a, 0.02), on(a, 0.13)], 0.018, 'steel', { n: 5 });
  k.pipe([on(0, 0, -0.03), on(0, 0, 0.025)], 0.045, 'accent', { n: 10 });
  k.pipe([on(0, 0, -0.03), [0, 0.2, 0.38]], 0.026, 'steel', { n: 6 });

  // Engine in the tail: a block, a finned head and a round air filter.
  box(-0.83, -0.5, 0.17, 0.2, 0.37, 'steel');
  for (let i = 0; i < 3; i++) box(-0.815, -0.515, 0.15, 0.385 + i * 0.042, 0.41 + i * 0.042, 'chrome');
  box(-0.79, -0.54, 0.11, 0.36, 0.5, 'seat');
  k.pipe([[0, -0.665, 0.49], [0, -0.665, 0.585]], 0.09, 'accent', { n: 14 });
  k.pipe([[0, -0.665, 0.585], [0, -0.665, 0.61]], 0.062, 'chrome', { n: 14 });
  return k;
}

// How much of the sky each corner sees: drawn from many sides with js/raster.js, a corner is lit from
// every side where nothing lies in front of it. That gives the soft shadows between the parts.
function light(v, of, points) {
  const S = 96, half = 1.35, n = v.length / FLOATS, P = new Float32Array(n * 3), seen = new Float32Array(points), all = new Float32Array(points);
  const from = (a, up) => {
    const c = Math.cos(up), dx = Math.cos(a) * c, dy = Math.sin(a) * c, dz = Math.sin(up), rx = -Math.sin(a), ry = Math.cos(a), k = S / 2 / half;
    for (let q = 0, o = 0; q < n * 3; q += 3, o += FLOATS) { const x = v[o], y = v[o + 1], z = v[o + 2]; P[q] = (x * rx + y * ry) * k + S / 2; P[q + 1] = (z * c - (x * ry - y * rx) * dz) * k + S / 2; P[q + 2] = x * dx + y * dy + z * dz; }
    const { depth } = raster(P, S, S, true);
    for (let q = 0, i = 0, o = 3; i < n; i++, q += 3, o += FLOATS) {
      const f = v[o] * dx + v[o + 1] * dy + v[o + 2] * dz; if (f <= 0.02) continue;
      all[of[i]] += f; if (depth[(P[q + 1] | 0) * S + (P[q] | 0)] < P[q + 2] + 0.05) seen[of[i]] += f;
    }
  };
  for (const [up, around] of [[0.25, 7], [0.75, 6], [1.2, 3]]) for (let i = 0; i < around; i++) from((i / around) * TAU + up, up);
  for (let i = 0; i < n; i++) v[i * FLOATS + 7] = 0.25 + 0.75 * (all[of[i]] ? seen[of[i]] / all[of[i]] : 0);
}

let model = null;
export function kartModel() {
  if (!model) { const k = build(), v = new Float32Array(k.v); light(v, Int32Array.from(k.of), k.points.size); model = { v, count: k.count }; }
  return model;
}

// Red, green, blue, gloss and kind of every part, for a colour of js/cursorcolors.js.
const materials = ({ main, second, trim = '#ffffff' }) => Object.entries(PARTS).map(([k, [hex, gloss, kind]]) => {
  const h = { body: main, accent: second, trim }[k] || hex;
  return [...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), gloss, kind];
});
// The light comes over your left shoulder, whatever way the map is turned.
const sunOf = ({ right, up, eye }) => unit([0, 1, 2].map((i) => -0.45 * right[i] + 0.55 * up[i] + 0.75 * eye[i]));

// ---- as a picture, for the settings ----------------------------------------------
// px by px, by day; the same light as FS below. Returns a function that paints it in a colour.
export function kartPictures(px, view) {
  const { v } = kartModel(), { eye } = view, sun = sunOf(view), half = unit([0, 1, 2].map((i) => sun[i] + eye[i])), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], paint = pictures(v, FLOATS, px, view);
  return (colour) => {
    const mats = materials(colour);
    return paint((t, b, c) => {
      const o = t * FLOATS * 3, at = (k) => v[o + k] * (1 - b - c) + v[o + FLOATS + k] * b + v[o + 2 * FLOATS + k] * c, [r, g, bl, gloss, kind] = mats[v[o + 6]], L = at(7);
      let n = unit([at(3), at(4), at(5)]) || eye, e = dot(n, eye); if (e < 0) { n = n.map((x) => -x); e = -e; }
      const d = Math.max(0, dot(n, sun)), s = Math.min(1, Math.max(0, (2 * e * n[2] - eye[2] + 0.1) / 0.6)), m = kind > 1.5 ? 0 : kind, shine = 0.7 * Math.max(0, dot(n, half)) ** (10 + 70 * gloss);
      return [r, g, bl].map((x, i) => { const sky = [0.22, 0.22, 0.25][i] * (1 - s) + [0.86, 0.93, 1][i] * s; return x * ((0.42 + 0.2 * n[2]) * L + 0.62 * d * (0.45 + 0.55 * L)) * (1 - m) + x * (sky * (0.32 + 0.58 * L) + 0.2 * d) * m + (sky * (0.04 + 0.45 * (1 - e) ** 4) + shine) * gloss * L; });
    });
  };
}

// ---- on the map ------------------------------------------------------------------
// Drawn into a small picture of its own, with smooth edges (the map itself has none), and laid over the
// map pixel for pixel.
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aPart; layout(location=3) in float aLight;
uniform mat4 uM; uniform vec2 uTurn; uniform vec3 uCol[${Object.keys(PARTS).length}]; uniform vec2 uShine[${Object.keys(PARTS).length}];
out vec3 vN,vC; out vec2 vP; out float vL; flat out vec2 vS;
vec3 turn(vec3 p){ return vec3(p.x*uTurn.x+p.y*uTurn.y,p.y*uTurn.x-p.x*uTurn.y,p.z); }
void main(){ int i=int(aPart+0.5); vN=turn(aNor); vC=uCol[i]; vS=uShine[i]; vL=aLight; vP=aPos.xy; gl_Position=uM*vec4(turn(aPos),1.0); }`;
const FS = `#version 300 es
precision highp float;
in vec3 vN,vC; in vec2 vP; in float vL; flat in vec2 vS; uniform vec3 uEye,uSun; uniform float uNight; out vec4 o;
void main(){
 if(vS.y>2.5){ float d=length(max(abs(vP)-vec2(0.5,0.8),0.0))/0.36; o=vec4(0.0,0.0,0.0,0.5*(1.0-smoothstep(0.0,1.0,d))); return; }
 vec3 n=normalize(vN); float e=dot(n,uEye); if(e<0.0){ n=-n; e=-e; }
 float d=max(dot(n,uSun),0.0),g=vS.x,m=min(vS.y,1.0)*step(vS.y,1.5);
 vec3 sky=mix(vec3(0.22,0.22,0.25),vec3(0.86,0.93,1.0),clamp((2.0*e*n.z-uEye.z+0.1)/0.6,0.0,1.0));
 vec3 c=mix(vC*((0.42+0.2*n.z)*vL+0.62*d*(0.45+0.55*vL)),vC*(sky*(0.32+0.58*vL)+0.2*d),m);
 c+=(sky*(0.04+0.45*pow(1.0-e,4.0))+0.7*pow(max(dot(n,normalize(uSun+uEye)),0.0),10.0+70.0*g))*g*vL;
 c*=mix(vec3(1.0),vec3(${NIGHT}),uNight); if(vS.y>1.5) c=mix(c,vC*1.1,uNight); o=vec4(c,1.0); }`;
const LAY_VS = `#version 300 es
void main(){ gl_Position=vec4(float((gl_VertexID<<1)&2)*2.0-1.0,float(gl_VertexID&2)*2.0-1.0,0.0,1.0); }`;
const LAY_FS = `#version 300 es
precision highp float; uniform sampler2D uT; uniform ivec2 uAt; out vec4 o; void main(){ o=texelFetch(uT,ivec2(gl_FragCoord.xy)-uAt,0); }`;

// The kart as a layer of the map. now(): { pos, course, colour, night, size } with size in CSS pixels per
// unit. failed() is called when this phone can not draw it.
export function kartLayer(map, id, now, failed) {
  let R = null, at = null; // what lives on the graphics chip (gone when the phone takes the chip away); where the picture lies on the screen
  map.on('webglcontextlost', () => { R = null; });
  const program = (gl, vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const q = gl.createShader(t); gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(q)); gl.attachShader(p, q); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return new Proxy({ p }, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(p, k))) });
  };
  function setup(gl) {
    if (R && R.gl === gl) return;
    if (!gl.texStorage2D) throw new Error('needs WebGL 2');
    // 20 bytes a vertex: position 3 floats, normal 3 bytes, part, light. A quad for the shadow on the road comes first.
    const { v, count } = kartModel(), quad = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]], buf = new ArrayBuffer((count + 6) * 20), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8Array(buf);
    quad.forEach(([x, y], i) => { f[i * 5] = x * 0.9; f[i * 5 + 1] = y * 1.2; b[i * 20 + 14] = 127; b[i * 20 + 15] = ID.shadow; });
    for (let i = 0, o = 0, q = 6; i < count; i++, o += FLOATS, q++) { for (let k = 0; k < 3; k++) { f[q * 5 + k] = v[o + k]; b[q * 20 + 12 + k] = v[o + 3 + k] * 127; } b[q * 20 + 15] = v[o + 6]; u[q * 20 + 16] = v[o + 7] * 255; }
    R = { gl, solid: program(gl, VS, FS), lay: program(gl, LAY_VS, LAY_FS), n: count + 6, vao: gl.createVertexArray(), none: gl.createVertexArray(), size: 0 };
    gl.bindVertexArray(R.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
    for (const [i, n, type, norm, off] of [[0, 3, gl.FLOAT, false, 0], [1, 3, gl.BYTE, true, 12], [2, 1, gl.BYTE, false, 15], [3, 1, gl.UNSIGNED_BYTE, true, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, 20, off); }
    gl.bindVertexArray(null);
  }
  function room(gl, size) { // the picture: drawn with four samples a pixel, then resolved into a texture
    if (R.size >= size) return;
    if (R.size) { gl.deleteTexture(R.tex); gl.deleteRenderbuffer(R.col); gl.deleteRenderbuffer(R.dep); gl.deleteFramebuffer(R.many); gl.deleteFramebuffer(R.one); }
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), rb = (format) => { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, size, size); return b; };
    R.size = 0; R.col = rb(gl.RGBA8); R.dep = rb(gl.DEPTH_COMPONENT24); gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    R.many = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, R.many); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, R.col); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, R.dep);
    R.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size, size); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    R.one = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, R.one); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, R.tex, 0);
    for (const f of [R.many, R.one]) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('no room to draw in'); }
    R.size = size;
  }
  function draw(gl, args) {
    const s = now(); if (!s.pos) return;
    setup(gl);
    // One unit of the model in the map's own measure (the whole world is 1 wide), and the camera for it.
    const main = args.defaultProjectionData ? args.defaultProjectionData.mainMatrix : args, k = s.size / (512 * 2 ** map.getZoom()), lat = (s.pos[1] * Math.PI) / 180;
    const x = (s.pos[0] + 180) / 360, y = (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2, m = new Array(16);
    for (let i = 0; i < 4; i++) { m[i] = main[i] * k; m[4 + i] = -main[4 + i] * k; m[8 + i] = main[8 + i] * k; m[12 + i] = main[i] * x + main[4 + i] * y + main[12 + i]; }
    // Where on the screen it falls.
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, a = (s.course * Math.PI) / 180, c = Math.cos(a), t = Math.sin(a), box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const px of [-0.9, 0.9]) for (const py of [-1.2, 1.2]) for (const pz of [0, 0.7]) {
      const e = px * c + py * t, n = py * c - px * t, [cx, cy, , cw] = [0, 1, 2, 3].map((i) => m[i] * e + m[4 + i] * n + m[8 + i] * pz + m[12 + i]); if (cw <= 0) return;
      const u = (cx / cw / 2 + 0.5) * W, v = (cy / cw / 2 + 0.5) * H; box[0] = Math.min(box[0], u); box[1] = Math.min(box[1], v); box[2] = Math.max(box[2], u); box[3] = Math.max(box[3], v);
    }
    const need = Math.ceil(Math.max(box[2] - box[0], box[3] - box[1])) + 4;
    if (box[2] < 0 || box[3] < 0 || box[0] > W || box[1] > H || need > 2048) return;
    room(gl, Math.ceil(need / 64) * 64);
    const S = R.size, ox = Math.floor(box[0]) - 1, oy = Math.floor(box[1]) - 1, crop = new Float32Array(m); // the camera, cut to that square
    for (let i = 0; i < 16; i += 4) { crop[i] = (m[i] * W + m[i + 3] * (W - 2 * ox)) / S - m[i + 3]; crop[i + 1] = (m[i + 1] * H + m[i + 3] * (H - 2 * oy)) / S - m[i + 3]; }
    const P = R.solid, V = viewFrom(map.getBearing(), map.getPitch()), mats = materials(s.colour);
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.many); gl.viewport(0, 0, S, S); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.useProgram(P.p); gl.uniformMatrix4fv(P.uM, false, crop); gl.uniform2f(P.uTurn, c, t); gl.uniform3fv(P.uEye, V.eye); gl.uniform3fv(P.uSun, sunOf(V)); gl.uniform1f(P.uNight, s.night ? 1 : 0);
    gl.uniform3fv(P.uCol, mats.flatMap((q) => q.slice(0, 3))); gl.uniform2fv(P.uShine, mats.flatMap((q) => q.slice(3)));
    gl.bindVertexArray(R.vao); gl.drawArrays(gl.TRIANGLES, 0, R.n); gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, R.many); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, R.one); gl.blitFramebuffer(0, 0, S, S, 0, 0, S, S, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    at = [ox, oy, S];
  }
  return {
    id, type: 'custom', renderingMode: '2d',
    prerender(gl, args) { at = null; try { draw(gl, args); } catch (e) { if (!gl.isContextLost()) { console.warn('the kart:', e); failed(); } } },
    render(gl) {
      if (!at) return;
      const P = R.lay; gl.useProgram(P.p); gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.tex); gl.uniform1i(P.uT, 0); gl.uniform2i(P.uAt, at[0], at[1]);
      gl.viewport(at[0], at[1], at[2], at[2]); gl.bindVertexArray(R.none); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    },
  };
}
