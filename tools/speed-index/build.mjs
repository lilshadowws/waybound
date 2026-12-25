#!/usr/bin/env node
// Builds the static speed index (see js/speedtiles.js for the format) from:
//
//   --osm AT=austria.geojsonseq.gz   OpenStreetMap roads of one country, as GeoJSON Text Sequences
//                                    from `osmium export -f geojsonseq` (gzip optional). Repeatable;
//                                    a way in two extracts (at a border) is kept once.
//   --gip gip.geojsonseq.gz          Austrian speed limits: the Max Speed layer of GIP's reference
//                                    export, as GeoJSONSeq from gip.sh. Optional.
//   --official nl=nl.jsonl.gz        Another official source of js/limitsources.js, as written by
//                                    official.mjs. Repeatable. Each is also listed as an area to save.
//   --regions AT=states.geojsonseq   States (admin_level=4 boundaries with an ISO3166-2 code) from
//                                    `osmium export` with regions-export.json. Repeatable. Each gets a
//                                    list of its tiles (regions/<code>.json), so the app can save a
//                                    whole state for offline use.
//   --out speed-index                output folder (12/<x>/<y>.json.gz and index.json)
//
// Run by .github/workflows/pages.yml; see tools/speed-index/README.md.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { tagLimit, hasLimitTags } from '../../js/limitrules.js';
import { SOURCES } from '../../js/limitsources.js';
import { Z, VERSION, MARGIN, CLASSES, SRC_OSM, tileX, tileY, tileBounds, encodeLine, gipLimit } from '../../js/speedtiles.js';

const args = { osm: [], gip: null, official: [], regions: [], out: 'speed-index', tolerance: 2 };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const k = argv[i], v = argv[i + 1];
  if (k === '--osm') { const [cc, file] = v.split('='); args.osm.push({ cc: cc.toUpperCase(), file }); i++; }
  else if (k === '--gip') { args.gip = v; i++; }
  else if (k === '--official') { const [id, file] = v.split('='); if (!SOURCES[id]) { console.error(`Unknown source ${id}`); process.exit(2); } args.official.push({ id, file }); i++; }
  else if (k === '--regions') { const [cc, file] = v.split('='); args.regions.push({ cc: cc.toUpperCase(), file }); i++; }
  else if (k === '--out') { args.out = v; i++; }
  else if (k === '--tolerance') { args.tolerance = Number(v); i++; }
  else { console.error(`Unknown argument ${k}`); process.exit(2); }
}

const tiles = new Map(); // "x/y" -> { lines: [encoded line as text], countries: { AT: n }, official: [source ids] }
const tileBytes = new Map(); // "x/y" -> bytes of the written tile
const seen = new Set();  // OSM way ids already taken
const stats = { osm: 0, osmTagged: 0, gip: 0, gipSkipped: 0, official: {}, points: 0 };

function lines(file) {
  let stream = fs.createReadStream(file);
  if (file.endsWith('.gz')) stream = stream.pipe(zlib.createGunzip());
  return readline.createInterface({ input: stream, crlfDelay: Infinity });
}

function parseFeature(line) {
  const s = line.replace(/^\x1e/, '').trim(); // GeoJSONSeq records may start with RS
  if (!s) return null;
  try { return JSON.parse(s); } catch { return null; }
}

function linesOf(geom) {
  if (!geom) return [];
  if (geom.type === 'LineString') return [geom.coordinates];
  if (geom.type === 'MultiLineString') return geom.coordinates;
  return [];
}

// Douglas-Peucker in metres (local flat projection).
function simplify(pts, tol) {
  if (pts.length < 3 || !(tol > 0)) return pts;
  const k = Math.cos((pts[0][1] * Math.PI) / 180) * 111320, m = 110540;
  const xy = pts.map(([lon, lat]) => [lon * k, lat * m]);
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = xy[a], [bx, by] = xy[b];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = xy[i];
      const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
      const d = Math.hypot(px - ax - dx * t, py - ay - dy * t);
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// Adds a line to every tile it passes, clipped to runs of segments near that tile. src: SRC_OSM or the id
// of an official source.
function add(src, cls, fwd, bwd, rawPts, cc) {
  const pts = simplify(rawPts.map(([lon, lat]) => [lon, lat]), args.tolerance);
  if (pts.length < 2) return;
  const segTiles = new Map(); // key -> Set of segment indices
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const x0 = tileX(Math.min(a[0], b[0]) - MARGIN), x1 = tileX(Math.max(a[0], b[0]) + MARGIN);
    const y0 = tileY(Math.max(a[1], b[1]) + MARGIN), y1 = tileY(Math.min(a[1], b[1]) - MARGIN);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const key = `${x}/${y}`;
      if (!segTiles.has(key)) segTiles.set(key, []);
      segTiles.get(key).push(i);
    }
  }
  for (const [key, segs] of segTiles) {
    const [x, y] = key.split('/').map(Number);
    let t = tiles.get(key);
    if (!t) { t = { lines: [], countries: {}, official: [] }; tiles.set(key, t); }
    if (cc) t.countries[cc] = (t.countries[cc] || 0) + 1;
    let n = SRC_OSM;
    if (src !== SRC_OSM) { if (!t.official.includes(src)) t.official.push(src); n = t.official.indexOf(src) + 1; }
    // consecutive segments make one run
    let run = null;
    const flush = () => { if (run) { t.lines.push(JSON.stringify(encodeLine(n, cls, fwd, bwd, run, x, y))); stats.points += run.length; run = null; } };
    let prev = -2;
    for (const i of segs) {
      if (i !== prev + 1) { flush(); run = [pts[i]]; }
      run.push(pts[i + 1]);
      prev = i;
    }
    flush();
  }
}

// km/h for the index: limit, 0 = not tagged, -1 = none, -2 = tagged but not a number.
function osmValue(tags, forward) {
  const l = tagLimit(tags, forward, null);
  if (l) return Math.round(l.kmh);
  if (!hasLimitTags(tags)) return 0;
  const raw = tags[`maxspeed:${forward ? 'forward' : 'backward'}`] ?? tags.maxspeed;
  return String(raw || '').trim().toLowerCase() === 'none' ? -1 : -2;
}

async function readOsm({ cc, file }) {
  for await (const line of lines(file)) {
    const f = parseFeature(line);
    if (!f) continue;
    const tags = f.properties || {};
    const cls = tags.highway;
    if (!CLASSES.includes(cls)) continue;
    const id = tags['@id'] ?? f.id;
    if (id != null) { if (seen.has(id)) continue; seen.add(id); }
    const fwd = osmValue(tags, true), bwd = osmValue(tags, false);
    stats.osm++; if (fwd || bwd) stats.osmTagged++;
    for (const pts of linesOf(f.geometry)) add(SRC_OSM, cls, fwd, bwd, pts, cc);
  }
}

// GIP's Max Speed layer: one record per limit, on a part (from/to percent) of an edge, for one group of
// vehicles. For cars count: 1 = all motor vehicles, 6 = cars, 29 = the general limit in towns. Where
// several apply (100 for cars out of town, 50 in the town the road runs through), the lowest does.
// Column names as in the file, then as in GIP's documentation.
const GIP_VALUE = ['speed_value', 'value'], GIP_DIR = ['use_condition_direction', 'direction'];
const GIP_CARS = [1, 6, 29];
function field(props, names) {
  for (const k of Object.keys(props)) if (names.includes(k.toLowerCase())) return props[k];
  return undefined;
}

// The part of a line between two fractions of its length.
function cut(pts, f0, f1) {
  if (f0 <= 0 && f1 >= 1) return pts;
  const k = Math.cos((pts[0][1] * Math.PI) / 180);
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * k, pts[i][1] - pts[i - 1][1]));
  const len = at[at.length - 1], a = f0 * len, b = f1 * len;
  const point = (d) => {
    let i = 1;
    while (i < pts.length - 1 && at[i] < d) i++;
    const t = at[i] > at[i - 1] ? (d - at[i - 1]) / (at[i] - at[i - 1]) : 0;
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
  };
  return [point(a), ...pts.filter((_, i) => at[i] > a && at[i] < b), point(b)];
}

async function readGip(file) {
  const edges = new Map(); // edge -> [{ kmh, dir, from, to, pts }]
  for await (const line of lines(file)) {
    const f = parseFeature(line);
    if (!f) continue;
    const p = f.properties || {};
    const kmh = gipLimit(field(p, GIP_VALUE)), pts = linesOf(f.geometry)[0];
    const from = Number(field(p, ['edge_percentage_from']) ?? 0), to = Number(field(p, ['edge_percentage_to']) ?? 100);
    if (!kmh || !pts || !(to > from) || !GIP_CARS.includes(Number(field(p, ['default_validity'])))) { stats.gipSkipped++; continue; }
    const id = field(p, ['edge_id']);
    if (!edges.has(id)) edges.set(id, []);
    edges.get(id).push({ kmh, dir: Number(field(p, GIP_DIR) ?? 2), from, to, pts });
  }
  for (const recs of edges.values()) {
    const marks = [...new Set(recs.flatMap((r) => [r.from, r.to]))].sort((a, b) => a - b);
    let last = null; // neighbouring parts with the same limits are joined
    const flush = () => { if (last) { stats.gip++; add('gip', 'road', last.fwd, last.bwd, last.pts, 'AT'); last = null; } };
    for (let i = 0; i + 1 < marks.length; i++) {
      const [a, b] = [marks[i], marks[i + 1]];
      const here = recs.filter((r) => r.from <= a && r.to >= b);
      if (!here.length) { flush(); continue; }
      // direction: 0 = against the edge, 1 = along it, 2 = both
      const lowest = (dir) => Math.min(...here.filter((r) => r.dir === 2 || r.dir === dir).map((r) => r.kmh));
      const lim = (v) => (Number.isFinite(v) ? v : 0);
      const fwd = lim(lowest(1)), bwd = lim(lowest(0)), r = here[0], span = r.to - r.from;
      const pts = cut(r.pts, (a - r.from) / span, (b - r.from) / span);
      if (last && last.fwd === fwd && last.bwd === bwd) last.pts = [...last.pts, ...pts.slice(1)];
      else { flush(); last = { fwd, bwd, pts }; }
    }
    flush();
  }
  // Logged as a GitHub Actions warning; the index is still built from OpenStreetMap.
  if (!stats.gip) console.log('::warning::No GIP car speed limit found: check the Max Speed layer and its column names (expected ' + GIP_VALUE.join(' or ') + ')');
}

for (const o of args.osm) { console.log(`Reading OSM ${o.cc} from ${o.file}`); await readOsm(o); }
if (args.gip) { console.log(`Reading GIP from ${args.gip}`); await readGip(args.gip); }
for (const { id, file } of args.official) {
  let n = 0;
  for await (const line of lines(file)) {
    if (!line) continue;
    const [fwd, bwd, pts] = JSON.parse(line);
    add(id, 'road', fwd, bwd, pts, SOURCES[id].cc); n++;
  }
  stats.official[id] = n;
  console.log(`Official limits ${id}: ${n} lines`);
}

let bytes = 0;
for (const [key, t] of tiles) {
  const c = Object.entries(t.countries).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const json = zlib.gzipSync(`{"v":${VERSION},"c":${JSON.stringify(c)},${t.official.length ? `"s":${JSON.stringify(t.official)},` : ''}"w":[${t.lines.join(',')}]}`, { level: 9 });
  t.lines = null;
  const file = path.join(args.out, String(Z), `${key}.json.gz`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, json);
  bytes += json.length;
  tileBytes.set(key, json.length);
}
// ---- States: which tiles each one covers ----
// Point in polygon (even-odd over all rings, so holes such as Berlin inside Brandenburg count).
function inside(pt, rings) {
  let c = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
    }
  }
  return c;
}
function ringsOf(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return geom.coordinates;
  if (geom.type === 'MultiPolygon') return geom.coordinates.flat();
  return [];
}
async function readRegions({ cc, file }) {
  const out = [];
  for await (const line of lines(file)) {
    const f = parseFeature(line);
    const p = f?.properties || {};
    const code = p['ISO3166-2'];
    if (!code || !code.startsWith(cc + '-') || String(p.admin_level) !== '4') continue;
    if (out.some((r) => r.id === code)) continue;
    const rings = ringsOf(f.geometry).map((r) => simplify(r, 150)).filter((r) => r.length >= 4);
    if (!rings.length) continue;
    const bbox = [Infinity, Infinity, -Infinity, -Infinity];
    for (const r of rings) for (const [px, py] of r) {
      bbox[0] = Math.min(bbox[0], px); bbox[1] = Math.min(bbox[1], py); bbox[2] = Math.max(bbox[2], px); bbox[3] = Math.max(bbox[3], py);
    }
    out.push({ id: code, name: p['name:de'] || p.name || code, c: cc, rings, bbox });
  }
  if (!out.length) console.log(`::warning::No states found for ${cc} in ${file}`);
  return out;
}
// A tile belongs to a state when its middle or a corner lies inside, or the outline passes through it.
function tileInRegion(x, y, reg) {
  const [w, s, e, n] = tileBounds(x, y);
  const [bw, bs, be, bn] = reg.bbox;
  if (e < bw || w > be || n < bs || s > bn) return false;
  const probes = [[(w + e) / 2, (s + n) / 2], [w, s], [w, n], [e, s], [e, n]];
  if (probes.some((p) => inside(p, reg.rings))) return true;
  return reg.rings.some((r) => r.some(([px, py]) => px >= w && px <= e && py >= s && py <= n));
}
const regions = [];
for (const r of args.regions) { console.log(`Reading states of ${r.cc} from ${r.file}`); regions.push(...await readRegions(r)); }
// A source outside the countries with a full index is one area to save: the tiles it has limits in.
for (const { id } of args.official) if (!args.osm.some((o) => o.cc === SOURCES[id].cc)) regions.push({ id, name: SOURCES[id].name, c: SOURCES[id].cc, source: id });
const regionList = [];
for (const reg of regions) {
  const list = [];
  let rb = 0;
  for (const [key, t] of tiles) {
    const [x, y] = key.split('/').map(Number);
    if (reg.source ? t.official.includes(reg.source) : tileInRegion(x, y, reg)) { list.push([x, y]); rb += tileBytes.get(key) || 0; }
  }
  if (!list.length) continue;
  fs.mkdirSync(path.join(args.out, 'regions'), { recursive: true });
  fs.writeFileSync(path.join(args.out, 'regions', `${reg.id}.json`), JSON.stringify(list));
  regionList.push({ id: reg.id, name: reg.name, c: reg.c, tiles: list.length, bytes: rb });
  console.log(`State ${reg.id} ${reg.name}: ${list.length} tiles, ${(rb / 1e6).toFixed(1)} MB`);
}
regionList.sort((a, b) => a.c.localeCompare(b.c) || a.name.localeCompare(b.name));
const manifest = {
  v: VERSION, z: Z, gz: true, built: new Date().toISOString(), tiles: tiles.size, bytes,
  osm: args.osm.map((o) => o.cc), gip: stats.gip > 0, official: [...(stats.gip ? ['gip'] : []), ...Object.keys(stats.official).filter((id) => stats.official[id])], regions: regionList,
  attribution: ['© OpenStreetMap contributors (ODbL)', ...(args.gip ? ['gip'] : []), ...args.official.map((o) => o.id)].map((a) => (SOURCES[a] ? `${SOURCES[a].credit} (${SOURCES[a].licence})` : a)),
};
fs.mkdirSync(args.out, { recursive: true });
fs.writeFileSync(path.join(args.out, 'index.json'), JSON.stringify(manifest, null, 1));
console.log(`OSM roads ${stats.osm} (${stats.osmTagged} with a limit), GIP limits ${stats.gip} (${stats.gipSkipped} records for other vehicles or without a usable limit skipped)`);
console.log(`${tiles.size} tiles, ${stats.points} points, ${(bytes / 1e6).toFixed(1)} MB`);
