// Pace notes from road geometry.
//
// The road is resampled every 5 m and the heading change at every sample gives its curvature. A
// corner is a stretch that turns at least as tightly as a 300 m radius, one way. Its tightest radius
// over a 20 m window gives the rally grade:
//
//   grade      1      2      3      4       5        6
//   radius   < 20   < 35   < 60   < 100   < 160    < 250 m
//
// 1 is the slowest and 6 the fastest; a corner that turns less than 35 degrees is one grade faster
// than its radius alone says. Special shapes get their own call: hairpin (135 degrees or more, under
// 25 m), square (a right angle, under 18 m), kink (a short, slight deflection of a fast road).
// Corners also carry: long / very long, tightens or opens (with the grade it ends at), caution (a
// slow corner after a long fast stretch), over crest, at a junction, and "maybe" when the map has
// too few points there to measure the corner properly.
//
// Route steps (OSRM) add what geometry alone cannot know: which corners are junctions, roundabouts
// with their exit, forks and ramps. An elevation profile, when there is one, adds crests and dips.
//
// The grades are estimates from mapped geometry, not survey measurements: OpenStreetMap roads are
// drawn from imagery and GPS traces, and the elevation comes from a 10 to 30 m terrain model.

import { cumulative } from '../geo.js';
import { resample, vertexGaps, alongOf, pointAt } from './geometry.js';

const rad = Math.PI / 180;
export const STEP = 5;
const SMOOTH = 2;               // samples on each side for the curvature used to find corners (25 m window)
const ON_RATE = 57.2958 / 300;  // degrees per metre: a 300 m radius
const MIN_ANGLE = 12;           // a corner must turn at least this much
const GAP_MERGE = 3;            // samples of straighter road inside one corner (15 m)
const R_WIN = 4;                // samples of the radius window (20 m)
export const GRADE_RADII = [20, 35, 60, 100, 160, 250];

export const gradeFor = (radius) => { const i = GRADE_RADII.findIndex((r) => radius < r); return i < 0 ? 7 : i + 1; };

function radiusOver(turn, i0, i1, step) {
  let s = 0;
  for (let i = i0; i <= i1; i++) s += turn[i];
  const ang = Math.abs(s) * rad;
  return ang > 1e-6 ? ((i1 - i0 + 1) * step) / ang : Infinity;
}

// The tightest radius over any 20 m window between i0 and i1 (a shorter stretch is widened to 20 m).
function minRadius(turn, i0, i1, step, n) {
  if (i1 - i0 + 1 < R_WIN) {
    const c = Math.round((i0 + i1) / 2);
    i0 = Math.max(1, c - 1); i1 = Math.min(n - 2, i0 + R_WIN - 1);
    return radiusOver(turn, i0, i1, step);
  }
  let best = Infinity;
  for (let i = i0; i + R_WIN - 1 <= i1; i++) best = Math.min(best, radiusOver(turn, i, i + R_WIN - 1, step));
  return best;
}

// Corners of a resampled line, in order.
export function findCorners(sample, cum) {
  const { turn, along, step } = sample;
  const n = turn.length;
  const sign = new Int8Array(n);
  let acc = 0;
  const w = 2 * SMOOTH + 1;
  for (let i = 0; i < n; i++) {
    acc += turn[i];
    if (i >= w) acc -= turn[i - w];
    const c = i - SMOOTH;
    if (c >= 0) { const r = acc / (w * step); sign[c] = Math.abs(r) >= ON_RATE ? Math.sign(r) : 0; }
  }
  // runs of one sign, merged across short straighter bits
  const runs = [];
  for (let i = 0; i < n; i++) {
    if (!sign[i]) continue;
    const last = runs[runs.length - 1];
    if (last && last.sg === sign[i] && i - last.b - 1 <= GAP_MERGE) last.b = i;
    else runs.push({ sg: sign[i], a: i, b: i });
  }
  const corners = [];
  let floor = 1;
  for (const { sg, a, b } of runs) {
    let lo = Math.max(floor, a - SMOOTH), hi = Math.min(n - 2, b + SMOOTH);
    while (lo < hi && !(turn[lo] * sg > 0.3)) lo++;
    while (hi > lo && !(turn[hi] * sg > 0.3)) hi--;
    if (!(turn[lo] * sg > 0.3)) continue;
    let total = 0;
    for (let i = lo; i <= hi; i++) total += turn[i];
    const angle = Math.abs(total);
    if (angle < MIN_ANGLE || total * sg <= 0) continue;
    floor = hi + 1;
    const length = Math.max(step, along[hi] - along[lo]);
    const radius = minRadius(turn, lo, hi, step, n);
    let rFirst = radius, rLast = radius;
    if (hi - lo + 1 >= 2 * R_WIN - 1) {
      const k = Math.max(R_WIN, Math.round(0.4 * (hi - lo + 1)));
      rFirst = minRadius(turn, lo, lo + k - 1, step, n);
      rLast = minRadius(turn, hi - k + 1, hi, step, n);
    }
    const gaps = cum ? vertexGaps(cum, along[lo] - 10, along[hi] + 10) : { count: 9, maxGap: 0 };
    corners.push({
      dir: sg > 0 ? 'R' : 'L', angle, radius, rFirst, rLast, length, lo, hi,
      start: along[lo], end: along[hi],
      sparse: (gaps.count <= 1 && angle >= 20) || (gaps.maxGap > 40 && angle >= 30),
    });
  }
  return corners;
}

// A corner as a note (null when it is too slight to call).
export function classify(c) {
  const note = { kind: 'corner', dir: c.dir, grade: null, start: c.start, end: c.end, angle: c.angle, radius: c.radius, mods: {} };
  if (c.angle >= 135 && c.radius < 25) { note.kind = 'hairpin'; note.grade = 1; }
  else if (c.angle >= 70 && c.angle <= 115 && c.radius < 18 && c.length <= 35) { note.kind = 'square'; note.grade = 1; }
  else {
    let g = gradeFor(c.radius);
    if (c.angle < 35) g++;
    if (g >= 7) {
      if (c.angle >= 20 && c.length < 50) { note.kind = 'kink'; note.grade = 7; } else return null;
    } else {
      note.grade = g;
      if (c.rFirst !== c.radius || c.rLast !== c.radius) {
        const gF = gradeFor(c.rFirst), gL = gradeFor(c.rLast);
        if (c.rLast < 0.65 * c.rFirst && gL < gF) { note.grade = Math.min(gF, 6); note.mods.tightens = gL; }
        else if (c.rLast > 1.5 * c.rFirst && gL > gF) { note.grade = gF; note.mods.opens = Math.min(gL, 6); }
      }
      // long: the corner keeps turning well past what its grade suggests
      if (c.angle >= 200 || c.length >= 300) note.mods.veryLong = true;
      else if ((c.angle >= 110 && c.length >= 60) || c.length >= 180) note.mods.long = true;
    }
  }
  if (c.sparse) note.mods.maybe = true;
  return note;
}

// Crests and dips from an elevation profile. elev([lon, lat]) -> metres, or NaN where unknown.
const P_STEP = 2;     // every second sample: 10 m
const P_HALF = 3;     // grade and its change over +-30 m
export function profileNotes(sample, elev, range = null) {
  const { pts, along } = sample;
  const idx = [];
  for (let i = 0; i < pts.length; i += P_STEP) if (!range || (along[i] >= range[0] && along[i] <= range[1])) idx.push(i);
  const raw = idx.map((i) => { const e = elev(pts[i]); return Number.isFinite(e) ? e : NaN; });
  const m = raw.length;
  const es = new Float64Array(m).fill(NaN);
  for (let k = 2; k < m - 2; k++) { let s = 0; for (let d = -2; d <= 2; d++) s += raw[k + d]; es[k] = s / 5; }
  const span = 2 * P_HALF * P_STEP * STEP; // 60 m
  const g = new Float64Array(m).fill(NaN), c = new Float64Array(m).fill(NaN);
  for (let k = P_HALF; k < m - P_HALF; k++) g[k] = (es[k + P_HALF] - es[k - P_HALF]) / span;
  for (let k = P_HALF; k < m - P_HALF; k++) c[k] = g[k + P_HALF] - g[k - P_HALF];
  const found = [];
  for (let k = 1; k < m - 1; k++) {
    const v = c[k];
    if (!Number.isFinite(v)) continue;
    const kind = v < -0.06 ? 'crest' : v > 0.07 ? 'dip' : null;
    if (!kind) continue;
    let extreme = true, plausible = true;
    for (let d = -8; d <= 8; d++) {
      const x = c[k + d], y = g[k + d];
      if (k + d < 0 || k + d >= m) continue;
      if (Number.isFinite(x) && d && (kind === 'crest' ? x < v : x > v)) extreme = false;
      if (!Number.isFinite(y) || Math.abs(y) > 0.14) plausible = false; // steeper than roads go: a bridge, cutting or bad data
    }
    if (!extreme || !plausible) continue;
    found.push({ kind, at: along[idx[k]], strength: Math.abs(v), big: kind === 'crest' ? v < -0.11 : v > 0.12 });
  }
  found.sort((a, b) => b.strength - a.strength);
  const keep = [];
  for (const f of found) if (!keep.some((k) => Math.abs(k.at - f.at) < 80)) keep.push(f);
  return keep.sort((a, b) => a.at - b.at);
}

// Where each route step starts along the line, matched in order.
export function stepInfo(coords, cum, steps) {
  const out = [];
  let lo = 0;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    const loc = st.maneuver && st.maneuver.location;
    const prevDist = i ? steps[i - 1].distance || 0 : 0;
    const at = loc ? alongOf(coords, cum, loc, lo, lo + prevDist * 1.5 + 300) : lo;
    out.push({ at, type: st.maneuver?.type || '', modifier: st.maneuver?.modifier || '', exit: st.maneuver?.exit || null, index: i });
    lo = at;
  }
  return out;
}

const TURNS = new Set(['turn', 'end of road', 'continue', 'new name', 'fork', 'merge', 'on ramp', 'off ramp', 'notification']);
const ROUND = new Set(['roundabout', 'rotary', 'roundabout turn']);
const sideOf = (mod) => (mod.includes('left') ? 'L' : mod.includes('right') ? 'R' : null);

// All notes for a line. coords: [lon, lat][]; steps: OSRM steps (optional); elevation: function (optional).
export function buildNotes({ coords, cum = null, steps = [], elevation = null, elevationRange = null, from = 0, to = null }) {
  if (!coords || coords.length < 2) return { notes: [], sample: null };
  cum = cum || cumulative(coords);
  const total = cum[cum.length - 1];
  const sample = resample(coords, cum, STEP, from, to == null ? total : to);
  if (sample.pts.length < 4) return { notes: [], sample };
  const corners = findCorners(sample, cum);
  const info = steps.length ? stepInfo(coords, cum, steps) : [];

  // Roundabouts: one note with the exit, and no corner calls for the ride round it.
  const notes = [];
  const quiet = [];
  info.forEach((s, i) => {
    if (!ROUND.has(s.type)) return;
    const end = i + 1 < info.length ? info[i + 1].at : s.at + 40;
    quiet.push([s.at - 30, end + 10]);
    notes.push({ kind: 'roundabout', dir: s.type === 'roundabout turn' ? sideOf(s.modifier) : null, exit: s.type === 'roundabout turn' ? null : s.exit, grade: 1, start: s.at, end, mods: {} });
  });
  const inQuiet = (c) => quiet.some(([a, b]) => c.end >= a && c.start <= b);

  const cornerNotes = [];
  for (const c of corners) {
    if (inQuiet(c)) continue;
    const n = classify(c);
    if (n) cornerNotes.push(n);
  }

  // Junctions: a turn the route makes at an intersection.
  for (const s of info) {
    if (!TURNS.has(s.type) || s.index === 0) continue;
    const side = sideOf(s.modifier);
    if (!side && s.type !== 'end of road') continue;
    if ((s.type === 'continue' || s.type === 'new name') && !/sharp|left|right/.test(s.modifier)) continue;
    if (s.modifier.startsWith('slight') && (s.type === 'continue' || s.type === 'new name')) continue; // the road itself bends
    let best = null, bestD = Infinity;
    for (const n of cornerNotes) {
      const d = s.at < n.start ? n.start - s.at : s.at > n.end ? s.at - n.end : 0;
      if (d <= 20 && d < bestD && (!side || n.dir === side)) { best = n; bestD = d; }
    }
    if (best) {
      if (['turn', 'end of road'].includes(s.type)) {
        best.mods.junction = true;
        delete best.mods.maybe; // a junction is a sharp vertex in any map
        if (s.type === 'end of road') best.mods.tjunction = true;
      }
      continue;
    }
    if (['fork', 'on ramp', 'off ramp', 'merge'].includes(s.type) && side) {
      if (s.type !== 'merge') cornerNotes.push({ kind: s.type === 'off ramp' ? 'exit' : 'keep', dir: side, grade: 5, start: s.at, end: s.at + 10, mods: {} });
      continue;
    }
    if (side && (s.type === 'turn' || s.type === 'end of road')) {
      // a turn the geometry does not show clearly (a short or roughly mapped junction)
      const grade = s.modifier.startsWith('sharp') ? 2 : s.modifier.startsWith('slight') ? 4 : null;
      cornerNotes.push({ kind: grade ? 'corner' : 'square', dir: side, grade: grade || 1, start: s.at, end: s.at + 10, mods: { junction: true, tjunction: s.type === 'end of road' || undefined } });
    }
  }
  cornerNotes.sort((a, b) => a.start - b.start);

  // Chicanes: two short opposite corners right after each other.
  for (let i = 0; i + 1 < cornerNotes.length; i++) {
    const a = cornerNotes[i], b = cornerNotes[i + 1];
    if (a.kind !== 'corner' || b.kind !== 'corner' || a.dir === b.dir || a.mods.junction || b.mods.junction) continue;
    if (b.start - a.end > 15 || a.angle > 80 || b.angle > 80 || a.end - a.start > 40 || b.end - b.start > 40) continue;
    cornerNotes.splice(i, 2, { kind: 'chicane', dir: a.dir, dir2: b.dir, grade: Math.min(a.grade, b.grade), start: a.start, end: b.end, mods: (a.mods.maybe || b.mods.maybe) ? { maybe: true } : {} });
  }
  notes.push(...cornerNotes);

  // Crests and dips: a corner on a crest says so; otherwise a note of its own.
  if (elevation) {
    for (const p of profileNotes(sample, elevation, elevationRange)) {
      const on = notes.find((n) => p.at >= n.start - 10 && p.at <= n.end + 10 && n.kind !== 'roundabout');
      if (on && p.kind === 'crest') { on.mods.overCrest = true; continue; }
      if (on) continue;
      notes.push({ kind: p.kind, dir: null, grade: null, start: p.at - 5, end: p.at + 5, mods: p.big ? { big: true } : {} });
    }
  }

  notes.sort((a, b) => a.start - b.start);
  // Caution: a slow corner after a long fast stretch.
  let prevEnd = from;
  for (const n of notes) {
    const slow = n.kind === 'hairpin' || n.kind === 'square' || (n.kind === 'corner' && n.grade <= 2) || n.kind === 'chicane' && n.grade <= 2;
    if (slow && !n.mods.junction && n.start - prevEnd >= 250) n.mods.caution = true;
    if (n.kind !== 'crest' && n.kind !== 'dip') prevEnd = n.end;
  }
  let j = 0;
  notes.forEach((n, i) => {
    n.id = `n${i}`;
    const r = pointAt(coords, cum, (n.start + n.end) / 2, j); j = r.j;
    n.pos = r.p;
  });
  return { notes, sample };
}
