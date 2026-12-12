#!/usr/bin/env node
// Builds the static speed index (see js/speedtiles.js for the format) from:
//
//   --osm AT=austria.geojsonseq.gz   OpenStreetMap roads of one country, as GeoJSON Text Sequences
//                                    from `osmium export -f geojsonseq` (gzip optional). Repeatable;
//                                    a way in two extracts (at a border) is kept once.
//   --gip gip-links.geojsonseq.gz    Austrian GIP links with their car speed limits, from
//                                    `ogr2ogr -f GeoJSONSeq -t_srs EPSG:4326` of the GIP network's
//                                    link layer. Optional.
//   --out speed-index                output folder (12/<x>/<y>.json and index.json)
//
// Run by .github/workflows/pages.yml; see tools/speed-index/README.md.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { tagLimit, hasLimitTags } from '../../js/limitrules.js';
import { Z, VERSION, MARGIN, CLASSES, SRC_OSM, SRC_GIP, tileX, tileY, encodeLine } from '../../js/speedtiles.js';

const args = { osm: [], gip: null, out: 'speed-index', tolerance: 2 };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const k = argv[i], v = argv[i + 1];
  if (k === '--osm') { const [cc, file] = v.split('='); args.osm.push({ cc: cc.toUpperCase(), file }); i++; }
  else if (k === '--gip') { args.gip = v; i++; }
  else if (k === '--out') { args.out = v; i++; }
  else if (k === '--tolerance') { args.tolerance = Number(v); i++; }
  else { console.error(`Unknown argument ${k}`); process.exit(2); }
}

const tiles = new Map(); // "x/y" -> { lines: [], countries: { AT: n } }
const seen = new Set();  // OSM way ids already taken
const stats = { osm: 0, osmTagged: 0, gip: 0, gipSkipped: 0, points: 0 };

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

// Adds a line to every tile it passes, clipped to runs of segments near that tile.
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
    if (!t) { t = { lines: [], countries: {} }; tiles.set(key, t); }
    if (cc) t.countries[cc] = (t.countries[cc] || 0) + 1;
    // consecutive segments make one run
    let run = null;
    const flush = () => { if (run) { t.lines.push(encodeLine(src, cls, fwd, bwd, run, x, y)); stats.points += run.length; run = null; } };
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

// GIP field names changed over the years (MAXSPEED_TOW_CAR in the IDF export, VMAX_CAR_T in the old
// GIS export, lower case in the GeoPackage); take whichever is there.
const GIP_TOW = ['maxspeed_tow_car', 'vmax_car_t', 'maxspeedcar_t'];
const GIP_BKW = ['maxspeed_bkw_car', 'vmax_car_b', 'maxspeedcar_b'];
function field(props, names) {
  for (const k of Object.keys(props)) if (names.includes(k.toLowerCase())) return props[k];
  return undefined;
}
// GIP writes -1 where cars may not drive and small placeholders where no limit is recorded.
const gipKmh = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 5 && n <= 160 ? Math.round(n) : 0; };

async function readGip(file) {
  for await (const line of lines(file)) {
    const f = parseFeature(line);
    if (!f) continue;
    const p = f.properties || {};
    const fwd = gipKmh(field(p, GIP_TOW)), bwd = gipKmh(field(p, GIP_BKW));
    if (!fwd && !bwd) { stats.gipSkipped++; continue; }
    stats.gip++;
    for (const pts of linesOf(f.geometry)) add(SRC_GIP, 'road', fwd, bwd, pts, 'AT');
  }
  // Logged as a GitHub Actions warning; the index is still built from OpenStreetMap.
  if (!stats.gip) console.log('::warning::No GIP link with a car speed limit found: check the layer and its column names (expected one of ' + GIP_TOW.join(', ') + ')');
}

for (const o of args.osm) { console.log(`Reading OSM ${o.cc} from ${o.file}`); await readOsm(o); }
if (args.gip) { console.log(`Reading GIP from ${args.gip}`); await readGip(args.gip); }

let bytes = 0;
for (const [key, t] of tiles) {
  const c = Object.entries(t.countries).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const json = JSON.stringify({ v: VERSION, c, w: t.lines });
  const file = path.join(args.out, String(Z), `${key}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, json);
  bytes += json.length;
}
const manifest = {
  v: VERSION, z: Z, built: new Date().toISOString(), tiles: tiles.size, bytes,
  osm: args.osm.map((o) => o.cc), gip: stats.gip > 0,
  attribution: ['© OpenStreetMap contributors (ODbL)', ...(args.gip ? ['Datenquelle: gip.gv.at (CC BY 4.0)'] : [])],
};
fs.mkdirSync(args.out, { recursive: true });
fs.writeFileSync(path.join(args.out, 'index.json'), JSON.stringify(manifest, null, 1));
console.log(`OSM roads ${stats.osm} (${stats.osmTagged} with a limit), GIP links ${stats.gip} (${stats.gipSkipped} without a car limit skipped)`);
console.log(`${tiles.size} tiles, ${stats.points} points, ${(bytes / 1e6).toFixed(1)} MB`);
