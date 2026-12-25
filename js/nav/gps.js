// Cleans up the phone's position fixes before anything else sees them.
//
//  - Repeated and out-of-order fixes are dropped, and so are old ones the phone hands out from its cache
//    (common right after the app comes back from the background).
//  - A coarse Wi-Fi or mast fix (hundreds of metres) is ignored while good GPS fixes are arriving.
//  - A jump no vehicle could make is not believed until several fixes in a row agree on it.
//  - The rest is blended with where you should be by now (last position plus speed along the course), each
//    weighted by how sure it is, so a wobbly fix moves you little and a sharp one moves you fully. Because
//    the prediction moves with you, this does not lag behind at speed.
//
// Phone clocks and GPS clocks differ, so ages are measured against the freshest fix seen, not the clock.

const R = 6371008.8, RAD = Math.PI / 180;
const local = (a, b) => [(b[0] - a[0]) * RAD * R * Math.cos(a[1] * RAD), (b[1] - a[1]) * RAD * R];
const offset = (a, e, n) => [a[0] + e / (R * Math.cos(a[1] * RAD)) / RAD, a[1] + n / R / RAD];
const gap = (a, b) => { const [e, n] = local(a, b); return Math.hypot(e, n); };

export const GOOD_ACC = 25, FAIR_ACC = 60, COARSE_ACC = 100;
const MAX_AGE = 10000;     // ms: an older fix is not where you are now
const TOP_SPEED = 95;      // m/s (about 340 km/h, a fast train)
const FORGET = 30000;      // ms without a fix: start again from the next one

export class GpsFilter {
  constructor() { this.reset(); this.skew = null; }

  reset() {
    this.p = null;        // [lon, lat], filtered
    this.sd = 0;          // metres, how unsure we are of p
    this.t = 0;           // fix clock of the last accepted fix
    this.v = 0; this.course = null;
    this.goodAt = 0;      // fix clock of the last fix with fair accuracy
    this.odd = [];        // implausible fixes waiting for a second opinion
  }

  // Takes a GeolocationPosition. Returns { pos, reason }: pos is a cleaned position of the same shape, or null.
  push(raw, now = Date.now()) {
    const c = raw && raw.coords;
    if (!c || !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude) || (c.latitude === 0 && c.longitude === 0)) return { pos: null, reason: 'invalid' };
    const t = Number.isFinite(raw.timestamp) && raw.timestamp > 0 ? raw.timestamp : now;
    const skew = now - t;
    if (this.skew === null || skew < this.skew || skew - this.skew > 6 * 3600e3) this.skew = skew;
    if (skew - this.skew > MAX_AGE) return { pos: null, reason: 'old' };
    if (this.t && t <= this.t && this.t - t < 3600e3) return { pos: null, reason: 'repeat' };

    const acc = Number.isFinite(c.accuracy) && c.accuracy > 0 ? c.accuracy : 999;
    const here = [c.longitude, c.latitude];
    const speed = Number.isFinite(c.speed) && c.speed >= 0 && acc <= COARSE_ACC ? Math.min(c.speed, TOP_SPEED) : null;
    const course = Number.isFinite(c.heading) && (speed === null || speed > 1) ? c.heading : null;

    if (this.p && Math.abs(t - this.t) > FORGET) this.reset();
    if (acc > COARSE_ACC && this.goodAt && t - this.goodAt < 15000) return { pos: null, reason: 'coarse' };

    if (this.p) {
      const dt = Math.max(0.05, (t - this.t) / 1000);
      const reach = Math.max(this.v * 1.5 + 12, 20) * dt + (acc + this.sd) * 1.5 + 10;
      if (gap(this.p, here) > Math.min(reach, TOP_SPEED * dt + (acc + this.sd) * 1.5 + 10)) {
        // Believed once three in a row lie on one plausible track of their own.
        const last = this.odd[this.odd.length - 1];
        if (last && gap(last.here, here) > TOP_SPEED * Math.max(0.05, (t - last.t) / 1000) + last.acc + acc) this.odd = [];
        this.odd.push({ here, t, acc });
        if (this.odd.length < 3) return { pos: null, reason: 'jump' };
        this.reset();
      }
    }
    this.odd = [];

    let p = here, sd = acc;
    if (this.p) {
      const dt = Math.max(0.05, (t - this.t) / 1000);
      const v = speed ?? this.v, dir = course ?? this.course;
      const guess = v > 0.8 && dir !== null ? offset(this.p, Math.sin(dir * RAD) * v * dt, Math.cos(dir * RAD) * v * dt) : this.p;
      // Growing doubt: a little when speed and course are known, a lot when they are not.
      const drift = (speed !== null && (v <= 0.8 || dir !== null) ? 1.2 + v * 0.08 : 6) * dt;
      const pv = this.sd * this.sd + drift * drift, mv = acc * acc;
      const k = pv / (pv + mv);
      const [e, n] = local(guess, here);
      p = offset(guess, e * k, n * k);
      sd = Math.sqrt((1 - k) * pv);
    }
    this.p = p; this.sd = Math.max(sd, 2); this.t = t;
    if (acc <= FAIR_ACC) this.goodAt = t;
    this.v = speed ?? this.v * 0.8;
    if (course !== null) this.course = course;

    return {
      reason: 'ok',
      pos: {
        timestamp: t,
        coords: {
          longitude: p[0], latitude: p[1], accuracy: acc, speed: c.speed ?? null, heading: c.heading ?? null,
          altitude: c.altitude ?? null, altitudeAccuracy: c.altitudeAccuracy ?? null,
        },
      },
    };
  }
}

// How good the signal is, in one word: 'none' (no fix yet), 'good', 'fair', 'weak' or 'lost'.
// Phones send nothing while they lie still, so silence only counts as lost after a while unless you were moving.
export function signalState({ accuracy, sinceFix, speed }) {
  if (accuracy === null || accuracy === undefined) return 'none';
  if (sinceFix > (speed > 4 ? 6000 : 60000)) return 'lost';
  return accuracy <= GOOD_ACC ? 'good' : accuracy <= FAIR_ACC ? 'fair' : 'weak';
}

// Keeps the position moving along the planned route when the signal drops at speed (a tunnel).
// It only starts from real driving speed: a phone also goes quiet when you stop, and then you were slow
// in the last fix. It gives up after a while, because the guess gets worse with every second.
export const COAST = { minSpeed: 7, after: 2500, maxTime: 120000, maxDistance: 4000 };
export class Coaster {
  constructor(cfg = COAST) { this.cfg = cfg; this.stop(); }
  stop() { this.from = null; }
  get active() { return !!(this.from && this.from.on); }
  // A real fix, matched to the route.
  fix(along, speed, now, onRoute = true) {
    this.from = onRoute && speed >= this.cfg.minSpeed ? { along, speed, at: now, tick: now, on: false } : null;
  }
  // About once a second. Returns the estimated metres along the route, or null when not coasting.
  tick(now) {
    const f = this.from;
    if (!f) return null;
    if (now - f.tick > 5000) { this.stop(); return null; } // the page was asleep: we do not know what happened meanwhile
    f.tick = now;
    const dt = now - f.at;
    if (dt < this.cfg.after) return null;
    const d = f.speed * dt / 1000;
    if (dt > this.cfg.maxTime || d > this.cfg.maxDistance) { this.stop(); return null; }
    f.on = true;
    return f.along + d;
  }
}
