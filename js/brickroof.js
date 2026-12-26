// Brick Town's roofs, put together the way a real set is.
//
// What real LEGO buildings do, and what this file follows:
//   - everything sits on ONE stud grid that runs along the walls of the building,
//   - a roof has one colour; the wall, the trim and the roof are separate colours,
//   - pitched roofs are courses of slope bricks: each course one brick high, set
//     back by one stud (45 degrees) or two (33 degrees), joints staggered, a small
//     lip under every course, and a studded row along the ridge,
//   - flat roofs lie behind a one-stud-wide parapet of bricks, are laid with grey
//     or tan plates, and carry a chimney, a roof hatch, an air conditioner...
//   - where no whole stud fits, there is smooth tile, never a cut stud.
//
// Lengths come from the stud pitch p: a brick is 1.2 p high, a plate 0.4 p. Texture
// coordinates are in studs (mesh.k = 1 / p), so the shader's studs and joints
// (js/scenery.js) always fit the geometry. b.rows collects rows of real studs,
// [x, y, dx, dy, count, z, material, tint]; the scenery raises them near the viewer.

export const STUD_R = 0.31, STUD_H = 0.25; // of the pitch

// Wall texture of the building -> the material of the same plastic.
const PLASTIC = {
  plank: 'yellow', plankb: 'white', plankc: 'orange', plankd: 'wall', brick: 'red', brickb: 'blue', brickc: 'green',
  stone: 'white', stoneb: 'purple', hall: 'flat', quartz: 'glass',
};
// Slope colours, the common ones more often; never the colour of the wall below.
const SLOPES = ['roofd', 'roof', 'roofd', 'roof', 'brown', 'roofc', 'roofb', 'sand', 'roof', 'roofd'];
const CLASH = { red: ['roof', 'brown'], blue: ['roofb'], green: ['roofc', 'sand'], orange: ['roof', 'brown'], glass: ['roofb', 'sand'], purple: ['roofb', 'roof'] };

// What roof a building gets. Needs no geometry, so far roofs get the same colour.
export function brickPlan(kind, top, h1, h2, wallName) {
  const wall = PLASTIC[wallName] || 'white', no = CLASH[wall] || [];
  const r = (h1 * 5.31 + h2 * 3.77) % 1, set = SLOPES.filter((c) => !no.includes(c)), slope = set[Math.floor(r * set.length)];
  const type = kind === 'hall' ? 'hall' : kind === 'tower' || kind === 'glass' || top > 21 ? 'tower' : kind === 'house' ? (h2 < 0.9 ? 'pitched' : 'flat') : h1 < 0.6 ? 'mansard' : 'flat';
  const floor = ['flat', 'flatb', 'trimb', 'flat', 'sand', 'flatb'][Math.floor(h2 * 5.99)];
  const trim = wall === 'white' ? ['roofd', 'red', 'blue'][Math.floor(h1 * 2.99)] : wall === 'wall' || h1 > 0.75 ? 'trim' : ['trim', 'trimb', 'trim'][Math.floor(h2 * 2.99)];
  return { type, wall, slope, floor, trim, far: type === 'pitched' || (type === 'mansard' && h2 < 0.55) ? slope : floor }; // far: the colour of most of the roof
}

// The direction most of the walls follow, with its longest wall.
function frameOf(b) {
  let best = null, most = -1;
  const es = b.edges.length > 60 ? b.edges.slice().sort((x, y) => y.len - x.len).slice(0, 40) : b.edges;
  for (const e of es) {
    let sum = e.len * 0.5;
    for (const q of es) { const s = Math.abs(e.ux * q.uy - e.uy * q.ux); if (s < 0.05 || s > 0.9987) sum += q.len; }
    if (sum > most) { most = sum; best = e; }
  }
  return { x: best.a[0], y: best.a[1], ux: best.ux, uy: best.uy, nx: best.nx, ny: best.ny, a: Math.atan2(best.uy, best.ux) };
}
const P = (f, p, u, v) => [f.x + (f.ux * u + f.nx * v) * p, f.y + (f.uy * u + f.ny * v) * p];

// Which whole studs of the grid lie inside the outline: rows [j, i0, i1) on the grid moved by (ou, ov).
function runs(edges, box, ou, ov, m) {
  const out = [], j0 = Math.floor(box[1] - ov), rows = Math.ceil(box[3] - ov) - j0, T = [-m, 0.5, 1 + m]; let n = 0;
  if (rows <= 0) return { out, n };
  const cuts = Array.from({ length: rows * 3 }, () => []); // where the outline crosses the lower edge, middle and upper edge of every row
  for (const [x0, y0, x1, y1] of edges) {
    if (y0 === y1) continue;
    const lo = Math.min(y0, y1), hi = Math.max(y0, y1), k = (x1 - x0) / (y1 - y0);
    for (let t = 0; t < 3; t++) { const o = j0 + ov + T[t], e = Math.min(rows, Math.ceil(hi - o)); for (let r = Math.max(0, Math.ceil(lo - o)); r < e; r++) cuts[r * 3 + t].push(x0 + (r + o - y0) * k); }
  }
  for (let r = 0; r < rows; r++) {
    let list = null;
    for (let t = 0; t < 3; t++) {
      const c = cuts[r * 3 + t], now = []; if (c.length > 2) c.sort((a, b) => a - b); else if (c[0] > c[1]) c.reverse();
      for (let i = 0; i + 1 < c.length; i += 2) {
        if (!list) now.push([c[i], c[i + 1]]);
        else for (const [a, d] of list) { const lo = Math.max(a, c[i]), hi = Math.min(d, c[i + 1]); if (hi - lo > 0.9) now.push([lo, hi]); }
      }
      list = now; if (!list.length) break;
    }
    for (const [a, d] of list) { const i0 = Math.ceil(a + m - ou), i1 = Math.floor(d - m - ou); if (i1 > i0) { out.push([r + j0, i0, i1]); n += i1 - i0; } }
  }
  return { out, n };
}

// A floor of plates inside `rings`: smooth to the edge, studded wherever a whole stud fits.
// Returns the studded rectangles [i, j, nu, nv] with their grid.
function floorOf(b, kit, rings, z, mat, m = 0.1) {
  const { mesh, p, f } = b;
  mesh.surf('plain'); kit.cap(b, rings, z, mat);
  const edges = [], box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings) {
    const q = r.map(([x, y]) => [((x - f.x) * f.ux + (y - f.y) * f.uy) / p, ((x - f.x) * f.nx + (y - f.y) * f.ny) / p]);
    q.forEach((s, i) => { const t = q[(i + 1) % q.length]; edges.push([s[0], s[1], t[0], t[1]]); box[0] = Math.min(box[0], s[0]); box[1] = Math.min(box[1], s[1]); box[2] = Math.max(box[2], s[0]); box[3] = Math.max(box[3], s[1]); });
  }
  const mid = (lo, hi) => { const w = hi - lo - 2 * m, n = Math.floor(w); return lo + m + (w - n) / 2; };
  let best = null;
  const tries = b.area > 2500 ? [[mid(box[0], box[2]), mid(box[1], box[3])]] : [[mid(box[0], box[2]), mid(box[1], box[3])], [box[0] + m, box[1] + m], [box[2] - m, box[1] + m], [box[0] + m, box[3] - m]];
  for (const [ou, ov] of tries) { const r = runs(edges, box, ou, ov, m); if (!best || r.n > best.n * 1.04) best = { ...r, ou, ov }; }
  // Rows of the same length become one rectangle.
  const rects = [], open = new Map();
  for (const [j, i0, i1] of best.out) {
    const k = i0 + ',' + i1, o = open.get(k);
    if (o && o[1] + o[3] === j) o[3]++; else { const r = [i0, j, i1 - i0, 1]; rects.push(r); open.set(k, r); }
  }
  mesh.surf('stud');
  for (const [i, j, nu, nv] of rects) {
    const c = [[i, j], [i + nu, j], [i + nu, j + nv], [i, j + nv]], q = c.map(([u, v]) => [...P(f, p, u + best.ou, v + best.ov), z + 0.03]), uv = c.map(([u, v]) => [u * p, v * p]);
    mesh.tri(q[0], q[1], q[2], mat, [uv[0], uv[1], uv[2]], [0, 0, 1]); mesh.tri(q[0], q[2], q[3], mat, [uv[0], uv[2], uv[3]], [0, 0, 1]);
    for (let r = 0; r < nv; r++) { const [x, y] = P(f, p, i + 0.5 + best.ou, j + r + 0.5 + best.ov); b.rows.push([x, y, f.ux * p, f.uy * p, nu, z + 0.03, mat, b.tone]); }
  }
  mesh.surf('');
  return { rects, ou: best.ou, ov: best.ov, z: z + 0.03 };
}

// A brick border one stud wide along the outline, with a stud on every brick, corner to corner.
// Bricks cannot follow small notches of the wall, so where the exact outline is too fine it runs straight over them.
function parapet(b, kit, z, h, mat) {
  const { mesh, p } = b; let rs, inn, mid;
  for (const tol of [0, 0.3, 0.8, 1.4]) {
    rs = tol ? b.rings.map((r) => kit.simple(r, tol)) : b.rings; const by = (d) => { const q = rs.map((r) => moved(r, r.map(() => d))); return q.every((r, k) => r && r.every((v) => within(v, rs))) ? q : null; };
    inn = by(p); mid = inn && by(p / 2); if (mid) break;
  }
  if (!mid) return null;
  if (rs !== b.rings) { mesh.surf('plain'); kit.cap(b, b.rings, z + 0.02, mat); }
  mesh.surf('brick'); kit.band(b, rs, z, z + h, mat);
  mesh.tint(0.86); kit.band(b, inn.map((r) => r.slice().reverse()), z, z + h, mat); mesh.tint(b.tone);
  rs.forEach((r, k) => {
    const lens = r.map((_, i) => { const a = mid[k][i], c = mid[k][(i + 1) % r.length]; return Math.hypot(c[0] - a[0], c[1] - a[1]); }), short = lens.map((l) => l < 0.85 * p); // no room for two studs
    for (let i = 0; i < r.length; i++) {
      const j = (i + 1) % r.length, a = mid[k][i], c = mid[k][j], len = lens[i];
      if (len < 0.01) continue;
      // Studs stand on the corners and evenly between them, so the spacing gives way by a few percent, never the stud.
      const n = Math.max(1, Math.round(len / p)), ux = (c[0] - a[0]) / len, uy = (c[1] - a[1]) / len;
      const U = (q) => [((q[0] - a[0]) * ux + (q[1] - a[1]) * uy) * (n / len) * p, ((q[0] - a[0]) * -uy + (q[1] - a[1]) * ux) + p / 2], T = (q) => [q[0], q[1], z + h];
      const top = (o0, o1, i1, i0, how) => { mesh.surf(how); mesh.tri(T(o0), T(o1), T(i1), mat, [U(o0), U(o1), U(i1)], [0, 0, 1]); mesh.tri(T(o0), T(i1), T(i0), mat, [U(o0), U(i1), U(i0)], [0, 0, 1]); };
      const o0 = r[i], o1 = r[j], i0 = inn[k][i], i1 = inn[k][j];
      if (short[i]) { top(o0, o1, i1, i0, 'plain'); continue; }
      // Next to a short step the corner has no stud: smooth tile there.
      const first = short[(i + r.length - 1) % r.length] ? 1 : 0;
      const cut = (u) => [[o0, o1], [i0, i1]].map(([q, w]) => { const f = Math.min(1, Math.max(0, (u * p - U(q)[0]) / (U(w)[0] - U(q)[0] || 1))); return [q[0] + (w[0] - q[0]) * f, q[1] + (w[1] - q[1]) * f]; });
      const s0 = first ? cut(0.5) : [o0, i0], s1 = short[j] ? cut(n - 0.5) : [o1, i1];
      if (first) top(o0, s0[0], s0[1], i0, 'plain');
      if (short[j]) top(s1[0], o1, i1, s1[1], 'plain');
      top(s0[0], s1[0], s1[1], s0[1], n > first ? 'row' : 'plain');
      if (n > first) b.rows.push([a[0] + (ux * len * first) / n, a[1] + (uy * len * first) / n, (ux * len) / n, (uy * len) / n, n - first, z + h, mat, b.tone]);
    }
  });
  mesh.surf('');
  return { inn, rs };
}

// One course of slope bricks from outline lo (height z) up to outline hi (height z + H).
function course(b, kit, lo, hi, z, mat, k) {
  const { mesh, p } = b, H = 1.2 * p, lip = 0.2 * H;
  mesh.surf('plain').tint(b.tone * 0.9); kit.band(b, lo, z, z + lip, mat); mesh.tint(b.tone).surf('slope');
  lo.forEach((r, n) => {
    for (let i = 0; i < r.length; i++) {
      const j = (i + 1) % r.length, a = r[i], c = r[j], d = hi[n][i], e = hi[n][j];
      mesh.quad([a[0], a[1], z + lip], [c[0], c[1], z + lip], [e[0], e[1], z + H], [d[0], d[1], z + H], mat, (k % 2) * p);
    }
  });
  mesh.surf('');
}
// The outline with every edge moved in by its own distance (0 = stays); null if it folds over itself.
function moved(r, ds) {
  const n = r.length, out = [], dir = r.map((a, i) => { const c = r[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; });
  for (let i = 0; i < n; i++) {
    const j = (i + n - 1) % n, d1 = ds[j], d2 = ds[i], n1 = [-dir[j][1], dir[j][0]], n2 = [-dir[i][1], dir[i][0]], c = n1[0] * n2[0] + n1[1] * n2[1], q = 1 - c * c;
    let k1, k2; if (q > 0.04) { k1 = (d1 - c * d2) / q; k2 = (d2 - c * d1) / q; } else k1 = k2 = Math.max(d1, d2) / (1 + Math.max(0, c));
    let x = n1[0] * k1 + n2[0] * k2, y = n1[1] * k1 + n2[1] * k2; const l = Math.hypot(x, y), most = 3 * Math.max(Math.abs(d1), Math.abs(d2)); if (l > most && l) { x *= most / l; y *= most / l; }
    out.push([r[i][0] + x, r[i][1] + y]);
  }
  for (let i = 0; i < n; i++) { const a = out[i], c = out[(i + 1) % n]; if ((c[0] - a[0]) * dir[i][0] + (c[1] - a[1]) * dir[i][1] < 0.05) return null; }
  return out;
}
const within = ([x, y], rings) => { let inn = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inn = !inn; return inn; };
// Does the next house stand against this edge?
function against(b, a, c) {
  const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = ((c[1] - a[1]) / l) * 0.7, ny = (-(c[0] - a[0]) / l) * 0.7; let n = 0;
  for (const t of [0.2, 0.5, 0.8]) if (b.party(a[0] + (c[0] - a[0]) * t + nx, a[1] + (c[1] - a[1]) * t + ny)) n++;
  return n > 1;
}
// Overhanging plate under the roof.
function eaves(b, kit, rings, z, out, mat, open) {
  const { mesh, p } = b, o = rings.map((r, k) => (open && moved(r, open[k].map((q) => (q ? -out : 0)))) || kit.shift(r, -out));
  mesh.surf('brick'); kit.band(b, o, z - 0.4 * p, z, mat);
  mesh.surf('plain').tint(b.tone * 0.75); kit.slope(b, rings.map((r) => kit.shift(r, 0.02)), o, z - 0.4 * p, z - 0.4 * p + 0.01, mat); // underside
  mesh.tint(b.tone); kit.slope(b, o, rings, z, z + 0.01, mat); mesh.surf('');
}

// Slopes on every side without a neighbour, `want` courses, then a studded top. Works on any outline.
function slopes(b, kit, z, want, run, mat, topMat) {
  const { p } = b;
  for (const tol of [0.15, 0.8, 1.8, 3.2]) {
    const rs = b.rings.map((r) => kit.simple(r, tol)), open = rs.map((r) => r.map((a, i) => !against(b, a, r[(i + 1) % r.length])));
    if (!open.some((o) => o.some((q) => q))) return null;
    const step = (k) => { const out = rs.map((r, n) => moved(r, open[n].map((q) => (q ? k * run - 0.2 * p : 0)))); return out.every((r, n) => r && (!k || r.every(([x, y], i) => { const g = rs[n].length, a = r[(i + g - 1) % g], c = r[(i + 1) % g]; const l1 = Math.hypot(x - a[0], y - a[1]) || 1, l2 = Math.hypot(c[0] - x, c[1] - y) || 1, nx = -(y - a[1]) / l1 - (c[1] - y) / l2, ny = (x - a[0]) / l1 + (c[0] - x) / l2; return within([x + nx * 0.06, y + ny * 0.06], rs); }))) ? out : null; };
    const chain = [step(0)]; if (!chain[0]) continue;
    for (let k = 1; k <= want; k++) { const q = step(k); if (!q) break; chain.push(q); }
    if (chain.length < 2) continue;
    if (tol > 0.5) { b.mesh.surf('plain'); kit.cap(b, b.rings, z + 0.03, mat); }
    for (let k = 0; k + 1 < chain.length; k++) course(b, kit, chain[k], chain[k + 1], z + k * 1.2 * p, mat, k);
    const n = chain.length - 1;
    return { floor: floorOf(b, kit, chain[n], z + n * 1.2 * p, topMat || mat), n, rings: rs, open };
  }
  return null;
}

// Pitched roof on a rectangle: gable ends of the wall's bricks, or hipped; a studded ridge either way.
function pitched(b, kit, z, mat, wall, rect, hipped, shut) {
  const { mesh, p } = b, { e, L, W } = rect, H = 1.2 * p, ov = 0.25 * p, oa = shut[0] ? 0 : ov, oc = shut[1] ? 0 : ov; // no overhang into the next house
  const span = W / 2 + ov - p / 2, flat = span / p > 4.4; // wide houses take the shallow 33 degree slopes
  const n = Math.max(1, Math.round(span / (flat ? 2 * p : p))), run = span / n;
  const Q = (s, d, h) => [e.a[0] + e.ux * s + e.nx * d, e.a[1] + e.uy * s + e.ny * d, h], A = (q, h) => [q[0], q[1], h];
  for (let k = 0; k < n; k++) {
    const d0 = -ov + k * run, d1 = d0 + run, z0 = z + k * H, lip = 0.2 * H;
    const ring = (d) => (hipped ? [Q(d, d, 0), Q(L - d, d, 0), Q(L - d, W - d, 0), Q(d, W - d, 0)] : [Q(-oa, d, 0), Q(L + oc, d, 0), Q(L + oc, W - d, 0), Q(-oa, W - d, 0)]), lo = ring(d0), hi = ring(d1);
    if (hipped) { course(b, kit, [lo], [hi], z0, mat, k); continue; }
    for (const [i, j] of [[0, 1], [2, 3]]) {
      mesh.surf('plain').tint(b.tone * 0.9).quad(A(lo[i], z0), A(lo[j], z0), A(lo[j], z0 + lip), A(lo[i], z0 + lip), mat);
      mesh.tint(b.tone).surf('slope').quad(A(lo[i], z0 + lip), A(lo[j], z0 + lip), A(hi[j], z0 + H), A(hi[i], z0 + H), mat, (k % 2) * p);
    }
    // The sides of the slope bricks show at the gable, in the roof's colour.
    mesh.surf('plain').tint(b.tone * 0.94);
    for (let i = 0; i < 4; i++) { const q = lo[i], r = hi[i]; mesh.tri(A(q, z0), A(r, z0), A(r, z0 + H), mat); mesh.tri(A(q, z0), A(r, z0 + H), A(q, z0 + lip), mat); }
    // Between them the wall goes on, brick by brick.
    mesh.tint(b.tone).surf('brick');
    mesh.quad(Q(0, W - d1, z0), Q(0, d1, z0), Q(0, d1, z0 + H), Q(0, W - d1, z0 + H), wall, (k % 2) * p);
    mesh.quad(Q(L, d1, z0), Q(L, W - d1, z0), Q(L, W - d1, z0 + H), Q(L, d1, z0 + H), wall, (k % 2) * p);
    if (k === 0) { mesh.surf('plain').tint(b.tone * 0.7); mesh.quad(Q(-oa, W + ov, z), Q(L + oc, W + ov, z), Q(L + oc, -ov, z), Q(-oa, -ov, z), mat); mesh.tint(b.tone); }
  }
  // The ridge: a row of bricks with their studs showing.
  const top = z + n * H, s0 = hipped ? -ov + n * run : -oa, s1 = hipped ? L - s0 : L + oc, len = s1 - s0, h = 0.4 * p;
  if (len < 0.4 * p) return { H, top };
  const m = Math.max(1, Math.round(len / p)), c = [Q(s0, W / 2 - p / 2, top), Q(s1, W / 2 - p / 2, top), Q(s1, W / 2 + p / 2, top), Q(s0, W / 2 + p / 2, top)];
  mesh.surf('plain').tint(b.tone * 0.95); for (let i = 0; i < 4; i++) mesh.quad(c[i], c[(i + 1) % 4], A(c[(i + 1) % 4], top + h), A(c[i], top + h), mat);
  mesh.tint(b.tone).surf('row'); const w = m * p, uv = [[-p / 2, 0], [w - p / 2, 0], [w - p / 2, p], [-p / 2, p]], t = c.map((q) => A(q, top + h));
  mesh.tri(t[0], t[1], t[2], mat, [uv[0], uv[1], uv[2]], [0, 0, 1]); mesh.tri(t[0], t[2], t[3], mat, [uv[0], uv[2], uv[3]], [0, 0, 1]);
  const s = Q(s0 + len / m / 2, W / 2, 0); b.rows.push([s[0], s[1], (e.ux * len) / m, (e.uy * len) / m, m, top + h, mat, b.tone]);
  mesh.surf('');
  return { H, top: top + h };
}

// ---- what stands on the roofs -----------------------------------------------------
// Sizes in studs; everything has studs on top like the real thing.
function block(b, x, y, z, w, d, h, mat, a, studs = true, surf = 'brick') {
  const { mesh, p } = b; mesh.surf(surf).box(x, y, z, w * p, d * p, h * p, mat, a); mesh.surf('');
  // The studs on top are painted by the shader only on floors, so the box top is smooth and gets real ones.
  if (studs) for (let j = 0; j < Math.round(d); j++) { const u = -(w - 1) / 2, v = j - (d - 1) / 2, c = Math.cos(a), s = Math.sin(a); b.rows.push([x + (u * c - v * s) * p, y + (u * s + v * c) * p, c * p, s * p, Math.round(w), z + h * p, mat, b.tone]); }
}
function chimney(b, x, y, z, h, mat, a) {
  block(b, x, y, z, 1, 1, h, mat, a, false); block(b, x, y, z + h * b.p, 1.25, 1.25, 0.3, 'roofd', a, false, 'plain');
  b.mesh.surf('plain').tube(x, y, z + (h + 0.3) * b.p, 0.32 * b.p, 0.32 * b.p, 0.55 * b.p, mat === 'red' ? 'roofd' : 'red', 8); b.mesh.surf('');
}
const THINGS = {
  hatch(b, x, y, z, a, pl) { // the stairs' little house with a sloping top
    const { mesh, p } = b; block(b, x, y, z, 2, 3, 1.5, pl.wall, a, false);
    const c = Math.cos(a), s = Math.sin(a), Q = (u, v, h) => [x + (u * c - v * s) * p, y + (u * s + v * c) * p, z + h * p];
    mesh.surf('slope').quad(Q(-1.1, -1.6, 1.5), Q(1.1, -1.6, 1.5), Q(1.1, 0.5, 2.7), Q(-1.1, 0.5, 2.7), pl.slope);
    mesh.surf('plain'); mesh.quad(Q(1.1, 1.6, 1.5), Q(-1.1, 1.6, 1.5), Q(-1.1, 1.6, 2.7), Q(1.1, 1.6, 2.7), pl.slope);
    for (const q of [1, -1]) { const t = [Q(q * 1.1, -1.6 * q, q > 0 ? 1.5 : 1.5), Q(q * 1.1, 1.6 * q, 1.5)]; mesh.tri(t[0], t[1], Q(q * 1.1, q > 0 ? 1.6 : 0.5, 2.7), pl.slope); mesh.tri(...(q > 0 ? [t[0], Q(1.1, 1.6, 2.7), Q(1.1, 0.5, 2.7)] : [t[0], Q(-1.1, 0.5, 2.7), Q(-1.1, 1.6, 2.7)]), pl.slope); }
    mesh.quad(Q(-1.1, 0.5, 2.7), Q(1.1, 0.5, 2.7), Q(1.1, 1.6, 2.7), Q(-1.1, 1.6, 2.7), pl.slope);
    b.rows.push([...Q(-0.5, 1.05, 0).slice(0, 2), c * p, s * p, 2, z + 2.7 * p, pl.slope, b.tone]);
    mesh.quad(Q(1.02, -0.5, 0.1), Q(1.02, 0.5, 0.1), Q(1.02, 0.5, 1.3), Q(1.02, -0.5, 1.3), 'brown'); mesh.surf('');
  },
  cooler(b, x, y, z, a) { // air conditioner: grey box, round fan grille
    const { mesh, p } = b; block(b, x, y, z, 2, 2, 0.8, 'trim', a, false, 'plain');
    mesh.surf('plain').tube(x, y, z + 0.8 * p, 0.8 * p, 0.8 * p, 0.12 * p, 'dark', 12); mesh.tube(x, y, z + 0.92 * p, 0.25 * p, 0.25 * p, 0.12 * p, 'flat', 8); mesh.surf('');
  },
  skylight(b, x, y, z, a) { // clear blue slope in a white frame
    const { mesh, p } = b, c = Math.cos(a), s = Math.sin(a), Q = (u, v, h) => [x + (u * c - v * s) * p, y + (u * s + v * c) * p, z + h * p];
    block(b, x, y, z, 2, 2, 0.4, 'trim', a, false, 'plain'); mesh.surf('plain');
    mesh.quad(Q(-0.85, -0.85, 0.4), Q(0.85, -0.85, 0.4), Q(0.85, 0, 1.1), Q(-0.85, 0, 1.1), 'glass'); mesh.quad(Q(0.85, 0.85, 0.4), Q(-0.85, 0.85, 0.4), Q(-0.85, 0, 1.1), Q(0.85, 0, 1.1), 'glass');
    mesh.tri(Q(0.85, -0.85, 0.4), Q(0.85, 0.85, 0.4), Q(0.85, 0, 1.1), 'trim'); mesh.tri(Q(-0.85, 0.85, 0.4), Q(-0.85, -0.85, 0.4), Q(-0.85, 0, 1.1), 'trim'); mesh.surf('');
  },
  vent(b, x, y, z) { const { mesh, p } = b; mesh.surf('plain').tube(x, y, z, 0.4 * p, 0.4 * p, 1.2 * p, 'flat', 8); mesh.tube(x, y, z + 1.2 * p, 0.55 * p, 0.3 * p, 0.35 * p, 'roofd', 8); mesh.surf(''); },
  tank(b, x, y, z, a) { // water tower on legs
    const { mesh, p } = b, c = Math.cos(a), s = Math.sin(a); mesh.surf('plain');
    for (const [u, v] of [[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]]) mesh.box(x + (u * c - v * s) * p, y + (u * s + v * c) * p, z, 0.25 * p, 0.25 * p, 1.2 * p, 'dark', a);
    mesh.tube(x, y, z + 1.2 * p, 1.25 * p, 1.25 * p, 0.2 * p, 'dark', 12); mesh.surf('brick').tube(x, y, z + 1.4 * p, 1.1 * p, 1.1 * p, 2 * p, 'brown', 12, false); mesh.surf('plain').tube(x, y, z + 3.4 * p, 1.2 * p, 0.3 * p, 0.9 * p, 'roofd', 12); mesh.surf('');
  },
};
const FOOT = { hatch: [2, 3], cooler: [2, 2], skylight: [2, 2], vent: [1, 1], tank: [3, 3], chimney: [1, 1] };
// Puts things on whole studs of a floor, clear of each other.
function furnish(b, floor, list, n, plan) {
  const { p, f } = b, used = [], big = floor.rects.filter((r) => r[2] >= 2 && r[3] >= 2);
  if (!big.length) return;
  const all = big.reduce((s, r) => s + r[2] * r[3], 0);
  for (let t = 0, done = 0; t < n * 4 && done < n; t++) {
    const what = list[(done + (t >> 1)) % list.length], [w, d] = FOOT[what];
    let k = b.rng() * all, r = big[0]; for (const q of big) if ((k -= q[2] * q[3]) <= 0) { r = q; break; }
    if (r[2] < w || r[3] < d) continue;
    const i = r[0] + Math.floor(b.rng() * (r[2] - w + 0.99)), j = r[1] + Math.floor(b.rng() * (r[3] - d + 0.99));
    if (used.some((q) => i < q[0] + q[2] + 1 && q[0] < i + w + 1 && j < q[1] + q[3] + 1 && q[1] < j + d + 1)) continue;
    used.push([i, j, w, d]); done++;
    const [x, y] = P(f, p, i + w / 2 + floor.ou, j + d / 2 + floor.ov);
    if (what === 'chimney') chimney(b, x, y, floor.z, 1.6, plan.wall === 'red' ? 'brown' : 'red', f.a); else THINGS[what](b, x, y, floor.z, f.a, plan);
  }
}
// Dormers in the first course of a mansard roof: a white frame under a small double slope brick.
function dormers(b, roof, z, mat, max) {
  const { mesh, p } = b, sides = []; let n = 0;
  roof.rings.forEach((r, k) => r.forEach((a, i) => { if (!roof.open[k][i]) return; const c = r[(i + 1) % r.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]); if (len > 6 * p) sides.push([len, a, (c[0] - a[0]) / len, (c[1] - a[1]) / len]); }));
  for (const [len, a, ux, uy] of sides.sort((q, r) => r[0] - q[0])) {
    const k = Math.floor((len / p - 1.5) / 4.5);
    for (let i = 0; i < k && n < max; i++, n++) {
      const s = ((i + 0.5) * len) / k, Q = (u, d, h) => [a[0] + ux * (s + u * p) - uy * d * p, a[1] + uy * (s + u * p) + ux * d * p, z + h * p], w = 0.8, f = -0.1, e = 1.7, h = 0.95, t = 1.75;
      mesh.surf('plain'); mesh.quad(Q(-w, f, 0), Q(w, f, 0), Q(w, f, h), Q(-w, f, h), 'trim'); mesh.quad(Q(w, f, 0), Q(w, e, 0), Q(w, e, h), Q(w, f, h), 'trim'); mesh.quad(Q(-w, e, 0), Q(-w, f, 0), Q(-w, f, h), Q(-w, e, h), 'trim');
      mesh.quad(Q(-0.55, f - 0.03, 0.2), Q(0.55, f - 0.03, 0.2), Q(0.55, f - 0.03, h - 0.08), Q(-0.55, f - 0.03, h - 0.08), 'glass');
      const g = f - 0.15, o = w + 0.15;
      mesh.quad(Q(o, g, h), Q(o, e, h), Q(0, e, t), Q(0, g, t), mat); mesh.quad(Q(-o, e, h), Q(-o, g, h), Q(0, g, t), Q(0, e, t), mat);
      mesh.tint(b.tone * 0.92); mesh.tri(Q(-o, g, h), Q(o, g, h), Q(0, g, t), mat); mesh.tri(Q(o, e, h), Q(-o, e, h), Q(0, e, t), mat); mesh.tint(b.tone);
    }
  }
  mesh.surf('');
}

// ---- the whole roof -----------------------------------------------------------------
// Which way the ridge runs: along the long side, but in a row of houses along the street.
function ridge(b) {
  const { p, rect } = b, { e, L, W } = rect, Q = (s, d) => [e.a[0] + e.ux * s + e.nx * d, e.a[1] + e.uy * s + e.ny * d];
  const long = (against(b, Q(0, 0), Q(L, 0)) ? 1 : 0) + (against(b, Q(L, W), Q(0, W)) ? 1 : 0);
  if (long && L < 13 * p) return { e: { a: Q(L, 0), ux: e.nx, uy: e.ny, nx: -e.ux, ny: -e.uy }, L: W, W: L };
  return W < 13 * p ? rect : null;
}
// b: see roofs.js; needs b.p (stud pitch in metres), b.rows = [] and b.wallName (texture name of the walls).
export function brickCrown(b, kit) {
  const { mesh, top, p, area } = b, plan = brickPlan(b.kind, top, b.h1, b.h2, b.wallName);
  mesh.k = 1 / p; b.tone = 0.97 + b.h2 * 0.06; mesh.tint(b.tone);
  b.f = frameOf(b);
  if (b.cut) { floorOf(b, kit, b.rings, top + 0.08, plan.far); return; } // half a building at a tile border: no parapet along the cut
  const small = Math.min(b.maxX - b.minX, b.maxY - b.minY) < 2.6 * p;
  const rect = plan.type === 'pitched' && b.rect && b.rect.W > 1.8 * p && ridge(b);
  if (rect) {
    const { e, L, W } = rect, end = (s) => against(b, [e.a[0] + e.ux * s + (s ? 0 : e.nx * W), e.a[1] + e.uy * s + (s ? 0 : e.ny * W)], [e.a[0] + e.ux * s + (s ? e.nx * W : 0), e.a[1] + e.uy * s + (s ? e.ny * W : 0)]), shut = [end(0), end(L)];
    const r = pitched(b, kit, top, plan.slope, plan.wall, rect, b.h1 > 0.72 && !shut[0] && !shut[1] && L > W * 1.1, shut);
    if (area > 35 && b.h2 > 0.25) { const s = L * (b.h1 < 0.36 ? 0.24 : 0.74), d = W / 2 - Math.min(W * 0.24, 1.4 * p); chimney(b, e.a[0] + e.ux * s + e.nx * d, e.a[1] + e.uy * s + e.ny * d, top + 0.3 * r.H, (r.top - top) / p + 0.7, plan.wall === 'red' ? 'brown' : 'red', Math.atan2(e.uy, e.ux)); }
    return;
  }
  if ((plan.type === 'pitched' || plan.type === 'mansard') && !small) {
    const house = plan.type === 'pitched', want = house ? 3 : area > 220 && b.h2 > 0.4 ? 2 : 1;
    const r = slopes(b, kit, top, want, p, plan.slope, plan.far);
    if (r) {
      eaves(b, kit, r.rings, top, 0.3 * p, plan.trim, r.open);
      if (!house && top > 6) dormers(b, r, top, plan.slope, 14);
      furnish(b, r.floor, house ? ['chimney'] : ['chimney', 'skylight', 'chimney', 'vent'], house ? 1 : Math.min(6, 1 + Math.floor(area / 140)), plan);
      return;
    }
  }
  // Flat roof: a cornice, a brick parapet with studs, plates inside.
  const low = plan.type === 'hall', h = low ? 0.4 * p : 0.8 * p;
  const wall = small ? null : parapet(b, kit, top, h, low ? plan.trim : b.h1 > 0.6 ? plan.wall : plan.trim);
  if (!wall) { eaves(b, kit, b.rings, top + 0.4 * p, 0.12 * p, plan.trim); floorOf(b, kit, b.rings, top + 0.4 * p + 0.02, plan.far); return; }
  if (!low) eaves(b, kit, wall.rs, top, 0.22 * p, plan.trim);
  const floor = floorOf(b, kit, wall.inn, top + 0.08, plan.far);
  if (low) { furnish(b, floor, ['skylight', 'cooler', 'skylight', 'vent'], Math.min(18, 2 + Math.floor(area / 260)), plan); return; }
  if (plan.type === 'tower' && b.half > 4 * p) { // a smaller block on top, like the last bricks of a skyscraper
    const r = b.inset(3 * p);
    if (r) {
      mesh.surf('brick'); kit.band(b, r, top + 0.08, top + 2.4 * p, plan.wall); eaves(b, kit, r, top + 2.8 * p, 0.2 * p, plan.trim);
      const f2 = floorOf(b, kit, r, top + 2.8 * p + 0.02, plan.trim); furnish(b, f2, ['cooler', 'vent'], 2, plan);
      if (b.c && b.inside(b.c)) { mesh.surf('plain').tube(b.c[0], b.c[1], top + 2.8 * p, 0.45 * p, 0.45 * p, 1.2 * p, 'trim', 8); mesh.tube(b.c[0], b.c[1], top + 4 * p, 0.14 * p, 0.08 * p, 5 * p, 'red', 6); mesh.surf(''); }
      return;
    }
  }
  furnish(b, floor, b.h2 > 0.7 && area > 200 ? ['hatch', 'tank', 'cooler', 'vent', 'skylight'] : ['hatch', 'cooler', 'chimney', 'skylight', 'vent'], Math.min(8, 1 + Math.floor(area / 110)), plan);
}
