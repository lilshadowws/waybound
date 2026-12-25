// Jumping to another city: scenery measures from a nearby origin and starts again there. Tiles of the old city must
// not drag the origin back, which used to freeze the app for minutes.
import assert from 'node:assert/strict';
import { createScenery } from '../js/scenery.js';
import { blockFeatures } from '../js/blocks.js';
const quiet = () => {};
const map = { on: quiet, triggerRepaint: quiet, getZoom: () => 10, getCenter: () => ({ lng: 0, lat: 0 }), getBearing: () => 0, getPitch: () => 0, getSource: () => null, getLayer: () => null, getStyle: () => ({ layers: [] }) };
const s = createScenery(map, () => 'block');
const city = (lon, lat) => Array.from({ length: 12 }, (_, i) => {
  const x = lon + i * 0.02, w = 0.0002, poly = [[[x, lat], [x + w, lat], [x + w, lat + w], [x, lat + w], [x, lat]]];
  return [[poly, blockFeatures(poly, { render_height: 12, render_min_height: 0 }, 'block')]];
});
const t0 = Date.now();
city(16.37, 48.2).forEach((items, i) => s.chunk('v' + i, items));
assert.equal(s.stats().chunks, 12);
city(13.04, 47.8).forEach((items, i) => s.chunk('s' + i, items));
assert.equal(s.stats().chunks, 12, 'only the new city is left');
assert.ok(s.has('s3') && !s.has('v3'), 'the old city is asked for again when you go back');
assert.ok(Date.now() - t0 < 3000, 'no long freeze');
console.log('farjump: all passed');
