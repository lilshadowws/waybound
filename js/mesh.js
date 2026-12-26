// Small mesh builder for the scenery layer (js/scenery.js): roofs, trees,
// lamps, monuments. Positions are metres (x east, y north, z up). Every vertex
// names a material of the look (themes.js, `mats`) by its place in MAT_KEYS, so
// switching day and night only changes colours, never the geometry.

export const MAT_KEYS = [
  'roof', 'roofb', 'roofc', 'roofd', 'flat', 'flatb', 'trim', 'trimb', 'wall', 'wallb', 'stone', 'metal', 'dark', 'glass', 'solar',
  'leaf', 'leafb', 'leafc', 'trunk', 'bloom', 'bloomb', 'lamp', 'glow', 'glowb', 'glowc', 'red', 'blue', 'yellow', 'green', 'white', 'sign', 'rock',
  'orange', 'purple', 'sand', 'brown',
];
// Surface patterns, drawn by the shader in js/scenery.js.
export const SURF = { plain: 0, tiles: 1, shingle: 2, slate: 3, seam: 4, light: 5, leaf: 6, gravel: 7, check: 8, block: 9, sign: 10, spots: 11, holo: 12, bricks: 13, stud: 14, slope: 15, brick: 16, row: 17 };
const IDX = Object.fromEntries(MAT_KEYS.map((k, i) => [k, i]));
export const matIndex = (k) => { if (!(k in IDX)) throw new Error('no material ' + k); return IDX[k]; };

// Floats per vertex while building: x y z, nx ny nz, u v, material, tint (1 = as is).
export const STRIDE = 10;

export class Mesh {
  constructor() { this.v = []; this.h = 1; this.k = 1; this.s = 0; }
  get count() { return this.v.length / STRIDE; }
  tint(f) { this.h = f; return this; }
  // Pattern for what follows, whatever the material's own is ('' = the material's own). Kept above the material number.
  surf(name) { this.s = name ? (SURF[name] + 1) * 256 : 0; return this; }
  vert(p, n, u, v, m) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], u * this.k, v * this.k, m + this.s, this.h); }
  tri(a, b, c, mat, uv, n) {
    n = n || normal(a, b, c);
    const m = matIndex(mat), q = uv || [[0, 0], [1, 0], [0, 1]];
    this.vert(a, n, q[0][0], q[0][1], m); this.vert(b, n, q[1][0], q[1][1], m); this.vert(c, n, q[2][0], q[2][1], m);
  }
  // Quad a b c d (counter-clockwise from outside); u runs along a-b, v along a-d, both in metres.
  quad(a, b, c, d, mat, u0 = 0) {
    const w = dist(a, b), h = dist(a, d), k = dist(d, c), o = (w - k) / 2;
    const n = normal(a, b, c, d);
    this.tri(a, b, c, mat, [[u0, 0], [u0 + w, 0], [u0 + w - o, h]], n);
    this.tri(a, c, d, mat, [[u0, 0], [u0 + w - o, h], [u0 + o, h]], n);
  }
  // Box with its base centre at (x, y, z), turned by a (radians).
  box(x, y, z, w, d, h, mat, a = 0, top = mat) {
    const s = Math.sin(a), c = Math.cos(a);
    const P = (i, j, k) => [x + i * w / 2 * c - j * d / 2 * s, y + i * w / 2 * s + j * d / 2 * c, z + k * h];
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const [a0, b0] = q[i], [a1, b1] = q[(i + 1) % 4]; this.quad(P(a0, b0, 0), P(a1, b1, 0), P(a1, b1, 1), P(a0, b0, 1), mat); }
    this.quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), top);
    return this;
  }
  // Tube or cone from radius r0 at z to r1 at z + h.
  tube(x, y, z, r0, r1, h, mat, n = 8, cap = true, ox = 0, oy = 0) {
    const at = (i, r, k) => { const a = (i / n) * Math.PI * 2; return [x + ox * k + Math.cos(a) * r, y + oy * k + Math.sin(a) * r, z + h * k]; };
    const m = matIndex(mat), slope = (r0 - r1) / Math.max(h, 0.01), nl = Math.hypot(1, slope);
    for (let i = 0; i < n; i++) {
      const N = (j) => { const a = (j / n) * Math.PI * 2; return [Math.cos(a) / nl, Math.sin(a) / nl, slope / nl]; };
      const L = 2 * Math.PI * Math.max(r0, r1), u0 = (i / n) * L, u1 = ((i + 1) / n) * L, H = Math.hypot(h, r0 - r1);
      const a = at(i, r0, 0), b = at(i + 1, r0, 0), c = at(i + 1, r1, 1), d = at(i, r1, 1);
      this.vert(a, N(i), u0, 0, m); this.vert(b, N(i + 1), u1, 0, m); this.vert(c, N(i + 1), u1, H, m);
      if (r1 > 0.001) { this.vert(a, N(i), u0, 0, m); this.vert(c, N(i + 1), u1, H, m); this.vert(d, N(i), u0, H, m); }
    }
    if (cap && r1 > 0.02) for (let i = 1; i < n - 1; i++) this.tri(at(0, r1, 1), at(i, r1, 1), at(i + 1, r1, 1), mat, [[0, 0], [1, 0], [1, 1]], [0, 0, 1]);
    return this;
  }
  // Squashed ball; part 0.5 is the upper half only (a dome). `lump` makes it uneven like a tree crown.
  ball(x, y, z, r, rz, mat, n = 8, rows = 4, part = 1, lump = 0) {
    const m = matIndex(mat), a0 = part === 1 ? -Math.PI / 2 : 0;
    const w = (i, j) => 1 + lump * Math.sin(i * 2.4 + j * 1.7 + x * 3) * Math.cos(j * 2.1 + i * 0.9 + y * 2);
    const at = (i, j) => { const t = a0 + ((Math.PI / 2 - a0) * j) / rows, a = (i / n) * Math.PI * 2, k = w(i % n, j); return [[x + Math.cos(a) * Math.cos(t) * r * k, y + Math.sin(a) * Math.cos(t) * r * k, z + Math.sin(t) * rz * k], [Math.cos(a) * Math.cos(t), Math.sin(a) * Math.cos(t), Math.sin(t) * (r / rz)]]; };
    const L = 2 * Math.PI * r;
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
      const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], uv = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([u, v]) => [(u / n) * L, (v / rows) * r * Math.PI * part]);
      for (const t of j === rows - 1 ? [[0, 1, 2]] : j === 0 && part === 1 ? [[0, 2, 3]] : [[0, 1, 2], [0, 2, 3]]) for (const k of t) this.vert(q[k][0], unit(q[k][1]), uv[k][0], uv[k][1], m);
    }
    return this;
  }
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (n) => { const l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l]; };
function normal(a, b, c, d) {

  const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = d ? [d[0] - b[0], d[1] - b[1], d[2] - b[2]] : [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const n = d ? cross(u, v) : cross(v, u);
  return unit(n);
}
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
