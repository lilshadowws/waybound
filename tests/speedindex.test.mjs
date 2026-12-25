import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tileX, tileY, tileBounds, encodeLine, decodeTile, toWay, gipLimit, averagedGipLimit, Z } from '../js/speedtiles.js';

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

// Version 1 tiles hold GIP values averaged along a link: only those that hold up count
assert.deepEqual([30, 50, 100].map(averagedGipLimit), [30, 50, 100]);
assert.deepEqual([59, 60, 90, 87, 130, -2].map(averagedGipLimit), Array(6).fill(-2));
assert.deepEqual([0, -1, 3, 5].map(averagedGipLimit), Array(4).fill(0));
const v1 = [encodeLine(1, 'road', 59, 50, pts, x, y), encodeLine(0, 'primary', 59, 48, pts, x, y)];
assert.deepEqual(decodeTile({ v: 1, w: v1 }, x, y).map((l) => [l.fwd, l.bwd]), [[-2, 50], [59, 48]]); // OpenStreetMap values are left alone
assert.deepEqual(decodeTile({ v: 2, w: [encodeLine(1, 'road', 60, 90, pts, x, y)] }, x, y).map((l) => [l.fwd, l.bwd]), [[60, 90]]);
assert.deepEqual([10, 60, 130, 5, 4, 320, -1, 59, null].map(gipLimit), [10, 60, 130, 0, 0, 0, 0, 0, 0]);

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
const ms = (edge, speed_value, default_validity, from, to, dir, coords) => feat({ edge_id: edge, speed_value, default_validity, edge_percentage_from: from, edge_percentage_to: to, use_condition_direction: dir }, coords);
const south = (a, b) => [[lon + a, lat - 0.004], [lon + b, lat - 0.004]];
const gip = [
  ms('e1', 70, 1, 0, 100, 1, [[lon, lat + 0.001], [lon + 0.002, lat + 0.001]]), // one direction only
  ms('e2', 30, 9, 0, 100, 2, pts), // lorries: skipped
  ms('e2', 320, 1, 0, 100, 2, pts), // a typo: skipped
  // 100 for cars, but 50 on the last quarter, in the town: two parts, never an average
  ms('e3', 100, 6, 0, 100, 2, south(0, 0.004)),
  ms('e3', 50, 29, 75, 100, 2, south(0.003, 0.004)),
].join('\n');
fs.writeFileSync(path.join(tmp, 'gip.geojsonseq'), gip);
const box = (cx, cy, d) => [[cx - d, cy - d], [cx + d, cy - d], [cx + d, cy + d], [cx - d, cy + d], [cx - d, cy - d]];
const poly = (props, rings) => '\x1e' + JSON.stringify({ type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: rings } });
fs.writeFileSync(path.join(tmp, 'at-states.geojsonseq'), [
  poly({ boundary: 'administrative', admin_level: '4', name: 'Wien', 'ISO3166-2': 'AT-9' }, [box(lon, lat, 0.01)]),
  poly({ boundary: 'administrative', admin_level: '4', name: 'Niederösterreich', 'ISO3166-2': 'AT-3' }, [box(lon, lat, 0.3), box(lon, lat, 0.01)]),
  poly({ boundary: 'administrative', admin_level: '4', name: 'Bayern', 'ISO3166-2': 'DE-BY' }, [box(lon, lat, 0.5)]), // another country's: ignored
  poly({ boundary: 'administrative', admin_level: '6', name: 'Bezirk', 'ISO3166-2': 'AT-9-1' }, [box(lon, lat, 0.01)]),
].join('\n'));
// Another official source, as official.mjs writes it
fs.writeFileSync(path.join(tmp, 'nl.jsonl.gz'), zlib.gzipSync(JSON.stringify([80, 60, [[lon, lat + 0.006], [lon + 0.002, lat + 0.006]]]) + '\n'));
const out = path.join(tmp, 'out');
execFileSync(process.execPath, [path.join(root, 'tools/speed-index/build.mjs'), '--osm', `AT=${path.join(tmp, 'at.geojsonseq.gz')}`, '--osm', `DE=${path.join(tmp, 'de.geojsonseq')}`, '--gip', path.join(tmp, 'gip.geojsonseq'), '--official', `nl=${path.join(tmp, 'nl.jsonl.gz')}`, '--regions', `AT=${path.join(tmp, 'at-states.geojsonseq')}`, '--out', out], { stdio: 'pipe' });
const manifest = JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8'));
assert.equal(manifest.z, Z); assert.deepEqual(manifest.osm, ['AT', 'DE']); assert.equal(manifest.gip, true);
assert.ok(manifest.tiles >= 3, 'the long road spans several tiles');
// States: Wien is the one tile around the city, Niederösterreich also has the tiles of the long road
assert.deepEqual(manifest.regions.map((r) => r.id), ['AT-3', 'AT-9', 'nl']);
assert.deepEqual(manifest.official, ['gip', 'nl']);
const wien = JSON.parse(fs.readFileSync(path.join(out, 'regions', 'AT-9.json'), 'utf8'));
assert.deepEqual(wien, [[x, y]]);
const noe = manifest.regions.find((r) => r.id === 'AT-3');
assert.equal(noe.tiles, manifest.tiles);
assert.ok(manifest.regions.find((r) => r.id === 'AT-9').bytes > 0);
const tile = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(out, String(Z), `${x}/${y}.json.gz`))));
assert.equal(tile.c, 'AT');
const lines = decodeTile(tile, x, y);
const osm = lines.filter((l) => l.src === 0), gipLines = lines.filter((l) => l.official === 'gip');
assert.deepEqual(tile.s, ['gip', 'nl']);
assert.deepEqual(lines.filter((l) => l.official === 'nl').map((l) => [l.fwd, l.bwd]), [[80, 60]]);
assert.equal(osm.filter((l) => l.cls === 'primary').length, 1, 'border duplicate kept once');
assert.equal(osm.find((l) => l.cls === 'primary').fwd, 50, 'the first extract wins');
assert.equal(osm.find((l) => l.cls === 'motorway').fwd, -1);
assert.equal(osm.find((l) => l.cls === 'residential').fwd, 0);
assert.equal(osm.find((l) => l.cls === 'tertiary').fwd, 30);
assert.ok(!lines.some((l) => l.cls === 'footway'));
assert.deepEqual(gipLines.slice(1).map((l) => [l.fwd, l.bwd]), [[100, 100], [50, 50]]);
assert.ok(Math.abs(gipLines[1].pts.at(-1)[0] - (lon + 0.003)) < 2e-5 && Math.abs(gipLines[2].pts[0][0] - (lon + 0.003)) < 2e-5, 'the limit changes where it does on the road');
assert.deepEqual([gipLines[0].fwd, gipLines[0].bwd], [70, 0]);
const trunk = osm.find((l) => l.cls === 'trunk');
assert.ok(trunk.pts.length <= 3, `straight road simplified (${trunk.pts.length} points)`);

// The app side: speedindex.js loads that tile and limits.js uses it when Overpass has not answered
const ls = new Map();
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
globalThis.fetch = async (url) => {
  url = String(url);
  if (url.includes('overpass') || url.includes('interpreter')) throw new Error('offline');
  const file = path.join(out, url.replace(/^.*speed-index\//, ''));
  if (!fs.existsSync(file)) return { ok: false, status: 404 };
  return new Response(fs.readFileSync(file));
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

// Saving a state: every tile into its own cache, and removing it keeps tiles another saved state needs
const cachesStore = new Map(); // name -> Map(url -> body)
const mkCache = (name) => {
  if (!cachesStore.has(name)) cachesStore.set(name, new Map());
  const m = cachesStore.get(name);
  return {
    put: async (u, r) => { m.set(String(u), await r.arrayBuffer()); },
    match: async (u) => (m.has(String(u)) ? new Response(m.get(String(u))) : undefined),
    delete: async (u) => m.delete(String(u)), keys: async () => [...m.keys()],
  };
};
globalThis.caches = {
  open: async (n) => mkCache(n),
  delete: async (n) => cachesStore.delete(n),
  match: async (u) => { for (const m of cachesStore.values()) if (m.has(String(u))) return new Response(m.get(String(u))); return undefined; },
};
idx._reset(undefined);
assert.deepEqual((await idx.regions()).map((r) => r.id), ['AT-3', 'AT-9', 'nl']);
let progress = 0;
await idx.saveRegion('AT-9', (d) => { progress = d; });
await idx.saveRegion('AT-3');
assert.equal(progress, 1);
const regCache = cachesStore.get(idx.REGION_CACHE);
assert.ok(regCache.has(idx.tileUrl(x, y)));
assert.deepEqual(Object.keys(idx.regionsSaved()).sort(), ['AT-3', 'AT-9']);
assert.equal(idx.regionsSaved()['AT-9'].outdated, false);
await idx.removeRegion('AT-9');
assert.ok(regCache.has(idx.tileUrl(x, y)), 'still needed by Niederösterreich');
await idx.removeRegion('AT-3');
assert.ok(!cachesStore.has(idx.REGION_CACHE), 'nothing left saved');
await assert.rejects(idx.saveRegion('XX-1'));
// Offline, a saved state answers from the phone; also one saved before the tiles were gzipped
await idx.saveRegion('nl');
const online = globalThis.fetch;
globalThis.fetch = async () => { throw new Error('offline'); };
const asked = async (m) => { idx._reset(m); idx.ensure([lon, lat]); await wait(); idx.ensure([lon, lat]); await wait(); return idx.nearby([lon, lat]); };
assert.equal((await asked(undefined)).official.filter((l) => l.official === 'nl').length, 1);
const saved3 = cachesStore.get(idx.REGION_CACHE), gzName = idx.tileUrl(x, y);
saved3.set(gzName.slice(0, -3), zlib.gunzipSync(Buffer.from(saved3.get(gzName)))); saved3.delete(gzName); cachesStore.delete(idx.CACHE);
assert.equal((await asked(manifest)).official.filter((l) => l.official === 'nl').length, 1);
globalThis.fetch = online;
await idx.removeRegion('nl');
// A newer index marks a saved state as outdated
await idx.saveRegion('AT-9');
idx._reset({ ...idx.info() ?? manifest, built: '2099-01-01' });
assert.equal(idx.regionsSaved()['AT-9'].outdated, true);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('speed index ok');
