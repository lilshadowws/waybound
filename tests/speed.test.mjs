// Simulated GPS runs for the speed filter. Run: node tests/speed.test.mjs
import assert from 'node:assert/strict';
import { SpeedTracker } from '../js/speed.js';

function sim(steps, { device, seed = 3 }) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const m2lat = 1 / 111320, m2lon = 1 / (111320 * Math.cos(48.2 * Math.PI / 180));
  const tr = new SpeedTracker();
  let x = 0, t = 1e6;
  const kmh = [];
  for (const [secs, v, acc, gap] of steps) {
    for (let i = 0; i < secs; i++) {
      t += 1000; x += v;
      if (!gap) {
        const pos = {
          timestamp: t,
          coords: {
            latitude: 48.2 + gauss() * acc * 0.5 * m2lat,
            longitude: 16.37 + (x + gauss() * acc * 0.5) * m2lon,
            accuracy: acc,
            speed: device ? Math.max(0, v + gauss() * 0.3) : null,
          },
        };
        tr.update(pos, t);
      }
      const v2 = tr.tick(t);
      kmh.push(v2 === null ? null : v2 * 3.6);
    }
  }
  return kmh;
}

const max = (a) => Math.max(...a.map((v) => v ?? 0));
const avg = (a) => a.reduce((s, v) => s + (v ?? 0), 0) / a.length;

for (const seed of [3, 11, 29, 57, 101]) {
  // Standing still with 15 m GPS jitter, no device speed: never above 10 km/h,
  // and 0 after the first few seconds.
  const still = sim([[30, 0, 15]], { device: false, seed });
  assert.ok(max(still) <= 10, `jitter seed ${seed}: ${max(still)}`);
  assert.ok(max(still.slice(15)) <= 3, `jitter settles seed ${seed}`);
  // Driving 50 km/h with device speed: within 3 km/h once settled.
  const drive = sim([[20, 13.9, 8]], { device: true, seed }).slice(3);
  assert.ok(Math.abs(avg(drive) - 50) < 3, `device drive seed ${seed}`);
  // Driving without device speed: roughly right (derived lags a little).
  const d2 = sim([[25, 13.9, 8]], { device: false, seed }).slice(15);
  assert.ok(avg(d2) > 38 && avg(d2) < 56, `derived drive seed ${seed}: ${avg(d2)}`);
  // Fixes stop after driving (stopped at a light, iPhone sends nothing): back to 0 within 10 s.
  const stop = sim([[15, 13.9, 8], [10, 0, 8, true]], { device: true, seed });
  assert.equal(stop[stop.length - 1], 0, `gap seed ${seed}`);
  // A wild coarse fix (Wi-Fi, 80 m) while standing doesn't spike the speed.
  assert.ok(max(sim([[10, 0, 8], [1, 0, 80], [10, 0, 8]], { device: false, seed })) <= 6, `coarse seed ${seed}`);
}
console.log('speed tests passed');
