import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tileX, tileY, tileBounds, encodeLine, decodeTile, toWay, Z } from '../js/speedtiles.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// Tile maths and the line encoding round trip to about a metre
const lon = 16.3725, lat = 48.2083; // Vienna
const x = tileX(lon), y = tileY(lat);
const [w, s, e, n] = tileBounds(x, y);
assert.ok(lon >= w && lon < e && lat > s && lat <= n);
const pts = [[lon, lat], [lon + 0.001, lat + 0.0005], [lon + 0.002, lat]];
const enc = encodeLine(0, 'primary', 50, 30, pts, x, y);
const [dec] = decodeTile({ w: [enc] }, x, y);
assert.equal(dec.cls, 'primary'); assert.equal(dec.fwd, 50); assert.equal(dec.bwd, 30);
dec.pts.forEach((p, i) => { assert.ok(Math.abs(p[0] - pts[i][0]) < 1e-5 && Math.abs(p[1] - pts[i][1]) < 1e-5); });
assert.deepEqual(toWay(dec, 'a').tags, { highway: 'primary', 'maxspeed:forward': '50', 'maxspeed:backward': '30' });
assert.deepEqual(toWay({ ...dec, fwd: -1, bwd: -1 }, 'a').tags, { highway: 'primary', maxspeed: 'none' });
assert.deepEqual(toWay({ ...dec, fwd: 0, bwd: 0 }, 'a').tags, { highway: 'primary' });

// The builder, end to end, on a few made-up roads
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-speed-'));
const feat = (props, coords, id) => '\x1e' + JSON.stringify({ type: 'Feature', id, properties: props, geometry: { type: 'LineString', coordinates: coords } });
const at = [
  feat({ '@id': 'w1', highway: 'primary', maxspeed: '50' }, pts),
  feat({ '@id': 'w2', highway: 'residential' }, [[lon, lat + 0.001], [lon + 0.002, lat + 0.001]]),
  feat({ '@id': 'w3', highway: 'motorway', maxspeed: 'none' }, [[lon, lat - 0.001], [lon + 0.002, lat - 0.001]]),
  feat({ '@id': 'w4', highway: 'footway', maxspeed: '5' }, [[lon, lat - 0.002], [lon + 0.002, lat - 0.002]]), // not a road
  feat({ '@id': 'w5', highway: 'tertiary', 'zone:maxspeed': 'AT:30' }, [[lon, lat + 0.002], [lon + 0.002, lat + 0.002]]),
  // a long road through several tiles, with many points on a straight line (simplified away)
  feat({ '@id': 'w6', highway: 'trunk', maxspeed: '100' }, Array.from({ length: 101 }, (_, i) => [lon - 0.1 + i * 0.002, lat + 0.003])),
].join('\n');
const de = [feat({ '@id': 'w1', highway: 'primary', maxspeed: '70' }, pts)].join('\n'); // same way again (border overlap)
fs.writeFileSync(path.join(tmp, 'at.geojsonseq.gz'), zlib.gzipSync(at));
fs.writeFileSync(path.join(tmp, 'de.geojsonseq'), de);
const gip = [
  feat({ SHORT_ID: 1, MAXSPEED_TOW_CAR: 70, MAXSPEED_BKW_CAR: -1 }, [[lon, lat + 0.001], [lon + 0.002, lat + 0.001]]),
  feat({ SHORT_ID: 2, MAXSPEED_TOW_CAR: 3, MAXSPEED_BKW_CAR: -1 }, pts), // no car limit recorded: skipped
].join('\n');
fs.writeFileSync(path.join(tmp, 'gip.geojsonseq'), gip);
const out = path.join(tmp, 'out');
execFileSync(process.execPath, [path.join(root, 'tools/speed-index/build.mjs'), '--osm', `AT=${path.join(tmp, 'at.geojsonseq.gz')}`, '--osm', `DE=${path.join(tmp, 'de.geojsonseq')}`, '--gip', path.join(tmp, 'gip.geojsonseq'), '--out', out], { stdio: 'pipe' });
const manifest = JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8'));
assert.equal(manifest.z, Z); assert.deepEqual(manifest.osm, ['AT', 'DE']); assert.equal(manifest.gip, true);
assert.ok(manifest.tiles >= 3, 'the long road spans several tiles');
const tile = JSON.parse(fs.readFileSync(path.join(out, String(Z), `${x}/${y}.json`), 'utf8'));
assert.equal(tile.c, 'AT');
const lines = decodeTile(tile, x, y);
const osm = lines.filter((l) => l.src === 0), gipLines = lines.filter((l) => l.src === 1);
assert.equal(osm.filter((l) => l.cls === 'primary').length, 1, 'border duplicate kept once');
assert.equal(osm.find((l) => l.cls === 'primary').fwd, 50, 'the first extract wins');
assert.equal(osm.find((l) => l.cls === 'motorway').fwd, -1);
assert.equal(osm.find((l) => l.cls === 'residential').fwd, 0);
assert.equal(osm.find((l) => l.cls === 'tertiary').fwd, 30);
assert.ok(!lines.some((l) => l.cls === 'footway'));
assert.equal(gipLines.length, 1);
assert.deepEqual([gipLines[0].fwd, gipLines[0].bwd], [70, 0]);
const trunk = osm.find((l) => l.cls === 'trunk');
assert.ok(trunk.pts.length <= 3, `straight road simplified (${trunk.pts.length} points)`);

// The app side: speedindex.js loads that tile and limits.js uses it when Overpass has not answered
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.fetch = async (url) => {
  url = String(url);
  if (url.includes('overpass') || url.includes('interpreter')) throw new Error('offline');
  const file = path.join(out, url.replace(/^.*speed-index\//, ''));
  if (!fs.existsSync(file)) return { ok: false, status: 404 };
  const body = fs.readFileSync(file, 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(body), clone() { return this; } };
};
const { CONFIG } = await import('../js/config.js');
CONFIG.speedIndex = 'https://example.test/speed-index/';
const idx = await import('../js/speedindex.js');
const limits = await import('../js/limits.js');
const wait = () => new Promise((r) => setTimeout(r, 20));
limits.update([lon + 0.0005, lat + 0.00025], 60, 10); await wait();  // asks for index.json
limits.update([lon + 0.0005, lat + 0.00025], 60, 10); await wait();  // then the tile
assert.equal(idx.info().tiles, manifest.tiles);
assert.ok(idx.nearby([lon, lat]).osm.length >= 4);
// On the primary road: the index's OSM tag
assert.deepEqual(limits.update([lon + 0.0005, lat + 0.00025], 60, 10), { kmh: 50, implied: false, source: 'osm-saved' });
// On the untagged residential road: GIP's 70 eastbound, a default westbound (GIP has none that way)
assert.deepEqual(limits.update([lon + 0.001, lat + 0.001], 90, 10), { kmh: 70, implied: false, source: 'gip' });
assert.deepEqual(limits.update([lon + 0.001, lat + 0.001], 270, 10), { kmh: 50, implied: true, source: 'default' });
// The cursor snaps to the index roads too
assert.ok(limits.snap([lon + 0.001, lat + 0.001 + 5 / 110540], 90));
// Offline save: every tile of the area that exists
const store = new Map();
const saved = await idx.saveArea({ put: async (u) => { store.set(u, true); } }, [lon, lat], 3);
assert.ok(saved >= 1 && store.has(`${idx.baseUrl()}index.json`));
fs.rmSync(tmp, { recursive: true, force: true });
console.log('speed index ok');
