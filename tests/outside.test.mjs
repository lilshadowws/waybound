// What other phones and outside services send may be anything, by mistake or on purpose: it must not break the map or reach
// the page as it is. The screen itself is tested in tests/browser/hostile.mjs.
//   node tests/outside.test.mjs
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), get length() { return store.size; }, key: (i) => [...store.keys()][i] ?? null };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, language: 'en-GB' }, configurable: true });
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, style: {} }), addEventListener() {} };
const bad = [NaN, Infinity, -Infinity, 1e300, '48', null, undefined, {}, [48]];

{ // reports kept on the phone, and alerts from the party
  const at = { lat: 48.2, lon: 16.35 }, live = { created: new Date().toISOString(), expires: new Date(Date.now() + 3600e3).toISOString() };
  store.set('wb.reports', JSON.stringify({ t: Date.now(), reports: [{ id: 'a', type: 'constructor', ...at, ...live }, { id: 'b', type: 'police', lat: '48', lon: 16, ...live }, null, 7, { id: 'c', type: 'police', lat: 95, lon: 16, ...live }] }));
  const hz = await import('../js/hazards.js');
  const drawn = [];
  hz.setup({ on() {}, getSource: () => ({ setData: (d) => drawn.push(d) }), getLayer: () => null, hasImage: () => true, addImage() {}, addSource() {}, addLayer() {}, setLayoutProperty() {} }, { ui: { banner() {}, clear() {}, beep() {}, speak() {}, details() {} }, enabled: () => true, osmEnabled: () => true });
  assert.equal(hz.count(), 0, 'nothing of it is shown');
  for (const type of ['constructor', '__proto__', 'toString', 'hasOwnProperty', '', 7, null, {}, '<b>']) assert.equal(hz.receive({ type, ...at, t: Date.now() }), false, String(type));
  for (const x of bad) { assert.equal(hz.receive({ type: 'mobile', lat: x, lon: 16 }), false); assert.equal(hz.receive({ type: 'mobile', lat: 48, lon: x }), false); }
  assert.equal(hz.receive({ type: 'mobile', lat: 91, lon: 16 }), false); assert.equal(hz.receive({ type: 'mobile', lat: 48, lon: 181 }), false); assert.equal(hz.receive(null), false);
  assert.notEqual(hz.receive({ type: 'mobile', ...at, t: Date.now() }), false, 'a real one still counts'); assert.equal(hz.count(), 1);
  hz.check({ here: [16.349, 48.2], course: 90, speed: 14, nav: null });
}
{ // markers near the poles: the map refuses a latitude beyond them
  const { guess, RemoteTrack } = await import('../js/party/live.js');
  for (const lat of [-90, -89.9999, 89.9999, 90]) for (const h of [0, 90, 180, 270]) {
    const l = { lat, lon: 179.9, s: 300, h, t: 0 };
    for (const p of [guess(l, 30e3), (() => { const t = new RemoteTrack(); t.add(l, 0); t.add({ ...l, lat: 0, t: 500 }, 500); t.add({ ...l, t: 1000 }, 1000); return t.at(20e3).pos; })()]) assert.ok(p.every(Number.isFinite) && Math.abs(p[1]) <= 90, `${lat} ${h}: ${p}`);
  }
}
{ // colours of bus and train lines go into the page's styles
  const { planOne } = await import('../js/routing.js'), leg = (x) => ({ mode: 'BUS', startTime: 0, endTime: 6e5, duration: 600, displayName: '1', ...x });
  const lines = [['FF8800', '#FF8800'], ['0a0b0c', '#0a0b0c'], ['red;background:url(//x)', null], ['fff', null], ['"><img src=x>', null], [undefined, null], [['FF8800', 'x'], null], [{}, null]];
  globalThis.fetch = async () => new Response(JSON.stringify({ itineraries: [{ startTime: 0, endTime: 6e5, duration: 600, transfers: '<b>', legs: lines.map(([routeColor]) => leg({ routeColor, routeTextColor: routeColor })) }] }));
  const [r] = await planOne('transit', [16, 48], [17, 48]);
  assert.deepEqual(r.legs.map((l) => l.color), lines.map(([, want]) => want)); assert.deepEqual(r.legs.map((l) => l.textColor), lines.map(([, want]) => want));
  assert.equal(r.transfers, 0);
}
{ // places without a place
  const { search } = await import('../js/search.js'), f = (coordinates, extent) => ({ properties: { name: 'Q' + Math.random(), extent }, geometry: coordinates === undefined ? undefined : { coordinates } });
  globalThis.fetch = async () => new Response(JSON.stringify({ features: [f([16.3, 48.2], [16, 49, 17, 48]), f([16.4, 48.3], [16, 49, '17', 48]), f(['16', 48]), f([16]), f(undefined), f(null), f('16,48'), f([16.5, 48.4, '<b>'], '<b>')] }));
  const found = await search('Q', [16, 48]);
  assert.deepEqual(found.map((x) => x.coord), [[16.3, 48.2], [16.4, 48.3], [16.5, 48.4]]); assert.deepEqual(found.map((x) => x.extent), [[16, 49, 17, 48], null, null]);
}
console.log('outside: all passed');
process.exit(0); // the reports module keeps a timer
