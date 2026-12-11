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

const SOURCE = 'wb-blocks';
const TILE_Z = 14; // the tiles' max zoom: buildings crossing a tile edge arrive clipped
const BLOCK = 3; // metres per block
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

// Roof and height rules per look.
//   inset, rise, eaves, maxSteps  stepped roofs: how far each ring moves in,
//                                 how high each step is, the eaves trim, and
//                                 the most steps
//   pitchedMax                    tallest building (m) that gets a pitched roof
//   snap                          heights in whole 3 m blocks
//   slab, box, parapet            flat roofs: cap, rooftop housing, rim trim
const SHAPE = {
  block: { inset: 1.4, rise: 1.1, eaves: 0.5, maxSteps: 5, slab: 0.4, box: 2.6, pitchedMax: 30, snap: true },
  normal: { inset: 0.6, rise: 0.4, eaves: 0.3, maxSteps: 10, slab: 0.3, box: 2.4, pitchedMax: 30 },
  la: { inset: 1.0, rise: 0.3, eaves: 0.3, maxSteps: 4, slab: 0.3, box: 2.6, pitchedMax: 12 }, // low roofs, flat towers
  souls: { inset: 0.8, rise: 1.0, eaves: 0.4, maxSteps: 9, slab: 0.4, box: 2.6, pitchedMax: 40 }, // steep gothic roofs
  cyber: { inset: 1, rise: 0.5, eaves: 0.3, maxSteps: 0, slab: 0.4, box: 3.4, pitchedMax: 0, parapet: 0.9 }, // flat roofs with a neon rim
  west: { inset: 0.9, rise: 0.3, eaves: 0.4, maxSteps: 3, slab: 0.3, box: 1.6, pitchedMax: 14 }, // shallow shingle roofs
  kart: { inset: 1.2, rise: 0.9, eaves: 0.5, maxSteps: 3, slab: 0.5, box: 2.8, pitchedMax: 24 }, // chunky hip roofs
  lego: { inset: 1.4, rise: 1.0, eaves: 0.4, maxSteps: 5, slab: 0.4, box: 1.2, pitchedMax: 24, snap: true }, // stepped slope bricks
};

// Builds the block features for one polygon (rings in lon/lat).

export function blockFeatures(poly, props, look = 'block') {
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

  const h = Number(props.render_height ?? 6) || 6;
  const minH = Number(props.render_min_height ?? 0) || 0;
  // Block-style looks: heights snap to whole 3 m blocks.
  const top = S.snap ? BLOCK * Math.max(1, Math.ceil(h / BLOCK)) : Math.max(3, h);
  let base = S.snap ? BLOCK * Math.floor(minH / BLOCK) : minH;
  if (base >= top) base = Math.max(0, top - BLOCK);

  const out = [];
  const add = (t, b, tp, coords) => out.push({
    type: 'Feature', properties: { t, base: b, top: tp }, geometry: { type: 'Polygon', coordinates: coords },
  });
  add(wallKind(top, area), base, top, poly);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of outer) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const clipped = tileX(minX) !== tileX(maxX) || tileY(minY) !== tileY(maxY);
  const simple = poly.length === 1 && !clipped && outer.length <= 40;
  const c = simple ? centroid(om) : null;

  // Pitched roofs on houses and blocks of flats: rings of roof tiles, each
  // set further in and one step higher, up to the ridge. Courtyard blocks
  // work too: their courtyard edges step inward into the building as well.
  const wall = out[0].properties.t;
  if (!clipped && top <= S.pitchedMax && wall !== 'hall' && poly.length <= 30) {
    const rings = poly.map((r, i) => {
      const m = openRing(toM(r));
      const ccw = ringArea(m) > 0;
      return (i === 0) === ccw ? m : m.reverse();
    });
    const closedM = rings.map(close);
    const half = (2 * area) / closedM.reduce((s, r) => s + ringPerimeter(r), 0);
    const maxSteps = Math.min(S.maxSteps, Math.floor(half / S.inset));
    if (rings.every((r) => r.length >= 3) && maxSteps >= 1) {
      const roofT = top > 15 ? 'slate' : 'tile';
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
  if (S.parapet && c && poly.length === 1) {
    // A rim around the roof edge (neon trim): outline ring with the inside cut out.
    const m = openRing(om);
    const rim = offsetRing(ringArea(m) > 0 ? m : m.slice().reverse(), 0.9, [close(m)]);
    if (rim) add('edge', top + S.slab, top + S.slab + S.parapet, [outer, toLL(close(rim))]);
  }
  if (c && area >= 300 && fits(om, c, [0.2])) {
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
  let dirty = true;
  let timer = 0;
  let tick = 0;

  function slotIds(i) { return { source: `${SOURCE}-${i}`, layer: `building-3d-${i}` }; }

  function ensureSlot(i) {
    const { source, layer } = slotIds(i);
    if (!map.getSource(source)) map.addSource(source, { type: 'geojson', data: EMPTY, tolerance: 0.2 });
    if (!map.getLayer(layer)) map.addLayer({ ...template, id: layer, source }, 'building-3d');
  }

  function rebuild() {
    dirty = false;
    if (!map.getSource(SOURCE) || !template || map.getZoom() < 13.5) return;
    let feats;
    try { feats = map.querySourceFeatures('omt', { sourceLayer: 'building' }); } catch { return; }
    const mode = look();
    tick++;
    // Group the polygons by the tile their first corner lies in.
    const groups = new Map();
    const seen = new Set();
    for (const f of feats) {
      const g = f.geometry;
      if (!g) continue;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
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
      if (t && (t.sig === sig || grp.keys.length <= t.count * 1.05 + 10)) { t.used = tick; continue; }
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
      t.sig = sig; t.used = tick; t.count = grp.keys.length;
      t.data = { type: 'FeatureCollection', features };
      ensureSlot(t.slot);
      map.getSource(slotIds(t.slot).source).setData(t.data);
    }
  }

  // Rebuild once the map has settled, and only after new tiles came in.
  const schedule = () => { clearTimeout(timer); timer = setTimeout(rebuild, 120); };
  map.on('sourcedata', (e) => { if (e.sourceId === 'omt' && e.tile) dirty = true; });
  map.on('idle', () => { if (dirty) schedule(); });
  map.on('style.load', () => {
    const tpl = map.getStyle().layers.find((l) => l.id === 'building-3d');
    template = tpl && tpl.source === SOURCE ? tpl : null;
    slots = [];
    const mode = look();
    // Put back the chunks we still have for this look; drop the rest.
    for (const [tk, t] of [...tiles]) {
      if (!template || !t.data || !t.sig.startsWith(mode + ':')) { tiles.delete(tk); continue; }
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
