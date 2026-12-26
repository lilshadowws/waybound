// Where you were: what the phone keeps for itself, only to know the area, names the rough place (about a kilometre), not the spot.
//   node tests/rough.test.mjs
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), get length() { return store.size; }, key: (i) => [...store.keys()][i] };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, style: {} }) };
globalThis.caches = { open: async () => ({ match: async () => undefined, put: async () => {}, keys: async () => [] }), keys: async () => [] };
let country = 'at', up = true; const asked = [];
globalThis.fetch = async (url, o) => {
  asked.push(String(url)); if (!up) throw new TypeError('no connection');
  return { ok: true, headers: { get: () => '1' }, json: async () => ({ tiles: ['https://tiles.example/{z}/{x}/{y}'], features: [{ properties: { countrycode: country } }], elements: [{ type: 'node', id: 1, lat: 48.21, lon: 16.38, tags: { highway: 'speed_camera' } }] }) };
};
const home = [16.373819, 48.208174], away = [17.107748, 48.148598], near = [16.41, 48.22]; // Vienna, Bratislava (55 km), 3 km from home
const exact = () => [...store].filter(([k, v]) => /16\.3738|48\.2081|17\.1077|48\.1485/.test(k + v)).map(([k]) => k);
const get = (k) => JSON.parse(store.get(k));

// a phone that already has the app: older versions wrote down the exact spot
store.set('wb.country', JSON.stringify({ cc: 'AT', pos: home }));
store.set('wb.offlineArea', JSON.stringify({ center: home, radiusKm: 25, t: 5, tiles: 7, places: 3 }));
store.set('wb.osmcams.48.21,16.37', JSON.stringify({ t: Date.now(), center: home, radiusKm: 25, v: 2, cams: [{ id: 'n9', lat: 48.2, lon: 16.4 }], sections: [] }));
const region = await import('../js/region.js'), offline = await import('../js/offline.js'), hazards = await import('../js/hazards.js');
hazards.setup({ on() {}, getSource: () => null, getLayer: () => null, hasImage: () => true, addImage() {}, addSource() {}, addLayer() {}, setLayoutProperty() {} }, { ui: { banner() {}, clear() {}, beep() {}, speak() {}, details() {} }, enabled: () => true, osmEnabled: () => true });
assert.equal(await hazards.loadOsm(near), true); assert.equal(hazards.count(), 1, 'the cameras from before are used');
assert.deepEqual(asked, [], 'without asking again');
assert.deepEqual(exact(), [], 'and the exact spots are gone');
assert.deepEqual(offline.info(), { center: [16.37, 48.21], radiusKm: 25, t: 5, tiles: 7, places: 3 }, 'everything else is still there');

// the country: remembered around the place, asked again further away, and without a connection the last one stands
assert.equal(region.knownCountry(), 'AT'); assert.equal(await region.countryAt(home), 'AT'); assert.equal(await region.countryAt(near), 'AT'); assert.deepEqual(asked, []);
up = false; assert.equal(await region.countryAt(away), 'AT');
up = true; country = 'sk'; assert.equal(await region.countryAt(away), 'SK'); assert.deepEqual(get('wb.country'), { cc: 'SK', pos: [17.11, 48.15] });
asked.length = 0; assert.equal(await region.countryAt(away), 'SK'); assert.deepEqual(asked, []);

// cameras of a new place: found again there
assert.equal(await hazards.loadOsm(away), true); assert.equal(asked.length, 1);
assert.deepEqual(Object.keys(get('wb.osmcams.48.15,17.11')).sort(), ['cams', 'radiusKm', 'sections', 't', 'v']);
await hazards.loadOsm(home); await hazards.loadOsm(away); assert.equal(asked.length, 1, 'both places are known');

// an area saved for offline use: with the map around the exact spot, but remembered roughly
asked.length = 0; const saved = await offline.saveArea({ getStyle: () => ({ layers: [] }) }, away, 1);
assert.deepEqual(saved.center, [17.11, 48.15]); assert.deepEqual(offline.info(), saved); assert.ok(saved.tiles > 20);
for (const [z, x, y] of offline.tilesFor(away, 1)) assert.ok(asked.includes(`https://tiles.example/${z}/${x}/${y}`), `tile ${z}/${x}/${y}`);
assert.deepEqual(exact(), []);

// something broken in the storage does not stop the app
store.set('wb.country', '{"cc":"AT","pos":[null]}'); store.set('wb.offlineArea', '{"center":1}');
assert.equal((await import('../js/region.js?broken')).knownCountry(), null); await import('../js/offline.js?broken');
console.log('rough: all passed');
process.exit(0); // the cameras look at the clock every minute
