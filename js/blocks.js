// 3D buildings for both looks (pixel blocks, or plain colours in the normal look).
//
// The vector tiles merge every building of the same height in a tile into one
// big multipolygon, so a style expression can't tell a garden shed from a
// block of flats. Here each polygon is split out and measured, and gets:
//   - walls picked by height and footprint size (timber huts, brick houses,
//     big low halls, stone apartment blocks, glass towers);
//   - a roof shaped to its size: stepped tiled roofs on houses and blocks of
//     flats (red tiles when low, slate when taller), flat gravel roofs with a
//     stair/lift housing on towers and big halls.
// The result feeds the 'wb-blocks' GeoJSON source that the style draws.

import { STUD_RADIUS, STUD_HEIGHT, PITCH, TILE_STUDS, MOSAIC, studLon, studLat, lonOfX, latOfY, xOfLon, yOfLat, studColour, pitchMetres } from './brickgrid.js';

const SOURCE = 'wb-blocks';
const TILE_Z = 14; // the tiles' max zoom: buildings crossing a tile edge arrive clipped
const BLOCK = 3; // metres per block
// Wall textures repeat every 16 texels, which MapLibre maps to exactly 4 m of
// height at any latitude. Looks with windows snap building heights to whole
// storeys of this size so a window is never cut off by the roof line.
const STOREY = 4;
const MAX_CACHE = 60000;

const M_PER_DEG_LAT = 110540;
const M_PER_DEG_LON = 111320;

function tileX(lon) { return Math.floor(((lon + 180) / 360) * 2 ** TILE_Z); }
function tileY(lat) {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** TILE_Z);
}

function ringArea(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}

function ringPerimeter(r) {
  let p = 0;
  for (let i = 1; i < r.length; i++) p += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
  return p;
}

function centroid(r) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    a += f; cx += (r[j][0] + r[i][0]) * f; cy += (r[j][1] + r[i][1]) * f;
  }
  if (Math.abs(a) < 1e-9) return null;
  return [cx / (3 * a), cy / (3 * a)];
}

function inside(pt, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

const scaleRing = (r, c, s) => r.map(([x, y]) => [c[0] + (x - c[0]) * s, c[1] + (y - c[1]) * s]);

// Even-odd test against all rings of a polygon.
function insidePoly(pt, rings) {
  let c = false;
  for (const r of rings) if (inside(pt, r)) c = !c;
  return c;
}

// Drops repeated points and the closing point.
function openRing(r) {
  const out = [];
  for (const p of r) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) out.push(p);
  }
  const f = out[0], l = out[out.length - 1];
  if (out.length > 1 && Math.hypot(f[0] - l[0], f[1] - l[1]) <= 0.05) out.pop();
  return out;
}

// Moves every edge of an open ring d metres to its left (into the building
// when outer rings run counter-clockwise and holes clockwise). Returns null
// when the ring collapses, i.e. an edge flips round or a corner leaves the
// building: that is where the roof reaches its ridge.
function offsetRing(r, d, rings) {
  const n = r.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = r[(i - 1 + n) % n], p1 = r[i], p2 = r[(i + 1) % n];
    let ax = p1[0] - p0[0], ay = p1[1] - p0[1], bx = p2[0] - p1[0], by = p2[1] - p1[1];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    ax /= la; ay /= la; bx /= lb; by /= lb;
    const n1 = [-ay, ax], n2 = [-by, bx];
    const k = Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]); // limits spikes at sharp corners
    const q = [p1[0] + ((n1[0] + n2[0]) * d) / k, p1[1] + ((n1[1] + n2[1]) * d) / k];
    if (!insidePoly(q, rings)) return null;
    out.push(q);
  }
  for (let i = 0; i < n; i++) {
    const a0 = r[i], a1 = r[(i + 1) % n], b0 = out[i], b1 = out[(i + 1) % n];
    if ((a1[0] - a0[0]) * (b1[0] - b0[0]) + (a1[1] - a0[1]) * (b1[1] - b0[1]) <= 0) return null;
  }
  return out;
}

const close = (r) => [...r, r[0]];

// A ring shrunk toward its centre stays inside the outline when every shrunk
// corner is inside it (true for the boxy shapes buildings mostly have).
function fits(r, c, scales) {
  for (const s of scales) {
    for (const p of scaleRing(r, c, s)) if (!inside(p, r)) return false;
  }
  return true;
}

export function wallKind(top, area) {
  if (top > 36) return 'quartz';
  if (top > 16) return 'stone';
  if (area >= 1500) return 'hall';
  if (area < 220 && top <= 9) return 'plank';
  return 'brick';
}

// ---- per-look character ------------------------------------------------------
// The game looks go beyond colours: each has its own building kinds (colour
// variety), roof shapes and extra pieces (battlements, false fronts, mushroom
// domes, chimneys). Variety is picked from a hash of the building's position,
// so it stays the same every time you look.

function hash01(x, y, salt = 0) {
  const v = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
  return v - Math.floor(v);
}
function rngOf(seed) {
  let s = (Math.floor(seed * 1e9) % 2147483646) + 1;
  return () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
}
const pick = (arr, h) => arr[Math.min(arr.length - 1, Math.floor(h * arr.length))];

// Wall kind by size (and a hash for colour variety) per look; others use wallKind.
const KIND_OF = {
  // Neighbour-aware: g is a 5-step lattice over the building's position, so buildings next to
  // each other get different kinds (a hash alone repeats on neighbours by chance).
  west(top, area, h, g) {
    const l = g === undefined ? h : g;
    if (top > 16) return pick(['stone', 'stonebank', 'stonejail', 'stonecourt', 'stone'], l);
    if (area >= 1500) return l < 0.5 ? 'hall' : 'hallb';
    if (top > 8 || area >= 300) return pick(['brick', 'brickb', 'bricksaloon', 'brickhotel', 'brickgen'], l);
    return pick(['plank', 'plankb', 'plankc', 'plankd', 'plankadobe'], l); // log cabins, weathered and painted boards, adobe
  },
  kart(top, area, h, g) {
    const l = g === undefined ? h : g;
    if (top > 36) return 'quartz';
    if (top > 16) return pick(['stone', 'stoneb'], l * 0.99);
    if (area >= 1500) return 'hall';
    if (area >= 300 || top > 8) return pick(['plankc', 'plankd', 'plankc', 'plankd', 'brickb'], l); // item shops and pit garages
    return pick(['plank', 'plankb', 'brick', 'plank', 'plankb', 'brickb'], l);
  },
  // Stellar Ruins: prefab shelters and containers, white ceramic and plant buildings, glass and ceramic towers.
  stellar(top, area, h, g) {
    const l = g === undefined ? h : g;
    if (top > 36) return 'quartz';
    if (top > 16) return pick(['stone', 'stoneb', 'stonec', 'stone', 'stoneb'], l);
    if (area >= 1500) return 'hall';
    if (area >= 300 || top > 8) return pick(['brick', 'brickb', 'brickc', 'brickb', 'brick'], l);
    return pick(['plank', 'plankb', 'plankc', 'plankb', 'plank'], l);
  },
  lego(top, area, h) {
    if (top > 36) return 'quartz';
    if (top > 16) return h < 0.5 ? 'stone' : 'stoneb';
    if (area >= 1500) return 'hall';
    if (area < 220 && top <= 9) return pick(['plank', 'plankb', 'plankc', 'plankd'], h);
    return pick(['brick', 'brickb', 'brickc'], h);
  },
};

// Roof material by size and a hash, per look.
const ROOF_OF = {
  kart: (top, h) => (top > 15 ? 'slate' : pick(['tile', 'tileb', 'tilec'], h)),
};

// ---- small geometry helpers (metres) ----
const ccwRing = (m) => (ringArea(m) > 0 ? m : m.slice().reverse());

// Edges of an open ring running counter-clockwise: inward normal (nx, ny).
function edgeList(m) {
  const out = [];
  for (let i = 0; i < m.length; i++) {
    const a = m[i], b = m[(i + 1) % m.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    if (len < 0.6) continue;
    out.push({ a, b, len, ux: dx / len, uy: dy / len, nx: -dy / len, ny: dx / len });
  }
  return out;
}

// Roof and height rules per look.
//   inset, rise, eaves, maxSteps  stepped roofs: how far each ring moves in,
//                                 how high each step is, the eaves trim, and
//                                 the most steps
//   pitchedMax                    tallest building (m) that gets a pitched roof
//   snap                          heights in whole 3 m blocks
//   slab, box, parapet            flat roofs: cap, rooftop housing, rim trim
// Frontier towns are low: heights are scaled for looks listed here.
const HEIGHT_SCALE = { west: 0.5 };

const SHAPE = {
  block: { inset: 1.4, rise: 1.1, eaves: 0.5, maxSteps: 5, slab: 0.4, box: 2.6, pitchedMax: 30, snap: true },
  normal: { inset: 0.6, rise: 0.4, eaves: 0.3, maxSteps: 10, slab: 0.3, box: 2.4, pitchedMax: 30 },
  la: { inset: 1.0, rise: 0.3, eaves: 0.3, maxSteps: 4, slab: 0.3, box: 2.6, pitchedMax: 0, parapet: 0.5 }, // Californian: low clay-tile roofs on bungalows, flat stucco decks with parapets, rooftop plant and setback towers
  souls: { storey: true, inset: 0.7, rise: 1.2, eaves: 0.4, maxSteps: 10, slab: 0.4, box: 2.6, pitchedMax: 9 }, // steep gabled roofs on huts; everything bigger is a keep or tower with battlements, turrets and spires
  cyber: { inset: 1, rise: 0.5, eaves: 0.3, maxSteps: 0, slab: 0.4, box: 3.4, pitchedMax: 0, parapet: 0.9 }, // flat roofs with a neon rim
  west: { storey: true, inset: 0.45, rise: 0.22, eaves: 0.3, maxSteps: 12, slab: 0.3, box: 1.6, pitchedMax: 14, hallRoof: true, parapet: 0.6 }, // shallow shingle roofs, false fronts and porches
  kart: { storey: true, inset: 1.2, rise: 0.9, eaves: 0.5, maxSteps: 3, slab: 0.5, box: 2.8, pitchedMax: 20, parapet: 1.0, parapetKind: 'check' }, // mushroom domes, cone towers, chequered grandstands
  stellar: { inset: 1, rise: 0.5, eaves: 0.3, maxSteps: 0, slab: 0.35, box: 2.6, pitchedMax: 0, parapet: 0.45 }, // flat decks with an amber light rim, plant housings and masts
  lego: { storey: true, inset: 1, rise: 0.4, eaves: 0.25, maxSteps: 0, slab: 0.4, box: 0, pitchedMax: 0 }, // flat studded brick tops
};

// ---- look-specific pieces ---------------------------------------------------
// Each decorator gets a context and adds pieces; it returns true when it also
// made the roof (so the default roof is skipped).

function quadOn(e, s0, s1, d0, d1) {
  const P = (s, d) => [e.a[0] + e.ux * s + e.nx * d, e.a[1] + e.uy * s + e.ny * d];
  return [P(s0, d0), P(s1, d0), P(s1, d1), P(s0, d1)];
}
const longest = (edges) => edges.reduce((b, x) => (x.len > b.len ? x : b), edges[0]);

// Little blocks along every edge: battlements, or broken wall tops.
function teeth(ctx, o) {
  let n = 0;
  for (const e of ctx.edges) {
    const cnt = Math.floor(e.len / o.period);
    for (let k = 0; k < cnt && n < (o.max || 90); k++) {
      if (ctx.rng() < o.skip) continue;
      const s0 = (k + 0.5) * (e.len / cnt) - o.len / 2;
      const hh = o.hmin + ctx.rng() * (o.hmax - o.hmin);
      ctx.add(o.kind || 'edge', o.base, o.base + hh, [ctx.toLL(close(quadOn(e, s0, s0 + o.len, 0, o.thick)))]);
      n++;
    }
  }
}

// Stack of shrinking copies of the outline: a cone or dome.
function cone(ctx, c, z0, s0, steps, dz, kind, round = false) {
  for (let i = 0; i < steps; i++) {
    const s = round ? s0 * Math.sqrt(1 - (i / steps) ** 2) : s0 * (1 - i / steps);
    ctx.add(kind, z0 + i * dz, z0 + (i + 1) * dz, [ctx.toLL(close(scaleRing(ctx.om, c, s)))]);
  }
}

// How round a footprint is: far corner distance over the nearest edge distance
// from the centre (1 for a circle, about 1.4 for a square, large for long strips).
function roundness(om, c) {
  let far = 0, near = Infinity;
  for (const p of om) far = Math.max(far, Math.hypot(p[0] - c[0], p[1] - c[1]));
  for (let i = 0; i < om.length; i++) {
    const a = om[i], b = om[(i + 1) % om.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    near = Math.min(near, Math.abs((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / l);
  }
  return { far, ratio: far / Math.max(near, 0.5) };
}

// Round dome or cone: stacked 16-gons of shrinking radius.
function disc(ctx, c, R, z0, steps, dz, kind, round) {
  for (let i = 0; i < steps; i++) {
    const r = R * (round ? Math.sqrt(1 - (i / steps) ** 2) : 1 - i / steps);
    const ring = [];
    for (let k = 0; k < 16; k++) ring.push([c[0] + Math.cos((k / 16) * 2 * Math.PI) * r, c[1] + Math.sin((k / 16) * 2 * Math.PI) * r]);
    ctx.add(kind, z0 + i * dz, z0 + (i + 1) * dz, [ctx.toLL(close(ring))]);
  }
}

// Gabled roof on a rectangular building: many thin steps across the short
// side read as one smooth slope. e is the long edge (the ridge runs along it),
// L and W the building's length and depth. Returns the ridge height.
function gable(ctx, e, L, W, { ov, kind, maxH, slope, inset = 0 }) {
  const { add, toLL, top } = ctx;
  const q = (s0, s1, d0, d1) => [toLL(close(quadOn(e, s0, s1, d0, d1)))];
  W -= 2 * inset; L -= 2 * inset; // the roof sits on a stepped-back tier
  const half = W / 2 + ov;
  const n = Math.max(4, Math.min(16, Math.round(half / 0.4)));
  const stepD = half / n;
  const rise = Math.min(stepD * slope, maxH / n);
  let z = top;
  for (let i = 0; i < n; i++) {
    const d = -ov + stepD * i;
    if (W - 2 * d < 0.3) break;
    add(kind, z, z + rise, q(inset - ov, inset + L + ov, inset + d, inset + W - d));
    z += rise;
  }
  return z - top;
}

const DECOR = {
  // Ashen Kingdom: roofless ruins, crenellated keeps with corner turrets,
  // towers with spires; houses keep their steep gabled roofs.
  souls(ctx) {
    const { add, om, toLL, top, area, c, S, wall, h1, simple } = ctx;
    const house = wall === 'plank';
    if (h1 < 0.16 && top <= 24 && wall !== 'hall') { // a ruin: no roof, broken wall tops
      teeth(ctx, { period: 2.2, len: 1.3, thick: 0.9, base: top, hmin: 0.3, hmax: 2.8, skip: 0.4, kind: 'stone', max: 60 });
      return true;
    }
    if (house) return false;
    const zr = top + S.slab;
    add('slab', top, zr, ctx.poly);
    teeth(ctx, { period: 3.6, len: 2.1, thick: 1.1, base: zr, hmin: 1.9, hmax: 1.9, skip: 0.12 });
    if (wall === 'hall' || area >= 500) { // corner turrets with pointed caps
      const n = om.length, found = [];
      for (let i = 0; i < n; i++) {
        const a = om[(i + n - 1) % n], v = om[i], b = om[(i + 1) % n];
        const d1 = [v[0] - a[0], v[1] - a[1]], d2 = [b[0] - v[0], b[1] - v[1]];
        const l1 = Math.hypot(...d1), l2 = Math.hypot(...d2);
        if (l1 < 1 || l2 < 1) continue;
        const turn = Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]);
        if (turn < 0.9) continue; // only sharp convex corners
        const nx = -d1[1] / l1 - d2[1] / l2, ny = d1[0] / l1 + d2[0] / l2, nl = Math.hypot(nx, ny) || 1;
        found.push([turn, [v[0] + (nx / nl) * 1.6, v[1] + (ny / nl) * 1.6]]);
      }
      found.sort((x, y) => y[0] - x[0]);
      for (const [, p] of found.slice(0, 6)) {
        const sq = (h) => toLL(close([[p[0] - h, p[1] - h], [p[0] + h, p[1] - h], [p[0] + h, p[1] + h], [p[0] - h, p[1] + h]]));
        add('stone', zr, zr + 6.5, [sq(1.7)]);
        add('slate', zr + 6.5, zr + 8.0, [sq(2.2)]);
        add('slate', zr + 8.0, zr + 9.5, [sq(1.6)]);
        add('slate', zr + 9.5, zr + 11.0, [sq(1.0)]);
        add('slate', zr + 11.0, zr + 12.5, [sq(0.45)]);
      }
    }
    if (simple && c && wall !== 'hall' && fits(om, c, [0.55])) { // a spire in the middle
      const tall = wall === 'quartz';
      cone(ctx, c, zr, tall ? 0.45 : 0.55, tall ? 10 : 7, tall ? 1.7 : 1.5, 'slate');
    }
    return true;
  },

  // Wild West (frontier towns as in the Wild West games): rectangular houses get
  // a gabled shingle roof, a porch on the long side and often a stone chimney
  // on a gable end; stores get a false front. Everything else keeps the
  // default shallow roof.
  west(ctx) {
    const { add, toLL, top, area, wall, edges, h1, h2 } = ctx;
    const house = /^plank(?!adobe)/.test(wall) || wall === 'plankadobe', store = /^brick/.test(wall);
    if ((!house && !store) || area < 25 || area > 2500 || !edges.length) return false;
    const ei = edges.indexOf(longest(edges));
    const e = edges[ei], L = e.len;
    if (L < 4.5) return false;
    const rect = edges.length === 4 && edges.every((q, i) => {
      const n = edges[(i + 1) % 4];
      return Math.abs(q.ux * n.ux + q.uy * n.uy) < 0.3;
    });
    const end = edges[(ei + 1) % edges.length];
    const W = rect ? end.len : 0;
    const q = (s0, s1, d0, d1) => [toLL(close(quadOn(e, s0, s1, d0, d1)))];

    // Porch: a roof on posts along the front, level with the first floor.
    if ((house && L >= 6 && area >= 40) || store) {
      const pz = Math.max(3, Math.min(top - 0.5, 3.4));
      add('edge', pz, pz + 0.3, q(0.1, L - 0.1, -0.15, -2.2));
      const posts = L > 9 ? [0.5, L / 2, L - 0.5] : [0.5, L - 0.5];
      for (const t of posts) add('edge', 0, pz, q(t - 0.15, t + 0.15, -2.0, -1.7));
    }
    // False front: a board above the roof edge, taller in the middle.
    if (store || (house && h2 < 0.3 && area >= 80 && L >= 7)) {
      const fk = pick(['front', 'frontb', 'frontc', 'frontd'], h2 * 0.999 + (wall === 'brick' ? 0 : 0.0));
      add(fk, top, top + 2.2, q(0, L, -0.06, 0.5));
      add(fk, top + 2.2, top + 3.4, q(L * 0.3, L * 0.7, -0.06, 0.5));
    }
    // Gabled roof on rectangular buildings: the ridge runs along the long side.
    if (rect && top <= 12 && area <= 1500 && W >= 4) {
      const hr = gable(ctx, e, L, W, { ov: 0.45, kind: pick(['tile', 'tile', 'tileb', 'tilec'], h1 * 0.97 + 0.01), maxH: 3.6, slope: 0.62 });
      if (house && h1 > 0.35) { // stone chimney against a gable end
        const m = end.len / 2;
        add('chim', 0, top + hr + 1.2, [toLL(close(quadOn(end, m - 0.7, m + 0.7, -0.9, 0.3)))]);
      }
      return true;
    }
    return false;
  },

  // Los Santos: low clay-tile roofs on bungalows; everything else is a flat stucco
  // deck with a parapet, rooftop air units, solar rows and water tanks; towers step back.
  la(ctx) {
    const { add, om, toLL, top, area, c, S, wall, h1, h2, rng, edges, simple, poly } = ctx;
    if (!simple || !c || !edges.length || poly.length !== 1) return false;
    const ei = edges.indexOf(longest(edges));
    const e = edges[ei], L = e.len;
    const rect = edges.length === 4 && edges.every((q, i) => {
      const n = edges[(i + 1) % 4];
      return Math.abs(q.ux * n.ux + q.uy * n.uy) < 0.3;
    });
    const W = rect ? edges[(ei + 1) % 4].len : 0;
    const q = (s0, s1, d0, d1) => [toLL(close(quadOn(e, s0, s1, d0, d1)))];
    const zr = top + S.slab;
    // Bungalows: a gentle hipped-looking clay roof (many thin steps read as a smooth slope).
    if (rect && top <= 9 && wall !== 'hall' && L >= 5 && W >= 4 && area <= 420 && h1 < 0.6) {
      add('edge', top, top + 0.25, poly);
      const hr = gable(ctx, e, L, W, { ov: 0.35, kind: h2 < 0.25 ? 'slate' : 'tile', maxH: 1.9, slope: 0.3 });
      if (h2 > 0.6 && L > 8) add('box', top, top + hr + 1.1, q(L * 0.62, L * 0.62 + 0.9, W * 0.3, W * 0.3 + 0.9)); // chimney
      return true;
    }
    add('slab', top, zr, poly);
    const m = openRing(om);
    const rim = offsetRing(ringArea(m) > 0 ? m : m.slice().reverse(), 0.5, [close(m)]);
    if (rim) add('edge', zr, zr + 0.55, [poly[0], toLL(close(rim))]);
    if (top > 16 && fits(om, c, [0.62])) { // setback tier, housing and a mast
      add('edge', zr, zr + 3.2, [toLL(close(scaleRing(om, c, 0.62)))]);
      if (fits(om, c, [0.3])) add('box', zr + 3.2, zr + 5.6, [toLL(close(scaleRing(om, c, 0.3)))]);
      if (h2 > 0.55 && fits(om, c, [0.07])) add('box', zr + 5.6, zr + 11 + h1 * 6, [toLL(close(scaleRing(om, c, 0.06)))]);
      return true;
    }
    if (rect && L >= 6 && W >= 4) {
      const k = Math.min(wall === 'hall' ? 8 : 4, Math.floor(L / 4)); // air-conditioning units in a row
      for (let i = 0; i < k; i++) {
        const sx = (i + 0.5) * (L / k) + (rng() - 0.5) * 0.6, dd = W * (0.35 + rng() * 0.3);
        add('box', zr, zr + 0.8 + rng() * 0.6, q(sx - 0.65, sx + 0.65, dd - 0.6, dd + 0.6));
      }
      if (h2 < 0.4 && W >= 6 && L >= 8) { // two rows of solar panels
        add('slate', zr, zr + 0.55, q(1.5, L - 1.5, 1.1, 2.3));
        add('slate', zr, zr + 0.55, q(1.5, L - 1.5, W - 2.3, W - 1.1));
      } else if (h2 > 0.7 && area >= 200 && fits(om, c, [0.2])) { // a wooden-style water tank on legs
        disc(ctx, c, 1.5, zr + 1.2, 4, 0.8, 'box', false);
        add('box', zr, zr + 1.2, [toLL(close(scaleRing(om, c, 0.035)))]);
      }
    }
    return true;
  },

  // Stellar Ruins: some buildings are broken shells, towers carry crowns and masts,
  // mid-size roofs grow moss, small ones carry a water tank.
  stellar(ctx) {
    const { add, om, toLL, top, area, c, S, wall, h1, h2, simple } = ctx;
    if (!simple || !c) return false;
    const zr = top + S.slab;
    if (h1 < 0.13 && top > 8 && top <= 40 && wall !== 'hall') { // a broken shell: jagged top, overgrown
      teeth(ctx, { period: 2.4, len: 1.5, thick: 0.8, base: top, hmin: 0.4, hmax: 3.2, skip: 0.35, kind: 'slab', max: 60 });
      if (fits(om, c, [0.3])) add('moss', top, top + 0.3, [toLL(close(scaleRing(om, c, 0.6)))]);
      return true;
    }
    if (top > 16 && fits(om, c, [0.5])) { // a crown tier, a mast and a beacon
      add('slab', top, zr, ctx.poly);
      add('edge', zr, zr + 0.45, [ctx.poly[0], toLL(close(scaleRing(om, c, 0.94)))]);
      add(wall === 'quartz' ? 'slab' : 'box', zr, zr + 3.4, [toLL(close(scaleRing(om, c, 0.55)))]);
      if (fits(om, c, [0.12])) {
        add('box', zr + 3.4, zr + 3.4 + 5 + h2 * 9, [toLL(close(scaleRing(om, c, 0.08)))]);
        add('edge', zr + 3.4 + 5 + h2 * 9, zr + 4.4 + 5 + h2 * 9, [toLL(close(scaleRing(om, c, 0.12)))]);
      }
      return true;
    }
    if (top <= 8 && area < 300 && fits(om, c, [0.3])) { // lean-to deck with a water tank
      add('slab', top, zr, ctx.poly);
      disc(ctx, [c[0], c[1]], Math.min(1.3, Math.sqrt(area) * 0.2), zr, 3, 0.8, 'box', false);
      return true;
    }
    if (h2 < 0.5 && fits(om, c, [0.3])) { // overgrown deck
      add('slab', top, zr, ctx.poly);
      add('moss', zr, zr + 0.3, [toLL(close(scaleRing(om, c, 0.55 + h1 * 0.2)))]);
      return true;
    }
    return false;
  },

  // Kart Circuit: mushroom caps on houses, striped cones on towers.
  kart(ctx) {
    const { add, poly, om, top, area, c, wall, h2, simple, toLL } = ctx;
    if (!simple || !c) return false;
    if (wall === 'plankd' && top <= 16) { // pit garage: flat roof with a chequered fascia and a rooftop box
      add('check', top, top + 0.9, poly);
      if (fits(om, c, [1.6])) { add('box', top + 0.9, top + 2.6, [toLL(close([[c[0] - 1.5, c[1] - 1.5], [c[0] + 1.5, c[1] - 1.5], [c[0] + 1.5, c[1] + 1.5], [c[0] - 1.5, c[1] + 1.5]]))]); }
      return true;
    }
    if (/^(plank|brick)/.test(wall) && top <= 16) {
      if (!fits(om, c, [0.5])) return false;
      add('edge', top, top + 0.5, poly);
      const R = Math.min(3.6, Math.max(2.2, Math.sqrt(area) * 0.22));
      const rd = roundness(om, c);
      // Squarish buildings get a round cap that overhangs like a mushroom's; long ones a scaled dome.
      if (rd.ratio < 1.9) disc(ctx, c, rd.far * 0.92, top + 0.5, 5, R / 5, ROOF_OF.kart(top, h2), true);
      else cone(ctx, c, top + 0.5, 1.12, 5, R / 5, ROOF_OF.kart(top, h2), true);
      return true;
    }
    if (/^(stone|quartz)/.test(wall)) {
      if (!fits(om, c, [0.9])) return false;
      add('edge', top, top + 0.6, poly);
      const tall = wall === 'quartz';
      const rd = roundness(om, c);
      if (rd.ratio < 1.9) disc(ctx, c, rd.far * 1.08, top + 0.6, tall ? 9 : 7, tall ? 1.7 : 1.4, 'slate', false);
      else cone(ctx, c, top + 0.6, 1.0, tall ? 9 : 7, tall ? 1.7 : 1.4, 'slate');
      return true;
    }
    return false;
  },

  // Brick Town: a stack of bricks. Rectangular buildings step back every storey,
  // leaving a studded ledge; the roof is a flat brick top covered in studs.
  lego(ctx) {
    const { add, toLL, top, area, wall, edges, om } = ctx;
    if (!edges.length || wall === 'hall' || area > 1500 || ctx.poly.length !== 1) return false;
    const ei = edges.indexOf(longest(edges));
    const e = edges[ei], L = e.len;
    const rect = edges.length === 4 && edges.every((q, i) => {
      const n = edges[(i + 1) % 4];
      return Math.abs(q.ux * n.ux + q.uy * n.uy) < 0.3;
    });
    const W = rect ? edges[(ei + 1) % 4].len : 0;
    if (!rect || L < 4 || W < 3) return false;
    const n = Math.round((top - ctx.base) / STOREY);
    const step = 1.6; // one stud pitch: the ledge shows a row of studs
    const tiers = Math.max(1, Math.min(n, 4, Math.floor((Math.min(L, W) / 2 - 1.6) / step) + 1));
    if (n < 2 || tiers < 2) return false; // plain flat roof
    ctx.out[0].properties.top = ctx.base + STOREY;
    const ringM = (d) => close(quadOn(e, d, L - d, d, W - d));
    const ring = (d) => toLL(ringM(d));
    for (let k = 1; k < n; k++) {
      const z = ctx.base + k * STOREY, dPrev = Math.min(k - 1, tiers - 1) * step, d = Math.min(k, tiers - 1) * step;
      if (d > dPrev) ctx.plate(z, z + 0.35, [k === 1 ? ctx.poly[0] : ring(dPrev)], k === 1 ? om : ringM(dPrev), [ringM(d)]);
      add(wall, z, z + STOREY, [ring(d)]);
    }
    ctx.plate(top, top + 0.4, [ring((tiers - 1) * step)], ringM((tiers - 1) * step), []);
    return true;
  },
};

// The outline moved WALL_INSET metres inwards (lon/lat rings in, lon/lat rings out), or null
// when it cannot be moved safely (tiny or odd shapes).
const WALL_INSET = 0.06;
function wallInset(poly, toM, toLL) {
  if (poly.length > 30) return null;
  const rings = poly.map((r, i) => {
    const m = openRing(toM(r));
    return (i === 0) === (ringArea(m) > 0) ? m : m.reverse();
  });
  if (rings.some((r) => r.length < 3)) return null;
  const closed = rings.map(close);
  const out = [];
  for (const r of rings) {
    const o = offsetRing(r, WALL_INSET, closed);
    if (!o) return null;
    out.push(toLL(close(o)));
  }
  return out;
}

// Builds the block features for one polygon (rings in lon/lat).

// look 'lego+' is Brick Town with raised studs (when zoomed in); plain 'lego'
// keeps the studs painted on the roof texture, which is much lighter to draw.
export function blockFeatures(poly, props, look = 'block') {
  const withStuds = look === 'lego+';
  if (withStuds) look = 'lego';
  const S = SHAPE[look] || SHAPE.normal;
  const outer = poly[0];
  if (!outer || outer.length < 4) return [];
  const lon0 = outer[0][0], lat0 = outer[0][1];
  const kx = M_PER_DEG_LON * Math.cos((lat0 * Math.PI) / 180);
  const toM = (r) => r.map(([x, y]) => [(x - lon0) * kx, (y - lat0) * M_PER_DEG_LAT]);
  const toLL = (r) => r.map(([x, y]) => [lon0 + x / kx, lat0 + y / M_PER_DEG_LAT]);

  const om = toM(outer);
  let area = Math.abs(ringArea(om));
  for (let i = 1; i < poly.length; i++) area -= Math.abs(ringArea(toM(poly[i])));
  if (area < 4) return [];

  const hs = HEIGHT_SCALE[look] || 1;
  const h = (Number(props.render_height ?? 6) || 6) * hs;
  const minH = (Number(props.render_min_height ?? 0) || 0) * hs;
  // Block-style looks: heights snap to whole 3 m blocks.
  const U = S.storey ? STOREY : S.snap ? BLOCK : 0;
  const whole = S.storey ? Math.round : Math.ceil;
  const top = U ? U * Math.max(1, whole(h / U)) : Math.max(3, h);
  let base = U ? U * Math.floor(minH / U) : minH;
  if (base >= top) base = Math.max(0, top - U);

  const out = [];
  // Long walls are cut into short pieces: one wall of 100 m is two huge triangles, and a phone
  // GPU working out the texture position across a triangle that big (much of it far off screen
  // when the camera is close) loses precision, so windows shear and break up while the map moves.
  const MAX_EDGE = 5; // metres
  const densify = (ring) => {
    const o = [];
    for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i], b = ring[i + 1];
      o.push(a);
      const len = Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * M_PER_DEG_LAT);
      const n = Math.min(60, Math.floor(len / MAX_EDGE));
      for (let k = 1; k <= n; k++) { const f = k / (n + 1); o.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); }
    }
    o.push(ring[ring.length - 1]);
    return o;
  };
  const add = (t, b, tp, coords) => out.push({
    type: 'Feature', properties: { t, base: b, top: tp }, geometry: { type: 'Polygon', coordinates: coords.map(densify) },
  });
  // Brick Town: a roof plate with raised 3D studs on the world-fixed stud grid
  // (the same grid the roof texture is painted on). Roofs too big to carry
  // thousands of studs keep painted studs instead.
  const MAX_STUDS = 450;
  const BRICK_H = 0.15;
  const plate = (z0, z1, ringsLL, outerM, holesM) => {
    const pm = pitchMetres(lat0), r = STUD_RADIUS * pm;
    let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
    for (const [x, y] of outerM) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
    const lonMin = lon0 + minx / kx, lonMax = lon0 + maxx / kx, latMin = lat0 + miny / M_PER_DEG_LAT, latMax = lat0 + maxy / M_PER_DEG_LAT;
    const i0 = Math.ceil((xOfLon(lonMin) - PITCH / 2) / PITCH), i1 = Math.floor((xOfLon(lonMax) - PITCH / 2) / PITCH);
    const j0 = Math.ceil((yOfLat(latMax) - PITCH / 2) / PITCH), j1 = Math.floor((yOfLat(latMin) - PITCH / 2) / PITCH);
    const studs = [];
    if (withStuds && (i1 - i0 + 1) * (j1 - j0 + 1) <= MAX_STUDS * 2.5) {
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = (studLon(i) - lon0) * kx, y = (studLat(j) - lat0) * M_PER_DEG_LAT;
          const pts = [[x, y], [x + r, y], [x - r, y], [x, y + r], [x, y - r]];
          if (!pts.every((q) => inside(q, outerM))) continue;
          if (holesM.some((hm) => pts.some((q) => inside(q, hm)))) continue;
          studs.push([x, y, studColour(i, j)]);
        }
      }
    }
    const tooMany = !withStuds || (i1 - i0 + 1) * (j1 - j0 + 1) > MAX_STUDS * 2.5 || studs.length > MAX_STUDS;
    add(tooMany ? 'slabp' : 'slab', z0, z1, ringsLL);
    if (tooMany) return;
    // The roof's bricks, as real geometry on the same grid: every whole brick that
    // lies inside the roof gets a slightly inset coloured top, so studs and bricks line up at any zoom.
    const T0 = Math.floor(i0 / TILE_STUDS), T1 = Math.floor(i1 / TILE_STUDS), U0 = Math.floor(j0 / TILE_STUDS), U1 = Math.floor(j1 / TILE_STUDS);
    const gap = 0.07;
    const hverts = holesM.flat();
    const covered = new Set(); // lattice cells under a whole brick
    for (let tj = U0; tj <= U1; tj++) {
      for (let ti = T0; ti <= T1; ti++) {
        for (const b of MOSAIC.bricks) {
          const ci = ti * TILE_STUDS + b.x, cj = tj * TILE_STUDS + b.y;
          if (ci < i0 || ci + b.w - 1 > i1 || cj < j0 || cj + b.h - 1 > j1) continue;
          const x0 = (lonOfX(PITCH * ci) - lon0) * kx + gap, x1 = (lonOfX(PITCH * (ci + b.w)) - lon0) * kx - gap;
          const y1 = (latOfY(PITCH * cj) - lat0) * M_PER_DEG_LAT - gap, y0 = (latOfY(PITCH * (cj + b.h)) - lat0) * M_PER_DEG_LAT + gap;
          const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [(x0 + x1) / 2, (y0 + y1) / 2]];
          if (!pts.every((q) => inside(q, outerM))) continue;
          if (holesM.some((hm) => pts.some((q) => inside(q, hm)))) continue;
          if (outerM.some(([vx, vy]) => vx > x0 && vx < x1 && vy > y0 && vy < y1)) continue;
          if (hverts.some(([vx, vy]) => vx > x0 && vx < x1 && vy > y0 && vy < y1)) continue;
          out.push({ type: 'Feature', properties: { t: 'rbrick', k: b.k, base: z1, top: z1 + BRICK_H }, geometry: { type: 'Polygon', coordinates: [toLL([[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]])] } });
          for (let dj = 0; dj < b.h; dj++) for (let di = 0; di < b.w; di++) covered.add(`${ci + di},${cj + dj}`);
        }
      }
    }
    // A stud whose brick does not fit on the roof (ledges are one stud wide) still
    // sits on a square of its own colour, like a 1 x 1 brick. Squares line up with
    // the grid; in the corners of a turned ledge a smaller one turned with the ledge fits.
    const pmetres = pitchMetres(lat0);
    let ang = 0, longest = 0;
    for (let i = 0; i < outerM.length - 1; i++) {
      const dx = outerM[i + 1][0] - outerM[i][0], dy = outerM[i + 1][1] - outerM[i][1];
      if (Math.hypot(dx, dy) > longest) { longest = Math.hypot(dx, dy); ang = Math.atan2(dy, dx); }
    }
    const square = (x, y, half, a) => {
      const c = Math.cos(a), sn = Math.sin(a);
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + (u * c - v * sn) * half, y + (u * sn + v * c) * half]);
    };
    for (const [x, y, k] of studs) {
      const ci = Math.round((xOfLon(lon0 + x / kx) - PITCH / 2) / PITCH), cj = Math.round((yOfLat(lat0 + y / M_PER_DEG_LAT) - PITCH / 2) / PITCH);
      if (covered.has(`${ci},${cj}`)) continue;
      const tries = [[pmetres * 0.5 - gap, 0], [pmetres * 0.4, 0], [pmetres * 0.36, ang], [pmetres * 0.31, 0], [pmetres * 0.31, ang], [pmetres * 0.27, ang], [pmetres * 0.23, ang]];
      for (const [half, a] of tries) {
        const sq = square(x, y, half, a);
        if (!sq.every((q) => inside(q, outerM))) continue;
        if (holesM.some((hm) => sq.some((q) => inside(q, hm)) || hm.some((v) => inside(v, sq)))) continue;
        if (outerM.some((v) => inside(v, sq))) continue;
        out.push({ type: 'Feature', properties: { t: 'rbrick', k, base: z1, top: z1 + BRICK_H }, geometry: { type: 'Polygon', coordinates: [toLL(close(sq))] } });
        break;
      }
    }
    for (const [x, y, k] of studs) {
      const ring = [];
      for (let a = 0; a < 10; a++) ring.push([x + Math.cos((a / 10) * Math.PI * 2) * r, y + Math.sin((a / 10) * Math.PI * 2) * r]);
      out.push({ type: 'Feature', properties: { t: 'stud', k: k + 6, base: z1, top: z1 + BRICK_H + STUD_HEIGHT }, geometry: { type: 'Polygon', coordinates: [toLL(close(ring))] } });
    }
  };
  const h1 = hash01(outer[0][0], outer[0][1], 1), h2 = hash01(outer[0][0], outer[0][1], 2);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of outer) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const clipped = tileX(minX) !== tileX(maxX) || tileY(minY) !== tileY(maxY);
  // Neighbouring buildings share their party walls exactly. Two walls in the same place with
  // different textures fight over the pixel (the windows flicker between them as you pan or
  // zoom), so each wall sits a few centimetres inside the outline; roofs keep the full outline.
  const cellOf = (m) => Math.floor(m / 8);
  const gx = cellOf(lon0 * kx), gy = cellOf(lat0 * M_PER_DEG_LAT), g = (((gx + 2 * gy) % 5) + 5) % 5 / 5 + 0.1 + h1 * 0.05;
  add((KIND_OF[look] || wallKind)(top, area, h1, g), base, top, clipped ? poly : (wallInset(poly, toM, toLL) || poly));
  const simple = poly.length === 1 && !clipped && outer.length <= 40;
  const c = simple ? centroid(om) : null;

  // Pitched roofs on houses and blocks of flats: rings of roof tiles, each
  // set further in and one step higher, up to the ridge. Courtyard blocks
  // work too: their courtyard edges step inward into the building as well.
  const wall = out[0].properties.t;
  // Look-specific pieces and roofs (battlements, false fronts, domes, ...).
  const dec = DECOR[look];
  if (dec && !clipped && outer.length <= 60) {
    const m = ccwRing(openRing(om));
    if (m.length >= 3) {
      const done = dec({ add, poly, om: m, toLL, top, area, c, S, wall, h1, h2, rng: rngOf(h1), simple, edges: edgeList(m), out, base, plate });
      if (done) return out;
    }
  }
  if (!clipped && top <= S.pitchedMax && (wall !== 'hall' || S.hallRoof) && poly.length <= 30) {
    const rings = poly.map((r, i) => {
      const m = openRing(toM(r));
      const ccw = ringArea(m) > 0;
      return (i === 0) === ccw ? m : m.reverse();
    });
    const closedM = rings.map(close);
    const half = (2 * area) / closedM.reduce((s, r) => s + ringPerimeter(r), 0);
    const maxSteps = Math.min(S.maxSteps, Math.floor(half / S.inset));
    if (rings.every((r) => r.length >= 3) && maxSteps >= 1) {
      const roofT = ROOF_OF[look] ? ROOF_OF[look](top, h2) : top > 15 ? 'slate' : 'tile';
      const dh = S.rise;
      add('edge', top, top + S.eaves, poly); // eaves
      let z = top + S.eaves;
      add(roofT, z, z + dh, poly);
      z += dh;
      for (let i = 1; i <= maxSteps; i++) {
        const level = rings.map((r) => offsetRing(r, S.inset * i, closedM));
        if (level.some((r) => !r)) break; // reached the ridge
        add(roofT, z, z + dh, level.map((r) => toLL(close(r))));
        z += dh;
      }
      return out;
    }
  }

  // Everything else: a flat roof with a parapet line, plus a stair or lift
  // housing on top of mid-size and large buildings.
  if (look === 'lego') plate(top, top + S.slab, poly, om, poly.slice(1).map(toM)); else add('slab', top, top + S.slab, poly);
  if (S.parapet && c && poly.length === 1) {
    // A rim around the roof edge (neon trim): outline ring with the inside cut out.
    const m = openRing(om);
    const rim = offsetRing(ringArea(m) > 0 ? m : m.slice().reverse(), 0.9, [close(m)]);
    if (rim) add(S.parapetKind || 'edge', top + S.slab, top + S.slab + S.parapet, [outer, toLL(close(rim))]);
  }
  if (S.box > 0 && c && area >= 300 && fits(om, c, [0.2])) {
    const s = Math.min(0.3, Math.sqrt(60 / area)); // about 60 m² of housing
    add('box', top + S.slab, top + S.slab + S.box, [toLL(scaleRing(om, c, s))]);
  }
  return out;
}

// Buildings are sent to the map in chunks, one GeoJSON source per map tile
// (z14) of buildings, so a newly loaded tile only uploads its own buildings
// instead of everything on screen again. Each chunk gets a copy of the
// style's 'building-3d' layer (which itself stays on an empty source).
const MAX_SLOTS = 32;
const EMPTY = { type: 'FeatureCollection', features: [] };

// look() tells which look the map shows (a key of SHAPE).
export function createBlocks(map, look = () => 'block') {
  const cache = new Map(); // polygon key -> features (per look)
  const tiles = new Map(); // tile key -> { slot, sig, data, look, used }
  let slots = []; // slot index -> tile key or null
  let template = null; // the style's building-3d layer, as JSON
  let studsOn = false;
  let studTemplate = null; // and its raised-stud layer (Brick Town), if any
  let dirty = true;
  let timer = 0;
  let tick = 0;

  function slotIds(i) { return { source: `${SOURCE}-${i}`, layer: `building-3d-${i}` }; }

  function ensureSlot(i) {
    const { source, layer } = slotIds(i);
    if (!map.getSource(source)) map.addSource(source, { type: 'geojson', data: EMPTY, tolerance: 0.2 });
    if (!map.getLayer(layer)) map.addLayer({ ...template, id: layer, source }, 'building-3d');
    const sl = `building-studs-${i}`;
    if (studTemplate && !map.getLayer(sl)) map.addLayer({ ...studTemplate, id: sl, source }, 'building-3d');
  }

  function rebuild() {
    dirty = false;
    if (!map.getSource(SOURCE) || !template || map.getZoom() < 13.5) return;
    let feats;
    try { feats = map.querySourceFeatures('omt', { sourceLayer: 'building' }); } catch { return; }
    // Brick Town gets raised studs only when zoomed in (with some hysteresis).
    const z = map.getZoom();
    if (z >= 18.4) studsOn = true; else if (z < 18) studsOn = false;
    const mode = look() === 'lego' && studsOn ? 'lego+' : look();
    tick++;
    // Group the polygons by the tile their first corner lies in.
    const groups = new Map();
    const seen = new Set();
    for (const f of feats) {
      const g = f.geometry;
      if (!g) continue;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      // A building that has parts in the data is drawn from its parts; drawing its outline as well puts two solids in the same place.
      if (f.properties.hide_3d === true || f.properties.hide_3d === 'true' || f.properties.hide_3d === 1) continue;
      const ph = f.properties.render_height, pm = f.properties.render_min_height;
      for (const poly of polys) {
        const r = poly[0];
        if (!r || !r.length) continue;
        // Copies of a building from neighbouring tiles share every coordinate.
        const key = `${mode}|${ph}|${pm}|${r.length}|${r[0][0]},${r[0][1]}|${r[r.length >> 1][0]}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const tk = tileX(r[0][0]) * 100000 + tileY(r[0][1]);
        let grp = groups.get(tk);
        if (!grp) { grp = { keys: [], polys: [], props: [], hash: 0 }; groups.set(tk, grp); }
        grp.keys.push(key); grp.polys.push(poly); grp.props.push(f.properties);
        for (let i = 0; i < key.length; i += 3) grp.hash = (grp.hash * 31 + key.charCodeAt(i)) | 0;
      }
    }
    if (cache.size > MAX_CACHE) cache.clear();

    for (const [tk, grp] of groups) {
      const sig = `${mode}:${grp.keys.length}:${grp.hash}`;
      let t = tiles.get(tk);
      // A tile's group also picks up edge pieces from whichever neighbours
      // are loaded, so it wobbles a little as the view moves. Only upload it
      // again when it really grew (more detailed tiles came in).
      if (t && t.mode === mode && (t.sig === sig || grp.keys.length <= t.count * 1.05 + 10)) { t.used = tick; continue; }
      const features = [];
      for (let i = 0; i < grp.keys.length; i++) {
        let made = cache.get(grp.keys[i]);
        if (!made) { made = blockFeatures(grp.polys[i], grp.props[i], mode); cache.set(grp.keys[i], made); }
        for (const m of made) features.push(m);
      }
      if (!t) {
        let slot = slots.indexOf(null);
        if (slot < 0 && slots.length < MAX_SLOTS) { slot = slots.length; slots.push(null); }
        if (slot < 0) {
          // Reuse the slot of the tile left unused the longest.
          let oldest = null;
          for (const [k, v] of tiles) if (v.used < tick && (!oldest || v.used < oldest[1].used)) oldest = [k, v];
          if (!oldest) continue; // more tiles on screen than slots: skip this one
          slot = oldest[1].slot;
          tiles.delete(oldest[0]);
        }
        t = { slot };
        tiles.set(tk, t);
        slots[slot] = tk;
      }
      t.sig = sig; t.mode = mode; t.used = tick; t.count = grp.keys.length;
      t.data = { type: 'FeatureCollection', features };
      ensureSlot(t.slot);
      map.getSource(slotIds(t.slot).source).setData(t.data);
    }
  }

  // Rebuild once the map has settled, and only after new tiles came in.
  const schedule = () => { clearTimeout(timer); timer = setTimeout(rebuild, 120); };
  map.on('sourcedata', (e) => { if (e.sourceId === 'omt' && e.tile) dirty = true; });
  map.on('idle', () => { if (dirty) schedule(); });
  map.on('zoomend', () => { // crossing the stud zoom needs a rebuild even when no new tile came in
    if (look() !== 'lego') return;
    const z = map.getZoom();
    if ((z >= 18.4 && !studsOn) || (z < 18 && studsOn)) { dirty = true; schedule(); }
  });
  map.on('style.load', () => {
    const tpl = map.getStyle().layers.find((l) => l.id === 'building-3d');
    template = tpl && tpl.source === SOURCE ? tpl : null;
    studTemplate = map.getStyle().layers.find((l) => l.id === 'building-studs') || null;
    slots = [];
    const mode = look();
    // Put back the chunks we still have for this look; drop the rest.
    for (const [tk, t] of [...tiles]) {
      if (!template || !t.data || !t.sig.startsWith(mode)) { tiles.delete(tk); continue; }
      t.slot = slots.length;
      slots.push(tk);
      ensureSlot(t.slot);
      map.getSource(slotIds(t.slot).source).setData(t.data);
    }
    dirty = true;
    schedule();
  });
  return { rebuild };
}
