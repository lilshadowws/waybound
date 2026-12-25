// While you drive the camera moves in every picture, so the map never comes to rest ("idle"). Buildings of the
// tiles that arrive on the way have to show all the same; they used to wait for the next stop.
import assert from 'node:assert/strict';
import { createBlocks } from '../js/blocks.js';
// A canvas that swallows everything: only the buildings matter here.
const nothing = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4) : nothing), apply: () => nothing, set: () => true });
globalThis.document = { createElement: () => nothing };
const on = {}, sources = { 'wb-blocks': {} }, fire = (e, x) => (on[e] || []).forEach((f) => f(x));
const house = (lon) => ({ properties: { render_height: 12, render_min_height: 0 }, geometry: { type: 'Polygon', coordinates: [[[lon, 48.2], [lon + 0.0002, 48.2], [lon + 0.0002, 48.2002], [lon, 48.2002], [lon, 48.2]]] } });
let loaded = [house(16.37)];
const map = {
  on: (e, f) => (on[e] = on[e] || []).push(f), triggerRepaint() {}, getZoom: () => 17, getCenter: () => ({ lng: 16.37, lat: 48.2 }), getBearing: () => 0, getPitch: () => 60, isMoving: () => false,
  getSource: (id) => sources[id], addSource: (id) => { sources[id] = { setData(d) { this.n = d.features.length; } }; }, getLayer: () => null, addLayer() {}, painter: { context: {} },
  getStyle: () => ({ name: 'x-day', layers: [{ id: 'building-3d', source: 'wb-blocks' }] }), querySourceFeatures: () => loaded,
};
const shown = () => Object.keys(sources).filter((k) => sources[k].n).length, wait = (ms) => new Promise((r) => setTimeout(r, ms));
createBlocks(map, () => 'block');
fire('style.load'); await wait(300); assert.equal(shown(), 1);
loaded = [house(16.37), house(16.42)]; for (let i = 0; i < 5; i++) { fire('sourcedata', { sourceId: 'omt', tile: {} }); await wait(400); } // tiles keep coming, no idle
assert.equal(shown(), 2, 'the next part of town is there');

// A phone that cannot keep up is noticed within seconds, a quick one never, and one long wait does not count.
const { createJudge } = await import('../js/scenery.js');
const after = (ms, n, every = 0) => { let hits = 0, at = 0; const j = createJudge(() => { hits++; at ||= t; }); let t = 0; for (let i = 0; i < n; i++) { const d = every && i % every === 0 ? 1200 : ms; t += d; j(d); } return [hits, at]; };
assert.equal(after(16.7, 2000)[0], 0); assert.equal(after(16.7, 2000, 40)[0], 0);
for (const ms of [50, 150, 440, 700]) { const [hits, at] = after(ms, 400); assert.ok(hits > 0 && at < 9000, `${ms} ms a picture`); }
console.log('driving: all passed'); process.exit(0);
