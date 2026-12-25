// The rules behind the warnings: too fast, and average speed in section control.
import { distance } from '../geo.js';

// How much earlier or later than normal a trap is announced.
export const LEAD = { early: 1.7, normal: 1, late: 0.6 };

// Says when to warn that you are over the limit: after two seconds above it (not for one odd GPS reading),
// with time to slow down when a lower limit has just begun, and again every minute while you stay above.
export class OverSpeed {
  constructor({ hold = 2000, grace = 5000, again = 60000 } = {}) { this.cfg = { hold, grace, again }; this.reset(); }
  reset() { this.since = 0; this.told = 0; this.limit = null; this.limitAt = 0; }
  // All speeds in km/h. sure: false for a guessed or advisory limit, which never warns aloud. True: warn now.
  update({ kmh, limit, tolerance = 0, sure = true }, now) {
    if (!limit || !sure) { this.reset(); return false; }
    if (limit !== this.limit) {
      if (this.limit !== null && limit < this.limit) this.limitAt = now;
      this.limit = limit; this.since = 0; this.told = 0;
    }
    if (kmh <= limit + tolerance + 1) { this.since = 0; if (kmh <= limit) this.told = 0; return false; }
    if (!this.since) this.since = now;
    if (now - this.since < this.cfg.hold || (this.limitAt && now - this.limitAt < this.cfg.grace)) return false;
    if (this.told && now - this.told < this.cfg.again) return false;
    this.told = now;
    return true;
  }
}

// Section control: your average from the first gantry to the last.
export class SectionControl {
  constructor() { this.now = null; this.near = new Map(); }
  reset() { this.now = null; this.near.clear(); }
  // sections: [{ id, from: [lon, lat], to: [lon, lat], limit }]. Returns { id, average, limit, left } in km/h and
  // metres while inside one, else null.
  update(sections, here, speed, time) {
    if (this.now) {
      const s = this.now, dt = (time - s.t) / 1000;
      s.metres += Math.max(distance(s.at, here), 0); s.t = time; s.at = here;
      const left = distance(here, s.zone.to), secs = (time - s.start) / 1000;
      s.best = Math.min(s.best, left);
      const passed = s.best < 60 && left > s.best + 15;
      const lost = dt > 60 || s.metres > s.length * 3 + 1000 || left > s.length * 1.5 + 1000;
      if (passed || lost) { this.now = null; return null; }
      return { id: s.zone.id, average: secs > 3 ? (s.metres / secs) * 3.6 : (speed || 0) * 3.6, limit: s.zone.limit, left };
    }
    if (!(speed > 4)) return null;
    for (const z of sections) {
      const d = distance(here, z.from), before = this.near.get(z.id);
      if (d > 300) { this.near.delete(z.id); continue; }
      const out = distance(here, z.to);
      this.near.set(z.id, { d: Math.min(d, before ? before.d : Infinity), out });
      // Past the first gantry, and getting closer to the last one: driving the other way does not count.
      if (before && before.d < 60 && d >= before.d && out < before.out) {
        this.near.delete(z.id);
        this.now = { zone: z, start: time, t: time, at: here, metres: 0, length: distance(z.from, z.to), best: Infinity };
        return { id: z.id, average: speed * 3.6, limit: z.limit, left: out };
      }
    }
    return null;
  }
}
