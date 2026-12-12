// The static speed index: OpenStreetMap roads of Austria and Germany with their limits, and in
// Austria the authorities' GIP speed limits, cut into small tiles (js/speedtiles.js) that are
// built once a month and served with the app (see tools/speed-index/README.md).
//
// It answers when the Overpass service does not (no signal, service down), adds the official
// Austrian limits, and is kept on the phone for a saved offline area.
// Tiles are read cache first: the saved offline area, then tiles fetched before, then the network.

import { CONFIG } from './config.js';
import { Z, tileX, tileY, tileBounds, decodeTile, toWay, SRC_GIP } from './speedtiles.js';

export const CACHE = 'wb-speed-index';
const KEEP = 300;          // tiles kept in CACHE besides a saved area
const NEAR_EDGE = 0.003;   // degrees: also load the next tile when this close to an edge (about 200-300 m)
const RETRY = 10 * 60e3;   // ms before asking again for a tile that failed (a missing tile is final)

const tiles = new Map();   // "x/y" -> { osm: [ways], gip: [ways], c } | { failedAt } | 'loading'
let manifest;              // undefined: not asked yet, null: no index, object: index.json
let manifestTry = 0;

const hasCaches = () => typeof caches !== 'undefined';
export const baseUrl = () => {
  const b = CONFIG.speedIndex;
  if (!b) return null;
  try { return new URL(b, globalThis.location?.href).href.replace(/\/?$/, '/'); } catch { return b.replace(/\/?$/, '/'); }
};
export const tileUrl = (x, y) => `${baseUrl()}${Z}/${x}/${y}.json`;
export const info = () => manifest || null;

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - KEEP; i++) await cache.delete(keys[i]);
}

// JSON from the caches or the network; null for a missing file. Throws on network errors.
async function getJson(url) {
  if (hasCaches()) {
    const hit = await caches.match(url).catch(() => null);
    if (hit) return hit.json();
  }
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Speed index ${res.status}`);
  if (hasCaches()) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(url, copy).then(() => trim(c))).catch(() => {});
  }
  return res.json();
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
  if (manifest && hasCaches()) caches.open(CACHE).then((c) => c.put(`${baseUrl()}index.json`, new Response(JSON.stringify(manifest)))).catch(() => {});
}

function decode(json, x, y) {
  const osm = [], gip = [];
  decodeTile(json || {}, x, y).forEach((l, i) => {
    const way = toWay(l, `idx/${x}/${y}/${i}`);
    (l.src === SRC_GIP ? gip : osm).push(way);
  });
  return { osm, gip, c: json?.c || null };
}

async function loadTile(x, y) {
  const key = `${x}/${y}`;
  const t = tiles.get(key);
  if (t === 'loading' || (t && !t.failedAt) || (t?.failedAt && Date.now() - t.failedAt < RETRY)) return;
  tiles.set(key, 'loading');
  try { tiles.set(key, decode(await getJson(tileUrl(x, y)), x, y)); }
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

// The roads of the index around a position: { osm: [ways], gip: [ways], country }.
export function nearby(here) {
  const out = { osm: [], gip: [], country: null };
  if (!here) return out;
  for (const [x, y] of keysFor(here)) {
    const t = tiles.get(`${x}/${y}`);
    if (!t || t === 'loading' || t.failedAt) continue;
    out.osm.push(...t.osm); out.gip.push(...t.gip);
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
// (outside Austria and Germany) are skipped. Resolves with the number of tiles saved.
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
export function _put(x, y, json) { tiles.set(`${x}/${y}`, decode(json, x, y)); }
