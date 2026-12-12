// The phone's compass heading (the way you are facing), for drive mode when you are slow or stopped
// and GPS has no direction of travel. iPhone gives it as webkitCompassHeading and asks for permission
// from a tap; Android gives the absolute orientation event.

// Move a heading a fraction k of the way to a new one along the shorter way round the circle.
export function smoothHeading(prev, next, k) {
  if (prev === null || prev === undefined) return ((next % 360) + 360) % 360;
  let d = ((next - prev + 540) % 360) - 180;
  return (((prev + d * k) % 360) + 360) % 360;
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
    if (fromTap && !this.granted && typeof DOE.requestPermission === 'function') {
      try { this.granted = (await DOE.requestPermission()) === 'granted'; } catch { /* not allowed now */ }
    }
    return this.on;
  }

  read(e) {
    let h = null;
    if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) h = e.webkitCompassHeading;
    else if (e.absolute && typeof e.alpha === 'number') h = (360 - e.alpha) % 360;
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
