// The road ahead when no route is set: pace notes while just driving.
//
// Uses the OpenStreetMap roads already loaded around you for the speed limit (js/limits.js: about
// 700 m around you, with their real node geometry). From the road you are on, it follows the way you
// are heading: along the same road, and at a junction onto the road that continues it (same road,
// same name or ref, or the clearly straightest option). Where there is no clear continuation (a T
// junction, a fork of equal roads), the road ahead ends there; a T junction gets its own note.

import { cumulative } from '../geo.js';
import { segBearing, wrap180 } from './geometry.js';

const rad = Math.PI / 180;
const MATCH = 25;      // metres from the road
const MAX_AHEAD = 900; // metres followed

const keyOf = (p) => `${p[0].toFixed(7)},${p[1].toFixed(7)}`;
const flat = (a, b) => { const k = Math.cos(((a[1] + b[1]) / 2) * rad); return [(b[0] - a[0]) * 111320 * k, (b[1] - a[1]) * 110540]; };

// Index of the shared nodes of a set of ways (cached per array).
const graphs = new WeakMap();
function graphOf(ways) {
  let g = graphs.get(ways);
  if (g) return g;
  g = new Map();
  ways.forEach((w) => w.pts.forEach((p, i) => {
    const k = keyOf(p);
    if (!g.has(k)) g.set(k, []);
    g.get(k).push({ w, i });
  }));
  graphs.set(ways, g);
  return g;
}

const oneway = (w) => {
  const t = w.tags || {};
  if (t.oneway === 'yes' || t.oneway === '1' || t.oneway === 'true' || t.highway === 'motorway' || t.junction === 'roundabout') return 1;
  if (t.oneway === '-1' || t.oneway === 'reverse') return -1;
  return 0;
};
const CLASS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'road'];
const rank = (w) => { const h = String(w.tags?.highway || '').replace('_link', ''); const i = CLASS.indexOf(h); return i < 0 ? 9 : i; };
const sameRoad = (a, b) => {
  const ta = a.tags || {}, tb = b.tags || {};
  return (ta.name && ta.name === tb.name) || (ta.ref && ta.ref === tb.ref);
};

// The road segment you are on: { w, i (segment start index), t, dir (+1 along the way, -1 against) }.
export function locate(ways, here, course) {
  let best = null;
  for (const w of ways) {
    for (let i = 0; i + 1 < w.pts.length; i++) {
      const a = w.pts[i], b = w.pts[i + 1];
      const ab = flat(a, b), ap = flat(a, here);
      const len2 = ab[0] * ab[0] + ab[1] * ab[1];
      if (!len2) continue;
      const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1]) / len2));
      const d = Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t);
      if (d > MATCH) continue;
      const brg = segBearing(a, b);
      const diff = Math.abs(wrap180(brg - course));
      const dir = diff <= 90 ? 1 : -1;
      const off = Math.min(diff, 180 - diff);
      if (off > 40) continue; // a crossing road
      const ow = oneway(w);
      if (ow && ow !== dir) continue;
      const score = d + off * 0.4;
      if (!best || score < best.score) best = { score, w, i, t, dir };
    }
  }
  return best;
}

// Follows the road from where you are. Returns { coords, end: 'tjunction' | 'fork' | 'unknown' | 'limit' | 'deadend' }.
export function roadAhead(ways, here, course, maxAhead = MAX_AHEAD) {
  if (!ways || !ways.length || !here || course == null) return null;
  const at = locate(ways, here, course);
  if (!at) return null;
  const graph = graphOf(ways);
  const { w: w0, i: i0, t, dir: d0 } = at;
  const a = w0.pts[i0], b = w0.pts[i0 + 1];
  const start = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const coords = [start];
  let behind = d0 > 0 ? a : b; // the last node passed, for the direction you arrive at the next one
  let len = 0;
  let w = w0, dir = d0, idx = d0 > 0 ? i0 + 1 : i0; // the next node to go to
  const seen = new Set();
  let end = 'limit';
  for (let guard = 0; guard < 2000; guard++) {
    const p = w.pts[idx];
    const k = keyOf(p);
    len += Math.hypot(...flat(coords[coords.length - 1], p));
    if (keyOf(coords[coords.length - 1]) !== k) coords.push(p);
    if (len >= maxAhead) { end = 'limit'; break; }
    if (seen.has(k)) { end = 'unknown'; break; }
    seen.add(k);
    const inBrg = segBearing(behind, p);
    behind = p;
    // every way you could leave this node on
    const options = [];
    for (const { w: ow, i } of graph.get(k) || []) {
      const o = oneway(ow);
      if (i + 1 < ow.pts.length && o !== -1) options.push({ w: ow, idx: i + 1, dir: 1 });
      if (i > 0 && o !== 1) options.push({ w: ow, idx: i - 1, dir: -1 });
    }
    const cand = options.map((o) => {
      const defl = Math.abs(wrap180(segBearing(p, o.w.pts[o.idx]) - inBrg));
      const same = o.w === w && o.dir === dir;
      return { ...o, defl, same, score: defl - (same ? 25 : 0) - (sameRoad(o.w, w) ? 20 : 0) + Math.abs(rank(o.w) - rank(w)) * 4 };
    }).filter((c) => c.defl < 150); // not back where you came from
    if (!cand.length) { end = 'deadend'; break; }
    cand.sort((x, y) => x.score - y.score);
    const best = cand[0], next = cand[1];
    if (cand.length >= 2 && !best.same && !sameRoad(best.w, w)) {
      // no road that clearly continues: stop at a T junction or a fork
      if (best.defl > 50 && next.defl > 50) { end = 'tjunction'; break; }
      if (next.score - best.score < 15 && Math.abs(best.defl - next.defl) < 35) { end = 'fork'; break; }
    }
    w = best.w; dir = best.dir; idx = best.idx;
  }
  return { coords, cum: cumulative(coords), end, way: w0 };
}
