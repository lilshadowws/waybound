// Smooth movement for the "you" marker and the follow camera.
//
// GPS fixes arrive about once a second. Drawing each one as it comes makes the
// marker and the map jump forward in steps. Instead every frame we work out
// where you should be by now (the last fix plus your speed along your course)
// and glide the drawn position towards it, so the motion is constant and the
// small corrections when a new fix arrives are blended in, never snapped.

const R = 6371008.8;
const RAD = Math.PI / 180;

// Metres east/north of `a` to `b`, and back.
function toLocal(a, b) {
  const k = Math.cos(a[1] * RAD);
  return [(b[0] - a[0]) * RAD * R * k, (b[1] - a[1]) * RAD * R];
}
function fromLocal(a, e, n) {
  const k = Math.cos(a[1] * RAD);
  return [a[0] + e / (R * k) / RAD, a[1] + n / R / RAD];
}

export const angleDiff = (from, to) => ((to - from + 540) % 360) - 180; // shortest signed turn, -180..180
export const turnToward = (from, to, f) => (from + angleDiff(from, to) * f + 360) % 360;

export class Glide {
  constructor({ tau = 0.45, tauCourse = 0.35, horizon = 2.2, snap = 120 } = {}) {
    this.tau = tau; this.tauCourse = tauCourse; this.horizon = horizon; this.snap = snap;
    this.fixPos = null; this.fixTime = 0; this.speed = 0; this.course = null;
    this.pos = null; this.shownCourse = null; this.last = 0;
  }

  // A new GPS fix. `t` is in seconds.
  fix(lngLat, speed, course, t) {
    this.fixPos = lngLat; this.fixTime = t;
    this.speed = Number.isFinite(speed) && speed > 0.8 ? speed : 0; // standing still: no drift
    if (Number.isFinite(course)) this.course = course;
    if (!this.pos) { this.pos = lngLat.slice(); this.shownCourse = this.course ?? 0; this.last = t; }
  }

  // Where you should be at time t.
  predicted(t) {
    if (!this.fixPos) return null;
    const dt = Math.min(Math.max(0, t - this.fixTime), this.horizon);
    if (!this.speed || this.course === null) return this.fixPos;
    const d = this.speed * dt, th = this.course * RAD;
    return fromLocal(this.fixPos, Math.sin(th) * d, Math.cos(th) * d);
  }

  // Advance to time t (seconds); returns { pos, course } to draw.
  step(t) {
    if (!this.fixPos) return null;
    const dt = Math.max(0, Math.min(t - this.last, 0.25));
    this.last = t;
    const target = this.predicted(t);
    const [e, n] = toLocal(this.pos, target);
    if (Math.hypot(e, n) > this.snap) this.pos = target.slice(); // teleported: no long glide across town
    else {
      const a = 1 - Math.exp(-dt / this.tau);
      this.pos = fromLocal(this.pos, e * a, n * a);
    }
    if (this.course !== null) this.shownCourse = turnToward(this.shownCourse ?? this.course, this.course, 1 - Math.exp(-dt / this.tauCourse));
    return { pos: this.pos, course: this.shownCourse };
  }
}

// Eases the camera's bearing, pitch, zoom and top padding towards targets.
export class CameraEase {
  constructor(tau = 0.7) { this.tau = tau; this.cur = null; this.target = null; }
  setTarget(t) { this.target = t; if (!this.cur) this.cur = { ...t }; }
  // `from` seeds the first frame from the map's current camera.
  seed(from) { this.cur = { ...from }; }
  step(dt) {
    if (!this.target || !this.cur) return null;
    const a = 1 - Math.exp(-Math.min(dt, 0.25) / this.tau);
    const c = this.cur, t = this.target;
    c.bearing = turnToward(c.bearing, t.bearing, a);
    c.pitch += (t.pitch - c.pitch) * a;
    c.zoom += (t.zoom - c.zoom) * a;
    c.top += (t.top - c.top) * a;
    return c;
  }
}
