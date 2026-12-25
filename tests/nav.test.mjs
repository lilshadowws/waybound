// GPS cleaning, route matching, announcements, trip storage, power and alert rules (js/nav/).
import assert from 'node:assert/strict';
import { GpsFilter, Coaster, signalState } from '../js/nav/gps.js';
import { matchRoute, nearestBetween, indexAt, pointAt, OffRoute, Backoff } from '../js/nav/match.js';
import { realSteps, stepStarts, marksFor, dueMark, secondsLeft } from '../js/nav/guide.js';
import { createTripStore, MAX_AGE, AUTO_AGE } from '../js/nav/trip.js';
import { createScreenLock, createSaver, createWatcher, frameGap } from '../js/nav/power.js';
import { OverSpeed, SectionControl } from '../js/nav/alerts.js';
import { cumulative, distance } from '../js/geo.js';
import { instructionThen } from '../js/voice.js';

const O = [16.35, 48.2], K = 111320 * Math.cos(48.2 * Math.PI / 180);
const at = (e, n = 0) => [O[0] + e / K, O[1] + n / 110540];
const fix = (e, n, t, o = {}) => ({ timestamp: t, coords: { longitude: at(e, n)[0], latitude: at(e, n)[1], accuracy: 8, speed: null, heading: null, ...o } });
const off = (p, e, n = 0) => distance([p.coords.longitude, p.coords.latitude], at(e, n));
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };

// ---- GPS filter ----
{ // driving at 30 m/s with noise: closer to the truth than the raw fixes, and not lagging behind
  const g = new GpsFilter(); let raw = 0, clean = 0, lag = 0;
  for (let i = 0; i < 60; i++) {
    const e = 30 * i, ne = rnd() * 12, nn = rnd() * 12;
    const { pos } = g.push(fix(e + ne, nn, 1000 * i + 1, { accuracy: 12, speed: 30, heading: 90 }), 1000 * i + 1);
    if (i > 5) { raw += Math.hypot(ne, nn); clean += off(pos, e); lag += (pos.coords.longitude - at(e)[0]) * K; }
  }
  assert.ok(clean < raw * 0.7, `cleaner: ${clean} < ${raw}`);
  assert.ok(Math.abs(lag / 54) < 3, `no lag: ${lag / 54}`);
}
{ // one impossible jump is ignored, three that agree are believed
  const g = new GpsFilter();
  for (let i = 0; i < 5; i++) g.push(fix(10 * i, 0, 1000 * i + 1, { speed: 10, heading: 90 }), 1000 * i + 1);
  assert.equal(g.push(fix(5000, 0, 5001), 5001).reason, 'jump');
  assert.equal(g.push(fix(60, 0, 6001, { speed: 10, heading: 90 }), 6001).reason, 'ok');
  assert.equal(g.push(fix(5000, 0, 7001), 7001).reason, 'jump');
  assert.equal(g.push(fix(5010, 0, 8001), 8001).reason, 'jump');
  const r = g.push(fix(5020, 0, 9001), 9001); assert.equal(r.reason, 'ok'); assert.ok(off(r.pos, 5020) < 1);
}
{ // coarse, repeated, old and broken fixes
  const g = new GpsFilter();
  assert.ok(g.push(fix(0, 0, 100000, { accuracy: 900 }), 100000).pos, 'a coarse fix is better than none at the start');
  g.push(fix(0, 0, 101000), 101000);
  assert.equal(g.push(fix(300, 0, 102000, { accuracy: 800 }), 102000).reason, 'coarse');
  assert.equal(g.push(fix(0, 0, 101000), 102500).reason, 'repeat');
  assert.equal(g.push(fix(0, 0, 103000), 140000).reason, 'old');
  assert.ok(g.push(fix(0, 0, 118000, { accuracy: 800 }), 118000).pos, 'GPS gone for 17 s: the coarse one counts');
  assert.equal(g.push({ coords: { latitude: NaN, longitude: 1 } }).reason, 'invalid');
  assert.equal(g.push(fix(0, 0, 0 , {}) && { timestamp: 1, coords: { latitude: 0, longitude: 0, accuracy: 5 } }).reason, 'invalid');
}
{ // a phone clock three minutes off does not make every fix old
  const g = new GpsFilter();
  for (let i = 0; i < 5; i++) assert.equal(g.push(fix(i, 0, 1e6 + i * 1000), 1e6 + 180000 + i * 1000).reason, 'ok');
}
{ // standing still: the noise is damped
  const g = new GpsFilter(); let last, most = 0;
  for (let i = 0; i < 60; i++) { const { pos } = g.push(fix(rnd() * 15, rnd() * 15, 1000 * i + 1, { accuracy: 15, speed: 0 }), 1000 * i + 1); if (i > 20) most = Math.max(most, off(pos, 0)); last = pos; }
  assert.ok(most < 6, `wander ${most}`); assert.ok(last);
}
assert.equal(signalState({ accuracy: null }), 'none');
assert.equal(signalState({ accuracy: 10, sinceFix: 1000, speed: 20 }), 'good');
assert.equal(signalState({ accuracy: 10, sinceFix: 8000, speed: 20 }), 'lost');
assert.equal(signalState({ accuracy: 10, sinceFix: 30000, speed: 0 }), 'good');
assert.equal(signalState({ accuracy: 90, sinceFix: 0, speed: 0 }), 'weak');

// ---- tunnel ----
{
  const c = new Coaster(); c.fix(1000, 25, 0);
  assert.equal(c.tick(1000), null); assert.equal(c.tick(2000), null);
  assert.equal(c.tick(3000), 1075); assert.ok(c.active);
  for (let t = 4000; t <= 120000; t += 1000) c.tick(t);
  assert.equal(c.tick(121000), null); assert.ok(!c.active, 'gives up');
  c.fix(1000, 3, 0); assert.equal(c.tick(3000), null, 'slow: you stopped, that is why it is quiet');
  c.fix(1000, 25, 0); assert.equal(c.tick(60000), null, 'the page slept'); assert.equal(c.tick(61000), null);
  c.fix(1000, 25, 0, false); assert.equal(c.tick(3000), null);
}

// ---- matching ----
{ // out 1000 m east, back on the other carriageway 12 m north
  const coords = []; for (let e = 0; e <= 1000; e += 50) coords.push(at(e)); for (let e = 1000; e >= 0; e -= 50) coords.push(at(e, 12));
  const cum = cumulative(coords);
  const back = matchRoute(coords, cum, at(500, 5), { course: 270, speed: 15 });
  assert.ok(back.along > 1400, 'heading picks the carriageway');
  assert.ok(matchRoute(coords, cum, at(500, 7), { course: 90, speed: 15 }).along < 600);
  assert.ok(matchRoute(coords, cum, at(500, 7), { last: 480, room: 150 }).along < 600, 'standing: where you were decides');
  const i = indexAt(cum, 520); assert.equal(i, 10);
  assert.ok(Math.abs(nearestBetween(coords, cum, at(520, 3), i - 2, i + 3).along - 520) < 1);
  const p = pointAt(coords, cum, 520); assert.ok(distance(p.pos, at(520)) < 1); assert.ok(Math.abs(p.course - 90) < 0.5);
  assert.ok(distance(pointAt(coords, cum, 1e9).pos, coords[coords.length - 1]) < 1);
}
{
  const o = new OffRoute();
  assert.deepEqual([60, 60, 60].map((dist) => o.update({ dist, turn: 0 })), ['maybe', 'maybe', 'off']);
  o.reset(); o.update({ dist: 60, turn: 0 }); assert.equal(o.update({ dist: 5, turn: 0 }), 'on');
  assert.equal([90, 90].map((dist) => o.update({ dist, turn: 0 }))[1], 'off', 'far off: sooner');
  o.reset(); for (let k = 0; k < 9; k++) assert.equal(o.update({ dist: 60, turn: 0, accuracy: 60 }), 'on', 'weak GPS is no reason');
  for (let k = 0; k < 9; k++) assert.notEqual(o.update({ dist: 900, turn: 0, accuracy: 400 }), 'off');
  o.reset(); const w = Array.from({ length: 5 }, () => o.update({ dist: 3, turn: 178, speed: 14 })); assert.equal(w[4], 'off', 'driving against the route');
  o.reset(); for (let k = 0; k < 9; k++) assert.equal(o.update({ dist: 3, turn: 178, speed: 1 }), 'on');
  const b = new Backoff(); assert.ok(b.ready(0)); b.fail(0); assert.ok(!b.ready(3999)); assert.ok(b.ready(4000)); b.fail(4000); assert.ok(!b.ready(11999)); for (let k = 0; k < 9; k++) b.fail(0); assert.ok(b.ready(60000));
}

// ---- announcements ----
{
  const S = (type, modifier, d, name = 'A') => ({ maneuver: { type, modifier }, distance: d, duration: d / 10, name });
  const st = realSteps([S('depart', 'left', 100), S('new name', 'straight', 200), S('turn', 'right', 50), S('continue', 'left', 30), S('arrive', undefined, 0)]);
  assert.deepEqual(st.map((x) => x.maneuver.type), ['depart', 'turn', 'continue', 'arrive']); assert.equal(st[0].distance, 300);
  assert.deepEqual(marksFor('car', 36), [2000, 550, 160]); assert.deepEqual(marksFor('car', 8), [600, 200, 40]);
  // a drive towards a turn at changing speed: each level once, in order
  let said = -1; const heard = [];
  for (let d = 3000, v = 36; d > 0; d -= v) { if (d < 900) v = 14; const m = dueMark(marksFor('car', v), d, said); if (m !== null) { said = m; heard.push(m); } }
  assert.deepEqual(heard, [0, 1, 2]);
  assert.equal(dueMark([600, 200, 40], 30, -1), 2, 'a short street: only the last call');
  assert.equal(secondsLeft(st, [0, 300, 350, 380], 380, 0, 150, 38), 23);
  assert.equal(secondsLeft([{ duration: 0 }], [0], 100, 0, 50, 20), 10);
  assert.equal(instructionThen(S('turn', 'right', 0, 'Main Street'), S('turn', 'left', 0, ''), 'en-US', null), 'Turn right onto Main Street, then turn left');
  assert.match(instructionThen(S('turn', 'right', 0, ''), S('turn', 'left', 0, ''), 'de-DE', 200), /^In 200 Metern rechts abbiegen, dann links abbiegen$/);
}

{ // lengths from the router 2 % off: the turn still lies at the corner; a wild location is not believed
  const coords = [at(0), at(3000), at(3000, 2000)], cum = cumulative(coords);
  const S = (distance, location) => ({ distance, maneuver: { location } });
  const s = stepStarts(coords, cum, [S(3060, at(0)), S(1980, at(3000)), S(0, at(3000, 2000))]);
  assert.ok(Math.abs(s[1] - cum[1]) < 1 && Math.abs(s[2] - cum[2]) < 1, s.join());
  assert.ok(Math.abs(stepStarts(coords, cum, [S(3000, at(0)), S(2000, at(9000)), S(0, null)])[1] - cum[1]) < 30);
}

// ---- trip storage ----
{
  const m = new Map(); const st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  let t = 1e12; const now = () => t;
  const nav = (id = 'r1') => ({ id, mode: 'car', progress: { along: 700 }, dest: { title: 'Home', coord: at(900) }, custom: null, route: { mode: 'car', duration: 60, distance: 900, geometry: [at(0), at(900)], steps: [{ distance: 900, duration: 60, name: 'A', maneuver: { type: 'depart', location: at(0) }, geometry: 'dropped', intersections: [{ lanes: [{ valid: true, indications: ['left'] }], bearings: [1] }] }, { distance: 0, maneuver: { type: 'arrive' } }] } });
  const n = nav(); createTripStore(st, now).save(n); n.progress.along = 750.4; const a = createTripStore(st, now); a.save(n); n.progress.along = 800; a.touch(n);
  t += 60000; let x = createTripStore(st, now).load();
  assert.equal(x.along, 800); assert.equal(x.auto, true); assert.equal(x.dest.title, 'Home');
  assert.deepEqual(x.route.steps[0].intersections, [{ lanes: [{ valid: true, indications: ['left'] }] }]); assert.equal(x.route.steps[0].geometry, undefined);
  createTripStore(st, now).load(); assert.equal(createTripStore(st, now).load().auto, false, 'a crash loop asks first');
  t += AUTO_AGE + 1; assert.equal(createTripStore(st, now).load().auto, false);
  t += MAX_AGE; assert.equal(createTripStore(st, now).load(), null); assert.equal(m.size, 0);
  m.set('wb.trip', '{broken'); assert.equal(createTripStore(st, now).load(), null);
  // a train trip gets its times back, and is dropped once it has arrived
  const tr = nav(); tr.mode = 'transit'; tr.route = { ...tr.route, mode: 'transit', steps: [], start: new Date(t), end: new Date(t + 3600e3), legs: [{ mode: 'BUS', start: new Date(t), end: new Date(t + 3600e3), geometry: [at(0)], walkNav: { huge: 1 } }] };
  createTripStore(st, now).save(tr); x = createTripStore(st, now).load();
  assert.ok(x.route.legs[0].end instanceof Date); assert.equal(x.route.legs[0].walkNav, undefined);
  t += 3601e3; assert.equal(createTripStore(st, now).load(), null);
  const full = createTripStore({ ...st, setItem() { throw new Error('quota'); } }, now); assert.equal(full.save(nav()), false); assert.equal(full.touch(nav()), false);
}

// ---- screen, battery, position watch ----
const doc = () => { const l = []; return { visibilityState: 'visible', addEventListener: (e, f) => l.push(f), fire() { l.forEach((f) => f()); } }; };
{
  const d = doc(); let locks = 0, release;
  const nav = { wakeLock: { request: async () => { locks++; return { addEventListener: (e, f) => { release = f; }, release: async () => {} }; } } };
  const s = createScreenLock({ nav, doc: d }); await s.set(true); assert.ok(s.held);
  d.visibilityState = 'hidden'; release(); assert.ok(!s.held); await s.check(); assert.equal(locks, 1, 'not while hidden');
  d.visibilityState = 'visible'; d.fire(); await 0; await 0; assert.equal(locks, 2); assert.ok(s.held); s.set(false); assert.ok(!s.held);
  let told = 0; const none = createScreenLock({ nav: {}, doc: d, onUnavailable: () => told++ }); await none.set(true); await none.check(); assert.equal(told, 1);
}
{
  const b = { charging: false, level: 0.5, f: [], addEventListener(e, f) { this.f.push(f); } }; let mode = 'auto'; const seen = [];
  const s = createSaver({ setting: () => mode, nav: { getBattery: async () => b }, onChange: (x) => seen.push(x) });
  await 0; await 0; assert.equal(s.active, false); b.level = 0.15; b.f[0](); assert.equal(s.active, true); b.charging = true; b.f[1](); assert.equal(s.active, false);
  mode = 'on'; s.update(); assert.deepEqual(seen, [true, false, true]);
  assert.equal(createSaver({ setting: () => 'auto', nav: {} }).active, false);
  assert.equal(frameGap({ moving: true, driving: true, saver: false }), 0); assert.ok(frameGap({ moving: true, driving: true, saver: true }) >= 50);
}
{
  let id = 0, t = 0, precise = true; const calls = [], cleared = []; let cb, bad; const d = doc(); const got = [];
  const geo = { watchPosition: (f, e, o) => { cb = f; bad = e; calls.push(o.enableHighAccuracy); return ++id; }, clearWatch: (x) => cleared.push(x), getCurrentPosition: (f) => f('now') };
  const w = createWatcher({ geo, doc: d, now: () => t, onFix: (p) => got.push(p), precise: () => precise });
  w.start(); w.start(); assert.equal(calls.length, 1); cb('a');
  t = 20000; w.tick(true); assert.equal(calls.length, 1); t = 26000; w.tick(true); assert.equal(calls.length, 2, 'silent while moving: renewed'); assert.deepEqual(cleared, [1]);
  t = 60000; w.tick(false); assert.equal(calls.length, 2, 'silent while resting is normal');
  precise = false; w.tick(false); assert.deepEqual(calls, [true, true, false]);
  precise = true; d.fire(); assert.equal(calls.length, 4); assert.equal(got.at(-1), 'now');
  d.visibilityState = 'hidden'; t += 1e6; w.tick(true); assert.equal(calls.length, 4);
  d.visibilityState = 'visible'; bad({ code: 1 }); assert.ok(w.denied && !w.on); w.start(); assert.equal(calls.length, 5, 'allowed again');
}

// ---- alerts ----
{
  const o = new OverSpeed(); const u = (kmh, t, x = {}) => o.update({ kmh, limit: 50, tolerance: 5, ...x }, t);
  assert.equal(u(54, 0), false); assert.equal(u(60, 1000), false); assert.equal(u(60, 2000), false); assert.equal(u(60, 3000), true);
  assert.equal(u(60, 20000), false); assert.equal(u(60, 63000), true, 'again after a minute');
  assert.equal(u(45, 64000), false); u(60, 65000); assert.equal(u(60, 67000), true, 'slowed down and sped up again');
  assert.equal(u(60, 1e6, { limit: 100 }), false);
  u(60, 1e6 + 1000); assert.equal(u(60, 1e6 + 4000), false, 'a lower limit has just begun'); assert.equal(u(60, 1e6 + 6100), true);
  o.reset(); for (let t = 0; t < 9000; t += 1000) assert.equal(u(90, t, { sure: false }), false);
}
{
  const zone = [{ id: 'z', from: at(500), to: at(2500), limit: 80 }]; const s = new SectionControl(); let last = null, inside = 0;
  for (let e = 0, t = 0; e <= 3000; e += 25, t += 1000) { const r = s.update(zone, at(e), 25, t); if (r) { last = r; inside++; } }
  assert.ok(Math.abs(last.average - 90) < 2, `average ${last.average}`); assert.ok(inside > 70 && inside < 85, `inside ${inside}`); assert.equal(s.now, null);
  const back = new SectionControl(); for (let e = 3000, t = 0; e >= 0; e -= 25, t += 1000) assert.equal(back.update(zone, at(e), 25, t), null, 'other direction');
}
console.log('nav: all passed');
