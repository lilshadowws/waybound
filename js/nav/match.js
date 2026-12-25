// Where you are on the planned route, and whether you have left it.
//
// The nearest point of the route is often the wrong one: routes cross themselves, run back along the other
// carriageway, and pass under bridges. So every stretch is judged by distance, by whether it points the way
// you travel, and by how far it lies from where you just were.
import { angleDiff } from '../glide.js';

const RAD = Math.PI / 180;

// The nearest point between two vertices only (for drawing, every frame): cheap on long routes.
export function nearestBetween(coords, cum, p, lo, hi) {
  let best = { index: lo, t: 0, dist: Infinity, along: cum[lo] || 0 };
  const kx = Math.cos(p[1] * RAD) * 111320, ky = 110540;
  for (let i = Math.max(0, lo); i < Math.min(coords.length - 1, hi); i++) {
    const h = project(coords[i], coords[i + 1], p, kx, ky);
    if (h.d < best.dist) best = { index: i, t: h.t, dist: h.d, along: cum[i] + (cum[i + 1] - cum[i]) * h.t };
  }
  return best;
}
function project(a, b, p, kx, ky) {
  const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky, dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return { t, d: Math.hypot(ax + dx * t, ay + dy * t), dx, dy };
}

// The index of the vertex at or before `along`.
export function indexAt(cum, along) {
  let lo = 0, hi = cum.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cum[m] <= along) lo = m; else hi = m - 1; }
  return Math.min(lo, Math.max(0, cum.length - 2));
}
export function pointAt(coords, cum, along) {
  const a = Math.max(0, Math.min(along, cum[cum.length - 1])), i = indexAt(cum, a);
  const len = cum[i + 1] - cum[i], t = len > 0 ? (a - cum[i]) / len : 0;
  const p = coords[i], q = coords[i + 1] || p;
  const course = (Math.atan2((q[0] - p[0]) * Math.cos(p[1] * RAD), q[1] - p[1]) / RAD + 360) % 360;
  return { pos: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], course, index: i };
}

// last: metres along the route at the last fix (null: anywhere). room: how far you can have come since.
// Returns nearestOnLine's fields plus `turn`: degrees between your travel and the route there (null if unknown).
export function matchRoute(coords, cum, p, { last = null, room = 150, course = null, speed = 0, accuracy = 10 } = {}) {
  const kx = Math.cos(p[1] * RAD) * 111320, ky = 110540;
  const moving = course !== null && speed > 2.5;
  let best = null, bestCost = Infinity;
  for (let i = 0; i < coords.length - 1; i++) {
    const h = project(coords[i], coords[i + 1], p, kx, ky);
    if (h.d >= bestCost) continue; // extra cost only ever adds
    const along = cum[i] + (cum[i + 1] - cum[i]) * h.t;
    let cost = h.d, turn = null;
    if (moving && (h.dx || h.dy)) {
      turn = Math.abs(angleDiff(course, Math.atan2(h.dx, h.dy) / RAD));
      if (turn > 100) cost += 25 + accuracy * 0.5; else if (turn > 50) cost += 8 + accuracy * 0.2;
    }
    if (last !== null) {
      if (along > last + room) cost += Math.min(60, 15 + (along - last - room) * 0.05);
      else if (along < last - 40) cost += Math.min(60, 10 + (last - 40 - along) * 0.05);
    }
    if (cost < bestCost) { bestCost = cost; best = { index: i, t: h.t, dist: h.d, along, turn }; }
  }
  return best || { index: 0, t: 0, dist: Infinity, along: 0, turn: null };
}

// Decides that you left the route. Points add up while the fixes say so and are gone as soon as one fits.
export class OffRoute {
  constructor() { this.score = 0; this.wrong = 0; }
  reset() { this.score = 0; this.wrong = 0; }
  // Returns 'on', 'maybe' or 'off'.
  update({ dist, turn, accuracy = 10, speed = 0, mode = 'car' }) {
    if (accuracy > 100) return this.score ? 'maybe' : 'on'; // such a fix proves nothing
    const base = mode === 'car' ? 35 : 25;
    const tolerance = Math.max(base, accuracy * 1.5);
    if (dist > tolerance) this.score += dist > tolerance * 2 ? 1.5 : 1; else this.score = 0;
    // On the line but driving against it: a missed turn on the way back, or the other carriageway.
    if (dist <= tolerance && turn !== null && turn > 135 && speed > 4) this.wrong++; else this.wrong = 0;
    if (this.score >= 3 || this.wrong >= 5) return 'off';
    return this.score || this.wrong ? 'maybe' : 'on';
  }
}

// Waits longer after every failed try for a new route: 4, 8, 16, 32, then 60 seconds.
export class Backoff {
  constructor(first = 4000, max = 60000) { this.first = first; this.max = max; this.reset(); }
  reset() { this.fails = 0; this.until = 0; }
  fail(now) { this.until = now + Math.min(this.max, this.first * 2 ** this.fails); this.fails++; }
  ready(now) { return now >= this.until; }
}
