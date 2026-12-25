// Keeping the screen on while navigating, and spending less battery.

// The screen lock is lost whenever the page is hidden, and some phones drop it in low power mode. It is asked
// for again each time the page is visible. Without it (home-screen apps before iOS 18.4) the caller is told once.
export function createScreenLock({ nav = globalThis.navigator, doc = globalThis.document, onUnavailable = () => {} } = {}) {
  let want = false, lock = null, asking = false, told = false;
  async function ask() {
    if (!want || lock || asking || doc.visibilityState !== 'visible') return;
    if (!nav.wakeLock) { fail(); return; }
    asking = true;
    try {
      const l = await nav.wakeLock.request('screen');
      if (!want) { l.release().catch(() => {}); return; }
      lock = l;
      l.addEventListener('release', () => { if (lock === l) lock = null; });
    } catch { if (doc.visibilityState === 'visible') fail(); } finally { asking = false; }
  }
  function fail() { if (!told) { told = true; onUnavailable(); } }
  doc.addEventListener('visibilitychange', ask);
  return {
    set(on) { want = on; if (on) return ask(); const l = lock; lock = null; if (l) l.release().catch(() => {}); return undefined; },
    check: ask, // call now and then: takes the lock back if the system dropped it
    get held() { return !!lock; },
  };
}

// Battery saver: 'on', 'off', or 'auto' (below 20 % and not charging; only browsers that tell, which iPhones do not).
export function createSaver({ setting, nav = globalThis.navigator, onChange = () => {} }) {
  let low = false, was = false;
  const active = () => { const m = setting(); return m === 'on' || (m === 'auto' && low); };
  const update = () => { const a = active(); if (a !== was) { was = a; onChange(a); } };
  if (nav.getBattery) {
    nav.getBattery().then((b) => {
      const read = () => { low = !b.charging && b.level <= 0.2; update(); };
      b.addEventListener('levelchange', read); b.addEventListener('chargingchange', read);
      read();
    }).catch(() => {});
  }
  return { get active() { return active(); }, update, knowsBattery: !!nav.getBattery };
}

// Whether the next picture is worth drawing: frames per second for what is going on.
export function frameGap({ moving, driving, saver }) {
  if (saver) return driving ? 1000 / 20 : 1000 / 10;
  return moving || driving ? 0 : 1000 / 20; // 0: every frame the screen can show
}

// One position watch that heals itself. Browsers stop it in the background and some never start it again,
// so it is renewed on return and when nothing has come for a while. Uses the precise (GPS) mode while `precise()`
// says so and the frugal one otherwise.
export function createWatcher({
  geo = globalThis.navigator && globalThis.navigator.geolocation, doc = globalThis.document, now = () => Date.now(),
  onFix, onError = () => {}, precise = () => true, silence = 25000,
}) {
  let id = null, on = false, high = true, last = 0, denied = false;
  function begin() {
    if (id !== null) geo.clearWatch(id);
    high = precise(); last = now(); denied = false;
    id = geo.watchPosition((p) => { last = now(); onFix(p); }, (e) => {
      if (e.code === 1) { denied = true; stop(); }
      onError(e);
    }, high ? { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 } : { enableHighAccuracy: false, maximumAge: 15000, timeout: 60000 });
  }
  function stop() { on = false; if (id !== null) geo.clearWatch(id); id = null; }
  // Coming back from the background: a fresh watch, and one question for right now.
  function wake() {
    if (!on || doc.visibilityState !== 'visible') return;
    begin();
    geo.getCurrentPosition((p) => { last = now(); onFix(p); }, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
  }
  doc.addEventListener('visibilitychange', wake);
  return {
    start() { if (on || !geo) return; on = true; begin(); },
    stop, wake,
    // Every second or so.
    tick(moving) {
      if (!on || doc.visibilityState !== 'visible') return;
      if (precise() !== high) { begin(); return; }
      if (now() - last > (moving ? silence : silence * 4)) begin();
    },
    get on() { return on; }, get high() { return high; }, get denied() { return denied; },
    get silentFor() { return last ? now() - last : Infinity; },
  };
}
