// Custom routes: your own way from A to B (or round a loop), drawn by tapping points on the map or
// imported from a GPX file. Stored on this device. When you drive one, the route is calculated through
// its points by the car router again, so it follows real roads and gets the same pace-note analysis
// as any other route; the last calculated geometry is kept as an offline fallback.

import { cumulative, distance, decodePolyline } from '../geo.js';

const KEY = 'wb.customRoutes';
export const MAX_POINTS = 25; // the router takes this many points per request comfortably

const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (list) => { localStorage.setItem(KEY, JSON.stringify(list)); };

export function listRoutes() { return read().sort((a, b) => (b.updated || 0) - (a.updated || 0)); }
export function getRoute(id) { return read().find((r) => r.id === id) || null; }
export function saveRoute(r) {
  const list = read();
  const now = Date.now();
  const rec = { ...r, id: r.id || `cr${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, updated: now, created: r.created || now };
  const i = list.findIndex((x) => x.id === rec.id);
  if (i >= 0) list[i] = rec; else list.push(rec);
  write(list);
  return rec;
}
export function deleteRoute(id) { write(read().filter((r) => r.id !== id)); }

// Google polyline at precision 6, to keep a calculated route compact.
export function encodePolyline(coords, precision = 6) {
  const f = 10 ** precision;
  let out = '', plat = 0, plon = 0;
  const enc = (v) => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [lon, lat] of coords) {
    const la = Math.round(lat * f), lo = Math.round(lon * f);
    out += enc(la - plat) + enc(lo - plon);
    plat = la; plon = lo;
  }
  return out;
}
export const decodeGeometry = (s) => (s ? decodePolyline(s, 6) : []);

// Characters with a special meaning are written another way in XML: &amp; &#38; &#x26;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s) => s.replace(/&(?:(amp|lt|gt|quot|apos)|#(\d{1,7})|#x([\da-fA-F]{1,6}));/g, (all, name, dec, hex) => {
  if (name) return NAMED[name];
  const n = dec ? Number(dec) : parseInt(hex, 16);
  return n > 31 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
});

// GPX: track points, else route points, else waypoints. Returns [[lon, lat], ...] and the name.
export function parseGpx(text) {
  const src = String(text || '');
  const nameM = src.match(/<name>\s*(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]*))/i);
  const grab = (tag) => {
    const out = [];
    const re = new RegExp(`<${tag}\\b([^>]*)>`, 'gi');
    let m;
    while ((m = re.exec(src))) {
      const lat = m[1].match(/\blat\s*=\s*["']([-+\d.eE]+)["']/), lon = m[1].match(/\blon\s*=\s*["']([-+\d.eE]+)["']/);
      if (lat && lon) {
        const p = [Number(lon[1]), Number(lat[1])];
        if (Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[1]) <= 90 && Math.abs(p[0]) <= 180) out.push(p);
      }
    }
    return out;
  };
  let pts = grab('trkpt');
  if (pts.length < 2) pts = grab('rtept');
  if (pts.length < 2) pts = grab('wpt');
  return { name: nameM ? (nameM[1] ?? plain(nameM[2])).trim() : '', points: pts };
}

export function toGpx(name, coords) {
  const esc = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
  const pts = coords.map(([lon, lat]) => `      <trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"/>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Waybound" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${esc(name)}</name></metadata>
  <trk><name>${esc(name)}</name>
    <trkseg>
${pts}
    </trkseg>
  </trk>
</gpx>
`;
}

// Fewest points that keep a track's shape (Douglas-Peucker, tolerance raised until at most `max`).
export function thin(points, max = MAX_POINTS) {
  if (points.length <= max) return points.slice();
  // drop near-duplicates first
  const clean = [points[0]];
  for (const p of points.slice(1)) if (distance(clean[clean.length - 1], p) > 3) clean.push(p);
  if (clean.length <= max) return clean;
  const rad = Math.PI / 180;
  const lat0 = clean[0][1], kx = Math.cos(lat0 * rad) * 111320, ky = 110540;
  const xy = clean.map(([lon, lat]) => [lon * kx, lat * ky]);
  const segDist = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
  };
  const run = (eps) => {
    const keep = new Uint8Array(xy.length); keep[0] = keep[xy.length - 1] = 1;
    const stack = [[0, xy.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      let best = -1, bd = eps;
      for (let i = a + 1; i < b; i++) { const d = segDist(xy[i], xy[a], xy[b]); if (d > bd) { bd = d; best = i; } }
      if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
    }
    return clean.filter((_, i) => keep[i]);
  };
  let lo = 1, hi = 5000, res = run(hi);
  for (let k = 0; k < 30; k++) {
    const mid = (lo + hi) / 2, r = run(mid);
    if (r.length <= max) { hi = mid; res = r; } else lo = mid;
  }
  return res;
}

// Length of a drawn line in metres.
export const lineLength = (coords) => { const c = cumulative(coords); return c[c.length - 1] || 0; };

// A route object (the shape routing.js gives) from a stored geometry, for driving without the router.
export function offlineRoute(coords, name = '') {
  const len = lineLength(coords);
  return {
    mode: 'car', alternative: 0, duration: len / 13.9, distance: len, geometry: coords, summary: name,
    steps: [
      { distance: len, duration: len / 13.9, name: '', maneuver: { type: 'depart', modifier: 'straight', location: coords[0] } },
      { distance: 0, duration: 0, name: '', maneuver: { type: 'arrive', modifier: 'straight', location: coords[coords.length - 1] } },
    ],
    offline: true,
  };
}
