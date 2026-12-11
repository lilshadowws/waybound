import assert from 'node:assert/strict';
import { parseMaxspeed, match, _setCountry } from '../js/limits.js';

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
console.log('limit tests passed');
