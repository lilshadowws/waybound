import assert from 'node:assert/strict';
import { parseMaxspeed, match } from '../js/limits.js';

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
assert.deepEqual(match([lon + 1 / k, lat], 90, ways, null), { id: 1, kmh: 50 });
// heading north at the junction: the crossing road does
assert.deepEqual(match([lon + 1 / k, lat], 0, ways, null), { id: 2, kmh: 30 });
// 40 m from any road: unknown
assert.equal(match([lon - 0.001, lat + 40 / 110540], 90, ways, null), null);
// directional limits
assert.equal(match([lon + 0.015, lat], 90, ways, null).kmh, 70);
assert.equal(match([lon + 0.015, lat], 270, ways, null).kmh, 60);
// no road data: unknown
assert.equal(match([lon, lat], 90, [], null), null);
console.log('limit tests passed');
