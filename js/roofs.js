// Roofs and crowns of the buildings, as real sloped geometry (js/mesh.js)
// instead of stacked steps: hipped and gabled roofs, battlements and spires,
// neon rims, shingles behind false fronts, mushroom caps, hologram edges.
// blocks.js calls crown() once per building with its outline in metres.
import earcut from '../vendor/earcut.js';
import { brickCrown, brickPlan } from './brickroof.js';

const close = (r) => [...r, r[0]];
const hyp = Math.hypot;

// Moves every edge of a ring d metres to its left without any checks (d < 0: outwards).
function shift(r, d) {
  const n = r.length, out = [];
  for (let i = 0; i < n; i++) {
    const p0 = r[(i - 1 + n) % n], p1 = r[i], p2 = r[(i + 1) % n];
    let ax = p1[0] - p0[0], ay = p1[1] - p0[1], bx = p2[0] - p1[0], by = p2[1] - p1[1];
    const la = hyp(ax, ay) || 1, lb = hyp(bx, by) || 1; ax /= la; ay /= la; bx /= lb; by /= lb;
    const k = Math.max(0.4, 1 + ax * bx + ay * by);
    out.push([p1[0] - ((ay + by) * d) / k, p1[1] + ((ax + bx) * d) / k]);
  }
  return out;
}

const at = (p, z) => [p[0], p[1], z];

// ---- pieces -------------------------------------------------------------------
// b: { mesh, rings (outer counter-clockwise, holes clockwise, open), inset(d) }

export function cap(b, rings, z, mat) { // flat top, any outline
  const flat = [], holes = [];
  rings.forEach((r, i) => { if (i) holes.push(flat.length / 2); for (const p of r) flat.push(p[0], p[1]); });
  const t = earcut(flat, holes), P = (i) => [flat[i * 2], flat[i * 2 + 1], z];
  for (let i = 0; i < t.length; i += 3) {
    let [p, q, r] = [P(t[i]), P(t[i + 1]), P(t[i + 2])];
    if ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) < 0) [q, r] = [r, q];
    b.mesh.tri(p, q, r, mat, [p, q, r], [0, 0, 1]);
  }
}
// Vertical band round the outline, facing out.
function band(b, rings, z0, z1, mat) {
  for (const r of rings) { let u = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; b.mesh.quad(at(p, z0), at(q, z0), at(q, z1), at(p, z1), mat, u); u += hyp(q[0] - p[0], q[1] - p[1]); } }
}
// Sloping ring between two outlines of the same point count.
function slope(b, lo, hi, z0, z1, mat) {
  lo.forEach((r, k) => { let u = 0; for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length; b.mesh.quad(at(r[i], z0), at(r[j], z0), at(hi[k][j], z1), at(hi[k][i], z1), mat, u); u += hyp(r[j][0] - r[i][0], r[j][1] - r[i][1]); } });
}
// Moulding under the roof edge.
function cornice(b, z0, z1, out, mat) {
  const o = b.rings.map((r) => shift(r, -out));
  band(b, o, z0, z1, mat);
  slope(b, o, b.rings, z1, z1 + 0.001, mat);
}
// Low wall round a flat roof; the flat roof itself lies inside it.
function parapet(b, z, h, thick, mat, floor) {
  const inn = b.inset(thick);
  if (!inn) { cap(b, b.rings, z + 0.12, floor); return false; }
  band(b, b.rings, z, z + h, mat); slope(b, b.rings, inn, z + h, z + h + 0.001, mat);
  band(b, inn.map((r) => r.slice().reverse()), z + 0.1, z + h, mat);
  cap(b, inn, z + 0.12, floor);
  return true;
}
// An outline without its small notches: roofs run straight over bays and steps of the wall.
function simple(r, tol) {
  let q = r.slice();
  for (let go = true; go && q.length > 4;) {
    let best = tol, at = -1; go = false;
    for (let i = 0; i < q.length; i++) { const a = q[(i + q.length - 1) % q.length], p = q[i], c = q[(i + 1) % q.length], l = hyp(c[0] - a[0], c[1] - a[1]) || 1, d = Math.abs((p[0] - a[0]) * (c[1] - a[1]) - (p[1] - a[1]) * (c[0] - a[0])) / l; if (d < best) { best = d; at = i; } }
    if (at >= 0) { q.splice(at, 1); go = true; }
  }
  return q;
}
// Hipped roof: the outline drawn in as far as it goes (at most maxRun), flat on top.
function hip(b, z, pitch, maxRun, mat, topMat, eave = 0.35) {
  for (const tol of [0.15, 0.7, 1.6, 3]) {
    const rs = b.rings.map((r) => simple(r, tol)), est = b.halfOf(rs);
    for (const f of tol > 1 ? [0.9, 0.6, 0.4] : [0.95, 0.8, 0.6]) {
      const d = Math.min(maxRun, est * f);
      if (d < 0.8) break;
      const inn = b.inset(d, rs);
      if (!inn) { if (maxRun < est * 0.6) break; continue; }
      const lo = rs.map((r) => shift(r, -eave));
      if (tol > 0.5) cap(b, b.rings, z + 0.03, topMat);
      slope(b, lo, inn, z - eave * pitch * 0.4, z + d * pitch, mat);
      cap(b, inn, z + d * pitch, topMat);
      return d * pitch;
    }
  }
  return 0;
}
// Mansard: steep lower part, shallow top.
function mansard(b, z, mat, topMat, h = 3, run = 1.1) {
  const a = b.inset(run); if (!a) return 0;
  slope(b, b.rings, a, z, z + h, mat);
  const c = b.inset(Math.min(run + 3.5, b.half * 0.9));
  if (c) { slope(b, a, c, z + h, z + h + 0.9, topMat); cap(b, c, z + h + 0.9, topMat); } else cap(b, a, z + h, topMat);
  return h + 0.9;
}
// Gabled roof on a rectangle; the ridge runs along the long side.
function gable(b, z, pitch, mat, wall, ov = 0.45) {
  const { e, L, W } = b.rect;
  const P = (s, d, h) => [e.a[0] + e.ux * s + e.nx * d, e.a[1] + e.uy * s + e.ny * d, h];
  const h = (W / 2) * pitch, lo = z - ov * pitch, t = 0.14;
  b.mesh.quad(P(-ov, -ov, lo), P(L + ov, -ov, lo), P(L + ov, W / 2, z + h), P(-ov, W / 2, z + h), mat);
  b.mesh.quad(P(L + ov, W + ov, lo), P(-ov, W + ov, lo), P(-ov, W / 2, z + h), P(L + ov, W / 2, z + h), mat);
  b.mesh.tri(P(0, W, z), P(0, 0, z), P(0, W / 2, z + h), wall, [[0, 0], [W, 0], [W / 2, h]]); b.mesh.tri(P(L, 0, z), P(L, W, z), P(L, W / 2, z + h), wall, [[0, 0], [W, 0], [W / 2, h]]);
  for (const s of [-ov, L + ov]) for (const [d0, d1] of [[-ov, W / 2], [W / 2, W + ov]]) { // barge boards
    const z0 = d0 < 0 ? lo : z + h, z1 = d0 < 0 ? z + h : lo; b.mesh.quad(P(s, d0, z0 - t * 2), P(s, d1, z1 - t * 2), P(s, d1, z1 + 0.02), P(s, d0, z0 + 0.02), 'trim');
  }
  return h;
}
function teeth(b, z, h, len, gap, thick, mat, skip = 0, vary = 0) {
  let n = 0;
  for (const e of b.edges) {
    const k = Math.max(1, Math.floor(e.len / (len + gap))), a = Math.atan2(e.uy, e.ux);
    for (let i = 0; i < k && n < 70; i++) { if (b.rng() < skip) continue; const s = ((i + 0.5) * e.len) / k; b.mesh.box(e.a[0] + e.ux * s + e.nx * thick / 2, e.a[1] + e.uy * s + e.ny * thick / 2, z, Math.min(len, e.len / k * 0.7), thick, h + vary * b.rng(), mat, a); n++; }
  }
}
// Sharp outer corners, a little inside the walls: places for turrets.
function corners(b, inn) {
  const r = b.rings[0], n = r.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = r[(i + n - 1) % n], v = r[i], c = r[(i + 1) % n], d1 = [v[0] - a[0], v[1] - a[1]], d2 = [c[0] - v[0], c[1] - v[1]], l1 = hyp(...d1), l2 = hyp(...d2);
    if (l1 < 4 || l2 < 4) continue;
    const turn = Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]);
    if (turn < 0.9) continue;
    const nx = -d1[1] / l1 - d2[1] / l2, ny = d1[0] / l1 + d2[0] / l2, l = hyp(nx, ny) || 1;
    out.push([v[0] + (nx / l) * inn, v[1] + (ny / l) * inn]);
  }
  return out;
}
const edgeAngle = (e) => Math.atan2(e.uy, e.ux);
const onEdge = (e, s, d) => [e.a[0] + e.ux * s + e.nx * d, e.a[1] + e.uy * s + e.ny * d];
// Scatters roof furniture over a flat roof, clear of the edge.
function furnish(b, z, list, n) {
  const e = b.long; if (!e || !b.c) return;
  for (let i = 0, tries = 0; i < n && tries < n * 4; tries++) {
    const x = b.minX + b.rng() * (b.maxX - b.minX), y = b.minY + b.rng() * (b.maxY - b.minY);
    if (![[-1.7, 0], [1.7, 0], [0, -1.7], [0, 1.7]].every(([u, v]) => b.inside([x + u, y + v]))) continue;
    b.prop(list[Math.floor(b.rng() * list.length)], x, y, z, edgeAngle(e) + (b.rng() < 0.5 ? 0 : Math.PI / 2), 0.9 + b.rng() * 0.3); i++;
  }
}
// Upper tier set back from the edge. Returns its outline.
function tier(b, z, d, h, wall, top, trim) {
  const r = b.inset(d); if (!r) return null;
  band(b, r, z, z + h, wall); if (trim) band(b, r.map((q) => shift(q, -0.1)), z + h - 0.35, z + h + 0.1, trim); cap(b, r, z + h + 0.1, top);
  return r;
}
const dormers = (b, z, d, every, max) => { let n = 0; for (const e of b.edges) { if (e.len < 7) continue; const k = Math.floor(e.len / every); for (let i = 0; i < k && n < max; i++, n++) { const [x, y] = onEdge(e, ((i + 0.5) * e.len) / k, d); b.prop('dormer', x, y, z, edgeAngle(e), 1); } } };
const chimneys = (b, z, n, d = 1.6) => { const e = b.long; if (!e || e.len < 5) return; for (let i = 0; i < n; i++) { const [x, y] = onEdge(e, e.len * (0.22 + (0.56 * i) / Math.max(1, n - 1)) + b.rng(), Math.min(d, b.half * 0.8)); if (b.inside([x, y])) b.prop('chimney', x, y, z, edgeAngle(e), 1); } };

// ---- one crown per look ----------------------------------------------------------
const CROWN = {
  normal(b) {
    const { top, kind } = b;
    if (top <= 30 && kind !== 'hall' && b.half > 1) {
      const h = b.rect && b.area < 260 ? gable(b, top, 0.75, 'roof', 'wall') : hip(b, top, 0.62, 5, top > 15 ? 'roofb' : 'roof', top > 15 ? 'flatb' : 'flat');
      if (h) { if (b.h2 > 0.4) chimneys(b, top + h * 0.35, b.area > 250 ? 2 : 1); return; }
    }
    parapet(b, top, 0.6, 0.35, 'trim', 'flat'); if (b.area > 260) furnish(b, top + 0.12, ['ac', 'vent', 'ac'], Math.min(5, b.area / 220));
  },

  la(b) {
    const { top, kind, h1, h2, area } = b;
    if (top <= 9 && kind !== 'hall' && b.half > 1.5 && h1 < 0.72) {
      const h = b.rect && h2 < 0.55 ? gable(b, top, 0.4, 'roof', 'wall', 0.7) : hip(b, top, 0.4, 4.5, h2 < 0.7 ? 'roof' : 'roofb', 'flat', 0.7);
      if (h) { if (h2 > 0.5) chimneys(b, top + h * 0.3, 1); return; }
    }
    if (top > 30 && b.half > 7) { // stepped tower with a lit crown, helipad or mast
      parapet(b, top, 0.8, 0.4, 'trim', 'flat');
      const r = tier(b, top, 3, 4.5, 'wallb', 'flat', 'trim');
      if (r && b.c) { if (h1 < 0.45) { b.mesh.tube(b.c[0], b.c[1], top + 4.6, 5, 5, 0.35, 'dark', 20); b.mesh.tube(b.c[0], b.c[1], top + 4.96, 4.4, 4.4, 0.02, 'white', 20); b.mesh.tube(b.c[0], b.c[1], top + 5, 3.9, 3.9, 0.02, 'dark', 20); b.mesh.box(b.c[0], b.c[1], top + 5.05, 0.5, 3.4, 0.03, 'white', edgeAngle(b.long)); } else if (b.inside(b.c)) b.prop('mast', b.c[0], b.c[1], top + 4.6, 0, 1.5); }
      return;
    }
    cornice(b, top - 0.35, top + 0.05, 0.18, 'trim');
    parapet(b, top, 0.75, 0.35, h1 < 0.3 ? 'trimb' : 'trim', laFlat(kind, h1));
    if (area > 60) furnish(b, top + 0.12, h2 < 0.35 ? ['solar', 'solar', 'ac'] : ['ac', 'ac', 'vent', 'dish'], Math.min(kind === 'hall' ? 10 : 6, 1 + area / 90));
    if (h2 > 0.82 && area > 160 && top > 9 && b.c && b.inside(b.c)) b.prop('tank', b.c[0], b.c[1], top + 0.12, h1 * 6, 1);
    else if (h2 > 0.68 && area > 200 && b.long.len > 9 && top < 26) { const [x, y] = onEdge(b.long, b.long.len / 2, 1.2); b.prop('roofAd', x, y, top + 0.12, edgeAngle(b.long), 1); }
  },

  souls(b) {
    const { top, kind, h1, area } = b;
    if (h1 < 0.11 && top <= 20 && kind !== 'hall') { // a ruin: no roof, broken walls, rubble inside
      cap(b, b.rings, top + 0.05, 'dark'); teeth(b, top, 0.5, 1.6, 0.9, 0.7, 'stone', 0.25, 3); furnish(b, top + 0.05, ['rock'], 3); return;
    }
    const pointed = kind !== 'hall' && top <= 26 && b.half > 1.2;
    if (pointed) {
      const mat = h1 < 0.55 ? 'roof' : h1 < 0.85 ? 'roofb' : 'roofc', h = b.rect && b.rect.W < 16 ? gable(b, top, 1.25, mat, 'wall', 0.4) : hip(b, top, 1.35, 6.5, mat, 'roofd');
      if (!h) parapet(b, top, 0.9, 0.5, 'stone', 'roofd');
      if (h) {
        if (b.rect && b.rect.W < 16) { const { e, L, W } = b.rect; for (const s of [0, L]) { const [x, y] = onEdge(e, s, W / 2); b.mesh.tint(1).tube(x, y, top + h - 0.2, 0.12, 0, 1.6, 'metal', 4); } }
        else dormers(b, top + 0.7, 0.9, 6.5, 14);
        if (area > 90) chimneys(b, top + h * 0.3, 2);
      }
      if (area > 420 && b.half > 4 && b.h2 < 0.45) for (const [x, y] of corners(b, 0.7).slice(0, 3)) turret(b, x, y, top, 1.7, 5, 5.5);
      if (area > 500 && b.c && b.inside(b.c) && b.h2 > 0.55) spire(b, b.c[0], b.c[1], top + (h || 0) * 0.6, 2.2, 7, 11);
      return;
    }
    cornice(b, top - 0.5, top + 0.1, 0.45, 'trim'); cap(b, b.rings, top + 0.12, 'flat'); teeth(b, top + 0.1, 1.5, 1.5, 1.2, 0.7, 'stone', 0.05);
    for (const [x, y] of corners(b, 1.2).slice(0, 8)) turret(b, x, y, top - 1, 2.3, 6.5, 6.5);
    if (b.c && b.inside(b.c) && b.half > 6) { const s = Math.min(6, b.half * 0.45); b.mesh.box(b.c[0], b.c[1], top, s * 2, s * 2, 8, 'wall', edgeAngle(b.long)); spire(b, b.c[0], b.c[1], top + 8, s * 0.95, 1.5, s * 3.2); }
  },

  cyber(b) {
    const { top, kind, h1, h2, area } = b, neon = ['glow', 'glowb', 'glowc'][Math.floor(h1 * 2.99)];
    parapet(b, top, 0.95, 0.4, 'trim', 'flat');
    if (h2 < 0.62 || top > 30) { const o = b.rings.map((r) => shift(r, -0.07)); band(b, o, top + 0.5, top + 0.78, neon); }
    if (top > 24 && b.half > 6) {
      const r = tier(b, top, 2.5, 5, 'wallb', 'flat', neon), q = r && h1 > 0.3 ? tier(b, top + 5.1, 5, 7, 'wall', 'flat', 'glowb') : null;
      if (b.c && b.inside(b.c)) b.prop('mast', b.c[0], b.c[1], top + (q ? 12.2 : r ? 5.1 : 0.1), 0, 1.8);
      if (h2 > 0.4) { const [x, y] = onEdge(b.long, b.long.len / 2, 1); b.prop('roofAd', x, y, top + 0.1, edgeAngle(b.long), 1.6); }
      for (const e of b.edges) if (e.len > 9 && b.rng() < 0.4) strip(b, e, e.len * (0.2 + b.rng() * 0.6), 4, top, 0.5, neon);
      return;
    }
    if (area > 45) furnish(b, top + 0.12, ['ac', 'ac', 'vent', 'dish', 'ac'], Math.min(kind === 'hall' ? 12 : 8, 1 + area / 60));
    if (top > 8) for (const e of b.edges) if (e.len > 6 && b.rng() < 0.3) blade(b, e, 1 + b.rng() * (e.len - 2), Math.min(top - 1, 8 + b.rng() * 6), Math.min(6, top - 6), b.rng() < 0.5 ? 'glow' : 'glowc');
    if (h2 > 0.76 && b.long.len > 9) { const [x, y] = onEdge(b.long, b.long.len / 2, 1.1); b.prop('roofAd', x, y, top + 0.12, edgeAngle(b.long), 1); }
  },

  west(b) {
    const { top, kind, h1, h2, area, rect } = b;
    if (rect && rect.W >= 3.5 && rect.W < 18 && top <= 14) {
      const h = gable(b, top, kind === 'hall' ? 0.7 : 0.62, h1 < 0.45 ? 'roof' : h1 < 0.75 ? 'roofb' : 'roofc', b.front ? 'wallb' : 'wall', 0.5);
      if (h2 > 0.35 && area > 40) chimneys(b, top + h * 0.35, 1);
      return;
    }
    if (kind !== 'tower' && b.half > 1.5) { const h = hip(b, top, 0.45, 7, h1 < 0.5 ? 'roof' : 'roofb', 'flat', 0.5); if (h) { if (h2 > 0.3) chimneys(b, top + h * 0.35, 2); return; } }
    cornice(b, top - 0.6, top + 0.5, 0.45, 'trim'); teeth(b, top - 0.9, 0.5, 0.35, 0.6, -0.5, 'trim'); parapet(b, top + 0.5, 0.7, 0.35, 'trimb', 'flat'); furnish(b, top + 0.62, ['vent', 'chimney'], 2);
    if (h2 > 0.75 && b.c && b.inside(b.c)) b.prop('tank', b.c[0], b.c[1], top + 0.6, 0, 1.1);
  },

  kart(b) {
    const { top, kind, h1, h2, area, c } = b, caps = ['roof', 'roofb', 'roofc', 'roofd'], mat = caps[Math.floor(h2 * 3.99)];
    if (c && b.round && b.round.ratio < 1.75 && top <= 18 && kind !== 'hall' && b.round.far < 14) { // a mushroom house
      const R = b.round.far * 1.12, h = Math.max(2.4, R * 0.62);
      b.mesh.tube(c[0], c[1], top - 0.5, R * 0.75, R, 0.55, 'white', 20, false); b.mesh.ball(c[0], c[1], top + 0.02, R, h, mat, 20, 6, 0.5);
      b.mesh.tint(1); for (let i = 0; i < 5; i++) { const a = i * 1.257 + h1 * 6, t = 0.5; b.mesh.ball(c[0] + Math.cos(a) * R * Math.cos(t), c[1] + Math.sin(a) * R * Math.cos(t), top + Math.sin(t) * h, R * 0.2, R * 0.16, 'white', 9, 5); }
      b.mesh.ball(c[0], c[1], top + h * 0.97, R * 0.26, h * 0.1, 'white', 10, 4); return;
    }
    if (kind === 'tower' || kind === 'glass' || (top > 14 && area > 400 && h1 < 0.28)) { // castle: battlements, coned corner towers
      cornice(b, top - 0.6, top + 0.1, 0.5, 'white'); cap(b, b.rings, top + 0.12, 'flat'); teeth(b, top + 0.1, 1.3, 1.6, 1.3, 0.8, 'wall');
      for (const [x, y] of corners(b, 1.4).slice(0, 4)) { b.mesh.tube(x, y, top - 3, 2.3, 2.3, 7.5, 'wall', 12, false); b.mesh.tube(x, y, top + 4.3, 2.8, 2.8, 0.5, 'white', 12); b.mesh.tube(x, y, top + 4.8, 2.7, 0, 5.4, mat, 12, false); b.prop('pennant', x, y, top + 9.7, h1 * 6, 1); }
      return;
    }
    if (kind !== 'hall' && b.half > 1.5) { const h = b.rect && b.rect.W < 14 ? gable(b, top, 0.85, mat, 'wall', 0.7) : hip(b, top, 0.8, 5, mat, 'flatb', 0.6); if (h) { if (area > 200) { dormers(b, top + 0.8, 1.1, 8, 8); if (c && b.inside(c)) b.prop('pennant', c[0], c[1], top + h - 0.1, h1 * 6, 1.3); } return; } }
    parapet(b, top, 1.2, 0.5, 'sign', 'flat'); for (const [x, y] of corners(b, 0.6).slice(0, 8)) b.prop('pennant', x, y, top + 1.1, h1 * 6, 1.4); if (area > 300) furnish(b, top + 0.12, ['vent', 'ac'], 4);
  },

  lego(b) { brickCrown(b, { cap, band, slope, shift, simple }); }, // brickroof.js

  stellar(b) {
    const { top, h1, h2, area } = b, ruin = h1 < 0.3;
    if (ruin && b.half > 1.5) { cap(b, b.rings, top + 0.05, 'dark'); teeth(b, top, 0.6, 2.2, 1, 0.5, 'wallb', 0.3, 4.5); band(b, b.rings.map((r) => shift(r, -0.05)), top - 0.18, top + 0.05, 'glow'); return; }
    parapet(b, top, 0.5, 0.3, 'trim', 'flat'); band(b, b.rings.map((r) => shift(r, -0.05)), top + 0.28, top + 0.5, 'glow');
    if (top > 20 && b.half > 5) { tier(b, top, 2.5, 4, 'wall', 'flat', 'glow'); if (b.c && b.inside(b.c)) { b.mesh.tube(b.c[0], b.c[1], top + 4, 0.35, 0.1, 13, 'glowb', 4, false); b.mesh.tube(b.c[0], b.c[1], top + 11, 0, 1, 1, 'glowc', 4, false); b.mesh.tube(b.c[0], b.c[1], top + 12, 1, 0, 2, 'glowc', 4, false); } return; }
    if (area > 90) furnish(b, top + 0.12, h2 < 0.5 ? ['dish', 'vent', 'crate'] : ['crate', 'solar'], Math.min(4, area / 120));
  },
};
function turret(b, x, y, z, r, h, cone) { const m = b.mesh; m.tube(x, y, z - 3.5, r * 0.35, r, 2, 'stone', 9, false); m.tube(x, y, z - 1.5, r, r, h + 1.5, 'wall', 9, false); m.tube(x, y, z + h, r * 1.16, r * 1.16, 0.5, 'trim', 9); m.tube(x, y, z + h + 0.5, r * 1.14, 0, cone, 'roof', 9, false); m.tube(x, y, z + h + cone + 0.2, 0.09, 0, 1.3, 'metal', 4, false); for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; m.box(x + Math.cos(a) * r, y + Math.sin(a) * r, z + h * 0.45, 0.12, 0.45, 1.3, 'glow', a); } }
function spire(b, x, y, z, r, h, cone) { const m = b.mesh; m.tube(x, y, z, r, r, h, 'wall', 8, false); m.tube(x, y, z + h, r * 1.18, r * 1.18, 0.6, 'trim', 8); m.tube(x, y, z + h + 0.6, r * 1.1, 0, cone, 'roof', 8, false); m.tube(x, y, z + h + cone + 0.4, 0.14, 0, 2.2, 'metal', 4, false); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.393; const px = x + Math.cos(a) * r * 1.05, py = y + Math.sin(a) * r * 1.05; m.tube(px, py, z + h * 0.6, r * 0.2, r * 0.2, h * 0.4 + 1, 'stone', 5, false); m.tube(px, py, z + h + 1, r * 0.24, 0, r * 1.2, 'roof', 5, false); } }
// A line of light up a wall, s metres along edge e.
function strip(b, e, s, z0, z1, w, mat) { const P = (d, z) => [...onEdge(e, s + d, -0.12), z]; b.mesh.quad(P(0, z0), P(w, z0), P(w, z1), P(0, z1), mat); }
// A sign that sticks out from the wall.
function blade(b, e, s, ztop, h, mat) { if (h < 2) return; const [x, y] = onEdge(e, s, -0.95); b.mesh.box(x, y, ztop - h, 0.24, 1.4, h, 'dark', edgeAngle(e)); for (let z = ztop - h + 0.3; z < ztop - 0.8; z += 1.1) b.mesh.box(x, y, z, 0.3, 0.95, 0.75, mat, edgeAngle(e)); }

// The colour a roof shows from far away, where crown() is not worth its triangles.
export function plainRoof(look, kind, top, h1, h2, wall) {
  switch (look) {
    case 'normal': return top <= 30 && kind !== 'hall' ? (top > 15 ? 'roofb' : 'roof') : 'flat';
    case 'la': return top <= 9 && kind !== 'hall' && h1 < 0.72 ? (h2 < 0.7 ? 'roof' : 'roofb') : laFlat(kind, h1);
    case 'souls': return top <= 26 && kind !== 'hall' ? (h1 < 0.55 ? 'roof' : h1 < 0.85 ? 'roofb' : 'roofc') : 'flat';
    case 'west': return kind === 'tower' ? 'flat' : h1 < 0.5 ? 'roof' : 'roofb';
    case 'kart': return kind === 'hall' || kind === 'tower' || kind === 'glass' ? 'flat' : ['roof', 'roofb', 'roofc', 'roofd'][Math.floor(h2 * 3.99)];
    case 'lego': return brickPlan(kind, top, h1, h2, wall).far;
    default: return 'flat';
  }
}
const laFlat = (kind, h1) => (kind === 'hall' ? 'flatb' : h1 < 0.45 ? 'flat' : h1 < 0.75 ? 'flatb' : 'wallb');

export const CROWN_LOOKS = Object.keys(CROWN);
export function crown(look, b) { CROWN[look](b); }
export { close };
