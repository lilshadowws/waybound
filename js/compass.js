// The phone's compass heading (the way you are facing), for drive mode when you are slow or stopped
// and GPS has no direction of travel. iPhone gives it as webkitCompassHeading and asks for permission
// from a tap; Android gives the absolute orientation event.

// Move a heading a fraction k of the way to a new one along the shorter way round the circle.
export function smoothHeading(prev, next, k) {
  if (prev === null || prev === undefined) return ((next % 360) + 360) % 360;
  let d = ((next - prev + 540) % 360) - 180;
  return (((prev + d * k) % 360) + 360) % 360;
}

// The way the back of the phone faces, from the orientation angles, correct whether the phone lies
// flat or is held upright (a plain 360 - alpha is only right when it lies flat).
export function tiltHeading(alpha, beta, gamma) {
  const r = Math.PI / 180, x = (beta || 0) * r, y = (gamma || 0) * r, z = (alpha || 0) * r;
  const cY = Math.cos(y), cZ = Math.cos(z), sX = Math.sin(x), sY = Math.sin(y), sZ = Math.sin(z);
  const vx = -cZ * sY - sZ * sX * cY, vy = -sZ * sY + cZ * sX * cY;
  if (Math.hypot(vx, vy) < 0.2) return (360 - (alpha || 0)) % 360; // lying flat: the back faces down, so use the top
  return ((Math.atan2(vx, vy) / r) + 360) % 360;
}

export class Compass {
  constructor(onChange) {
    this.heading = null; // degrees clockwise from north, smoothed; null until the first reading
    this.onChange = onChange;
    this.on = false;
    this.granted = false;
    this.lastEmit = 0;
    this.lastValue = null;
  }

  // Start listening. Android and desktop send readings freely. iPhone sends none until you allow it,
  // and the question can only be asked from a tap, so pass fromTap = true there.
  async enable(fromTap = false) {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return false;
    if (!this.on) {
      const handler = (e) => this.read(e);
      window.addEventListener('deviceorientationabsolute', handler, true);
      window.addEventListener('deviceorientation', handler, true);
      this.on = true;
    }
    const DOE = window.DeviceOrientationEvent;
    // Readings already arriving means iOS remembered an earlier "allow": do not ask again.
    if (this.heading !== null) this.granted = true;
    if (fromTap && !this.granted && typeof DOE.requestPermission === 'function') {
      try { this.granted = (await DOE.requestPermission()) === 'granted'; localStorage.setItem('wb.compassAllowed', '1'); } catch { /* not allowed now */ }
    }
    return this.on;
  }

  read(e) {
    let h = null;
    if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) h = e.webkitCompassHeading;
    else if (e.absolute && typeof e.alpha === 'number') h = tiltHeading(e.alpha, e.beta, e.gamma);
    if (h === null) return;
    h = (h + ((screen.orientation && screen.orientation.angle) || 0) + 360) % 360; // landscape
    this.heading = smoothHeading(this.heading, h, 0.25);
    const now = performance.now();
    if (now - this.lastEmit < 100) return;
    if (this.lastValue !== null && Math.abs(((this.heading - this.lastValue + 540) % 360) - 180) < 1.5) return;
    this.lastEmit = now; this.lastValue = this.heading;
    if (this.onChange) this.onChange(this.heading);
  }
}
