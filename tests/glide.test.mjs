import assert from 'node:assert/strict';
import { Glide, CameraEase, angleDiff, turnToward } from '../js/glide.js';

const M = 111195; // metres per degree of latitude
const dist = (a, b) => Math.hypot((b[0] - a[0]) * M * Math.cos(a[1] * Math.PI / 180), (b[1] - a[1]) * M);

// Driving north at 15 m/s with a fix a second, each a few metres off.
const g = new Glide();
const noise = [3, -2, 4, -3, 1, 2, -4, 3, -1, 2, -3, 4, 0, -2, 3, -4, 2, 1, -2, 3];
let prev = null, worst = 0, steps = [];
for (let t = 0, fixAt = 0; t <= 20; t += 1 / 60) {
  if (t >= fixAt - 1e-9) {
    const i = Math.round(fixAt);
    g.fix([16.35 + noise[i % 20] / 74000, 48.2 + (15 * fixAt) / M], 15, 0, t);
    fixAt += 1;
  }
  const f = g.step(t);
  if (prev && t > 4) { const s = dist(prev, f.pos) * 60; steps.push(s); worst = Math.max(worst, Math.abs(s - 15)); }
  prev = f.pos;
}
const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
assert.ok(Math.abs(mean - 15) < 1, `mean speed ${mean}`);
assert.ok(worst < 6, `no jumps: worst frame speed is ${worst} m/s off`);

// Standing still: no drift.
const s = new Glide();
s.fix([16.35, 48.2], 0, null, 0);
let p;
for (let t = 0; t < 5; t += 1 / 60) p = s.step(t);
assert.ok(dist(p.pos, [16.35, 48.2]) < 0.01);

// A far jump snaps instead of gliding across town.
s.fix([16.36, 48.2], 0, null, 5);
assert.ok(dist(s.step(5.02).pos, [16.36, 48.2]) < 1);

// Angles take the short way round.
assert.equal(angleDiff(350, 10), 20);
assert.equal(Math.round(turnToward(350, 10, 0.5)), 0);

// Camera eases to its target.
const c = new CameraEase(0.5);
c.setTarget({ bearing: 0, pitch: 0, zoom: 15, top: 0 });
c.setTarget({ bearing: 90, pitch: 60, zoom: 18, top: 100 });
let v;
for (let i = 0; i < 300; i++) v = c.step(1 / 60);
assert.ok(Math.abs(v.bearing - 90) < 1 && Math.abs(v.pitch - 60) < 0.5 && Math.abs(v.zoom - 18) < 0.05);
console.log('glide tests passed');
