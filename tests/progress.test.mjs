import assert from 'node:assert/strict';
import { createProgress, advance, stepAt } from '../js/progress.js';

// normal driving: grows with the fixes
let p = createProgress(); let t = 1000;
for (const a of [0, 14, 29, 44, 59]) { advance(p, a, t, 14); t += 1000; }
assert.equal(p.along, 59);

// GPS noise that snaps backwards never moves it back
advance(p, 41, t, 14); t += 1000; assert.equal(p.along, 59);
advance(p, 12, t, 14); t += 1000; assert.equal(p.along, 59);
advance(p, 73, t, 14); t += 1000; assert.equal(p.along, 73);

// one stray fix far ahead (the route passes close to itself) is not believed
advance(p, 2300, t, 14); t += 1000; assert.equal(p.along, 73);
advance(p, 88, t, 14); t += 1000; assert.equal(p.along, 88, 'normal driving carries on');

// three fixes in a row far ahead (a tunnel) are believed
advance(p, 900, t, 14); t += 1000; assert.equal(p.along, 88);
advance(p, 915, t, 14); t += 1000; assert.equal(p.along, 88);
advance(p, 930, t, 14); t += 1000; assert.equal(p.along, 930);

// after a long gap the room for a jump grows with the time
p = createProgress(); advance(p, 100, 0 + 1, 20); advance(p, 900, 41000, 20);
assert.equal(p.along, 900);

// the step index follows and never goes back with it
const starts = [0, 400, 900, 1500];
assert.equal(stepAt(starts, 0), 0);
assert.equal(stepAt(starts, 399), 0);
assert.equal(stepAt(starts, 400), 1);
assert.equal(stepAt(starts, 1499), 2);
assert.equal(stepAt(starts, 5000), 3);

// jitter right at a step boundary does not flip the step
p = createProgress(); t = 0;
const seen = new Set();
for (const a of [395, 401, 398, 403, 399, 404, 397, 410]) { seen.add(stepAt(starts, advance(p, a, t += 1000, 10))); }
assert.deepEqual([...seen].sort(), [0, 1]);
let last = -1; p = createProgress(); t = 0;
for (const a of [395, 401, 398, 403, 399, 404, 397, 410]) { const s = stepAt(starts, advance(p, a, t += 1000, 10)); assert.ok(s >= last); last = s; }
console.log('progress: all passed');
