import assert from 'node:assert/strict';

// Minimal browser stand-ins so the module loads in Node.
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), get length() { return store.size; }, key: (i) => [...store.keys()][i] };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, style: {} }) };

const lat = 48.2, lon = 16.35;
const camLon = lon + 0.02; // a camera east of the start
let fetches = 0;
globalThis.fetch = async () => { fetches++; return { ok: true, json: async () => ({ elements: [
  { type: 'node', id: 1, lat, lon: camLon, tags: { highway: 'speed_camera' } },
  { type: 'node', id: 2, lat, lon: camLon + 0.0003, tags: { enforcement: 'maxspeed' } },
] }) }; };

let skew = 0; const realNow = Date.now; Date.now = () => realNow() + skew;
const hz = await import('../js/hazards.js');
assert.equal(hz.cameraDirection('90'), 90);
assert.equal(hz.cameraDirection('NE'), 45);
assert.equal(hz.cameraDirection('forward'), null);

let beeps = 0;
hz.setup({ on() {}, getSource: () => null, getLayer: () => null, hasImage: () => true, addImage() {}, addSource() {}, addLayer() {}, setLayoutProperty() {} }, {
  ui: { banner() {}, clear() {}, beep() { beeps++; }, speak() {}, details() {} },
  enabled: () => true, osmEnabled: () => true,
});
const k = 111320 * Math.cos(lat * Math.PI / 180);
const at = (metresBefore) => [camLon - metresBefore / k, lat];
const step = (m, kmh) => hz.check({ here: at(m), course: 90, speed: kmh / 3.6, nav: null });

await hz.loadOsm(at(2000), { force: true });
assert.equal(hz.count(), 2);

// 60 km/h: nothing at 300 m, the alert at 250 m
step(300, 60); assert.equal(beeps, 0);
step(245, 60); assert.equal(beeps, 1);
// then no more alerts while you drive towards it and past it, even with two entries 20 m apart
for (let m = 240; m > -100; m -= 20) step(m, 60);
assert.equal(beeps, 1);
// still near it (a queue), minutes later: still only one
step(50, 10); step(40, 30); step(30, 30);
assert.equal(beeps, 1);
// well past and driving away: forgotten; a second approach warns again
step(-900, 60);
skew += 10 * 60e3; // ten minutes later
step(245, 60);
assert.equal(beeps, 2);
// above 65 km/h the distance grows with speed: 100 km/h is 30 s = about 833 m
beeps = 0; skew += 10 * 60e3;
step(-1500, 100); step(1200, 100); assert.equal(beeps, 0);
step(800, 100); assert.equal(beeps, 1);

// ---- relations: direction of travel, section control ----
const P = (m) => ({ lat, lon: camLon + m / k });
const parsed = hz.parseCameras([
  { type: 'node', id: 1, ...P(0), tags: { highway: 'speed_camera', direction: '270' } },
  { type: 'node', id: 2, ...P(500), tags: { highway: 'speed_camera', direction: '0' } },
  { type: 'relation', id: 9, tags: { type: 'enforcement', enforcement: 'maxspeed', maxspeed: '70' }, members: [{ type: 'node', ref: 1, role: 'device', ...P(0) }, { type: 'node', ref: 5, role: 'from', ...P(-200) }] },
  { type: 'relation', id: 10, tags: { type: 'enforcement', enforcement: 'average_speed', maxspeed: '50 mph' }, members: [{ type: 'node', ref: 6, role: 'from', ...P(1000) }, { type: 'node', ref: 7, role: 'to', ...P(4000) }] },
  { type: 'relation', id: 11, tags: { type: 'enforcement', enforcement: 'maxspeed' }, members: [{ type: 'node', ref: 8, role: 'device', ...P(9000) }] },
]);
assert.equal(parsed.cams.length, 3);
const [one, two] = parsed.cams;
assert.equal(one.dir, 90, 'checked coming from the west'); assert.equal(one.maxspeed, '70');
assert.equal(hz.facesYou(one, 90), true, 'it looks at you, and it is for you');
assert.equal(hz.facesYou(one, 270), false, 'the other direction stays quiet');
assert.equal(two.dir, null); assert.equal(hz.facesYou(two, 180), true); assert.equal(hz.facesYou(two, 5), true); assert.equal(hz.facesYou(two, 90), false, 'looks across your road');
assert.deepEqual(parsed.sections.map((x) => [x.id, x.limit]), [['sec10', 80]]);
assert.equal(hz.speedOf('70'), 70); assert.equal(hz.speedOf('signals'), null);

// ---- alerts from the party, warning distance ----
const n0 = hz.count();
assert.equal(hz.receive({ type: 'police', lat: 47, lon: 15 }, 'Kim'), true);
assert.equal(hz.receive({ type: 'police', lat: 47.0002, lon: 15 }, 'Lee'), false, 'the same one again');
assert.equal(hz.receive({ type: 'dragon', lat: 47, lon: 15 }), false);
assert.equal(hz.receive({ type: 'police', lat: NaN, lon: 15 }), false);
assert.equal(hz.count(), n0 + 1);
skew += 3 * 3600e3; assert.equal(hz.receive({ type: 'police', lat: 47, lon: 15 }), true, 'three hours later it is news again'); skew -= 3 * 3600e3;
hz.forgetShared(); assert.equal(hz.count(), n0);
assert.equal(hz.warnDistance(50 / 3.6), 250); assert.ok(hz.warnDistance(50 / 3.6, 'early') > 400); assert.ok(hz.warnDistance(130 / 3.6, 'late') < 700);
console.log('hazard tests passed');
process.exit(0);
