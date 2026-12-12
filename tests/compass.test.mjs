import assert from 'node:assert/strict';
import { smoothHeading, tiltHeading } from '../js/compass.js';

assert.equal(Math.round(smoothHeading(null, 123, 0.25)), 123);
assert.equal(Math.round(smoothHeading(90, 90, 0.5)), 90);
// goes the short way across north, in both directions
assert.equal(Math.round(smoothHeading(350, 10, 0.5)), 0);
assert.equal(Math.round(smoothHeading(10, 350, 0.5)), 0);
assert.equal(Math.round(smoothHeading(0, 180, 0.5)) % 360, 270);
// result stays in 0..360
for (let i = 0; i < 360; i += 7) { const r = smoothHeading(i, (i + 200) % 360, 0.3); assert.ok(r >= 0 && r < 360); }
const same = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180) < 0.01;
// lying flat, the top of the phone points at 360 - alpha
for (const a of [0, 90, 180, 270]) assert.ok(same(tiltHeading(a, 0, 0), 360 - a), `flat ${a}`);
// held upright (beta 90), the back of the phone faces the same way the top pointed when flat at that alpha
for (const a of [0, 45, 90, 180, 300]) assert.ok(same(tiltHeading(a, 90, 0), 360 - a), `upright ${a}`);
// tipped a little from flat, still the same direction
assert.ok(same(tiltHeading(90, 10, 0), 270));
console.log('compass tests passed');
