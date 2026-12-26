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

import { pitchMetres } from './brickgrid.js';

import { Mesh } from './mesh.js';
import { cap, crown, CROWN_LOOKS } from './roofs.js';
import { createScenery } from './scenery.js';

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

// Which facade a building gets: [upper floors, ground floor], by size class and
// a lattice value l that differs between neighbours, so a street never repeats.
const FACADE_OF = {
  block: { house: [['oak', 'door'], ['spruce', 'door'], ['birch', 'doorb'], ['oak', 'doorb']], mid: [['brick', 'shop'], ['sand', 'doorb'], ['terra', 'shop'], ['stone', 'door'], ['birch', 'shop']], hall: [['hall', 'hall']], tower: [['stone', 'shop'], ['quartz', 'shop'], ['terra', 'shop']], glass: [['glass', 'shop'], ['quartz', 'shop']] },
  normal: { house: [['house', 'house']], mid: [['mid', 'shop'], ['midb', 'shop'], ['midc', 'shop']], hall: [['hall', 'hall']], tower: [['tower', 'shop']], glass: [['glass', 'shop']] },
  la: { house: [['stucco', 'garage'], ['spanish', 'garage'], ['stuccob', 'garage'], ['spanish', 'garage'], ['stuccoc', 'garage']], mid: [['brick', 'shopb'], ['apart', 'shop'], ['deco', 'shop'], ['spanish', 'shop'], ['apartb', 'shopb']], hall: [['ware', 'ware'], ['wareb', 'wareb']], tower: [['office', 'lobby'], ['hotel', 'lobby'], ['brick', 'shopb'], ['deco', 'shop']], glass: [['glass', 'lobby'], ['glassb', 'lobby'], ['office', 'lobby']] },
  souls: { house: [['timber', 'base'], ['cottage', 'base'], ['timberb', 'base'], ['cottage', 'base']], mid: [['gothic', 'arcade'], ['manor', 'base'], ['timber', 'base'], ['gothicb', 'arcade'], ['manorb', 'arcade']], hall: [['keep', 'keep']], tower: [['cath', 'arcade'], ['gothic', 'arcade'], ['gothicb', 'arcade']], glass: [['cath', 'arcade']] },
  cyber: { house: [['flat', 'shop'], ['kitsch', 'gate'], ['flatb', 'shop']], mid: [['flat', 'shop'], ['kitsch', 'shop'], ['flatb', 'gate'], ['mega', 'shop'], ['kitschb', 'shop']], hall: [['hangar', 'gate'], ['mil', 'gate']], tower: [['mega', 'shop'], ['mil', 'gate'], ['megab', 'shop'], ['kitschb', 'shop']], glass: [['corp', 'gate'], ['mega', 'gate'], ['mil', 'gate']] },
  west: { house: [['log', 'logdoor'], ['clap', 'clapdoor'], ['clapb', 'clapbdoor'], ['clapc', 'clapcdoor'], ['adobe', 'adobe']], mid: [['clap', 'store'], ['clapb', 'saloon'], ['brick', 'hotel'], ['clapc', 'general'], ['clapd', 'storeb']], hall: [['barn', 'barn'], ['barnb', 'barnb']], tower: [['brick', 'court'], ['stone', 'bank'], ['stone', 'jail'], ['brick', 'bank']], glass: [['brick', 'court']] },
  kart: { house: [['cot', 'cotdoor'], ['cotb', 'cotbdoor'], ['cotc', 'cotdoor'], ['cotd', 'cotbdoor']], mid: [['cot', 'item'], ['cotc', 'itemb'], ['garage', 'garage'], ['cotb', 'item'], ['cotd', 'itemb']], hall: [['stand', 'stand']], tower: [['castle', 'castle'], ['castleb', 'castleb']], glass: [['glass', 'item'], ['castle', 'castle']] },
  lego: { house: [['plank', 'shop'], ['plankb', 'shopb'], ['plankc', 'shopc'], ['plankd', 'shop']], mid: [['brick', 'shopb'], ['brickb', 'shop'], ['brickc', 'shopc'], ['plankd', 'shopb'], ['stoneb', 'shop']], hall: [['hall', 'shopc']], tower: [['stone', 'shop'], ['brickb', 'shopb'], ['stoneb', 'shopc']], glass: [['quartz', 'shopb'], ['stone', 'shopb']] },
  stellar: { house: [['wall', 'base'], ['wallb', 'base']], mid: [['wall', 'base'], ['wallb', 'base'], ['rib', 'base']], hall: [['rib', 'base']], tower: [['core', 'base'], ['wallb', 'base'], ['rib', 'base']], glass: [['core', 'base']] },
};
export { FACADE_OF };
export function sizeClass(top, area, scale = 1) {
  if (top > 36 * scale) return 'glass';
  if (area >= 1500 && top <= 16 * scale) return 'hall';
  if (top > 22 * scale) return 'tower';
  if (area < 260 && top <= 9) return 'house';
  return 'mid';
}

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
  block: { storey: true, inset: 1.4, rise: 1, eaves: 0.5, maxSteps: 5, slab: 0.4, box: 2, pitchedMax: 24 },
  normal: {}, la: { storey: true }, souls: { storey: true }, cyber: { storey: true }, west: { storey: true }, kart: { storey: true }, lego: { storey: true }, stellar: { storey: true },
};

// ---- look-specific pieces ---------------------------------------------------
// Each decorator gets a context and adds pieces; it returns true when it also
// made the roof (so the default roof is skipped).

function quadOn(e, s0, s1, d0, d1) {
  const P = (s, d) => [e.a[0] + e.ux * s + e.nx * d, e.a[1] + e.uy * s + e.ny * d];
  return [P(s0, d0), P(s1, d0), P(s1, d1), P(s0, d1)];
}
const longest = (edges) => edges.reduce((b, x) => (x.len > b.len ? x : b), edges[0]);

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

const DECOR = {
  // Wild West: porches along the front and tall false fronts on the shops. The
  // roof itself is built in roofs.js.
  west(ctx) {
    const { add, toLL, top, area, wall, edges, h1, h2, cls } = ctx;
    const house = cls === 'house', store = cls === 'mid';
    if ((!house && !store) || area < 25 || area > 2500 || !edges.length) return false;
    const e = longest(edges), L = e.len;
    if (L < 4.5) return false;
    const q = (s0, s1, d0, d1) => [toLL(close(quadOn(e, s0, s1, d0, d1)))];
    if ((house && L >= 6 && area >= 40 && wall !== 'adobe') || store) { // a roof on posts along the boardwalk
      const pz = 3.5;
      add('deck', 0, 0.25, q(0, L, 0, -2.4));
      add('edge', pz, pz + 0.22, q(0.1, L - 0.1, -0.1, -2.5));
      const n = Math.max(2, Math.round(L / 4));
      for (let i = 0; i < n; i++) { const t = 0.4 + ((L - 0.8) * i) / (n - 1); add('edge', 0, pz, q(t - 0.1, t + 0.1, -2.3, -2.1)); }
    }
    if (store || (house && h2 < 0.3 && L >= 7)) {
      const fk = pick(['front', 'frontb', 'frontc', 'frontd'], h1);
      const plain = fk + 'p';
      add(plain, top, top + 2.2, q(0, L, -0.1, 0.25)); add(plain, top + 2.2, top + 3.2, q(L * 0.3, L * 0.7, -0.1, 0.25));
      // One sign in the middle, exactly one tile of the picture wide and thin, so the word is always complete.
      const half = ctx.px19 * 32; // the picture is 64 CSS px wide at zoom 19
      if (L >= half * 2 + 0.4) add(fk, top, top + 2.2, q(L / 2 - half, L / 2 + half, -0.22, -0.14));
      add('edge', top + 2.2, top + 2.4, q(-0.1, L * 0.3, -0.25, 0.35)); add('edge', top + 2.2, top + 2.4, q(L * 0.7, L + 0.1, -0.25, 0.35)); add('edge', top + 3.2, top + 3.45, q(L * 0.3 - 0.1, L * 0.7 + 0.1, -0.25, 0.35));
      ctx.front = true;
    }
    return false;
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

export function blockFeatures(poly, props, look = 'block', clipped = false) {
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
  // The roof as sloped geometry (roofs.js), made when the scenery asks for it.
  // party(x, y): does the house next door stand there? (Brick Town only)
  function roof(party = () => false) {
    const mesh = new Mesh(), props = [], rows = [];
    build(mesh, props, rows, party);
    return { mesh, props, rows };
  }
  function build(mesh, props, rows, party) {
    const rings = poly.map((r, i) => { const m = openRing(toM(r)); return (i === 0) === (ringArea(m) > 0) ? m : m.reverse(); }).filter((r) => r.length >= 3);
    if (!rings.length) return;
    mesh.tint(0.83 + h2 * 0.28);
    if (look !== 'lego' && (clipped || poly.length > 30 || rings[0].length > 90)) { cap({ mesh }, rings, top + 0.05, 'flat'); return; }
    const closedM = rings.map(close), edges = edgeList(rings[0]);
    if (!edges.length) return;
    const long = longest(edges), li = edges.indexOf(long);
    const isRect = rings.length === 1 && edges.length === 4 && edges.every((q, i) => Math.abs(q.ux * edges[(i + 1) % 4].ux + q.uy * edges[(i + 1) % 4].uy) < 0.25);
    const xs = rings[0].map((p) => p[0]), ys = rings[0].map((p) => p[1]);
    crown(look, {
      mesh, rings, edges, long, top: top + h1 * 0.12, /* so roofs of overlapping buildings never share a plane */ area, kind: cls, wall, h1, h2, rng: rngOf(h1), front, c,
      half: (2 * area) / closedM.reduce((q, r) => q + ringPerimeter(r), 0),
      rect: isRect ? { e: long, L: long.len, W: edges[(li + 1) % 4].len } : null,
      round: c ? roundness(rings[0], c) : null,
      minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys),
      inside: (p) => insidePoly(p, closedM),
      inset: (d, from = rings) => { const q = from.map((r) => offsetRing(r, d, from === rings ? closedM : from.map(close))); return q.some((r) => !r) ? null : q; },
      halfOf: (rs) => { const cl = rs.map(close); return (2 * cl.reduce((q, r) => q + ringArea(r), 0)) / cl.reduce((q, r) => q + ringPerimeter(r), 0); },
      prop: (k, x, y, z, a, s) => props.push([k, x, y, z, a, s]),
      p: pitchMetres(lat0), rows, party, cut: clipped || poly.length > 30, wallName: wall,
    });
  }
  const h1 = hash01(outer[0][0], outer[0][1], 1), h2 = hash01(outer[0][0], outer[0][1], 2);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of outer) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  // Neighbouring buildings share their party walls exactly. Two walls in the same place with
  // different textures fight over the pixel (the windows flicker between them as you pan or
  // zoom), so each wall sits a few centimetres inside the outline; roofs keep the full outline.
  const cellOf = (m) => Math.floor(m / 8);
  const gx = cellOf(lon0 * kx), gy = cellOf(lat0 * M_PER_DEG_LAT), g = (((gx + 2 * gy) % 5) + 5) % 5 / 5 + 0.1 + h1 * 0.05;
  const cls = sizeClass(top, area, hs), set = FACADE_OF[look][cls];
  const [wall, floor] = pick(set, (g + h1 * 0.02) % 1);
  out.info = { top, base, kind: cls, h1, h2, wall, at: [lon0, lat0] };
  const walls = clipped ? poly : (wallInset(poly, toM, toLL) || poly);
  if (S.storey && base === 0 && floor !== wall) { // shopfronts and doors on the street, other floors above
    add(floor, 0, STOREY, walls);
    if (top > STOREY) add(wall, STOREY, top, walls);
  } else add(wall, base, top, walls);
  const simple = poly.length === 1 && !clipped && outer.length <= 40;
  const c = simple ? centroid(om) : null;

  // Pitched roofs on houses and blocks of flats: rings of roof tiles, each
  // set further in and one step higher, up to the ridge. Courtyard blocks
  // work too: their courtyard edges step inward into the building as well.
  // Look-specific pieces and roofs (battlements, false fronts, domes, ...).
  const dec = DECOR[look];
  let front = false;
  if (dec && !clipped && outer.length <= 60) {
    const m = ccwRing(openRing(om));
    if (m.length >= 3) {
      const ctx = { add, poly, om: m, toLL, top, area, c, S, wall, floor, cls, h1, h2, rng: rngOf(h1), simple, edges: edgeList(m), out, base, px19: (40075016.7 / 512 / 2 ** 19) * Math.cos((lat0 * Math.PI) / 180) };
      if (dec(ctx)) return out;
      front = !!ctx.front;
    }
  }
  if (CROWN_LOOKS.includes(look)) { out.roof = roof; return out; }
  if (!clipped && top <= S.pitchedMax && cls !== 'hall' && poly.length <= 30) {
    const rings = poly.map((r, i) => {
      const m = openRing(toM(r));
      const ccw = ringArea(m) > 0;
      return (i === 0) === ccw ? m : m.reverse();
    });
    const closedM = rings.map(close);
    const half = (2 * area) / closedM.reduce((s, r) => s + ringPerimeter(r), 0);
    const maxSteps = Math.min(S.maxSteps, Math.floor(half / S.inset));
    if (rings.every((r) => r.length >= 3) && maxSteps >= 1) {
      const roofT = top > 15 || h2 > 0.75 ? 'slate' : 'tile';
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
  add('slab', top, top + S.slab, poly);
  if (S.box > 0 && c && area >= 300 && fits(om, c, [0.2])) {
    const s = Math.min(0.3, Math.sqrt(60 / area)); // about 60 m² of housing
    add('box', top + S.slab, top + S.slab + S.box, [toLL(scaleRing(om, c, s))]);
  }
  return out;
}

// Map tiles overlap a little, so a building on their border comes twice, often cut
// off differently in each copy. Drawing both puts two walls with shifted windows in the
// same place, which flicker. The complete copy wins; if there is none, each
// tile's copy ends exactly at the border.
// list: [{ poly, props, z, x, y }] (tile of each copy) -> the same list without doubles, `cut` set on trimmed ones.
const lonOf = (x, n) => (x / n) * 360 - 180;
const latOf = (y, n) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
export function joinTiles(list) {
  const out = [], border = [];
  for (const it of list) {
    if (!Number.isFinite(it.z)) { out.push(it); continue; }
    const n = 2 ** it.z, w = lonOf(it.x, n), e = lonOf(it.x + 1, n), t = latOf(it.y, n), b = latOf(it.y + 1, n);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of it.poly[0]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x0 >= w && x1 <= e && y0 >= b && y1 <= t) { out.push(it); continue; }
    it.box = [x0, y0, x1, y1]; it.rect = [w, b, e, t];
    // How far the copy reaches past its tile: the tiles' overlap ends at 1/64 of a tile.
    const reach = Math.max((w - x0) / (e - w), (x1 - e) / (e - w), (b - y0) / (t - b), (y1 - t) / (t - b));
    it.whole = reach < 0.0154;
    border.push(it);
  }
  const whole = border.filter((it) => it.whole), eps = 4e-6; // under half a metre
  out.push(...whole);
  for (const it of border) {
    if (it.whole) continue;
    const [x0, y0, x1, y1] = it.box, h = it.props.render_height;
    if (whole.some((k) => k.props.render_height === h && k.box[0] <= x0 + eps && k.box[1] <= y0 + eps && k.box[2] >= x1 - eps && k.box[3] >= y1 - eps && k.poly[0].some((p) => it.poly[0].some((q) => p[0] === q[0] && p[1] === q[1])))) continue;
    const poly = it.poly.map((ring) => clipRing(ring, it.rect)).filter((ring, i) => i === 0 || ring.length >= 4);
    if (poly[0].length >= 4) out.push({ ...it, poly, cut: true });
  }
  return out;
}
function clipRing(ring, [w, b, e, t]) {
  let pts = ring.slice(0, -1);
  for (const [axis, lim, sign] of [[0, w, 1], [0, e, -1], [1, b, 1], [1, t, -1]]) {
    const next = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length], dp = (p[axis] - lim) * sign, dq = (q[axis] - lim) * sign;
      if (dp >= 0) next.push(p);
      if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) { const f = dp / (dp - dq), c = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; c[axis] = lim; next.push(c); }
    }
    pts = next;
  }
  return pts.length >= 3 ? [...pts, pts[0]] : [];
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
  let dirty = true;
  let timer = 0;
  let tick = 0;
  const scenery = createScenery(map, look);

  function slotIds(i) { return { source: `${SOURCE}-${i}`, layer: `building-3d-${i}` }; }

  function ensureSlot(i) {
    const { source, layer } = slotIds(i);
    // buffer 0: with an overlap every wall near the source's inner tile borders is drawn twice, with
    // shifted windows (flicker), at twice the cost. maxzoom 16: from there on the borders, and so the
    // windows, stay where they are at every zoom (5 cm grid).
    if (!map.getSource(source)) map.addSource(source, { type: 'geojson', data: EMPTY, tolerance: 0.2, buffer: 0, maxzoom: 16 });
    if (!map.getLayer(layer)) map.addLayer({ ...template, id: layer, source }, 'building-3d');
  }

  // Done in short steps, so that a new part of town does not hold up the picture while driving.
  let run = 0;
  async function rebuild() {
    const mine = ++run;
    dirty = false;
    if (!map.getSource(SOURCE) || !template || map.getZoom() < 13.5) return;
    let feats;
    try { feats = map.querySourceFeatures('omt', { sourceLayer: 'building' }); } catch { return; }
    const mode = look();
    tick++;
    // Group the polygons by the tile their first corner lies in.
    const groups = new Map();
    const seen = new Set(), copies = [];
    for (const f of feats) {
      const g = f.geometry;
      if (!g) continue;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      // A building that has parts in the data is drawn from its parts; drawing its outline as well puts two solids in the same place.
      if (f.properties.hide_3d === true || f.properties.hide_3d === 'true' || f.properties.hide_3d === 1) continue;
      for (const poly of polys) if (poly[0] && poly[0].length >= 4) copies.push({ poly, props: f.properties, z: f._z, x: f._x, y: f._y });
    }
    for (const { poly, props, cut } of joinTiles(copies)) {
      const r = poly[0], ph = props.render_height, pm = props.render_min_height;
      // Copies of a building from neighbouring tiles share every coordinate.
      const key = `${mode}|${cut ? 'c' : ''}${ph}|${pm}|${r.length}|${r[0][0]},${r[0][1]}|${r[r.length >> 1][0]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const tk = tileX(r[0][0]) * 100000 + tileY(r[0][1]);
      let grp = groups.get(tk);
      if (!grp) { grp = { keys: [], polys: [], props: [], cuts: [], hash: 0 }; groups.set(tk, grp); }
      grp.keys.push(key); grp.polys.push(poly); grp.props.push(props); grp.cuts.push(!!cut);
      for (let i = 0; i < key.length; i += 3) grp.hash = (grp.hash * 31 + key.charCodeAt(i)) | 0;
    }
    if (cache.size > MAX_CACHE) cache.clear();

    let since = performance.now();
    for (const [tk, grp] of groups) {
      if (performance.now() - since > 12) {
        await new Promise((r) => setTimeout(r));
        if (mine !== run || !map.getSource(SOURCE)) return; // a newer run, or another look, took over
        since = performance.now();
      }
      const sig = `${mode}:${grp.keys.length}:${grp.hash}`;
      let t = tiles.get(tk);
      // A tile's group also picks up edge pieces from whichever neighbours
      // are loaded, so it wobbles a little as the view moves. Only upload it
      // again when it really grew (more detailed tiles came in).
      if (t && t.mode === mode && scenery.has(tk) && (t.sig === sig || grp.keys.length <= t.count * 1.05 + 10)) { t.used = tick; continue; }
      const features = [], items = [];
      for (let i = 0; i < grp.keys.length; i++) {
        let made = cache.get(grp.keys[i]);
        if (!made) { made = blockFeatures(grp.polys[i], grp.props[i], mode, grp.cuts[i]); cache.set(grp.keys[i], made); }
        for (const m of made) features.push(m);
        items.push([grp.polys[i], made]);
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
          tiles.delete(oldest[0]); scenery.drop(oldest[0]);
        }
        t = { slot };
        tiles.set(tk, t);
        slots[slot] = tk;
      }
      t.sig = sig; t.mode = mode; t.used = tick; t.count = grp.keys.length;
      t.data = { type: 'FeatureCollection', features };
      ensureSlot(t.slot);
      map.getSource(slotIds(t.slot).source).setData(t.data);
      scenery.chunk(tk, items);
    }
    scenery.populate();
  }

  // Rebuild once the map has settled, and only after new tiles came in. While
  // driving the camera never settles, so new tiles also get a rebuild on their own.
  const schedule = (ms = 120) => { clearTimeout(timer); timer = setTimeout(rebuild, ms); };
  // (isMoving() is no help there: the follow camera jumps a little in every picture, which does not count as moving.)
  let late = 0;
  map.on('sourcedata', (e) => {
    if (e.sourceId !== 'omt' || !e.tile) return;
    dirty = true;
    if (!late) late = setTimeout(() => { late = 0; if (dirty) rebuild(); }, 1200);
  });
  map.on('idle', () => { if (dirty) schedule(); else scenery.populate(); });
  map.on('style.load', () => {
    run++;
    const tpl = map.getStyle().layers.find((l) => l.id === 'building-3d');
    template = tpl && tpl.source === SOURCE ? tpl : null;
    slots = [];
    const mode = look();
    // Put back the chunks we still have for this look; drop the rest.
    for (const [tk, t] of [...tiles]) {
      if (!template || !t.data || !t.sig.startsWith(mode)) { tiles.delete(tk); scenery.drop(tk); continue; }
      t.slot = slots.length;
      slots.push(tk);
      ensureSlot(t.slot);
      map.getSource(slotIds(t.slot).source).setData(t.data);
    }
    dirty = true;
    schedule();
  });
  return { rebuild, scenery };
}
