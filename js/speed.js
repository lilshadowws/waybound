// Speed from GPS, robust against the ways phone location goes wrong:
//  - GPS jitter while standing still (positions wander a few metres every second)
//  - coarse Wi-Fi/cell fixes mixed in (accuracy 50 m+), which make huge jumps
//  - the device's own speed being missing (null or -1, common on iOS for the
//    first fixes and for coarse fixes)
//  - fixes stopping altogether (iOS sends nothing while you stand still, and
//    nothing in a tunnel), which used to freeze the last speed on screen
//
// Rules:
//  - Prefer the device's Doppler speed (coords.speed). It is far more accurate
//    than position differences, but only trust it on reasonably accurate fixes.
//  - Otherwise derive speed from the last 5 to 8 s of good fixes (averaging the
//    older and newer halves), and treat movement smaller than the GPS error
//    as standing still.
//  - Reject impossible values (over 300 km/h or acceleration over 12 m/s²).
//  - Smooth lightly, snap to 0 below about 2 km/h.
//  - If no fix arrives for 4 s, ease the speed towards 0 (phones often stop
//    sending fixes while you stand still).

const MAX_SPEED = 85;   // m/s, about 300 km/h
const MAX_ACCEL = 12;   // m/s² between readings
const GOOD_ACC = 35;    // metres: fixes worse than this don't drive the speed
const STOP = 0.6;       // m/s, about 2 km/h: shown as 0

const rad = Math.PI / 180;
function dist(a, b) {
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6371008.8;
}

export class SpeedTracker {
  constructor() {
    this.fixes = [];      // recent good fixes { t, lat, lon, acc }
    this.speed = null;    // m/s, smoothed; null = unknown
    this.lastFix = 0;     // time of the last fix (ms, fix clock)
    this.lastWall = 0;    // wall clock when the last fix arrived
    this.lastEst = 0;     // wall clock of the last usable speed estimate
    this.source = null;   // 'device' | 'derived'
  }

  // Feed a GeolocationPosition (or anything shaped like one). Returns the speed.
  update(pos, now = Date.now()) {
    const c = pos.coords;
    const t = pos.timestamp || now;
    if (t <= this.lastFix) return this.speed; // cached or out-of-order fix
    const acc = Number.isFinite(c.accuracy) ? c.accuracy : 999;
    const fix = { t, lat: c.latitude, lon: c.longitude, acc };
    const dtSinceLast = this.lastFix ? (t - this.lastFix) / 1000 : null;
    this.lastFix = t;
    this.lastWall = now;

    let raw = null;
    const device = Number.isFinite(c.speed) && c.speed >= 0 ? c.speed : null;
    if (device !== null && acc <= 2 * GOOD_ACC) {
      raw = device;
      this.source = 'device';
    }

    if (acc <= GOOD_ACC) {
      this.fixes.push(fix);
      while (this.fixes.length && t - this.fixes[0].t > 8000) this.fixes.shift();
    }

    if (raw === null && acc <= GOOD_ACC && this.fixes.length >= 6 && t - this.fixes[0].t >= 5000) {
      // Compare the average position of the older half of the window with the
      // newer half: averaging cancels most of the GPS jitter.
      const half = Math.floor(this.fixes.length / 2);
      const avg = (arr) => ({
        t: arr.reduce((s, f) => s + f.t, 0) / arr.length,
        lat: arr.reduce((s, f) => s + f.lat, 0) / arr.length,
        lon: arr.reduce((s, f) => s + f.lon, 0) / arr.length,
        acc: arr.reduce((s, f) => s + f.acc, 0) / arr.length,
      });
      const a = avg(this.fixes.slice(0, half));
      const b = avg(this.fixes.slice(half));
      const dt = (b.t - a.t) / 1000;
      const d = dist(a, b);
      // Expected wander of the averaged positions when standing still.
      const noise = ((a.acc + b.acc) / 2) * 1.8 / Math.sqrt(half);
      raw = d < noise ? 0 : (d - noise * 0.5) / dt;
      this.source = 'derived';
    }

    if (raw === null) return this.speed;
    this.lastEst = now;
    if (raw > MAX_SPEED) return this.speed;
    if (this.speed !== null && dtSinceLast && dtSinceLast > 0) {
      const accel = Math.abs(raw - this.speed) / dtSinceLast;
      if (accel > MAX_ACCEL && this.source === 'derived') return this.speed;
    }

    // A first derived reading starts from 0 rather than trusting one estimate.
    if (this.speed === null) this.speed = this.source === 'device' ? raw : raw * 0.45;
    else {
      // Device speed is already good: follow it closely. Derived speed is noisier.
      const k = this.source === 'device' ? 0.7 : 0.45;
      this.speed = this.speed + (raw - this.speed) * k;
    }
    if (this.speed < STOP) this.speed = 0;
    return this.speed;
  }

  // Call about once a second. Handles fixes that stop arriving.
  tick(now = Date.now()) {
    if (this.speed === null || !this.lastEst) return this.speed;
    // Ease towards 0 when fixes stop for 4 s, or when there has been no usable
    // estimate (only coarse fixes) for 10 s.
    const noFix = (now - this.lastWall) / 1000;
    const noEst = (now - this.lastEst) / 1000;
    if (noFix > 4 || noEst > 10) {
      this.speed *= 0.5;
      if (this.speed < STOP) this.speed = 0;
    }
    return this.speed;
  }
}
