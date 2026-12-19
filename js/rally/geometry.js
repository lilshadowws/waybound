// Road geometry for pace notes: a line resampled at a fixed spacing, with the heading change at every
// sample. Distances along the line use the same measure as geo.js `cumulative`, so a note's position
// lines up with navigation progress.

const rad = Math.PI / 180;

export const wrap180 = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

// Bearing of a short segment in degrees (0 = north, clockwise), flat-earth approximation.
export function segBearing(a, b) {
  const k = Math.cos(((a[1] + b[1]) / 2) * rad);
  return (Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) / rad + 360) % 360;
}

// The point at `s` metres along a line with cumulative distances `cum`, searching from index `j`.
// Returns { p, j } so a caller walking forward can continue from j.
export function pointAt(coords, cum, s, j = 0) {
  const n = coords.length;
  if (n === 1) return { p: coords[0], j: 0 };
  if (j > n - 2) j = n - 2;
  while (j > 0 && cum[j] > s) j--;
  while (j < n - 2 && cum[j + 1] < s) j++;
  const len = cum[j + 1] - cum[j];
  const t = len > 0 ? Math.max(0, Math.min(1, (s - cum[j]) / len)) : 0;
  const a = coords[j], b = coords[j + 1];
  return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], j };
}

// Resamples a line every `step` metres from `from` to `to`. Returns
//   pts:   [lon, lat] at each sample
//   along: metres from the start of the line
//   turn:  heading change in degrees at each sample (positive = to the right); 0 at both ends
export function resample(coords, cum, step = 5, from = 0, to = cum[cum.length - 1]) {
  const pts = [], along = [];
  let j = 0;
  for (let s = from; s <= to + 1e-6; s += step) {
    const r = pointAt(coords, cum, s, j); j = r.j;
    pts.push(r.p); along.push(s);
  }
  if (along.length && to - along[along.length - 1] > step * 0.3) {
    pts.push(pointAt(coords, cum, to, j).p); along.push(to);
  }
  const n = pts.length;
  const head = new Float64Array(Math.max(0, n - 1));
  for (let i = 0; i + 1 < n; i++) head[i] = segBearing(pts[i], pts[i + 1]);
  const turn = new Float64Array(n);
  for (let i = 1; i + 1 < n; i++) turn[i] = wrap180(head[i] - head[i - 1]);
  return { pts, along, turn, head, step };
}

// Positions of the original vertices along the line, for judging how well a stretch is mapped.
export function vertexGaps(cum, from, to) {
  let maxGap = 0, count = 0, prev = null;
  for (let i = 0; i < cum.length; i++) {
    const c = cum[i];
    if (c < from - 1) { prev = c; continue; }
    if (prev !== null) maxGap = Math.max(maxGap, Math.min(c, to) - Math.max(prev, from));
    if (c > to + 1) break;
    count++;
    prev = c;
  }
  return { count, maxGap };
}

// Where along a line a point lies, searching only within [lo, hi] metres (monotone matching of
// maneuvers and waypoints). Returns metres along the line.
export function alongOf(coords, cum, p, lo = 0, hi = Infinity) {
  let best = Infinity, bestAlong = lo;
  const kx = Math.cos(p[1] * rad) * 111320, ky = 110540;
  let first = 0, top = cum.length - 1; // first segment that can reach lo (binary search)
  while (first < top) { const m = (first + top) >> 1; if (cum[m + 1] < lo) first = m + 1; else top = m; }
  for (let i = first; i + 1 < coords.length; i++) {
    if (cum[i + 1] < lo) continue;
    if (cum[i] > hi) break;
    const a = coords[i], b = coords[i + 1];
    const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky;
    const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const d = Math.hypot(ax + dx * t, ay + dy * t);
    if (d < best - 0.01) { best = d; bestAlong = cum[i] + (cum[i + 1] - cum[i]) * t; }
  }
  return bestAlong;
}
