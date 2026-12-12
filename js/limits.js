// Speed limit of the road you are on, from OpenStreetMap (`maxspeed` tags),
// asked from the Overpass API in one request for the roads around you and then
// matched locally on every position fix, so it follows you from road to road
// without a request per fix.
//
// - A request covers about 700 m around you and is repeated after you have moved
//   300 m or more (and at most every 20 s). After a failure it waits 2 minutes.
// - The road is the closest one to you (within about 25 m), preferring roads that
//   run the way you are heading. It stays on the same road unless another is
//   clearly closer, so the number doesn't flicker at junctions.
// - Values like "50", "30 mph", "AT:urban", "DE:motorway" and
//   maxspeed:forward/backward are understood. "none" and "walk" mean "unknown".
//   Roads with no limit tag at all are common in OpenStreetMap, so for the
//   plainest case the legal default is used (an untagged residential street is
//   50 km/h in most of Europe, 30 mph in the UK, 130 on an Austrian motorway)
//   and flagged as implied. Everything else untagged stays unknown.

import { CONFIG } from './config.js';

const RADIUS = 700;
const REFETCH_AT = 300;     // metres moved before asking again
const MIN_GAP = 20e3;       // ms between requests
const BACKOFF = 120e3;      // ms after a failed request
const MATCH_DIST = 25;      // metres from the road

const ROADS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|road|' +
  'motorway_link|trunk_link|primary_link|secondary_link|tertiary_link';

const rad = Math.PI / 180;

// Legal defaults for roads without any limit tag: [highway class]: km/h.
const IMPLIED = (() => {
  const urban50 = 'AT DE CH FR IT ES NL BE LU PL CZ SK HU SI HR PT DK SE NO FI IE LI'.split(' ');
  const t = {};
  for (const c of urban50) t[c] = { residential: 50 };
  t.GB = { residential: 48 }; // 30 mph
  t.AT.motorway = 130; t.AT.motorway_link = 100;
  // Motorways: the legal maximum (Germany has no general limit).
  const mw = { CH: 120, FR: 130, IT: 130, ES: 120, NL: 100, BE: 120, LU: 130, PL: 140, CZ: 130, SK: 130, HU: 130, SI: 130, HR: 130, PT: 120, DK: 130, SE: 110, NO: 100, FI: 120, IE: 120, GB: 112 };
  for (const [c, v] of Object.entries(mw)) { t[c] = t[c] || {}; t[c].motorway = v; }
  for (const c of Object.keys(t)) t[c].living_street = c === 'AT' ? 20 : (c === 'GB' ? 8 : 20);
  return t;
})();
let country = null, countryAt = null; // ISO code of where you are, and where it was looked up

let ways = [];            // { id, tags, pts: [[lon, lat], ...] }
let center = null;        // [lon, lat] of the last successful request
let loading = false;
let lastTry = 0;
let failedAt = 0;
let current = null;       // id of the way we are on
let enabled = () => true;

export function setup(opts) { if (opts?.enabled) enabled = opts.enabled; }

const flat = (a, b) => {
  const k = Math.cos(((a[1] + b[1]) / 2) * rad);
  return [(b[0] - a[0]) * 111320 * k, (b[1] - a[1]) * 110540];
};
const dist = (a, b) => Math.hypot(...flat(a, b));

// Parses an OSM maxspeed value into km/h, or null when unknown.
export function parseMaxspeed(v) {
  if (v == null) return null;
  const s = String(v).trim().toLowerCase();
  let m = /^(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh)?$/.exec(s);
  if (m) {
    const n = Number(m[1]);
    return m[2] === 'mph' ? Math.round(n * 1.609344) : n;
  }
  m = /^[a-z]{2}(?:-[a-z0-9]+)?:(urban|rural|motorway|trunk|living_street|walk|zone\d+|nsl_single|nsl_dual)$/.exec(s);
  if (m) {
    const k = m[1];
    if (k === 'urban') return 50;
    if (k === 'rural' || k === 'nsl_single') return 100;
    if (k === 'motorway' && !s.startsWith('de')) return 130;
    if (k === 'trunk') return 100;
    if (k === 'living_street') return 20;
    if (k === 'nsl_dual') return 100;
    if (/^zone\d+$/.test(k)) return Number(k.slice(4));
  }
  return null; // none, walk, signals, variable, unknown codes
}

// The limit for one way, in km/h, given whether you travel along the way's
// drawn direction (forward) or against it.
function limitOf(way, forward) {
  const t = way.tags || {};
  const directional = forward ? t['maxspeed:forward'] : t['maxspeed:backward'];
  const v = parseMaxspeed(directional ?? t.maxspeed);
  if (v != null) return v;
  return parseMaxspeed(t['zone:maxspeed']) ?? parseMaxspeed(t['source:maxspeed']) ?? parseMaxspeed(t['maxspeed:type']) ?? parseMaxspeed(t['zone:traffic']);
}

// A road with no limit of its own takes the limit of a nearby road of the same class that has one
// (a town's streets usually share one limit), found within INFER_DIST of the position.
const INFER_DIST = 180;
function neighbourLimit(here, way, ownWays) {
  const cls = way.tags && way.tags.highway;
  if (!cls) return null;
  let best = null;
  for (const w of ownWays) {
    if (w === way || !w.tags || w.tags.highway !== cls) continue;
    const kmh = limitOf(w, true);
    if (kmh == null) continue;
    for (let i = 0; i + 1 < w.pts.length; i++) {
      const { d } = toSegment(here, w.pts[i], w.pts[i + 1]);
      if (d <= INFER_DIST && (!best || d < best.d)) best = { d, kmh };
    }
  }
  return best ? best.kmh : null;
}

// Distance from point p to segment a-b (metres) and the segment's bearing.
function toSegment(p, a, b) {
  const ab = flat(a, b), ap = flat(a, p);
  const len2 = ab[0] * ab[0] + ab[1] * ab[1];
  const t = len2 ? Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1]) / len2)) : 0;
  const d = Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t);
  const brg = (Math.atan2(ab[0], ab[1]) / rad + 360) % 360;
  return { d, brg };
}

const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

// Finds the way for a position. Returns { id, kmh } or null.
export function match(here, course, ownWays = ways, keep = current) {
  let best = null;
  for (const w of ownWays) {
    for (let i = 0; i + 1 < w.pts.length; i++) {
      const { d, brg } = toSegment(here, w.pts[i], w.pts[i + 1]);
      if (d > MATCH_DIST) continue;
      let score = d;
      let forward = true;
      if (course != null) {
        const diff = angleDiff(brg, course);
        forward = diff <= 90;
        const along = Math.min(diff, 180 - diff); // roads run both ways
        if (along > 45) score += 30;               // a crossing road, not the one we are on
      }
      if (w.id === keep) score -= 10;              // stick with the road we are on
      if (!best || score < best.score) best = { score, w, forward };
    }
  }
  if (!best) return null;
  const kmh = limitOf(best.w, best.forward);
  if (kmh != null) return { id: best.w.id, kmh, implied: false };
  const t = best.w.tags || {};
  const tagged = Object.keys(t).some((k) => k.startsWith('maxspeed') || k === 'zone:maxspeed');
  const dflt = !tagged && country ? IMPLIED[country]?.[t.highway] : null;
  if (dflt != null) return { id: best.w.id, kmh: dflt, implied: true };
  const near = !tagged ? neighbourLimit(here, best.w, ownWays) : null;
  return { id: best.w.id, kmh: near, implied: near != null };
}

async function overpass(query) {
  const hosts = [CONFIG.overpass, ...(CONFIG.overpassFallback || [])];
  let last = null;
  for (const host of hosts) {
    try {
      const res = await fetch(host, { method: 'POST', body: new URLSearchParams({ data: query }) });
      if (res.ok) return await res.json();
      last = new Error(`Overpass ${res.status}`);
    } catch (e) { last = e; }
  }
  throw last;
}

async function fetchWays(here) {
  const query = `[out:json][timeout:15];way(around:${RADIUS},${here[1].toFixed(5)},${here[0].toFixed(5)})` +
    `["highway"~"^(${ROADS})$"];out tags geom;`;
  const json = await overpass(query);
  return json.elements
    .filter((e) => e.type === 'way' && Array.isArray(e.geometry) && e.geometry.length > 1)
    .map((e) => ({ id: e.id, tags: e.tags || {}, pts: e.geometry.map((g) => [g.lon, g.lat]) }));
}

// Which country you are in, for the legal defaults. Best effort: never blocks
// or breaks the limit lookup.
async function fetchCountry(here) {
  if (country && countryAt && dist(countryAt, here) < 20000) return;
  try {
    const json = await overpass(`[out:json][timeout:10];is_in(${here[1].toFixed(4)},${here[0].toFixed(4)})->.a;area.a["ISO3166-1"];out tags;`);
    const a = json.elements.find((e) => e.tags && e.tags['ISO3166-1']);
    if (a) { country = a.tags['ISO3166-1']; countryAt = here; }
  } catch { /* defaults just stay off */ }
}

// Call on every position fix. Returns { kmh, implied } or null.
export function update(here, course, speed) {
  if (!enabled() || !here) return null;
  const now = Date.now();
  const far = !center || dist(center, here) >= REFETCH_AT;
  if (far && !loading && now - lastTry >= MIN_GAP && now - failedAt >= BACKOFF) {
    loading = true; lastTry = now;
    fetchCountry(here);
    fetchWays(here).then((w) => { ways = w; center = here; })
      .catch((err) => { failedAt = Date.now(); console.warn('Speed limits unavailable:', err.message); })
      .finally(() => { loading = false; });
  }
  const m = match(here, course);
  current = m ? m.id : null;
  return m && m.kmh != null ? { kmh: m.kmh, implied: m.implied } : null;
}

// Where the middle of the road you are driving on is, for drawing the cursor in the middle of its lane
// instead of wherever the GPS puts you. Only when a road runs close by and the way you head along it;
// otherwise null. Returns { pos: [lon, lat], d: metres from the middle, brg: road bearing }.
export const SNAP_DIST = 22;
export function snap(here, course, ownWays = ways, keep = current) {
  if (course == null || !here) return null;
  let best = null;
  for (const w of ownWays) {
    for (let i = 0; i + 1 < w.pts.length; i++) {
      const a = w.pts[i], b = w.pts[i + 1];
      const ab = flat(a, b), ap = flat(a, here);
      const len2 = ab[0] * ab[0] + ab[1] * ab[1];
      if (!len2) continue;
      const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1]) / len2));
      const d = Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t);
      if (d > SNAP_DIST) continue;
      const brg = (Math.atan2(ab[0], ab[1]) / rad + 360) % 360;
      const along = Math.min(angleDiff(brg, course), 180 - angleDiff(brg, course));
      if (along > 35) continue; // a crossing road
      const score = d - (w.id === keep ? 8 : 0);
      if (!best || score < best.score) {
        const k = Math.cos(((a[1] + b[1]) / 2) * rad);
        best = { score, d, brg, pos: [a[0] + (ab[0] * t) / (111320 * k), a[1] + (ab[1] * t) / 110540] };
      }
    }
  }
  return best ? { pos: best.pos, d: best.d, brg: best.brg } : null;
}

export function reset() { ways = []; center = null; current = null; }

// For tests.
export function _setCountry(c) { country = c; countryAt = [0, 0]; }
