#!/usr/bin/env node
// Downloads one official speed limit source (tools/speed-index/sources.mjs) and writes clean lines for
// build.mjs: one JSON per line, [fwd, bwd, [[lon, lat], ...]], gzipped.
//
//   official.mjs --list                      ids of all sources
//   official.mjs --source nl --out nl.jsonl.gz [--work dir] [--roads osm.geojsonseq.gz]
//   official.mjs --source nl --peek          only the fields and most common values, for writing sources.mjs
//   official.mjs --roads-of nz               the Geofabrik extract a source needs, if any
//
// The fields and values of the first records are always logged, to see what changed when a source breaks.
//
// Fails (and writes nothing) when a source looks wrong, see refuse() in normalize.mjs; the workflow
// then keeps the last good copy.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { DOWNLOADS } from './sources.mjs';
import { SOURCES } from '../../js/limitsources.js';
import { readValue, makeStats, combine, join, lengthKm, refuse } from './normalize.mjs';
import { clipToZones } from './zones.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? null : (process.argv[i + 1] ?? true); };
const has = (k) => process.argv.includes(`--${k}`);
const UA = { 'User-Agent': 'speed-index-builder', 'X-Client': 'speed-index-builder' };

async function getJson(url, tries = 5) {
  for (let n = 1; ; n++) {
    try {
      const res = await fetch(url, { headers: { ...UA, Accept: 'application/json, application/geo+json;q=0.9, */*;q=0.1' }, signal: AbortSignal.timeout(120e3) });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { final: res.status >= 400 && res.status < 500 && res.status !== 429 });
      const json = await res.json();
      if (json.error) throw new Error(JSON.stringify(json.error).slice(0, 200)); // ArcGIS answers 200 with an error
      return json;
    } catch (e) {
      if (e.final || n >= tries) throw new Error(`${e.message} for ${url.slice(0, 200)}`);
      await new Promise((r) => setTimeout(r, 2000 * n));
    }
  }
}

const download = (url, file) => execFileSync(path.join(here, 'download.sh'), [url, file], { stdio: ['ignore', 'inherit', 'inherit'] });

// ---- Kinds of downloads: each yields GeoJSON features in longitude/latitude ----

// `ahead` pages at a time, in order.
async function* pages(count, ahead, load) {
  const queue = [];
  let i = 0;
  while (i < count || queue.length) {
    while (i < count && queue.length < ahead) { const p = load(i++); p.catch(() => {}); queue.push(p); }
    yield await queue.shift();
  }
}

const KINDS = {
  // An ArcGIS layer (FeatureServer or MapServer), page by page.
  async *arcgis({ url, where = '1=1', fields = ['*'], page = 1000 }) {
    const q = (o) => `${url}/query?${new URLSearchParams({ where, ...o })}`;
    const meta = await getJson(`${url}?f=json`);
    const { count } = await getJson(q({ returnCountOnly: 'true', f: 'json' }));
    const size = Math.min(page, meta.maxRecordCount || page);
    const oid = meta.objectIdField || meta.fields.find((f) => f.type === 'esriFieldTypeOID')?.name;
    console.log(`${meta.name}: ${count} records, ${meta.geometryType}`);
    const load = (i) => getJson(q({ outFields: fields.join(','), outSR: '4326', geometryPrecision: '6', orderByFields: oid, resultOffset: String(i * size), resultRecordCount: String(size), f: 'geojson' }));
    let got = 0;
    for await (const json of pages(Math.ceil(count / size), 4, load)) { got += json.features.length; yield* json.features; }
    if (got < count * 0.99) throw new Error(`only ${got} of ${count} records arrived`);
  },

  // Any file GDAL reads (GeoPackage, Shapefile, GML, GeoJSON, KML; zipped or not).
  async *file({ url, layer, sql, srs, match }, work) {
    let link = typeof url === 'function' ? await url(getJson, fetch) : url;
    console.log(`File: ${link}`);
    const raw = path.join(work, 'download' + (/\.(zip|gml|kmz|gpkg|geojson|json|csv)(?=$|\?)/i.exec(link)?.[0] || ''));
    download(link, raw);
    let data = raw;
    if (fs.readFileSync(raw, { flag: 'r' }).subarray(0, 2).toString() === 'PK' && !/\.kmz$/i.test(raw)) {
      const dir = path.join(work, 'x');
      execFileSync('unzip', ['-qo', raw, '-d', dir]);
      fs.rmSync(raw);
      const found = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => (match || /\.(gpkg|shp|gml|geojson|json|gdb)$/i).test(f));
      if (!found.length) throw new Error('nothing readable in the archive');
      data = path.join(dir, found[0]);
    }
    yield* ogr(data, { layer, sql, srs });
  },

  // A WFS that can answer in GeoJSON.
  async *wfs({ url, type, page = 5000, sort, version = '2.0.0' }) {
    for (let start = 0; ; start += page) {
      const json = await getJson(`${url}?${new URLSearchParams({ service: 'WFS', version, request: 'GetFeature', typeNames: type, outputFormat: 'application/json', srsName: 'EPSG:4326', count: String(page), startIndex: String(start), ...(sort ? { sortBy: sort } : {}) })}`);
      yield* json.features;
      if (json.features.length < page) return;
    }
  },

  // OGC API Features.
  async *ogcapi({ url, page = 1000 }) {
    let next = `${url}/items?limit=${page}&f=json`;
    while (next) {
      const json = await getJson(next);
      yield* json.features;
      next = json.features.length ? json.links?.find((l) => l.rel === 'next')?.href : null;
    }
  },

  // Norway's road database: objects of one type, with their line as WKT and their properties by number.
  async *nvdb({ url, type }) {
    let next = `${url}/vegobjekter/${type}?${new URLSearchParams({ inkluder: 'egenskaper,geometri,lokasjon', srid: '4326', antall: '1000' })}`;
    for (let last = null; next && next !== last;) {
      const json = await getJson(next);
      for (const o of json.objekter) {
        const props = { retning: o.lokasjon?.stedfestinger?.[0]?.retning, felt: (o.lokasjon?.stedfestinger?.[0]?.['kjørefelt'] || []).join('#') };
        for (const e of o.egenskaper || []) props[e.id] = e.verdi;
        yield { properties: props, geometry: wkt(o.geometri?.wkt, true) };
      }
      last = next;
      next = json.objekter.length ? json.metadata?.neste?.href : null;
    }
  },
};

// LINESTRING / MULTILINESTRING, with or without heights. latLon: EPSG:4326 in its official axis order.
export function wkt(s, latLon = false) {
  const m = /^\s*(?:SRID=\d+;)?\s*(MULTI)?LINESTRING\s*(?:ZM?|M)?\s*(\(.*\))\s*$/i.exec(s || '');
  if (!m) return null;
  const line = (t) => t.split(',').map((p) => { const [a, b] = p.trim().split(/\s+/).map(Number); return latLon ? [b, a] : [a, b]; });
  const parts = (m[1] ? m[2].slice(1, -1).match(/\([^()]*\)/g) || [] : [m[2]]).map((t) => line(t.replace(/[()]/g, '')));
  return { type: 'MultiLineString', coordinates: parts };
}

async function* ogr(data, { layer, sql, srs }) {
  const args = ['-f', 'GeoJSONSeq', '-t_srs', 'EPSG:4326', ...(srs ? ['-s_srs', srs] : []), '-dim', 'XY', '-lco', 'COORDINATE_PRECISION=6', ...(sql ? ['-sql', sql] : []), '/vsistdout/', data, ...(layer && !sql ? [layer] : [])];
  const child = spawn('ogr2ogr', args, { stdio: ['ignore', 'pipe', 'inherit'] });
  const done = once(child, 'close');
  for await (const line of readline.createInterface({ input: child.stdout, crlfDelay: Infinity })) {
    const s = line.replace(/^\x1e/, '').trim();
    if (s) yield JSON.parse(s);
  }
  const [code] = await done;
  if (code) throw new Error(`ogr2ogr failed (${code})`);
}

const linesOf = (g) => (!g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : g.type === 'GeometryCollection' ? g.geometries.flatMap(linesOf) : []);

// ---- Reading a source ----

// def.read(properties) gives { value } for both directions, { value, dir: 1 | -1 } for one along / against
// the line, { fwd, bwd } for one value each, or null for a record that is not for cars or not in force.
export function toRecords(def, feature, stats) {
  stats.records++;
  const r = def.read(feature.properties || {});
  if (!r) { stats.none++; return []; }
  const one = (raw) => {
    const v = readValue(raw, def);
    if (v?.odd) { stats.odd++; stats.oddValues[v.odd] = (stats.oddValues[v.odd] || 0) + 1; }
    return v?.kmh || 0;
  };
  let fwd, bwd;
  if ('value' in r) { const v = one(r.value); fwd = r.dir === -1 ? 0 : v; bwd = r.dir === 1 ? 0 : v; }
  else { fwd = one(r.fwd); bwd = one(r.bwd); }
  if (!fwd && !bwd) { stats.none++; return []; }
  stats.used++;
  stats.values[fwd || bwd] = (stats.values[fwd || bwd] || 0) + 1;
  return def.zones ? [{ kmh: fwd || bwd, geometry: feature.geometry, rank: r.rank || 0 }]
    : linesOf(feature.geometry).filter((p) => p.length > 1 && p.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 85)).map((pts) => ({ fwd, bwd, pts: pts.map(([x, y]) => [x, y]) }));
}

const PEEK = 20000;
async function main() {
  if (has('list')) { console.log(JSON.stringify(Object.keys(DOWNLOADS))); return; }
  if (has('roads-of')) { console.log(DOWNLOADS[arg('roads-of')]?.roads || ''); return; }
  const id = arg('source'), def = DOWNLOADS[id];
  if (!def || !SOURCES[id]) throw new Error(`Unknown source ${id}`);
  const work = arg('work') || fs.mkdtempSync(path.join(os.tmpdir(), 'limits-'));
  fs.mkdirSync(work, { recursive: true });
  const stats = makeStats();
  let records = [], peeked = 0;
  const seen = {}; // property -> its most common values, for --peek
  for (const get of [].concat(def.get)) {
    for await (const f of KINDS[get.kind](get, work)) {
      if (peeked < PEEK) {
        if (peeked++ < 2) console.log(JSON.stringify({ ...f, geometry: { type: f.geometry?.type, first: JSON.stringify(f.geometry?.coordinates)?.slice(0, 90) } }));
        for (const [k, v] of Object.entries(f.properties || {})) { const c = (seen[k] ??= new Map()); const t = String(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 60); if (c.has(t) || c.size < 400) c.set(t, (c.get(t) || 0) + 1); }
      } else if (has('peek')) break;
      for (const r of toRecords(def, f, stats)) records.push(r);
    }
  }
  for (const [k, c] of Object.entries(seen)) console.log(`${k} (${c.size}${c.size >= 400 ? '+' : ''}): ${[...c].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([v, n]) => `${v} x${n}`).join(' | ')}`);
  console.log(`${id}: ${JSON.stringify(stats)}`);
  const why = refuse(stats, has('peek') ? 1 : def.min);
  if (why) throw new Error(`${id} refused: ${why}`);
  if (has('peek')) return;
  if (def.zones) {
    if (!arg('roads')) throw new Error(`${id} is made of areas and needs --roads`);
    records = await clipToZones(records, arg('roads'));
  }
  const before = records.length;
  records = join(combine(records));
  const out = arg('out');
  const gz = zlib.createGzip({ level: 6 }), file = fs.createWriteStream(out);
  gz.pipe(file);
  let km = 0;
  for (const r of records) {
    km += lengthKm(r.pts);
    if (!gz.write(JSON.stringify([r.fwd, r.bwd, r.pts]) + '\n')) await once(gz, 'drain');
  }
  gz.end();
  await once(file, 'close');
  console.log(`${id}: ${before} lines joined into ${records.length}, ${Math.round(km)} km, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(`::warning::${e.message}`); process.exit(1); });
}
