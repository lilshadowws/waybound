// Worldwide places (js/poi.js, js/poicats.js, js/search.js): search by kind in any language and any
// country, widening in empty areas, along a route, stored for offline use, and the search merge.
import assert from 'node:assert/strict';

Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, language: 'en-GB' }, configurable: true });

const cats = await import('../js/poicats.js');
const poi = await import('../js/poi.js');
const { search } = await import('../js/search.js');
const { cumulative } = await import('../js/geo.js');

// ---------- the catalogue ----------
const m = (q) => cats.matchCategory(q);
for (const [q, id] of [
  ['fuel', 'fuel'], ['Tankstelle', 'fuel'], ['gas station near me', 'fuel'], ['station-service', 'fuel'], ['gasolinera', 'fuel'], ['stacja paliw', 'fuel'], ['posto de gasolina', 'fuel'],
  ['pharmacie', 'pharmacy'], ['Apotheke in der Nähe', 'pharmacy'], ['farmacias', 'pharmacy'], ['lékárna', 'pharmacy'],
  ['supermarkets', 'supermarket'], ['supermercado cerca de mi', 'supermarket'], ['Bäckerei', 'bakery'], ['baeckerei', 'bakery'],
  ['wc', 'toilets'], ['park', 'park'], ['parking', 'parking'], ['ATM', 'atm'], ['bankomat', 'atm'], ['Hauptbahnhof', 'train_station'],
  ['ristorante', 'restaurant'], ['pizza', 'pizza'], ['EV charging', 'charging'], ['laadpaal', 'charging'],
]) assert.equal(m(q)?.id, id, `"${q}" should mean ${id}, got ${JSON.stringify(m(q))}`);
// Place names are not kinds of places.
for (const q of ['Wien', 'Essen', 'Bad Ischl', 'Markt Schwaben', 'Centro Madrid', 'Nairobi', 'Spar', 'Berlin Hauptstraße 5', 'station']) assert.equal(m(q), null, `"${q}" is an ordinary search`);
assert.deepEqual(m('tankstelle shell'), { id: 'fuel', rest: 'shell', along: false, partial: false });
assert.equal(m('toilets on route').along, true);
assert.equal(m('tankst').partial, true);
// Every kind has a label, an icon, words and a query that Overpass understands.
const ids = new Set();
for (const c of cats.CATEGORIES) {
  assert.ok(c.id && c.label && c.icon && c.t && c.q.length, c.id);
  assert.ok(!ids.has(c.id), `duplicate ${c.id}`); ids.add(c.id);
  for (const sel of cats.overpassSelectors(c.id, '(1,2,3,4)')) assert.match(sel, /^nwr(\["[^"]+"([!~]~?"[^"]*"(,i)?)?\])+\(1,2,3,4\);$/, sel);
}
assert.equal(cats.classify({ amenity: 'fuel' }), 'fuel');
assert.equal(cats.classify({ amenity: 'restaurant', cuisine: 'pizza;italian' }), 'pizza');
assert.equal(cats.classify({ railway: 'station', station: 'subway' }), 'subway');
assert.equal(cats.classify({ railway: 'station' }), 'train_station');
assert.equal(cats.classify({ aeroway: 'aerodrome', 'aerodrome:type': 'military' }), null);

// ---------- tiles ----------
assert.deepEqual([poi.tileX(16.37, 12), poi.tileY(48.21, 12)], [2234, 1420]);
const [s, w, n, e] = poi.tileBox(12, 2234, 1420);
assert.ok(s < 48.21 && n > 48.21 && w < 16.37 && e > 16.37);
// Across the date line (Fiji) the neighbours wrap round.
const fiji = poi.tilesAround([179.99, -16.5], 12).map((t) => t[1]);
assert.ok(fiji.includes(0) && fiji.includes(4095), 'wraps across 180°');

// ---------- a fake Overpass with places all over the world ----------
let nextId = 1;
const world = [];
const place = (lon, lat, tags, type = 'node') => { const el = type === 'node' ? { type, id: nextId++, lon, lat, tags } : { type, id: nextId++, center: { lon, lat }, tags }; world.push(el); return el; };
// Places in many countries, big cities and small towns alike.
const spots = {
  vienna: [16.3725, 48.2082], nairobi: [36.8219, -1.2921], lima: [-77.0428, -12.0464], tokyo: [139.6917, 35.6895],
  vik: [-19.006, 63.4186], /* Vík í Mýrdal, Iceland, ~300 people */ ushuaia: [-68.303, -54.8019], suva: [178.4419, -18.1416],
  alice: [133.8807, -23.698], /* Alice Springs */ tromso: [18.9553, 69.6492], quito: [-78.4678, -0.1807],
};
for (const [name, [lon, lat]] of Object.entries(spots)) {
  place(lon + 0.004, lat + 0.002, { amenity: 'fuel', name: `${name} Fuel`, brand: 'Shell', opening_hours: '24/7' });
  place(lon - 0.01, lat, { amenity: 'fuel', name: `${name} Petrol 2` });
  place(lon + 0.002, lat - 0.001, { amenity: 'pharmacy', name: `${name} Pharmacy`, 'addr:street': 'Main Street', 'addr:housenumber': '1' }, 'way');
  place(lon - 0.003, lat + 0.003, { shop: 'supermarket', name: `${name} Market` });
  place(lon + 0.001, lat + 0.001, { amenity: 'restaurant', cuisine: 'pizza', name: `Pizzeria ${name}` });
  place(lon + 0.0015, lat - 0.002, { shop: 'gift', name: `${name} Souvenirs` }); // not catalogued, but kept by offline areas
}
// One hospital far out in the Australian outback: only found by widening the search.
place(133.8807 + 1.2, -23.698 + 0.6, { amenity: 'hospital', name: 'Outback Hospital' });

const statementMatches = (el, stmt) => {
  const id = cats.classify(el.tags);
  const any = stmt.match(/^nwr\["([^"]+)"\]\["name"\]\(/); // nwr["shop"]["name"](…): any named shop
  if (any) return !!(el.tags[any[1]] && el.tags.name);
  return !!id && cats.overpassSelectors(id, '').some((sel) => stmt.startsWith(sel.slice(0, -1)));
};
let overpassCalls = 0, failNext = 0;
const hosts = [];
const overpassFetch = async (url, opts) => {
  overpassCalls++; hosts.push(url);
  if (failNext > 0) { failNext--; return { ok: false, status: 429, json: async () => ({}) }; }
  const query = new URLSearchParams(opts.body.toString()).get('data');
  const stmts = query.slice(query.indexOf('(') + 1).split(';').filter((x) => x.startsWith('nwr'));
  const out = world.filter((el) => {
    const lat = el.lat ?? el.center.lat, lon = el.lon ?? el.center.lon;
    return stmts.some((st) => {
      const b = st.match(/\((-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)\)$/).slice(1).map(Number);
      return lat >= b[0] && lat <= b[2] && lon >= b[1] && lon <= b[3] && statementMatches(el, st);
    });
  });
  return { ok: true, json: async () => ({ elements: out }) };
};
let photonFail = false;
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).includes('photon')) {
    if (photonFail) throw new TypeError('Failed to fetch');
    const q = new URL(url).searchParams.get('q');
    return { ok: true, json: async () => ({ features: [{ properties: { name: `${q} Street`, osm_key: 'highway', osm_value: 'residential', osm_type: 'W', osm_id: 999 }, geometry: { coordinates: [0, 0] } }] }) };
  }
  if (opts.method === 'POST') return overpassFetch(url, opts);
  throw new Error('unexpected fetch ' + url);
};

// ---------- search by kind, anywhere ----------
for (const [name, at] of Object.entries(spots)) {
  const r = await poi.nearby('fuel', at);
  assert.equal(r.pois.length, 2, `fuel in ${name}`);
  assert.equal(r.pois[0].name, `${name} Fuel`, `nearest first in ${name}`);
  assert.ok(r.pois[0].dist < r.pois[1].dist);
  assert.equal(r.pois[0].hours, '24/7');
  const ph = await poi.nearby('pharmacy', at);
  assert.equal(ph.pois[0].name, `${name} Pharmacy`);
  assert.equal(ph.pois[0].addr, 'Main Street 1');
  assert.equal(ph.pois[0].id[0], 'w', 'ways are found by their centre');
}
// Asked again nearby: no network at all.
let before = overpassCalls;
await poi.nearby('fuel', [spots.tokyo[0] + 0.001, spots.tokyo[1]]);
assert.equal(overpassCalls, before, 'second search near the same spot is served from the phone');
// Filtered by brand or name.
assert.equal((await poi.nearby('fuel', spots.lima, { name: 'shell' })).pois.length, 1);
// Rare kinds widen: the outback hospital is ~140 km away.
const far = await poi.nearby('hospital', spots.alice);
assert.equal(far.pois[0]?.name, 'Outback Hospital');
assert.ok(far.pois[0].dist > 100000);
// A busy server is skipped for the next one.
failNext = 1; hosts.length = 0;
assert.equal((await poi.nearby('supermarket', spots.quito)).pois[0].name, 'quito Market');
assert.ok(hosts.length >= 2 && hosts[0] !== hosts[1], 'falls back to another Overpass server');

// ---------- offline ----------
navigator.onLine = false;
before = overpassCalls;
const off = await poi.nearby('fuel', spots.nairobi);
assert.equal(off.pois.length, 2, 'stored places stand in offline');
const none = await poi.nearby('supermarket', spots.vik);
assert.equal(none.pois.length, 0);
assert.equal(none.offline, true);
assert.equal(overpassCalls, before, 'no requests while offline');
navigator.onLine = true;

// ---------- along a route ----------
// A highway heading east across Kazakhstan; a fuel station beside it ahead, one behind, one far off it.
const route = [[70.30, 48.20], [70.40, 48.20], [70.50, 48.20], [70.60, 48.20]];
place(70.45, 48.205, { amenity: 'fuel', name: 'Ahead A' });   // ~550 m off the road
place(70.55, 48.2001, { amenity: 'fuel', name: 'Ahead B' });
place(70.32, 48.2, { amenity: 'fuel', name: 'Behind' });
place(70.48, 48.30, { amenity: 'fuel', name: 'Far off' });     // 11 km north
const along = await poi.alongRoute('fuel', { geometry: route, cum: cumulative(route) }, [70.35, 48.2]);
assert.deepEqual(along.pois.map((p) => p.name), ['Ahead A', 'Ahead B']);
assert.ok(along.pois[0].ahead > 7000 && along.pois[0].ahead < 8000, `ahead ${along.pois[0].ahead}`);
assert.ok(along.pois[0].offRoute > 400 && along.pois[0].offRoute < 700);

// ---------- an offline area keeps every place, for search by name and by kind ----------
const lima = spots.lima;
const kept = await poi.saveArea(lima, 5);
assert.ok(kept >= 6, `kept ${kept}`);
navigator.onLine = false;
const byName = await poi.searchStored('souvenir', lima);
assert.equal(byName[0]?.name, 'lima Souvenirs', 'uncatalogued shops are searchable by name offline');
assert.equal(poi.describe(byName[0]).kind, 'gift');
assert.equal((await poi.nearby('pizza', lima)).pois[0]?.name, 'Pizzeria lima', 'kinds come from the saved area offline');
navigator.onLine = true;
await poi.forgetArea();
assert.equal((await poi.searchStored('souvenir', lima)).length, 0);

// ---------- the search box ----------
let res = await search('Tankstelle', spots.ushuaia);
assert.equal(res[0].title, 'ushuaia Fuel');
assert.equal(res[0].icon, '⛽');
assert.equal(res[0].info.hours, '24/7');
assert.equal(res.at(-1).title, 'Tankstelle Street', 'address results follow the places');
res = await search('Main Street', spots.vienna);
assert.equal(res[0].title, 'Main Street Street', 'ordinary searches go to Photon');
// While navigating, a search by kind looks along the route.
res = await search('fuel', [70.35, 48.2], { route: { geometry: route, cum: cumulative(route) } });
assert.equal(res[0].title, 'Ahead A');
assert.match(res[0].subtitle, /on your route, 7\.\d km ahead/);
// Offline with nothing from Photon: places stored on the phone answer by name.
photonFail = true;
res = await search('Pharmacy', spots.tromso); // a kind: the stored pharmacies of Tromsø
assert.equal(res[0].title, 'tromso Pharmacy');
res = await search('tromso', spots.tromso);
assert.ok(res.length && res.every((r) => r.offline), 'names from stored places when search is unreachable');
photonFail = false;

console.log('poi tests passed');
