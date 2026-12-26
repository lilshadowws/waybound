// Which country you are in, for things that depend on the region (the language of the spoken directions).
// One small lookup against Photon (the same service as the place search), remembered per area so it
// is asked again only after you moved about 25 km. Without a connection the last answer stands.
import { CONFIG } from './config.js';
import { rough } from './geo.js';

const KEY = 'wb.country';
let last = null;
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(last)); } catch { /* private mode */ } };
try { last = JSON.parse(localStorage.getItem(KEY) || 'null'); if (last?.pos) { last.pos = rough(last.pos); keep(); } } catch { last = null; } // older versions kept the exact spot
let pending = null;

function km(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// The last known country code (upper case) or null.
export const knownCountry = () => (last && last.cc) || null;

// Looks the country up for [lon, lat]; resolves to the code, or to the last known one when it fails.
export async function countryAt(pos) {
  if (!pos) return knownCountry();
  if (last && last.pos && km(last.pos, pos) < 25) return last.cc;
  if (pending) return pending;
  pending = (async () => {
    try {
      const base = CONFIG.geocoder.replace(/api\/?$/, 'reverse');
      const res = await fetch(`${base}?lon=${pos[0].toFixed(3)}&lat=${pos[1].toFixed(3)}&limit=1`);
      if (!res.ok) throw new Error(String(res.status));
      const json = await res.json();
      const cc = json.features && json.features[0] && json.features[0].properties && json.features[0].properties.countrycode;
      if (cc) { last = { cc: String(cc).toUpperCase(), pos: rough(pos) }; keep(); }
    } catch { /* offline: keep what we know */ }
    pending = null;
    return knownCountry();
  })();
  return pending;
}
