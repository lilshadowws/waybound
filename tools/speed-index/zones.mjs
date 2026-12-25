// For sources that publish speed limits as areas (New Zealand's register): the limit is put on the
// OpenStreetMap roads inside each area, cut where a road crosses its edge.

import fs from 'node:fs';
import readline from 'node:readline';
import zlib from 'node:zlib';

const CELL = 0.01; // degrees, for finding the areas near a point quickly
const BAND = 0.002;
const cell = (x, y) => `${Math.floor(x / CELL)}/${Math.floor(y / CELL)}`;

const ringsOf = (g) => (g?.type === 'Polygon' ? g.coordinates : g?.type === 'MultiPolygon' ? g.coordinates.flat() : []);

// Rows of an area's edges by latitude band, so a point test looks at few edges even in a huge area.
function prepare({ kmh, geometry, rank }) {
  const bands = new Map(), box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of ringsOf(geometry)) for (let i = 1; i < r.length; i++) {
    const [ax, ay] = r[i - 1], [bx, by] = r[i];
    box[0] = Math.min(box[0], ax); box[1] = Math.min(box[1], ay); box[2] = Math.max(box[2], ax); box[3] = Math.max(box[3], ay);
    if (ay === by) continue; // never crossed by a level ray
    for (let b = Math.floor(Math.min(ay, by) / BAND); b <= Math.floor(Math.max(ay, by) / BAND); b++) { if (!bands.has(b)) bands.set(b, []); bands.get(b).push(ax, ay, bx, by); }
  }
  return { kmh, rank, bands, box, size: (box[2] - box[0]) * (box[3] - box[1]) };
}
function inside(z, x, y) {
  if (x < z.box[0] || x > z.box[2] || y < z.box[1] || y > z.box[3]) return false;
  let c = false;
  const e = z.bands.get(Math.floor(y / BAND)) || [];
  for (let i = 0; i < e.length; i += 4) if ((e[i + 1] > y) !== (e[i + 3] > y) && x < ((e[i + 2] - e[i]) * (y - e[i + 1])) / (e[i + 3] - e[i + 1]) + e[i]) c = !c;
  return c;
}

// The limit at a point: of the areas around it the highest rank, then the smallest one (a school street
// inside a town). 0 where there is none.
export function makeZones(list) {
  const grid = new Map(), wide = [];
  // In the order they count, so the first area that holds the point is the answer and the huge ones,
  // which are slow to test, are rarely reached.
  const zones = list.map(prepare).filter((z) => z.size > 0).sort((a, b) => b.rank - a.rank || a.size - b.size);
  zones.forEach((z, n) => {
    z.n = n;
    const x0 = Math.floor(z.box[0] / CELL), x1 = Math.floor(z.box[2] / CELL), y0 = Math.floor(z.box[1] / CELL), y1 = Math.floor(z.box[3] / CELL);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 5000) { wide.push(z); return; }
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = `${x}/${y}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(z); }
  });
  return (x, y) => {
    let best = null;
    for (const z of grid.get(cell(x, y)) || []) if (inside(z, x, y)) { best = z; break; }
    for (const z of wide) { if (best && best.n < z.n) break; if (inside(z, x, y)) { best = z; break; } }
    return best ? best.kmh : 0;
  };
}

const STEP = 0.0002; // degrees (about 20 m): how finely a road is checked

export function cutRoad(pts, limitAt) {
  const out = [];
  let run = null, kmh = 0;
  const flush = () => { if (run && kmh && run.length > 1) out.push({ fwd: kmh, bwd: kmh, pts: run }); };
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP));
    for (let s = 0; s < n; s++) {
      const p = (t) => [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n];
      const v = limitAt(...p(s + 0.5));
      if (!run || v !== kmh) { const start = p(s); if (run) run.push(start); flush(); run = [start]; kmh = v; }
    }
    run.push(b);
  }
  flush();
  return out;
}

export async function clipToZones(list, roadsFile) {
  const limitAt = makeZones(list), out = [];
  let stream = fs.createReadStream(roadsFile);
  if (roadsFile.endsWith('.gz')) stream = stream.pipe(zlib.createGunzip());
  for await (const line of readline.createInterface({ input: stream, crlfDelay: Infinity })) {
    const s = line.replace(/^\x1e/, '').trim();
    if (!s) continue;
    const f = JSON.parse(s);
    if (f.geometry?.type === 'LineString') out.push(...cutRoad(f.geometry.coordinates, limitAt));
  }
  return out;
}
