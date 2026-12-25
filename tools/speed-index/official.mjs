#!/usr/bin/env node
// Downloads one official speed limit source (tools/speed-index/sources.mjs) and writes clean lines for
// build.mjs: one JSON per line, [fwd, bwd, [[lon, lat], ...]], gzipped.
//
//   official.mjs --list                      ids of all sources
//   official.mjs --source nl --out nl.jsonl.gz [--work dir] [--roads osm.geojsonseq.gz]
//   official.mjs --source nl --peek          only the fields and most common values, for writing sources.mjs
//   official.mjs --roads-of nz               the Geofabrik extract a source needs, if any
//   official.mjs --fingerprint nz            changes when a source is read differently
//
// The fields and values of the first records are always logged, to see what changed when a source breaks.
//
// Fails (and writes nothing) when a source looks wrong, see refuse() in normalize.mjs; the workflow
// then keeps the last good copy.

import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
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
import { crosscheck, MIN_AGREE, MIN_PART, ENOUGH } from './crosscheck.mjs';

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
      if (e.final || n >= tries) throw new Error(`${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ''} for ${url.slice(0, 200)}`);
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
  async *arcgis({ url, where = '1=1', fields = ['*'], page = 1000, offset }) {
    const q = (o) => `${url}/query?${new URLSearchParams({ where, ...o })}`;
    const meta = await getJson(`${url}?f=json`);
    const { count } = await getJson(q({ returnCountOnly: 'true', f: 'json' }));
    const size = Math.min(page, meta.maxRecordCount || page);
    const oid = meta.objectIdField || meta.fields.find((f) => f.type === 'esriFieldTypeOID')?.name;
    console.log(`${meta.name}: ${count} records, ${meta.geometryType}`);
    const load = (i) => getJson(q({ outFields: fields.join(','), outSR: '4326', geometryPrecision: '6', ...(offset ? { maxAllowableOffset: String(offset) } : {}), orderByFields: oid, resultOffset: String(i * size), resultRecordCount: String(size), f: 'geojson' }));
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

  // A WFS that can answer in GeoJSON. type: the layer's name, or a pattern for it.
  // whole: ask for everything at once (servers without a sort order refuse pages).
  // key: a unique, indexed number to page by, for large layers (skipping ahead gets slower and slower).
  async *wfs({ url, type, page = 5000, sort, key, whole = false, version = '2.0.0', format = 'application/json' }) {
    if (type instanceof RegExp) {
      const caps = await (await fetch(`${url}?service=WFS&request=GetCapabilities&version=${version}`, { headers: UA })).text();
      const names = [...caps.matchAll(/<(?:\w+:)?FeatureType\b[^>]*>\s*(?:<(?:\w+:)?Name[^>]*>)([^<]+)/g)].map((m) => m[1]);
      const hit = names.find((n) => type.test(n));
      if (!hit) throw new Error(`no layer like ${type} among ${names.slice(0, 40).join(', ') || caps.slice(0, 300)}`);
      console.log(`Layer ${hit} of ${names.join(', ').slice(0, 500)}`);
      type = hit;
    }
    for (let start = 0, last = -1; ; start += page) {
      const json = await getJson(`${url}?${new URLSearchParams({ service: 'WFS', version, request: 'GetFeature', typeNames: type, outputFormat: format, srsName: 'EPSG:4326', ...(whole ? {} : { count: String(page) }), ...(whole ? {} : key ? { cql_filter: `${key} > ${last}`, sortBy: key } : { startIndex: String(start), ...(sort ? { sortBy: sort } : {}) }) })}`);
      if (key && json.features.length) last = json.features[json.features.length - 1].properties[key];
      yield* json.features;
      if (whole || json.features.length < page) return;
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

  // Japan's police: traffic regulations as one CSV per prefecture, linked from one page. Shift-JIS; a
  // line is "lon lat;lon lat", several are separated by "/".
  async *jartic({ page, link }, work) {
    const html = await (await fetch(page, { headers: UA })).text();
    const links = [...new Set([...html.matchAll(/href="([^"]+)"/g)].map((m) => new URL(m[1], page).href))];
    // The list may also stand in a script of the page.
    const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => new URL(m[1], page).href).filter((u) => new URL(u).host === new URL(page).host);
    const code = [html, ...await Promise.all(scripts.map((u) => fetch(u, { headers: UA }).then((q) => q.text()).catch(() => '')))];
    for (const m of code.join('\n').matchAll(/["'(]([^"'()\s]+\.(?:zip|csv))["')]/gi)) try { links.push(new URL(m[1], page).href); } catch { /* not a link */ }
    const hits = [...new Set(links.filter((l) => link.test(l)))];
    if (!hits.length) throw new Error(`no files linked; scripts: ${scripts.join(' ')}; near typeD: ${[...code.join('\n').matchAll(/.{0,160}(?:typeD|\.csv|\.zip).{0,200}/gi)].map((m) => m[0].trim()).slice(0, 14).join(' ## ')}`);
    console.log(`${hits.length} files, first ${hits[0]}`);
    let shown = false;
    for (const [i, url] of hits.entries()) {
      const file = path.join(work, `jp${i}${path.extname(new URL(url).pathname)}`), dir = path.join(work, `jpx${i}`);
      download(url, file);
      fs.mkdirSync(dir, { recursive: true });
      if (file.endsWith('.zip')) execFileSync('unzip', ['-qo', '-O', 'cp932', file, '-d', dir], { stdio: 'ignore' }); else fs.copyFileSync(file, path.join(dir, 'a.csv'));
      fs.rmSync(file);
      for (const name of fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.csv$/i.test(f))) {
        const text = new TextDecoder('shift_jis').decode(fs.readFileSync(path.join(dir, name)));
        let head = null;
        for (const row of text.split(/\r?\n/)) {
          if (!row) continue;
          const cells = row.replace(/^"|"$/g, '').split('","');
          if (!head) { head = cells; if (!shown) { shown = true; console.log(`${name}: ${head.join(' | ')}`); } continue; }
          const at = (n) => cells[head.findIndex((h) => h.includes(n))];
          if (!/^11[234]$/.test(at('共通規制種別コード') || '')) continue;
          const parts = (at('規制場所の経度緯度') || '').split('/').map((t) => t.split(';').map((q) => q.trim().split(/\s+/).map(Number)).filter((q) => q.length === 2 && q.every(Number.isFinite)));
          yield { properties: Object.fromEntries(head.map((h, k) => [h, cells[k]]).filter(([, v]) => v)), geometry: { type: 'MultiLineString', coordinates: parts } };
        }
      }
      fs.rmSync(dir, { recursive: true });
    }
  },

  // Norway's road database: objects of one type, with their line as WKT and their properties by number.
  async *nvdb({ url, type, filter = {} }) {
    let next = `${url}/vegobjekter/${type}?${new URLSearchParams({ ...filter, inkluder: 'egenskaper,geometri,lokasjon', srid: '4326', antall: '1000' })}`;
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
  const r = def.read(feature.properties || {}, feature.geometry);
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
    : (def.group ? (l) => l.map((x) => ({ ...x, group: def.group(feature.properties) })) : (l) => l)(linesOf(feature.geometry).filter((p) => p.length > 1 && p.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 85)).map((pts) => ({ fwd, bwd, pts: pts.map(([x, y]) => [x, y]) })));
}

// For a source put together from many authorities (US states): each part has to agree with OpenStreetMap by
// itself, and one that does not, or that cannot be compared, is left out.
async function keepGood(id, records) {
  const parts = Map.groupBy(records, (r) => r.group), good = [];
  for (const [g, list] of parts) {
    const c = await crosscheck(list, 160);
    const ok = c && c.n >= 25 && c.agree / c.n >= MIN_PART;
    console.log(`${id} ${g}: ${list.length} lines, ${c ? `agrees at ${c.agree} of ${c.n}` : 'not compared'}${ok ? '' : ', left out'}${c && !ok ? ` (${Object.entries(c.wrong).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} x${v}`).join('; ')})` : ''}`);
    if (ok) for (const r of list) good.push(r);
    await new Promise((q) => setTimeout(q, 1500)); // the Overpass servers are shared
  }
  return good;
}

const PEEK = 20000;
async function main() {
  if (has('list')) { console.log(JSON.stringify(Object.keys(DOWNLOADS))); return; }
  if (has('roads-of')) { console.log(DOWNLOADS[arg('roads-of')]?.roads || ''); return; }
  if (has('fingerprint')) {
    const show = (v) => JSON.stringify(v, (_, x) => (typeof x === 'function' || x instanceof RegExp ? String(x) : x));
    console.log(crypto.createHash('sha1').update(show(DOWNLOADS[arg('fingerprint')])).update(fs.readFileSync(path.join(here, 'normalize.mjs'))).digest('hex'));
    return;
  }
  const id = arg('source'), def = DOWNLOADS[id];
  if (!def || !SOURCES[id]) throw new Error(`Unknown source ${id}`);
  const work = arg('work') || fs.mkdtempSync(path.join(os.tmpdir(), 'limits-'));
  fs.mkdirSync(work, { recursive: true });
  const stats = makeStats();
  let records = [], peeked = 0;
  const seen = {}; // property -> its most common values, for --peek
  const gets = [].concat(def.get);
  const worker = async () => {
    while (gets.length) {
      for await (const f of KINDS[gets[0].kind](gets.shift(), work)) {
        if (peeked < PEEK) {
          if (peeked++ < 2) console.log(JSON.stringify({ ...f, geometry: { type: f.geometry?.type, first: JSON.stringify(f.geometry?.coordinates)?.slice(0, 90) } }));
          for (const [k, v] of Object.entries(f.properties || {})) { const c = (seen[k] ??= new Map()); const t = String(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 60); if (c.has(t) || c.size < 400) c.set(t, (c.get(t) || 0) + 1); }
        } else if (has('peek')) { gets.length = 0; break; }
        for (const r of toRecords(def, f, stats)) records.push(r);
      }
    }
  };
  await Promise.all(Array.from({ length: def.parallel || 1 }, worker));
  // Not ids and dates: their values say nothing.
  for (const [k, c] of Object.entries(seen)) if (c.size < 400 || Math.max(...c.values()) > 200) console.log(`${k} (${c.size}${c.size >= 400 ? '+' : ''}): ${[...c].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([v, n]) => `${v} x${n}`).join(' | ')}`);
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
  if (def.group) records = await keepGood(id, records);
  const check = await crosscheck(records);
  if (!check) console.log(`${id}: OpenStreetMap could not be asked, not compared`);
  else {
    const share = check.agree / (check.n || 1);
    console.log(`${id}: agrees with OpenStreetMap at ${check.agree} of ${check.n} random spots (${Math.round(share * 100)}%). Otherwise: ${Object.entries(check.wrong).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} x${v}`).join('; ')}`);
    if (check.n >= ENOUGH && share < MIN_AGREE) throw new Error(`${id} refused: agrees with OpenStreetMap at only ${Math.round(share * 100)}% of ${check.n} spots`);
  }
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
