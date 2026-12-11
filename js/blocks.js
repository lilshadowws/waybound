// Block-mode buildings.
//
// The vector tiles merge every building of the same height in a tile into one
// big multipolygon, so a style expression can't tell a garden shed from a
// block of flats. Here each polygon is split out and measured, and gets:
//   - walls picked by height and footprint size (timber huts, brick houses,
//     big low halls, stone apartment blocks, glass towers);
//   - a roof shaped to its size: stepped roofs on houses, flat gravel roofs
//     with a stair/lift housing on bigger buildings.
// The result feeds the 'wb-blocks' GeoJSON source that the block style draws.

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

// A ring shrunk toward its centre stays inside the outline when every shrunk
// corner is inside it (true for the boxy shapes houses mostly have).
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

// Builds the block features for one polygon (rings in lon/lat).
export function blockFeatures(poly, props) {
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
  const top = BLOCK * Math.max(1, Math.ceil(h / BLOCK));
  let base = BLOCK * Math.floor(minH / BLOCK);
  if (base >= top) base = top - BLOCK;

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

  // Houses: a stepped roof, like stairs blocks rising to a ridge.
  if (c && area <= 650 && top <= 21) {
    const half = (2 * area) / ringPerimeter(om); // about half the building's width
    const steps = Math.max(1, Math.min(4, Math.round(half / 1.6)));
    const scales = [];
    for (let i = 1; i <= steps; i++) scales.push(1 - (0.78 * i) / steps);
    if (fits(om, c, [scales[0], scales[scales.length - 1]])) {
      const dh = 1.1;
      add('edge', top, top + 0.5, [outer]); // eaves
      let z = top + 0.5;
      add('tile', z, z + dh, [outer]);
      z += dh;
      for (const s of scales) {
        add('tile', z, z + dh, [toLL(scaleRing(om, c, s))]);
        z += dh;
      }
      return out;
    }
  }

  // Everything else: a flat roof with a parapet line, plus a stair or lift
  // housing on top of mid-size and large buildings.
  add('slab', top, top + 0.4, poly);
  if (c && area >= 300 && fits(om, c, [0.2])) {
    const s = Math.min(0.3, Math.sqrt(60 / area)); // about 60 m² of housing
    add('box', top + 0.4, top + 3, [toLL(scaleRing(om, c, s))]);
  }
  return out;
}

export function createBlocks(map) {
  const cache = new Map();
  let timer = 0;
  let lastSig = '';
  let data = { type: 'FeatureCollection', features: [] };

  function rebuild() {
    const src = map.getSource(SOURCE);
    if (!src || map.getZoom() < 13.5) return;
    let feats;
    try { feats = map.querySourceFeatures('omt', { sourceLayer: 'building' }); } catch { return; }
    const seen = new Set();
    const features = [];
    let hash = 0;
    for (const f of feats) {
      const g = f.geometry;
      if (!g) continue;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      const ph = f.properties.render_height, pm = f.properties.render_min_height;
      for (const poly of polys) {
        const r = poly[0];
        if (!r || !r.length) continue;
        // Copies of a building from neighbouring tiles share every coordinate.
        const key = `${ph}|${pm}|${r.length}|${r[0][0].toFixed(7)},${r[0][1].toFixed(7)}|${r[r.length >> 1][0].toFixed(7)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
        let made = cache.get(key);
        if (!made) { made = blockFeatures(poly, f.properties); cache.set(key, made); }
        for (const m of made) features.push(m);
      }
    }
    if (cache.size > MAX_CACHE) cache.clear();
    const sig = `${seen.size}:${hash}`;
    if (sig === lastSig) return;
    lastSig = sig;
    data = { type: 'FeatureCollection', features };
    src.setData(data);
  }

  const schedule = () => { clearTimeout(timer); timer = setTimeout(rebuild, 250); };
  map.on('sourcedata', (e) => { if (e.sourceId === 'omt' && e.tile) schedule(); });
  map.on('moveend', schedule);
  map.on('style.load', () => {
    lastSig = '';
    const src = map.getSource(SOURCE);
    if (src && data.features.length) src.setData(data);
    schedule();
  });
  return { rebuild };
}
