import assert from 'node:assert/strict';
import { readValue, makeStats, combine, join, refuse } from '../tools/speed-index/normalize.mjs';
import { toRecords, wkt } from '../tools/speed-index/official.mjs';
import { makeZones, cutRoad } from '../tools/speed-index/zones.mjs';
import { DOWNLOADS } from '../tools/speed-index/sources.mjs';
import { SOURCES } from '../js/limitsources.js';

// Only values a sign shows are limits; nothing is rounded into one
assert.deepEqual(readValue('50'), { kmh: 50 });
assert.deepEqual(readValue('80 km/h'), { kmh: 80 });
assert.deepEqual(readValue(59), { odd: 59 });
assert.deepEqual(readValue(45), { odd: 45 });
assert.deepEqual(readValue(45, { step: 5 }), { kmh: 45 });
assert.deepEqual(readValue(320), { odd: 320 });
for (const none of [null, '', 0, -1, 999, 'Variable', '3050-']) assert.equal(readValue(none), null);
assert.deepEqual(readValue(30, { unit: 'mph' }), { kmh: 48 });
assert.deepEqual(readValue(33, { unit: 'mph' }), { odd: 33 });

// Every source is known to the app with a licence and credit, and can be downloaded
for (const id of Object.keys(DOWNLOADS)) for (const k of ['cc', 'label', 'name', 'by', 'url', 'licence', 'credit']) assert.ok(SOURCES[id]?.[k], `${id}.${k}`);
for (const s of Object.values(SOURCES)) assert.ok(s.label.length <= 9, `${s.label} fits the meter`);

// Records: directions, several values, a record that does not count
const st = makeStats();
const line = (...x) => x.map((v) => [5 + v / 1000, 52]);
const f = (p, pts = line(0, 1)) => ({ properties: p, geometry: { type: 'LineString', coordinates: pts } });
const def = { read: (p) => (p.lorry ? null : { value: p.v, dir: p.d }) };
assert.deepEqual(toRecords(def, f({ v: 50 }), st), [{ fwd: 50, bwd: 50, pts: line(0, 1) }]);
assert.deepEqual(toRecords(def, f({ v: 50, d: 1 }), st)[0].bwd, 0);
assert.deepEqual(toRecords(def, f({ v: 50, d: -1 }), st)[0].fwd, 0);
assert.deepEqual(toRecords(def, f({ v: 59 }), st), []);
assert.deepEqual(toRecords(def, f({ v: 80, lorry: true }), st), []);
assert.deepEqual(toRecords({ read: (p) => ({ fwd: p.a, bwd: p.b }) }, f({ a: 30, b: 50 }), st).map((r) => [r.fwd, r.bwd]), [[30, 50]]);
assert.equal(st.used, 4); assert.equal(st.odd, 1);

// A source with averages in it is refused as a whole, and so is half a download
assert.match(refuse({ used: 90, odd: 10, oddValues: { 59: 10 } }), /59/);
assert.equal(refuse({ used: 999, odd: 1, oddValues: { 320: 1 } }), null);
assert.match(refuse({ used: 10, odd: 0, oddValues: {} }, 1000), /expected/);

// Two records on one line: one per direction, or the lower of two
assert.deepEqual(combine([{ fwd: 50, bwd: 0, pts: line(0, 1) }, { fwd: 70, bwd: 0, pts: line(1, 0) }]).map((r) => [r.fwd, r.bwd]), [[50, 70]]);
assert.deepEqual(combine([{ fwd: 100, bwd: 100, pts: line(0, 1) }, { fwd: 50, bwd: 50, pts: line(0, 1) }]).map((r) => r.fwd), [50]);

// Joining: pieces drawn in either direction become one line; not across a change of limit or a junction
const joined = join([{ fwd: 50, bwd: 30, pts: line(0, 1) }, { fwd: 30, bwd: 50, pts: line(2, 1) }, { fwd: 50, bwd: 30, pts: line(2, 3) }, { fwd: 80, bwd: 80, pts: line(3, 4) }]);
assert.deepEqual(joined, [{ fwd: 50, bwd: 30, pts: line(0, 1, 2, 3) }, { fwd: 80, bwd: 80, pts: line(3, 4) }]);
assert.deepEqual(join([{ fwd: 50, bwd: 30, pts: line(1, 2) }, { fwd: 50, bwd: 30, pts: line(0, 1) }]), [{ fwd: 50, bwd: 30, pts: line(0, 1, 2) }]);
assert.equal(join([0, 1, 2].map((i) => ({ fwd: 50, bwd: 50, pts: [[5, 52], [5 + i / 1000, 52.001]] }))).length, 3);
assert.equal(join([{ fwd: 50, bwd: 50, pts: line(0, 1, 2, 0) }]).length, 1); // a loop
// Lines of two states never join, and each keeps its state.
assert.deepEqual(join([{ fwd: 50, bwd: 50, group: 1, pts: line(0, 1) }, { fwd: 50, bwd: 50, group: 1, pts: line(1, 2) }, { fwd: 50, bwd: 50, group: 2, pts: line(2, 3) }]).map((r) => [r.group, r.pts.length]), [[1, 3], [2, 2]]);

// WKT, with heights and in latitude/longitude order
assert.deepEqual(wkt('LINESTRING Z(59.1 10.2 5, 59.2 10.3 6)', true).coordinates, [[[10.2, 59.1], [10.3, 59.2]]]);
assert.deepEqual(wkt('MULTILINESTRING ((1 2, 3 4), (5 6, 7 8))').coordinates, [[[1, 2], [3, 4]], [[5, 6], [7, 8]]]);
assert.equal(wkt('POINT (1 2)'), null);

// Areas: a town of 50 in a district of 100, with a hole nobody covers; the road is cut at the edges
const box = (a, b) => [[a, a], [b, a], [b, b], [a, b], [a, a]];
const at = makeZones([{ kmh: 100, rank: 0, geometry: { type: 'Polygon', coordinates: [box(0, 0.1), box(0.08, 0.09)] } }, { kmh: 50, rank: 0, geometry: { type: 'Polygon', coordinates: [box(0.02, 0.04)] } }]);
assert.deepEqual([at(0.01, 0.01), at(0.03, 0.03), at(0.085, 0.085), at(0.2, 0.2)], [100, 50, 0, 0]);
const cut = cutRoad([[0.0301, 0.03], [0.0601, 0.03], [0.1201, 0.03]], at);
assert.deepEqual(cut.map((r) => r.fwd), [50, 100]);
assert.ok(Math.abs(cut[0].pts.at(-1)[0] - 0.04) < 3e-4 && Math.abs(cut[1].pts.at(-1)[0] - 0.1) < 3e-4);
console.log('official sources ok');

// Comparison with OpenStreetMap: the closest road along the line, whichever way it is drawn; not a crossing one
{
  const { osmAt } = await import('../tools/speed-index/crosscheck.mjs');
  const way = (tags, ...p) => ({ tags, geometry: p.map(([lon, lat]) => ({ lon, lat })) });
  const s = { at: [5.001, 52], brg: 90 };
  const road = way({ maxspeed: '80', 'maxspeed:backward': '60' }, [5, 52.00002], [5.002, 52.00002]);
  assert.deepEqual(osmAt(s, [road, way({ maxspeed: '30' }, [5.001, 51.999], [5.001, 52.001])]), { fwd: 80, bwd: 60 });
  assert.deepEqual(osmAt({ ...s, brg: 270 }, [road]), { fwd: 60, bwd: 80 });
  assert.equal(osmAt(s, [way({ maxspeed: '30' }, [5, 52.001], [5.002, 52.001])]), null);
  // Victoria: the direction of travel is a compass word, the line may be drawn either way
  const { compassDir } = await import('../tools/speed-index/sources.mjs');
  const north = { type: 'LineString', coordinates: [[145, -38], [145, -37.99]] };
  assert.deepEqual(['North', 'South', 'North East', 'East', null].map((d) => compassDir(d, north)), [1, -1, 1, undefined, undefined]);
}
console.log('comparison ok');
