// Speed limit of the road you are on, from several free sources, merged in this order (the first
// that knows wins; see sourceLabel for what the meter shows):
//
//   1. OpenStreetMap, live: the road's own maxspeed tags (with maxspeed:conditional when its time
//      window applies, maxspeed:forward/backward, and zone:maxspeed / maxspeed:type / source:maxspeed
//      like "DE:30" or "AT:rural"), asked from the Overpass API for the roads around you.
//   2. OpenStreetMap, from the static speed index (js/speedindex.js): the same tags as 1., used when
//      Overpass has not answered (no signal, service down, offline area). Austria and Germany.
//   3. Official: the speed limits the authorities publish themselves, from the static speed index:
//      GIP in Austria and the others in js/limitsources.js. Matched to your position by geometry
//      only, and often just the general limit in or out of town, so they come after a limit mapped
//      on the road itself.
//   4. Inferred from OpenStreetMap: the legal default for the road's class in your country (an
//      untagged residential street is 50 km/h in most of Europe) or the limit of a nearby road of
//      the same class (a town's streets usually share one limit).
//   5. maxspeed:advisory (a recommended speed, e.g. 130 on German motorways without a limit).
//
// 4. and 5. are shown as implied (dashed ring).
//
// - A request covers about 700 m around you and is repeated after you have moved
//   300 m or more (and at most every 20 s). After a failure it waits 2 minutes.
// - The road is the closest one to you (within about 25 m), preferring roads that
//   run the way you are heading. It stays on the same road unless another is
//   clearly closer, so the number doesn't flicker at junctions.

import { CONFIG } from './config.js';
import { parseMaxspeed, tagLimit, hasLimitTags, advisoryOf, impliedLimit } from './limitrules.js';
import { officialLabel } from './limitsources.js';
import * as speedIndex from './speedindex.js';

export { parseMaxspeed };

const RADIUS = 700;
const REFETCH_AT = 300;     // metres moved before asking again
const MIN_GAP = 20e3;       // ms between requests
const BACKOFF = 120e3;      // ms after a failed request
const MATCH_DIST = 25;      // metres from the road

const ROADS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|road|' +
  'motorway_link|trunk_link|primary_link|secondary_link|tertiary_link';

const rad = Math.PI / 180;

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

// The limit for one way, in km/h, given whether you travel along the way's
// drawn direction (forward) or against it.
function limitOf(way, forward) {
  const l = tagLimit(way.tags, forward);
  return l ? l.kmh : null;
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

// The way you are on: the closest within MATCH_DIST, preferring the way you head. { w, forward } or null.
function nearestWay(here, course, ownWays, keep) {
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
  return best;
}

// The limit inferred for a way without one of its own: the legal default, else a nearby road's.
function inferred(here, way, ownWays, cc) {
  const t = way.tags || {};
  if (hasLimitTags(t)) return null; // e.g. maxspeed=none: never guessed
  const dflt = impliedLimit(cc, t.highway);
  if (dflt != null) return { kmh: dflt, source: 'default' };
  const near = neighbourLimit(here, way, ownWays);
  return near != null ? { kmh: near, source: 'nearby' } : null;
}

// Finds the way for a position, from OpenStreetMap roads only. Returns { id, kmh, implied } or null.
export function match(here, course, ownWays = ways, keep = current) {
  const best = nearestWay(here, course, ownWays, keep);
  if (!best) return null;
  const kmh = limitOf(best.w, best.forward);
  if (kmh != null) return { id: best.w.id, kmh, implied: false };
  const inf = inferred(here, best.w, ownWays, country);
  return { id: best.w.id, kmh: inf ? inf.kmh : null, implied: !!inf };
}

// Official limit at a position: a line within 15 m that runs the way you head (a crossing or parallel
// line in the other direction does not count) and has a limit for your direction. Of two that run on top of
// each other the lower counts. { kmh, source } or null,
// also when the closest such line only has an averaged value (tiles of version 1): a side road's limit is not taken instead.
const OFFICIAL_DIST = 15, SAME_LINE = 1.5;
export function matchOfficial(here, course, lines) {
  let best = null;
  for (const w of lines) {
    for (let i = 0; i + 1 < w.pts.length; i++) {
      const { d, brg } = toSegment(here, w.pts[i], w.pts[i + 1]);
      if (d > OFFICIAL_DIST) continue;
      let forward = true;
      if (course != null) {
        const diff = angleDiff(brg, course);
        forward = diff <= 90;
        if (Math.min(diff, 180 - diff) > 30) continue;
      }
      const kmh = limitOf(w, forward);
      const averaged = kmh == null && (w.tags[`maxspeed:${forward ? 'forward' : 'backward'}`] ?? w.tags.maxspeed) === 'variable';
      if (kmh == null && !averaged) continue;
      const same = best && Math.abs(d - best.d) <= SAME_LINE && best.kmh != null && kmh != null;
      if (!best || (same ? kmh < best.kmh : d < best.d)) best = { d, kmh, source: w.official || 'gip' };
    }
  }
  return best && best.kmh != null ? { kmh: best.kmh, source: best.source } : null;
}

// Whether the live roads (from Overpass) cover a position.
const liveCovers = (here) => !!center && ways.length > 0 && dist(center, here) <= RADIUS - 60;

// All sources together, in the order described at the top. Returns
// { id, kmh, implied, source } (kmh null when nothing knows) or null when no road is near.
// source: 'osm' | 'osm-saved' | an id of js/limitsources.js ('gip', ...) | 'default' | 'nearby' | 'advisory'
export function lookup(here, course, { live = ways, official = [], index = [], indexCountry = null, keep = current, useLive = true } = {}) {
  const cc = country || indexCountry;
  const fromLive = useLive && live.length ? nearestWay(here, course, live, keep) : null;
  const base = fromLive || nearestWay(here, course, index, keep);
  const baseWays = fromLive ? live : index;
  if (base) {
    const kmh = limitOf(base.w, base.forward);
    if (kmh != null) return { id: base.w.id, kmh, implied: false, source: fromLive ? 'osm' : 'osm-saved' };
    const g = matchOfficial(here, course, official);
    if (g) return { id: base.w.id, kmh: g.kmh, implied: false, source: g.source };
    const inf = inferred(here, base.w, baseWays, cc);
    if (inf) return { id: base.w.id, kmh: inf.kmh, implied: true, source: inf.source };
    const adv = advisoryOf(base.w.tags, base.forward);
    return { id: base.w.id, kmh: adv, implied: adv != null, source: adv != null ? 'advisory' : null };
  }
  const g = matchOfficial(here, course, official); // a road missing from OpenStreetMap
  return g ? { id: null, kmh: g.kmh, implied: false, source: g.source } : null;
}

// Short text for where the limit came from, shown under the number.
export const sourceLabel = (source) => ({ osm: 'OSM', 'osm-saved': 'OSM', default: 'default', nearby: 'nearby', advisory: 'advisory' })[source] || officialLabel(source);

// Overpass hosts are tried in turn, starting with the last one that answered.
let goodHost = 0;
async function overpass(query) {
  const hosts = [CONFIG.overpass, ...(CONFIG.overpassFallback || [])];
  let last = null;
  for (let n = 0; n < hosts.length; n++) {
    const i = (goodHost + n) % hosts.length;
    try {
      const res = await fetch(hosts[i], { method: 'POST', body: new URLSearchParams({ data: query }) });
      if (res.ok) { goodHost = i; return await res.json(); }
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

// Call on every position fix. Returns { kmh, implied, source } or null.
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
  speedIndex.ensure(here);
  const idx = speedIndex.nearby(here);
  const m = lookup(here, course, { official: idx.official, index: idx.osm, indexCountry: idx.country, useLive: liveCovers(here) });
  current = m ? m.id : null;
  return m && m.kmh != null ? { kmh: m.kmh, implied: m.implied, source: m.source } : null;
}

// The roads the cursor snaps to: the live ones, or the index's when Overpass has not answered here.
// Where the index has no OpenStreetMap roads, the official lines do.
const snapWays = (here) => {
  if (liveCovers(here)) return ways;
  const idx = speedIndex.nearby(here);
  return idx.osm.length ? idx.osm : idx.official;
};

// The OpenStreetMap roads around a position (with their node geometry), for rally pace notes while
// driving without a route (js/rally/roadahead.js).
export const roads = (here) => (liveCovers(here) ? ways : speedIndex.nearby(here).osm);

// Where the middle of the road you are driving on is, for drawing the cursor in the middle of its lane
// instead of wherever the GPS puts you. Only when a road runs close by and the way you head along it;
// otherwise null. Returns { pos: [lon, lat], d: metres from the middle, brg: road bearing }.
export const SNAP_DIST = 22;
export function snap(here, course, ownWays = null, keep = current) {
  if (course == null || !here) return null;
  if (!ownWays) ownWays = snapWays(here);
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
