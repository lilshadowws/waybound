// The rules behind live positions, kept free of network and screen so they can be tested on their own:
// when to send your position, how to draw the others smoothly, who counts as online, and the ETA list.
import { angleDiff } from '../glide.js';
import { distance } from '../geo.js';

const RAD = Math.PI / 180;

// ---------- When to send ----------
// The others keep moving your marker along your last speed and course. So a new position only has to be sent when
// that guess goes wrong (a turn, braking), plus a slow regular one. On a straight motorway that is one message
// in 5 seconds; in town about one a second. Each message costs the free plan one for everybody in the party.
export const SEND = { minGap: 1000, minGapBig: 2000, moving: 5000, still: 20000, off: 12, offStill: 25, turn: 20 };

export function guess(last, now) { // where the others think you are
  const dt = Math.min(Math.max(0, (now - last.t) / 1000), 7);
  if (!last.s || last.h == null) return [last.lon, last.lat];
  const d = last.s * dt;
  return onEarth([last.lon + (Math.sin(last.h * RAD) * d) / (111320 * Math.max(0.01, Math.cos(last.lat * RAD))), last.lat + (Math.cos(last.h * RAD) * d) / 110540]);
}
// The map refuses a latitude beyond the poles.
const onEarth = ([lon, lat]) => [lon, Math.max(-90, Math.min(90, lat))];

export function shouldSend(last, cur, now, people = 2) {
  if (!last) return true;
  const age = now - last.t;
  if (age < (people > 6 ? SEND.minGapBig : SEND.minGap)) return false;
  const moving = cur.s > 1;
  if (age >= (moving ? SEND.moving : SEND.still)) return true;
  // GPS wanders by about its accuracy: that is no reason to send.
  const slack = moving ? Math.max(SEND.off, Math.min(60, cur.a / 2 || 0)) : Math.max(SEND.offStill, Math.min(60, cur.a || 0));
  if (distance(guess(last, now), [cur.lon, cur.lat]) > slack) return true;
  return moving && cur.h != null && (last.h == null || Math.abs(angleDiff(last.h, cur.h)) > SEND.turn);
}

// ---------- Drawing somebody else ----------
// Positions carry the shared clock's time, so a message that took a second is drawn where the car is now.
// The marker moves exactly along the guess; what a new position corrects fades out within about a second.
const FADE = 500, SNAP = 250;
export class RemoteTrack {
  constructor() { this.l = null; this.t = 0; this.dx = this.dy = this.dh = 0; this.from = 0; }
  // l: { lat, lon, h, s, t }; now: shared clock, ms. Late and repeated messages are ignored.
  add(l, now) {
    if (l.t <= this.t) return false;
    const was = this.at(now);
    this.t = l.t;
    this.l = { lat: l.lat, lon: l.lon, s: l.s > 0.8 ? l.s : 0, h: Number.isFinite(l.h) ? l.h : this.l?.h ?? null, t: Math.min(l.t, now) };
    this.from = now; this.dx = this.dy = this.dh = 0;
    if (was) {
      const p = guess(this.l, now);
      if (distance(was.pos, p) < SNAP) { this.dx = was.pos[0] - p[0]; this.dy = was.pos[1] - p[1]; } // further is a jump: no long glide across town
      if (was.course != null && this.l.h != null) this.dh = angleDiff(this.l.h, was.course);
    }
    return true;
  }
  at(now) { // { pos, course }
    if (!this.l) return null;
    const p = guess(this.l, now), f = Math.exp(-Math.max(0, now - this.from) / FADE);
    return { pos: onEarth([p[0] + this.dx * f, p[1] + this.dy * f]), course: this.l.h == null ? null : (this.l.h + this.dh * f + 360) % 360 };
  }
  moving(now) { return !!this.l && ((this.l.s > 0 && now - this.t < 8000) || now - this.from < 3000); }
}

// ---------- Status ----------
export const STATUS = { online: 45e3, reconnecting: 120e3 };
// heard: when the last message came (shared clock); flag: 'away' (app in the background) or 'bye' (closed)
export function statusOf(heard, now, flag) {
  const age = now - (heard || 0);
  if (flag === 'bye' || age > STATUS.reconnecting) return 'offline';
  if (age > STATUS.online) return 'reconnecting';
  return flag === 'away' ? 'away' : 'online';
}

// ---------- ETAs ----------
// Everybody's phone works out its own ETA and sends it. First to arrive on top; no ETA at the end.
export function etaList(members, target, now) {
  return members.map((m) => {
    const trip = m.trip && target && m.trip.to === target.id ? m.trip : null;
    const arrived = trip?.st === 'arrived';
    return { id: m.id, member: m, arrived, eta: arrived ? null : trip?.eta ?? null, left: arrived ? 0 : trip?.left ?? null, driving: trip?.st === 'nav',
      late: !arrived && trip?.eta != null && (m.status === 'offline' || trip.eta < now - 60e3) }; // an old estimate
  }).sort((a, b) => (b.arrived - a.arrived) || ((a.eta ?? Infinity) - (b.eta ?? Infinity)) || a.member.username.localeCompare(b.member.username));
}

// Where the party is heading: a meeting point goes before the destination.
export const targetOf = (plan) => (plan && (plan.meet || plan.dest)) || null;

// ---------- Following somebody's route ----------
// Points of a shared route to drive through: from the place on it nearest to you, about evenly spaced, so the
// router takes the same roads. No points on the first bit, or it would send you back to them.
export function viaPoints(line, here, max = 20) {
  if (line.length < 2) return [];
  let near = 0, best = Infinity;
  if (here) line.forEach((p, i) => { const d = distance(p, here); if (d < best) { best = d; near = i; } });
  const rest = line.slice(near);
  const cum = [0];
  for (let i = 1; i < rest.length; i++) cum.push(cum[i - 1] + distance(rest[i - 1], rest[i]));
  const total = cum[cum.length - 1];
  const step = Math.max(400, total / (max + 1));
  const out = [];
  let next = step;
  for (let i = 1; i < rest.length - 1; i++) if (cum[i] >= next && total - cum[i] > step / 2) { out.push(rest[i]); next = cum[i] + step; }
  out.push(rest[rest.length - 1]);
  return out;
}

// Google encoded polyline (5 decimals, about 1 m), the counterpart of decodePolyline in geo.js.
export function encodeLine(line) {
  let out = '', la = 0, lo = 0;
  const put = (v) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
  for (const [lon, lat] of line) { const a = Math.round(lat * 1e5), o = Math.round(lon * 1e5); put(a - la); put(o - lo); la = a; lo = o; }
  return out;
}
// Leaves out points that lie within `tol` metres of the line (Douglas-Peucker), so a long route fits in a small message.
export function thin(line, tol = 10) {
  if (line.length < 3) return line;
  const k = Math.cos(line[0][1] * RAD) * 111320;
  const xy = line.map((p) => [p[0] * k, p[1] * 110540]);
  const keep = new Uint8Array(line.length); keep[0] = keep[line.length - 1] = 1;
  const todo = [[0, line.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop();
    const [ax, ay] = xy[a], dx = xy[b][0] - ax, dy = xy[b][1] - ay, len = dx * dx + dy * dy;
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = xy[i][0] - ax, py = xy[i][1] - ay;
      const t = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > far) { far = d; at = i; }
    }
    if (far > tol) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return line.filter((_, i) => keep[i]);
}
export function packLine(line, max = 40000) {
  for (let tol = 5; ; tol *= 2) { const s = encodeLine(thin(line, tol)); if (s.length <= max || tol > 5000) return s; }
}
