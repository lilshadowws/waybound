import assert from 'node:assert/strict';
import { smoothHeading } from '../js/compass.js';

assert.equal(Math.round(smoothHeading(null, 123, 0.25)), 123);
assert.equal(Math.round(smoothHeading(90, 90, 0.5)), 90);
// goes the short way across north, in both directions
assert.equal(Math.round(smoothHeading(350, 10, 0.5)), 0);
assert.equal(Math.round(smoothHeading(10, 350, 0.5)), 0);
assert.equal(Math.round(smoothHeading(0, 180, 0.5)) % 360, 270);
// result stays in 0..360
for (let i = 0; i < 360; i += 7) { const r = smoothHeading(i, (i + 200) % 360, 0.3); assert.ok(r >= 0 && r < 360); }
console.log('compass tests passed');
