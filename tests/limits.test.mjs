import assert from 'node:assert/strict';
import { parseMaxspeed, match, snap, _setCountry } from '../js/limits.js';

assert.equal(parseMaxspeed('50'), 50);
assert.equal(parseMaxspeed('30 mph'), 48);
assert.equal(parseMaxspeed('AT:urban'), 50);
assert.equal(parseMaxspeed('AT:motorway'), 130);
assert.equal(parseMaxspeed('DE:motorway'), null); // no general limit
assert.equal(parseMaxspeed('none'), null);
assert.equal(parseMaxspeed('walk'), null);
assert.equal(parseMaxspeed(undefined), null);

const lat = 48.2, lon = 16.35;
const k = 111320 * Math.cos(lat * Math.PI / 180);
const east = [[lon - 0.002, lat], [lon + 0.002, lat]];
const cross = [[lon, lat - 0.002], [lon, lat + 0.002]];
const ways = [
  { id: 1, tags: { highway: 'primary', maxspeed: '50' }, pts: east },
  { id: 2, tags: { highway: 'residential', maxspeed: '30' }, pts: cross },
  { id: 3, tags: { highway: 'primary', 'maxspeed:forward': '70', 'maxspeed:backward': '60' }, pts: [[lon + 0.01, lat], [lon + 0.02, lat]] },
];
// on the east road, heading east: the crossing road does not win at the junction
assert.deepEqual(match([lon + 1 / k, lat], 90, ways, null), { id: 1, kmh: 50, implied: false });
// heading north at the junction: the crossing road does
assert.deepEqual(match([lon + 1 / k, lat], 0, ways, null), { id: 2, kmh: 30, implied: false });
// 40 m from any road: unknown
assert.equal(match([lon - 0.001, lat + 40 / 110540], 90, ways, null), null);
// directional limits
assert.equal(match([lon + 0.015, lat], 90, ways, null).kmh, 70);
assert.equal(match([lon + 0.015, lat], 270, ways, null).kmh, 60);
// no road data: unknown
assert.equal(match([lon, lat], 90, [], null), null);
// Roads without any limit tag: unknown until the country is known, then only the plain cases
const bare = [
  { id: 10, tags: { highway: 'residential' }, pts: east },
  { id: 11, tags: { highway: 'primary' }, pts: [[lon + 0.01, lat], [lon + 0.02, lat]] },
  { id: 12, tags: { highway: 'residential', maxspeed: 'none' }, pts: [[lon + 0.03, lat], [lon + 0.04, lat]] },
];
assert.equal(match([lon, lat], 90, bare, null).kmh, null);
_setCountry('AT');
assert.deepEqual(match([lon, lat], 90, bare, null), { id: 10, kmh: 50, implied: true });
assert.equal(match([lon + 0.015, lat], 90, bare, null).kmh, null);   // primary: could be 50 or 100, unknown
assert.equal(match([lon + 0.035, lat], 90, bare, null).kmh, null);   // explicitly "none": never implied
// A road without a limit takes the limit of a nearby road of the same class that has one
const town = [
  { id: 20, tags: { highway: 'tertiary' }, pts: east },
  { id: 21, tags: { highway: 'tertiary', maxspeed: '30' }, pts: [[lon, lat + 100 / 110540], [lon + 0.002, lat + 100 / 110540]] },
  { id: 22, tags: { highway: 'residential', maxspeed: '70' }, pts: [[lon, lat - 100 / 110540], [lon + 0.002, lat - 100 / 110540]] },
];
assert.deepEqual(match([lon + 0.0005, lat], 90, town, null), { id: 20, kmh: 30, implied: true });
// ...but not across classes, not from far away, and never when the road says "none"
assert.equal(match([lon + 0.0005, lat], 90, [town[0], town[2]], null).kmh, null);
assert.equal(match([lon + 0.0005, lat], 90, [town[0], { ...town[1], pts: [[lon, lat + 0.01], [lon + 0.002, lat + 0.01]] }], null).kmh, null);
assert.equal(match([lon + 0.0005, lat], 90, [{ ...town[0], tags: { highway: 'tertiary', maxspeed: 'none' } }, town[1]], null).kmh, null);
// source:maxspeed with a country code
assert.equal(match([lon, lat], 90, [{ id: 30, tags: { highway: 'residential', 'source:maxspeed': 'AT:urban' }, pts: east }], null).kmh, 50);
// motorway defaults by country
_setCountry('CH');
assert.deepEqual(match([lon, lat], 90, [{ id: 31, tags: { highway: 'motorway' }, pts: east }], null), { id: 31, kmh: 120, implied: true });
// Snapping to the middle of the road: a GPS fix 9 m north of an east-west road, heading east
const s1 = snap([lon + 0.0005, lat + 9 / 110540], 90, ways, null);
assert.ok(s1 && Math.abs(s1.pos[1] - lat) < 1e-7 && Math.abs(s1.pos[0] - (lon + 0.0005)) < 1e-7, 'snaps onto the road');
assert.ok(Math.abs(s1.d - 9) < 0.1);
// too far from the road, or heading across it: no snap
assert.equal(snap([lon - 0.001, lat + 40 / 110540], 90, ways, null), null);
assert.equal(snap([lon + 0.0005, lat + 9 / 110540], 0, [ways[0]], null), null);
assert.equal(snap([lon, lat], null, ways, null), null);
console.log('limit tests passed');

// ---- Combined sources ----
import { lookup, matchOfficial, sourceLabel } from '../js/limits.js';
import { parseMaxspeed as pm, conditionalLimit, timeCondition, tagLimit, IMPLIED } from '../js/limitrules.js';

// Country-aware zone and type values
assert.equal(pm('DE:30'), 30);
assert.equal(pm('DE:zone:30'), 30);
assert.equal(pm('DE:zone30'), 30);
assert.equal(pm('AT:rural'), 100);
assert.equal(pm('CH:rural'), 80);
assert.equal(pm('FR:rural'), 80);
assert.equal(pm('DE:rural'), 100);
assert.equal(pm('GB:nsl_single'), 97);
assert.equal(pm('GB:nsl_dual'), 113);
assert.equal(pm('DE:bicycle_road'), 30);
assert.equal(pm('IT:motorway'), 130);
assert.equal(pm('BE-VLG:rural'), 70); // a region's own rule before its country's
assert.equal(pm('BE-WAL:rural'), 90);
assert.equal(pm('GB-SCT:nsl_single'), 97);
assert.equal(pm('EE:rural'), 90);
assert.equal(IMPLIED.ES.residential, 30);
assert.equal(IMPLIED.NZ.residential, 50);
assert.equal(IMPLIED.US, undefined); // depends on the state
assert.equal(pm('20 kph'), 20);
// Time conditions: Monday 2026-12-14
const mon8 = new Date(2026, 11, 14, 8, 0), mon20 = new Date(2026, 11, 14, 20, 0), sun8 = new Date(2026, 11, 13, 8, 0);
assert.equal(timeCondition('(Mo-Fr 07:00-19:00)', mon8), true);
assert.equal(timeCondition('Mo-Fr 07:00-19:00', mon20), false);
assert.equal(timeCondition('Mo-Fr 07:00-19:00', sun8), false);
assert.equal(timeCondition('22:00-06:00', new Date(2026, 11, 14, 23, 30)), true);
assert.equal(timeCondition('Sa,Su', sun8), true);
assert.equal(timeCondition('wet', mon8), null);
assert.equal(conditionalLimit('30 @ (Mo-Fr 07:00-19:00); 80 @ wet', mon8), 30);
assert.equal(conditionalLimit('30 @ (Mo-Fr 07:00-19:00); 80 @ wet', mon20), null);
assert.deepEqual(tagLimit({ maxspeed: '50', 'maxspeed:conditional': '30 @ (Mo-Fr 07:00-19:00)' }, true, mon8), { kmh: 30, conditional: true });
assert.deepEqual(tagLimit({ maxspeed: '50', 'maxspeed:conditional': '30 @ (Mo-Fr 07:00-19:00)' }, true, mon20), { kmh: 50, conditional: false });
assert.deepEqual(tagLimit({ maxspeed: '50', 'maxspeed:conditional': '30 @ (Mo-Fr 07:00-19:00)' }, true, null), { kmh: 50, conditional: false });
assert.equal(IMPLIED.DE.motorway, undefined); // no general limit on German motorways

// Priority: live OSM tag > index OSM tag > GIP > inferred > advisory
_setCountry('AT');
const road = (id, tags, pts = east) => ({ id, tags, pts });
const gipLine = road('g1', { highway: 'road', maxspeed: '70' });
// 1. a live tag wins over GIP
assert.deepEqual(lookup([lon, lat], 90, { live: [road(1, { highway: 'primary', maxspeed: '50' })], official: [gipLine] }), { id: 1, kmh: 50, implied: false, source: 'osm' });
// 2. GIP fills a road without a tag, before any guess
assert.deepEqual(lookup([lon, lat], 90, { live: [road(1, { highway: 'residential' })], official: [gipLine] }), { id: 1, kmh: 70, implied: false, source: 'gip' });
// 3. without live data, the index's OSM tag
assert.deepEqual(lookup([lon, lat], 90, { live: [], index: [road('i1', { highway: 'primary', maxspeed: '80' })] }), { id: 'i1', kmh: 80, implied: false, source: 'osm-saved' });
// ...before GIP, like a live tag
assert.equal(lookup([lon, lat], 90, { live: [], index: [road('i1', { highway: 'primary', maxspeed: '80' })], official: [gipLine] }).source, 'osm-saved');
// 4. inferred: legal default, then a nearby road
assert.deepEqual(lookup([lon, lat], 90, { live: [road(1, { highway: 'residential' })] }), { id: 1, kmh: 50, implied: true, source: 'default' });
assert.equal(lookup([lon + 0.0005, lat], 90, { live: town }).source, 'nearby');
// the index's own country is used when Overpass gave none
_setCountry(null);
assert.deepEqual(lookup([lon, lat], 90, { live: [], index: [road('i2', { highway: 'residential' })], indexCountry: 'DE' }), { id: 'i2', kmh: 50, implied: true, source: 'default' });
// 5. advisory, only when there is nothing else
assert.deepEqual(lookup([lon, lat], 90, { live: [road(2, { highway: 'motorway', maxspeed: 'none', 'maxspeed:advisory': '130' })] }), { id: 2, kmh: 130, implied: true, source: 'advisory' });
// nothing known
assert.deepEqual(lookup([lon, lat], 90, { live: [road(3, { highway: 'primary' })] }), { id: 3, kmh: null, implied: false, source: null });
// no road at all, but a GIP link
assert.deepEqual(lookup([lon, lat], 90, { live: [], official: [gipLine] }), { id: null, kmh: 70, implied: false, source: 'gip' });
assert.equal(lookup([lon, lat], 90, { live: [] }), null);
// GIP direction: a one-way link (limit only along it) does not answer for the other direction,
// and a crossing link does not count
const oneway = road('g2', { highway: 'road', 'maxspeed:forward': '100' });
assert.deepEqual(matchOfficial([lon, lat], 90, [oneway]), { kmh: 100, source: 'gip' });
assert.equal(matchOfficial([lon, lat], 270, [oneway]), null);
assert.equal(matchOfficial([lon, lat], 0, [gipLine]), null);
assert.equal(matchOfficial([lon, lat + 20 / 110540], 90, [gipLine]), null); // 20 m away
// An averaged GIP value (see averagedGipLimit) is not shown, and a side road's limit is not taken instead
const averaged = road('g3', { highway: 'road', maxspeed: 'variable' });
const beside = { ...gipLine, id: 'g4', pts: gipLine.pts.map(([a, b]) => [a, b + 8 / 110540]) };
assert.equal(matchOfficial([lon, lat], 90, [averaged, beside]), null);
assert.deepEqual(lookup([lon, lat], 90, { live: [road(1, { highway: 'residential' })], official: [averaged], indexCountry: 'AT' }).source, 'default');
assert.equal(lookup([lon, lat], 90, { live: [road(1, { highway: 'primary' })], official: [averaged] }).kmh, null);
assert.equal(sourceLabel('gip'), 'GIP');
assert.equal(sourceLabel(null), '');
// Any other official source: its own name on the meter; two of its lines on top of each other give the lower
const wkd = { ...gipLine, id: 'n1', official: 'nl' };
assert.deepEqual(lookup([lon, lat], 90, { live: [], official: [wkd] }), { id: null, kmh: 70, implied: false, source: 'nl' });
assert.equal(sourceLabel('nl'), 'WKD');
assert.equal(matchOfficial([lon, lat], 90, [wkd, { ...wkd, tags: { highway: 'road', maxspeed: '50' } }]).kmh, 50);
assert.equal(matchOfficial([lon, lat], 90, [wkd, { ...wkd, tags: { highway: 'road', maxspeed: '50' }, pts: wkd.pts.map(([a, b]) => [a, b + 5 / 110540]) }]).kmh, 70);
console.log('limits ok');
