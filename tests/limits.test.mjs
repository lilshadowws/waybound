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
