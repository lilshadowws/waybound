// The "you" marker must never be hidden behind 3D buildings: a layer right before it clears the depth.
import assert from 'node:assert/strict';
globalThis.requestAnimationFrame = (f) => { f(); return 0; };
const { createLocationMarker } = await import('../js/locmark.js');
let drawn = 0, layers = [], sources = {}; const on = {};
const map = {
  on: (n, f) => { on[n] = f; }, getZoom: () => 17,
  getSource: (id) => sources[id], addSource: (id) => { sources[id] = { setData() { drawn++; } }; },
  getLayer: (id) => layers.find((l) => l.id === id),
  addLayer: (l, before) => { const i = layers.findIndex((x) => x.id === before); layers.splice(i < 0 ? layers.length : i, 0, l); },
};
const check = () => {
  const i = layers.findIndex((l) => l.id === 'wb-me-3d');
  assert.ok(i > 0); assert.equal(layers[i - 1].id, 'wb-me-front');
  let cleared = 0; layers[i - 1].render({ depthMask() {}, clearDepth() {}, clear() { cleared++; } }); assert.equal(cleared, 1);
};
const m = createLocationMarker(map, () => 'cyber');
m.set([16.37, 48.2], 30); check();
m.redraw(); assert.equal(layers.length, 2);
layers = [{ id: 'building-3d' }]; sources = {}; on['style.load'](); check(); // after a change of look
// standing still draws nothing, moving or turning does
m.set([16.37, 48.2], 30); drawn = 0;
for (let i = 0; i < 100; i++) m.set([16.37, 48.2], 30 + (i % 2) * 0.1);
assert.equal(drawn, 0);
m.set([16.3701, 48.2], 30); assert.equal(drawn, 1);
m.set([16.3701, 48.2], 359.9); m.set([16.3701, 48.2], 0.1); assert.equal(drawn, 2);
for (let i = 1; i <= 50; i++) m.set([16.3701 + i * 5e-7, 48.2], 0); // creeping adds up and is not lost
assert.ok(drawn > 5);
console.log('location marker: all passed');
