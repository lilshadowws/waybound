// The static speed index: OpenStreetMap roads of Austria and Germany with their limits, and the speed
// limits that authorities publish themselves (GIP in Austria and the others in js/limitsources.js), cut into small tiles (js/speedtiles.js) that are
// built once a month and served with the app (see tools/speed-index/README.md).
//
// It answers when the Overpass service does not (no signal, service down), adds the official
// limits, and is kept on the phone for a saved offline area.
// Tiles are read cache first: the saved offline area, then tiles fetched before, then the network.

import { tr } from './i18n.js';
import { CONFIG } from './config.js';
import { Z, tileX, tileY, tileBounds, decodeTile, toWay } from './speedtiles.js';

export const CACHE = 'wb-speed-index';
export const REGION_CACHE = 'wb-speed-regions'; // states saved on purpose (saveRegion), never trimmed
const REGIONS_KEY = 'wb.speedRegions';
const KEEP = 300;          // tiles kept in CACHE besides a saved area
const NEAR_EDGE = 0.003;   // degrees: also load the next tile when this close to an edge (about 200-300 m)
const RETRY = 10 * 60e3;   // ms before asking again for a tile that failed (a missing tile is final)

const tiles = new Map();   // "x/y" -> { osm: [ways], official: [ways], c } | { failedAt } | 'loading'
let manifest;              // undefined: not asked yet, null: no index, object: index.json
let manifestTry = 0;

const hasCaches = () => typeof caches !== 'undefined';
export const baseUrl = () => {
  const b = CONFIG.speedIndex;
  if (!b) return null;
  try { return new URL(b, globalThis.location?.href).href.replace(/\/?$/, '/'); } catch { return b.replace(/\/?$/, '/'); }
};
const plainUrl = (x, y) => `${baseUrl()}${Z}/${x}/${y}.json`;
export const tileUrl = (x, y) => plainUrl(x, y) + (manifest?.gz ? '.gz' : '');
export const info = () => manifest || null;

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - KEEP; i++) await cache.delete(keys[i]);
}

// The JSON in a response, unpacked when the file is gzipped.
const canUnpack = () => typeof DecompressionStream !== 'undefined';
const readJson = (res, url) => (url.endsWith('.gz') ? new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).json() : res.json());

// A tile from the caches or the network; null for a missing file. Throws on network errors.
async function getTile(x, y) {
  const url = tileUrl(x, y);
  if (hasCaches()) {
    // The plain name too: states saved before the tiles were gzipped.
    for (const u of new Set([url, plainUrl(x, y)])) {
      const hit = await caches.match(u).catch(() => null);
      if (hit) return readJson(hit, u);
    }
  }
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Speed index ${res.status}`);
  if (hasCaches()) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(url, copy).then(() => trim(c))).catch(() => {});
  }
  return readJson(res, url);
}

async function loadManifest() {
  if (manifest !== undefined || Date.now() - manifestTry < RETRY || !baseUrl()) return;
  manifestTry = Date.now();
  try {
    // Asked from the network first, so a new month's index is noticed.
    const res = await fetch(`${baseUrl()}index.json`, { cache: 'no-cache' });
    manifest = res.ok ? await res.json() : (res.status === 404 ? null : undefined);
  } catch {
    // Offline: an index kept on the phone still counts.
    const hit = hasCaches() ? await caches.match(`${baseUrl()}index.json`).catch(() => null) : null;
    manifest = hit ? await hit.json().catch(() => undefined) : undefined;
    return;
  }
  if (manifest?.gz && !canUnpack()) { manifest = null; return; } // browsers before 2023
  if (manifest && hasCaches()) {
    // A new month's index: the tiles kept from the old one are thrown away (saved states are kept
    // until you update them, see regionsSaved).
    const old = await caches.match(`${baseUrl()}index.json`).then((r) => r && r.json()).catch(() => null);
    if (old && old.built !== manifest.built) await caches.delete(CACHE).catch(() => {});
    await caches.open(CACHE).then((c) => c.put(`${baseUrl()}index.json`, new Response(JSON.stringify(manifest)))).catch(() => {});
  }
}

// ---- Saving whole states (regions) for offline use ----
// index.json lists the states ({ id: 'AT-9', name: 'Wien', c: 'AT', tiles, bytes }); regions/<id>.json
// lists the tiles of one state.

const readSaved = () => { try { return JSON.parse(localStorage.getItem(REGIONS_KEY) || '{}'); } catch { return {}; } };
const writeSaved = (v) => localStorage.setItem(REGIONS_KEY, JSON.stringify(v));

// The states the index offers, or [] (asks for index.json first when needed).
export async function regions() {
  await loadManifest();
  return manifest?.regions || [];
}

// Saved states: { id: { name, t, built, tiles, bytes, outdated } }. outdated: a newer index exists.
export function regionsSaved() {
  const saved = readSaved();
  for (const r of Object.values(saved)) r.outdated = !!(manifest && manifest.built && r.built && r.built !== manifest.built);
  return saved;
}

const regionListUrl = (id) => `${baseUrl()}regions/${encodeURIComponent(id)}.json`;

// Downloads every tile of a state into REGION_CACHE. onProgress(done, total). Resolves with the
// saved entry. Also updates a state saved before.
export async function saveRegion(id, onProgress = () => {}, signal) {
  if (!hasCaches()) throw new Error(tr('Saving is not supported in this browser'));
  await loadManifest();
  const reg = manifest?.regions?.find((r) => r.id === id);
  if (!reg) throw new Error(tr('This area is not in the speed index'));
  navigator.storage?.persist?.().catch(() => {});
  const cache = await caches.open(REGION_CACHE);
  const listRes = await fetch(regionListUrl(id), { cache: 'no-cache', signal });
  if (!listRes.ok) throw new Error(`Speed index ${listRes.status}`);
  const list = await listRes.json();
  const queue = list.map(([x, y]) => tileUrl(x, y));
  const total = queue.length;
  let done = 0, failed = 0;
  const worker = async () => {
    while (queue.length) {
      if (signal?.aborted) return;
      const url = queue.shift();
      try {
        const res = await fetch(url, { cache: 'no-cache', signal });
        if (res.ok) { await cache.put(url, res); if (url.endsWith('.gz')) await cache.delete(url.slice(0, -3)); } else if (res.status !== 404) failed++;
      } catch (err) { if (err.name === 'AbortError') return; failed++; }
      onProgress(++done, total);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  if (failed > total * 0.02) throw new Error(tr('{n} of {total} pieces could not be downloaded; try again', { n: failed, total }));
  await cache.put(regionListUrl(id), new Response(JSON.stringify(list)));
  await cache.put(`${baseUrl()}index.json`, new Response(JSON.stringify(manifest)));
  // Fresh tiles replace any decoded from an older copy.
  for (const [x, y] of list) tiles.delete(`${x}/${y}`);
  const saved = readSaved();
  saved[id] = { name: reg.name, c: reg.c, t: Date.now(), built: manifest.built, tiles: total, bytes: reg.bytes };
  writeSaved(saved);
  return saved[id];
}

// Removes a saved state, keeping tiles another saved state still needs.
export async function removeRegion(id) {
  const saved = readSaved();
  delete saved[id];
  writeSaved(saved);
  if (!hasCaches()) return;
  const cache = await caches.open(REGION_CACHE);
  const listOf = async (rid) => { const r = await cache.match(regionListUrl(rid)); return r ? r.json() : []; };
  const keep = new Set();
  for (const rid of Object.keys(saved)) for (const [x, y] of await listOf(rid)) keep.add(`${x}/${y}`);
  for (const [x, y] of await listOf(id)) if (!keep.has(`${x}/${y}`)) { await cache.delete(plainUrl(x, y)); await cache.delete(`${plainUrl(x, y)}.gz`); }
  await cache.delete(regionListUrl(id));
  if (!Object.keys(saved).length) await caches.delete(REGION_CACHE);
}

function decode(json, x, y) {
  const osm = [], official = [];
  decodeTile(json || {}, x, y).forEach((l, i) => {
    const way = toWay(l, `idx/${x}/${y}/${i}`);
    (l.official ? official : osm).push(way);
  });
  return { osm, official, c: json?.c || null };
}

async function loadTile(x, y) {
  const key = `${x}/${y}`;
  const t = tiles.get(key);
  if (t === 'loading' || (t && !t.failedAt) || (t?.failedAt && Date.now() - t.failedAt < RETRY)) return;
  tiles.set(key, 'loading');
  try { tiles.set(key, decode(await getTile(x, y), x, y)); }
  catch { tiles.set(key, { failedAt: Date.now() }); }
}

// The tiles a position needs: its own and, near an edge, the neighbours.
function keysFor(here) {
  const x = tileX(here[0]), y = tileY(here[1]);
  const [w, s, e, n] = tileBounds(x, y);
  const out = [[x, y]];
  const dx = here[0] - w < NEAR_EDGE ? -1 : (e - here[0] < NEAR_EDGE ? 1 : 0);
  const dy = n - here[1] < NEAR_EDGE ? -1 : (here[1] - s < NEAR_EDGE ? 1 : 0);
  if (dx) out.push([x + dx, y]);
  if (dy) out.push([x, y + dy]);
  if (dx && dy) out.push([x + dx, y + dy]);
  return out;
}

// Call on every fix; loads what is missing in the background.
export function ensure(here) {
  if (!here || !baseUrl()) return;
  if (manifest === undefined) { loadManifest(); return; }
  if (!manifest) return;
  for (const [x, y] of keysFor(here)) loadTile(x, y);
}

// The roads of the index around a position: { osm: [ways], official: [ways], country }.
export function nearby(here) {
  const out = { osm: [], official: [], country: null };
  if (!here) return out;
  for (const [x, y] of keysFor(here)) {
    const t = tiles.get(`${x}/${y}`);
    if (!t || t === 'loading' || t.failedAt) continue;
    out.osm.push(...t.osm); out.official.push(...t.official);
    out.country = out.country || t.c;
  }
  return out;
}

// Every index tile within the box `radiusKm` around center.
export function tilesAround(center, radiusKm) {
  const dLat = radiusKm / 111.2, dLon = radiusKm / (111.2 * Math.cos((center[1] * Math.PI) / 180));
  const x0 = tileX(center[0] - dLon), x1 = tileX(center[0] + dLon), y0 = tileY(center[1] + dLat), y1 = tileY(center[1] - dLat);
  const out = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push([x, y]);
  return out;
}

// Keeps the index tiles of an offline area in `cache` (the saved area's cache). Missing tiles
// (where the index has nothing) are skipped. Resolves with the number of tiles saved.
export async function saveArea(cache, center, radiusKm, signal) {
  await loadManifest();
  if (!manifest) return 0;
  const urls = [`${baseUrl()}index.json`, ...tilesAround(center, radiusKm).map(([x, y]) => tileUrl(x, y))];
  let saved = 0;
  for (const url of urls) {
    if (signal?.aborted) break;
    try {
      const res = await fetch(url, { signal });
      if (res.ok) { await cache.put(url, res); saved++; }
    } catch (err) { if (err.name === 'AbortError') break; }
  }
  return Math.max(0, saved - 1);
}

// For tests.
export function _reset(m) { tiles.clear(); manifest = m; manifestTry = 0; }
export const _manifest = () => manifest;
export function _put(x, y, json) { tiles.set(`${x}/${y}`, decode(json, x, y)); }
