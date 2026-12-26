// Offline map: saves the map tiles, fonts and icons for an area on the phone
// (Cache Storage, which the service worker serves from first), together with
// the fixed speed cameras, the places (js/poi.js) and the speed index tiles there (js/speedindex.js), so
// the map still draws, the cameras still warn and the limit still shows with a weak or no connection. Tiles you simply looked at are kept too,
// by the service worker (sw.js); this saves a whole area on purpose.
import { tr } from './i18n.js';
import { CONFIG } from './config.js';
import { rough } from './geo.js';
import * as hazards from './hazards.js';
import * as speedIndex from './speedindex.js';
import * as poi from './poi.js';

export const SAVED_CACHE = 'wb-saved-tiles';
const KEY = 'wb.offlineArea';
const MAX_ZOOM = 14; // the vector tiles stop here; higher zooms draw from them

export const info = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
try { const s = info(); if (s?.center) localStorage.setItem(KEY, JSON.stringify({ ...s, center: rough(s.center) })); } catch { /* blocked */ } // older versions kept the exact spot

const tileX = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const tileY = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

// Every tile that touches the box `radiusKm` around `center`, zoom 0 to 14.
export function tilesFor(center, radiusKm, maxZoom = MAX_ZOOM) {
  const dLat = radiusKm / 111.2, dLon = radiusKm / (111.2 * Math.cos((center[1] * Math.PI) / 180));
  const w = center[0] - dLon, e = center[0] + dLon, s = Math.max(-85, center[1] - dLat), n = Math.min(85, center[1] + dLat);
  const out = [];
  for (let z = 0; z <= maxZoom; z++) {
    const x0 = tileX(w, z), x1 = tileX(e, z), y0 = tileY(n, z), y1 = tileY(s, z);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push([z, x, y]);
  }
  return out;
}

async function tileTemplate() {
  const res = await fetch(CONFIG.tiles);
  if (!res.ok) throw new Error(`Tile service ${res.status}`);
  const json = await res.json();
  return json.tiles[0];
}

// The fonts and icons the style asks for (the first two glyph ranges cover Latin text with umlauts).
function supportUrls(map) {
  const urls = [`${CONFIG.sprite}.json`, `${CONFIG.sprite}.png`, `${CONFIG.sprite}@2x.json`, `${CONFIG.sprite}@2x.png`];
  const stacks = new Set();
  for (const l of map.getStyle().layers) {
    const f = l.layout?.['text-font'];
    if (Array.isArray(f) && f.every((x) => typeof x === 'string')) stacks.add(f.join(','));
  }
  if (map.getStyle().glyphs) for (const stack of stacks) for (const range of ['0-255', '256-511']) {
    urls.push(CONFIG.glyphs.replace('{fontstack}', encodeURIComponent(stack)).replace('{range}', range));
  }
  return urls;
}

// Saves the area. onProgress(done, total). Resolves with { tiles, bytes }.
export async function saveArea(map, center, radiusKm, onProgress = () => {}, signal) {
  if (!('caches' in window)) throw new Error(tr('Saving maps is not supported in this browser'));
  navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear it when space is short
  const template = await tileTemplate();
  const cache = await caches.open(SAVED_CACHE);
  const urls = [...supportUrls(map), ...tilesFor(center, radiusKm).map(([z, x, y]) => template.replace('{z}', z).replace('{x}', x).replace('{y}', y))];
  let done = 0, bytes = 0, failed = 0;
  const queue = urls.slice();
  const worker = async () => {
    while (queue.length) {
      if (signal?.aborted) return;
      const url = queue.shift();
      try {
        if (!(await cache.match(url))) {
          const res = await fetch(url, { signal });
          if (!res.ok) throw new Error(String(res.status));
          bytes += Number(res.headers.get('content-length')) || 0;
          await cache.put(url, res);
        }
      } catch (err) {
        if (err.name === 'AbortError') return;
        failed++; // a missing tile (empty ocean) is fine; the rest still works
      }
      onProgress(++done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  await hazards.loadOsm(center, { force: true, radiusKm: Math.min(60, radiusKm + 10) }); // the fixed cameras of that area
  const limitTiles = await speedIndex.saveArea(cache, center, radiusKm + 2, signal).catch(() => 0); // speed limits (Austria, Germany)
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  // Shops, restaurants, petrol stations and other places, anywhere in the world (js/poi.js).
  const places = await poi.saveArea(center, radiusKm, { signal, onProgress: (d, t) => onProgress(d, t, 'places') }).catch((err) => {
    if (err.name === 'AbortError') throw err;
    return 0; // the map is still saved; places can be searched online
  });
  const saved = { center: rough(center), radiusKm, t: Date.now(), tiles: urls.length - failed, limitTiles, places };
  localStorage.setItem(KEY, JSON.stringify(saved));
  return saved;
}

export async function removeSaved() {
  await caches.delete(SAVED_CACHE);
  hazards.forgetSavedCameras();
  await poi.forgetArea().catch(() => {});
  localStorage.removeItem(KEY);
}

// Rough size of the saved area, from the browser's own storage accounting.
export async function usage() {
  try { return (await navigator.storage.estimate()).usage || 0; } catch { return 0; }
}
