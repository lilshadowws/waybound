// Small geo and formatting helpers.
import { tr, decimal } from './i18n.js';

const R = 6371008.8;
const rad = Math.PI / 180;

export function distance(a, b) { // [lon, lat] pairs, metres
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

// About a kilometre: for what the phone keeps for itself only to know the area, the exact spot is nobody's business.
export const rough = ([lon, lat]) => [Number(lon.toFixed(2)), Number(lat.toFixed(2))];

export function bearing(a, b) {
  const y = Math.sin((b[0] - a[0]) * rad) * Math.cos(b[1] * rad);
  const x = Math.cos(a[1] * rad) * Math.sin(b[1] * rad) - Math.sin(a[1] * rad) * Math.cos(b[1] * rad) * Math.cos((b[0] - a[0]) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

// Nearest point on a polyline. Returns { index, t, dist, along } where along is
// the distance in metres from the start of the line to the projected point.
export function nearestOnLine(coords, cum, p) {
  let best = { index: 0, t: 0, dist: Infinity, along: 0 };
  const kx = Math.cos(p[1] * rad) * 111320, ky = 110540;
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i], b = coords[i + 1];
    const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky;
    const bx = (b[0] - p[0]) * kx, by = (b[1] - p[1]) * ky;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? -(ax * dx + ay * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const x = ax + dx * t, y = ay + dy * t;
    const d = Math.hypot(x, y);
    if (d < best.dist) best = { index: i, t, dist: d, along: cum[i] + (cum[i + 1] - cum[i]) * t };
  }
  return best;
}

export function cumulative(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + distance(coords[i - 1], coords[i]));
  return cum;
}

// Google encoded polyline with configurable precision. Returns [lon, lat] pairs.
export function decodePolyline(str, precision = 5) {
  const factor = 10 ** precision;
  const out = [];
  let index = 0, lat = 0, lon = 0;
  while (index < str.length) {
    for (const which of [0, 1]) {
      let result = 0, shift = 0, byte;
      do {
        byte = str.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta; else lon += delta;
    }
    out.push([lon / factor, lat / factor]);
  }
  return out;
}

export function fmtDistance(m, imperial = false) {
  if (imperial) {
    const ft = m * 3.28084;
    if (ft < 1000) return `${Math.round(ft / 10) * 10} ft`;
    const mi = m / 1609.344;
    return `${mi < 10 ? decimal(mi.toFixed(1)) : Math.round(mi)} mi`;
  }
  if (m < 1000) return `${m < 100 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10} m`;
  const km = m / 1000;
  return `${km < 10 ? decimal(km.toFixed(1)) : Math.round(km)} km`;
}

export function fmtDuration(s) {
  const min = Math.round(s / 60);
  if (min < 1) return '<1 min';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function fmtClock(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function fmtAgo(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return tr('just now');
  const m = Math.round(s / 60);
  if (m < 60) return tr('{n} min ago', { n: m });
  const h = Math.round(m / 60);
  return h < 48 ? tr('{n} h ago', { n: h }) : tr('{n} d ago', { n: Math.round(h / 24) });
}

// Sun altitude in degrees (after the SunCalc formulas by Vladimir Agafonkin).
export function sunAltitude(date, lat, lon) {
  const d = date.valueOf() / 86400000 - 0.5 + 2440588 - 2451545;
  const M = rad * (357.5291 + 0.98560028 * d);
  const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + rad * 102.9372 + Math.PI;
  const e = rad * 23.4397;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L));
  const H = rad * (280.16 + 360.9856235 * d) - rad * -lon - ra;
  const phi = rad * lat;
  return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / rad;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
