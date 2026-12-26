// Kart Circuit's cursor: a racing kart as a small 3D model, built here from curves. An original design
// from what any go-kart has (low nose, bumper bar, four fat slicks, side pods, bucket seat, steering
// wheel, engine and pipes at the back); no badge, no number, nothing taken from a game.
//
// Same unit space as the other cursors in js/locmark.js: +y is the way you face, x to the right, z up,
// the whole kart about -1 to 1.
import { raster } from './raster.js';
import { FLOATS, rgb } from './model.js';

// What the parts are made of: colour (body, trim and accent come from js/cursorcolors.js), gloss (0 matt
// to 1 lacquer) and kind (0 paint, up to 1 metal that mirrors the sky, 2 a lamp that shines at night).
const PARTS = {
  body: ['', 0.85, 0], trim: ['', 0.7, 0], accent: ['', 0.7, 0], seat: ['#26272d', 0.25, 0], rubber: ['#1c1d21', 0.12, 0], rim: ['#f2f3f7', 0.6, 0.35],
  steel: ['#7d828c', 0.5, 0.55], chrome: ['#dfe4ea', 0.95, 1], lamp: ['#fff3c4', 0.6, 2], tail: ['#ff3b30', 0.6, 2], hole: ['#08080a', 0, 0],
};
const ID = Object.fromEntries(Object.keys(PARTS).map((k, i) => [k, i]));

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

let corners = null;
export const KART = {
  corners() {
    if (!corners) { const k = build(); corners = new Float32Array(k.v); light(corners, Int32Array.from(k.of), k.points.size); }
    return corners;
  },
  materials: ({ main, second, trim = '#ffffff' }) => Object.entries(PARTS).map(([k, [hex, gloss, kind]]) => [...rgb({ body: main, accent: second, trim }[k] || hex), gloss, kind]),
  box: [0.9, 1.2, 0.7],
  shadow: [0.5, 0.8, 0.36, 0.5],
};
