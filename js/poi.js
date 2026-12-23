// Points of interest worldwide: petrol stations, supermarkets, pharmacies, cafés and everything else
// in js/poicats.js, found by kind around you or along your route, in any country.
//
// Where the data comes from: OpenStreetMap, through the Overpass API (the same service the speed
// limits and fixed cameras use). OpenStreetMap tags are the same everywhere, so nothing here knows
// about particular countries or cities; a village in Peru is found the same way as Vienna.
//
// How it stays fast and works offline: the world is cut into map tiles (zoom 12, about 10 km at
// the equator and 6 km in central Europe). A search asks Overpass once for the tiles around you and
// keeps the answer per tile and kind on the phone (IndexedDB) for two weeks. Searching again nearby
// needs no network at all. When few places are found (a rare kind, a remote area), the search widens
// to zoom 10 and zoom 8 tiles (about 40 and 160 km). Saving an offline area (js/offline.js) keeps
// every place of that area, so search by kind and by name both work there without a connection;
// tiles older than two weeks are refreshed when online and still used when not.
import { tr } from './i18n.js';
import { CONFIG } from './config.js';
import { CATEGORIES, category, classify, matches, normalize, overpassSelectors, overpassAllSelectors } from './poicats.js';
import { distance, nearestOnLine } from './geo.js';

export const TTL = 14 * 24 * 3600e3;        // a tile is fresh for two weeks
const MAX_CACHED = 3000;                     // tiles kept besides an offline area (each a few KB)
const LEVELS = [12, 10, 8];                  // search widens through these zooms
const ENOUGH = 3;                            // places that make a search good enough to stop widening
const OVERPASS_LIMIT = 4000;                 // most elements one query returns

// ---------- tiles ----------

export const tileX = (lon, z) => Math.min(2 ** z - 1, Math.max(0, Math.floor(((lon + 180) / 360) * 2 ** z)));
export const tileY = (lat, z) => {
  const r = (Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180;
  return Math.min(2 ** z - 1, Math.max(0, Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)));
};
const lonOf = (x, z) => (x / 2 ** z) * 360 - 180;
const latOf = (y, z) => { const n = Math.PI - (2 * Math.PI * y) / 2 ** z; return (180 / Math.PI) * Math.atan(Math.sinh(n)); };
// [south, west, north, east] of a tile.
export const tileBox = (z, x, y) => [latOf(y + 1, z), lonOf(x, z), latOf(y, z), lonOf(x + 1, z)];
const tileKey = (z, x, y) => `${z}/${x}/${y}`;
const parseKey = (k) => k.split('/').map(Number);

// The 3×3 tiles around a point (the tile it is in and its neighbours).
export function tilesAround(p, z) {
  const cx = tileX(p[0], z), cy = tileY(p[1], z), n = 2 ** z, out = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const y = cy + dy;
    if (y < 0 || y >= n) continue;
    out.push([z, ((cx + dx) % n + n) % n, y]); // wraps across the date line
  }
  return out;
}

// Every zoom-z tile touching the box `radiusKm` around a point.
export function tilesInRadius(p, radiusKm, z = 12) {
  const dLat = radiusKm / 111.2, dLon = radiusKm / (111.2 * Math.max(0.05, Math.cos((p[1] * Math.PI) / 180)));
  const x0 = tileX(p[0] - dLon, z), x1 = tileX(p[0] + dLon, z), y0 = tileY(p[1] + dLat, z), y1 = tileY(p[1] - dLat, z);
  const out = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push([z, x, y]);
  return out;
}

// ---------- storage: IndexedDB with a memory copy (memory only where IndexedDB is missing) ----------

const DB_NAME = 'wb-poi', STORE = 'tiles';
const mem = new Map(); // key -> { t, pois, area? }
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}
function idb(mode, fn) {
  return db().then((d) => d && new Promise((resolve) => {
    try {
      const tx = d.transaction(STORE, mode);
      const r = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
      tx.onerror = tx.onabort = () => resolve(undefined);
    } catch { resolve(undefined); }
  }));
}

// layer is a kind id or 'all' (every place, kept by an offline area).
const storeKey = (layer, z, x, y) => `${layer}|${tileKey(z, x, y)}`;

async function readTile(key) {
  if (mem.has(key)) return mem.get(key);
  const v = await idb('readonly', (s) => s.get(key));
  if (v) mem.set(key, v);
  return v || null;
}
function writeTiles(entries) { // [[key, value]]
  for (const [k, v] of entries) mem.set(k, v);
  idb('readwrite', (s) => { for (const [k, v] of entries) s.put(v, k); });
  scheduleTrim();
}
let trimTimer = 0;
function scheduleTrim() {
  clearTimeout(trimTimer);
  trimTimer = setTimeout(async () => {
    const all = await idb('readonly', (s) => s.getAll());
    const keys = await idb('readonly', (s) => s.getAllKeys());
    if (!all || !keys) { // memory only
      const loose = [...mem].filter(([, v]) => !v.area).sort((a, b) => a[1].t - b[1].t);
      for (let i = 0; i < loose.length - MAX_CACHED; i++) mem.delete(loose[i][0]);
      return;
    }
    const loose = keys.map((k, i) => [k, all[i]]).filter(([, v]) => v && !v.area).sort((a, b) => a[1].t - b[1].t);
    const drop = loose.slice(0, Math.max(0, loose.length - MAX_CACHED)).map(([k]) => k);
    if (drop.length) { for (const k of drop) mem.delete(k); idb('readwrite', (s) => { for (const k of drop) s.delete(k); }); }
  }, 5000);
}

// ---------- Overpass ----------

let goodHost = 0;
async function overpass(query, signal) {
  const hosts = [CONFIG.overpass, ...(CONFIG.overpassFallback || [])].filter(Boolean);
  let last = new Error(tr('No Overpass server'));
  for (let n = 0; n < hosts.length; n++) {
    const i = (goodHost + n) % hosts.length;
    try {
      const res = await fetch(hosts[i], { method: 'POST', body: new URLSearchParams({ data: query }), signal });
      if (res.ok) { goodHost = i; return await res.json(); }
      last = new Error(`Overpass ${res.status}`); // 429 (busy) and 504 (timeout) try the next server
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      last = e;
    }
  }
  throw last;
}

const bboxQL = ([s, w, n, e]) => `(${s.toFixed(5)},${w.toFixed(5)},${n.toFixed(5)},${e.toFixed(5)})`;

// The compact record kept per place.
export function toPoi(el) {
  const tags = el.tags || {};
  const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
  if (lat == null || lon == null) return null;
  const street = [tags['addr:street'] || tags['addr:place'], tags['addr:housenumber']].filter(Boolean).join(' ');
  const city = tags['addr:city'] || '';
  const p = { id: `${el.type[0]}${el.id}`, lon: +lon.toFixed(6), lat: +lat.toFixed(6), cat: classify(tags) };
  const name = tags.name || tags['name:en'] || '';
  if (name) p.name = name;
  if (tags['name:en'] && tags['name:en'] !== name) p.nameEn = tags['name:en'];
  if (tags['name:latin'] && tags['name:latin'] !== name) p.nameLatin = tags['name:latin'];
  if (tags.brand && tags.brand !== name) p.brand = tags.brand;
  if (tags.operator && tags.operator !== name && tags.operator !== tags.brand) p.operator = tags.operator;
  if (street || city) p.addr = [street, [tags['addr:postcode'], city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  if (tags.opening_hours) p.hours = tags.opening_hours;
  const phone = tags.phone || tags['contact:phone'];
  if (phone) p.phone = phone;
  const web = tags.website || tags['contact:website'];
  if (web) p.web = web;
  if (tags.cuisine) p.cuisine = tags.cuisine;
  if (!p.cat) { // an uncatalogued place: keep what it is for the subtitle
    for (const k of ['amenity', 'shop', 'tourism', 'leisure', 'craft', 'office', 'healthcare', 'historic']) if (tags[k]) { p.kind = tags[k]; break; }
  }
  // Tags that decide a kind beyond the main key (cuisine, station type) are kept for re-checking.
  p.tags = {};
  for (const k of ['amenity', 'shop', 'tourism', 'leisure', 'railway', 'station', 'highway', 'aeroway', 'public_transport', 'train', 'cuisine', 'atm', 'sport', 'access', 'natural', 'historic', 'emergency', 'information', 'aerodrome:type']) if (tags[k]) p.tags[k] = tags[k];
  if (tags.name) p.tags.name = tags.name;
  return p;
}

// Sorts places into the tiles they fall in.
function splitByTile(pois, tiles) {
  const byKey = new Map(tiles.map(([z, x, y]) => [tileKey(z, x, y), []]));
  for (const p of pois) for (const [z, x, y] of tiles) {
    if (tileX(p.lon, z) === x && tileY(p.lat, z) === y) { byKey.get(tileKey(z, x, y)).push(p); break; }
  }
  return byKey;
}

// Fetches one kind (or 'all') for a group of tiles in one Overpass request and stores it per tile.
// Two requests for the same tiles at once share one fetch.
const inflight = new Map();
function fetchTiles(layer, tiles, { signal, area = false } = {}) {
  const id = `${layer}|${tiles.map((t) => tileKey(...t)).join(',')}`;
  if (inflight.has(id)) return inflight.get(id);
  const job = (async () => {
    // One bounding box over all tiles when they are next to each other, else one box each.
    const boxes = tiles.length <= 9 ? [unionBox(tiles)] : tiles.map((t) => tileBox(...t));
    const stmts = [];
    for (const b of boxes) {
      const area = bboxQL(b);
      stmts.push(...(layer === 'all' ? overpassAllSelectors(area) : overpassSelectors(layer, area)));
    }
    if (!stmts.length) return [];
    const timeout = layer === 'all' ? 90 : 25;
    const json = await overpass(`[out:json][timeout:${timeout}];(${stmts.join('')});out center tags qt ${OVERPASS_LIMIT};`, signal);
    const els = json.elements || [];
    const pois = els.map(toPoi).filter(Boolean);
    const truncated = els.length >= OVERPASS_LIMIT;
    const now = Date.now();
    const split = splitByTile(pois, tiles);
    // A cut-off answer is used now but not kept as complete for empty-looking tiles.
    const entries = [];
    for (const [k, list] of split) if (!truncated || list.length) entries.push([`${layer}|${k}`, { t: now, pois: list, ...(area ? { area: true } : {}), ...(truncated ? { partial: true } : {}) }]);
    writeTiles(entries);
    return pois;
  })();
  inflight.set(id, job);
  job.finally(() => inflight.delete(id)).catch(() => {});
  return job;
}
function unionBox(tiles) {
  let s = 90, w = 180, n = -90, e = -180;
  for (const t of tiles) { const [a, b, c, d] = tileBox(...t); s = Math.min(s, a); w = Math.min(w, b); n = Math.max(n, c); e = Math.max(e, d); }
  if (e - w > 180) return tileBox(...tiles[0]); // across the date line: callers split instead
  return [s, w, n, e];
}

// ---------- reading what is stored ----------

// Places of a kind in some tiles: from the kind's own tiles, or from an offline area's 'all' tiles.
// Resolves { pois, missing (tiles with nothing usable), stale (tiles worth refreshing) }.
async function cached(layer, tiles) {
  const now = Date.now();
  const pois = [], missing = [], stale = [];
  for (const t of tiles) {
    let v = await readTile(storeKey(layer, ...t));
    let src = v;
    if (layer !== 'all' && t[0] === 12) {
      const all = await readTile(storeKey('all', ...t));
      if (all && (!v || all.t > v.t)) src = { ...all, pois: all.pois.filter((p) => p.cat === layer || matches(layer, p.tags)) };
    }
    v = src;
    if (!v) { missing.push(t); continue; }
    pois.push(...v.pois);
    if (now - v.t > TTL || v.partial) stale.push(t);
  }
  return { pois, missing, stale };
}

// ---------- searching ----------

const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

function rank(pois, near, nameFilter) {
  const f = nameFilter ? normalize(nameFilter) : '';
  const seen = new Set(), out = [];
  for (const p of pois) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    if (f && !normalize([p.name, p.nameEn, p.brand, p.operator, p.cuisine].filter(Boolean).join(' ')).includes(f)) continue;
    out.push({ ...p, dist: near ? distance(near, [p.lon, p.lat]) : 0 });
  }
  return out.sort((a, b) => a.dist - b.dist);
}

// Places of kind `id` nearest to `near` ([lon, lat]), nearest first.
// opts: { name (text the name or brand must contain), limit, signal }.
// Resolves { pois, offline (true when stored places had to stand in for the network) }.
export async function nearby(id, near, { name = '', limit = 15, signal } = {}) {
  if (!category(id)) return { pois: [], offline: false };
  let best = [], offline = false;
  for (const z of LEVELS) {
    const tiles = tilesAround(near, z);
    const c = await cached(id, tiles);
    let pois = c.pois;
    const need = [...c.missing, ...c.stale];
    if (need.length && online()) {
      try {
        const fresh = await fetchTiles(id, need, { signal });
        pois = [...fresh, ...c.pois];
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        offline = true;
      }
    } else if (need.length) offline = true;
    best = rank([...best, ...pois], near, name); // a wider look adds to what the closer one found
    // Few places this close: look further out.
    if (best.length >= ENOUGH || (z <= 10 && best.length)) break; // the widest look only when nothing at all
  }
  return { pois: best.slice(0, limit), offline };
}

// Places of kind `id` along a route, in driving order from where you are.
// route: { geometry: [[lon, lat]...], cum: [metres...] }, from: [lon, lat], aheadM: how far ahead
// to look, corridorM: how far off the route a place may be.
export async function alongRoute(id, route, from, { name = '', limit = 15, aheadM = 80000, corridorM = 1500, signal } = {}) {
  const { geometry, cum } = route || {};
  if (!category(id) || !geometry || geometry.length < 2) return { pois: [], offline: false };
  const start = from ? nearestOnLine(geometry, cum, from).along : 0;
  const end = Math.min(cum[cum.length - 1], start + aheadM);
  // Tiles touched by the route ahead and the corridor beside it.
  const keys = new Map();
  const dLat = corridorM / 111200;
  for (let i = 0; i < geometry.length; i++) {
    if (cum[i] < start - 2000 || cum[i] > end + 2000) continue;
    const p = geometry[i];
    const dLon = corridorM / (111200 * Math.max(0.05, Math.cos((p[1] * Math.PI) / 180)));
    for (const q of [p, [p[0] - dLon, p[1]], [p[0] + dLon, p[1]], [p[0], p[1] - dLat], [p[0], p[1] + dLat]]) {
      const t = [12, tileX(q[0], 12), tileY(q[1], 12)];
      keys.set(tileKey(...t), t);
    }
    // Long straight segments: fill in the tiles between their ends.
    const next = geometry[i + 1];
    if (next && distance(p, next) > 3000) {
      const steps = Math.ceil(distance(p, next) / 3000);
      for (let s = 1; s < steps; s++) {
        const q = [p[0] + ((next[0] - p[0]) * s) / steps, p[1] + ((next[1] - p[1]) * s) / steps];
        const t = [12, tileX(q[0], 12), tileY(q[1], 12)];
        keys.set(tileKey(...t), t);
      }
    }
  }
  const tiles = [...keys.values()].slice(0, 120);
  const c = await cached(id, tiles);
  let pois = c.pois, offline = false;
  const need = [...c.missing, ...c.stale];
  if (need.length && online()) {
    try {
      for (let i = 0; i < need.length; i += 40) pois = [...(await fetchTiles(id, need.slice(i, i + 40), { signal })), ...pois];
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      offline = true;
    }
  } else if (need.length) offline = true;
  const out = [];
  for (const p of rank(pois, from, name)) {
    const n = nearestOnLine(geometry, cum, [p.lon, p.lat]);
    if (n.dist > corridorM || n.along < start - 100 || n.along > end) continue;
    out.push({ ...p, ahead: n.along - start, offRoute: n.dist });
  }
  out.sort((a, b) => a.ahead - b.ahead);
  return { pois: out.slice(0, limit), offline };
}

// Places whose name contains the text, from what is stored on the phone (offline search).
// Looks at the tiles within `radiusKm` of `near`; best matches first, then nearest.
export async function searchStored(text, near, { radiusKm = 40, limit = 10 } = {}) {
  const f = normalize(text);
  if (!f || !near) return [];
  const want = new Set(tilesInRadius(near, radiusKm, 12).map((t) => tileKey(...t)));
  const keys = (await idb('readonly', (s) => s.getAllKeys())) || [...mem.keys()];
  const seen = new Set(), hits = [];
  for (const key of keys) {
    const [, tk] = String(key).split('|');
    const [z] = parseKey(tk);
    if (z === 12 && !want.has(tk)) continue;
    if (z !== 12) { // wider tiles: only when they cover the search point
      const [, x, y] = parseKey(tk);
      if (tileX(near[0], z) !== x || tileY(near[1], z) !== y) continue;
    }
    const v = await readTile(key);
    for (const p of v?.pois || []) {
      if (seen.has(p.id)) continue;
      const names = normalize([p.name, p.nameEn, p.nameLatin, p.brand].filter(Boolean).join(' '));
      if (!names.includes(f)) continue;
      seen.add(p.id);
      const score = names.startsWith(f) ? 0 : new RegExp(`(^| )${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(names) ? 1 : 2;
      hits.push({ ...p, score, dist: distance(near, [p.lon, p.lat]) });
    }
  }
  hits.sort((a, b) => a.score - b.score || a.dist - b.dist);
  return hits.slice(0, limit);
}

// Keeps every place within `radiusKm` of `center` for offline use (called when an offline map
// area is saved). Asks Overpass one zoom-10 tile at a time. Resolves the number of places kept.
export async function saveArea(center, radiusKm, { signal, onProgress = () => {} } = {}) {
  const tiles = tilesInRadius(center, radiusKm, 12);
  const groups = new Map();
  for (const t of tiles) {
    const k = `${tileX(lonOf(t[1] + 0.5, 12), 10)}/${tileY(latOf(t[2] + 0.5, 12), 10)}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  let kept = 0, done = 0, failed = 0;
  for (const group of groups.values()) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    try {
      kept += (await fetchTiles('all', group, { signal, area: true })).length;
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      failed++;
    }
    onProgress(++done, groups.size);
  }
  if (failed === groups.size) throw new Error(tr('Places could not be loaded'));
  return kept;
}

// Forgets the places of a saved area (when the offline map is removed); they become ordinary cached
// tiles again only if searched for.
export async function forgetArea() {
  const keys = (await idb('readonly', (s) => s.getAllKeys())) || [...mem.keys()];
  const drop = [];
  for (const k of keys) if (String(k).startsWith('all|')) drop.push(k);
  for (const k of drop) mem.delete(k);
  await idb('readwrite', (s) => { for (const k of drop) s.delete(k); });
}

// Removes every stored place (Settings, clear cache).
export async function clear() {
  mem.clear();
  await idb('readwrite', (s) => s.clear());
}

// Title and subtitle of a place for lists and the place sheet.
export function describe(p) {
  const c = category(p.cat);
  const what = c ? tr(c.label) : (p.kind || '').replace(/_/g, ' ');
  const title = p.name || p.brand || p.operator || what || tr('Place');
  const bits = [];
  if (p.name && p.brand && !normalize(p.name).includes(normalize(p.brand))) bits.push(p.brand);
  if (p.addr) bits.push(p.addr);
  return { title, subtitle: bits.join(', '), kind: what, icon: c ? c.icon : null };
}

export { CATEGORIES };
