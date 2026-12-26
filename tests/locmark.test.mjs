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

// The chosen colour is on the map, in every design (tests/cursorcolors.test.mjs has the colours themselves)
const { cursorPictures } = await import('../js/locmark.js');
const { CURSOR_COLOURS } = await import('../js/cursorcolors.js');
const { kartModel } = await import('../js/kart.js');
let data = null, repaints = 0, look = 'kart', pick = CURSOR_COLOURS.kart[3];
layers = [{ id: 'building-3d' }]; sources = {}; map.addSource = (id) => { sources[id] = { setData(d) { data = d; } }; }; map.triggerRepaint = () => { repaints++; }; map.removeLayer = (id) => { layers = layers.filter((l) => l.id !== id); };
const c = createLocationMarker(map, () => look, () => pick);
const worn = () => { c.redraw(); const seen = data.features.map((f) => f.properties.c); assert.ok(seen.includes(pick.main) && seen.includes(pick.second) && seen.every((x) => /^#[0-9a-f]{6}$/.test(x)), `${look} ${pick.name}`); };
// The kart is a model with one layer of its own
c.set([16.37, 48.2], 30);
assert.deepEqual(layers.map((l) => [l.id, l.type]), [['building-3d', undefined], ['wb-me-3d', 'custom']]);
assert.deepEqual(sources, {}); assert.equal(repaints, 1);
const model = layers[1];
layers = [{ id: 'building-3d' }]; for (look of Object.keys(CURSOR_COLOURS)) if (look !== 'kart') for (pick of CURSOR_COLOURS[look]) worn();
check();
// A phone that can not draw the model gets the kart as a stack of flat shapes, and keeps it
layers = [{ id: 'building-3d' }]; sources = {}; look = 'kart'; pick = CURSOR_COLOURS.kart[0]; data = null; c.redraw();
assert.equal(layers[1], model); assert.equal(data, null);
const warn = console.warn; console.warn = () => {};
model.prerender({ isContextLost: () => true }, {}); assert.equal(data, null, 'a graphics chip that is taken away for a moment is no reason');
model.prerender({ isContextLost: () => false }, {}); console.warn = warn;
check(); assert.equal(layers[2].type, 'fill-extrusion'); for (pick of CURSOR_COLOURS.kart) worn();

// The model: whole numbers, lengths of one, and inside the box the layer cuts out of the screen
const { v, count } = kartModel();
assert.equal(v.length, count * 8); assert.ok(count % 3 === 0 && count < 30000);
for (let i = 0; i < v.length; i += 8) {
  assert.ok(Math.abs(v[i]) <= 0.9 && Math.abs(v[i + 1]) <= 1.2 && v[i + 2] >= 0 && v[i + 2] <= 0.7, `corner ${i / 8}: ${v.slice(i, i + 3)}`);
  assert.ok(Math.abs(Math.hypot(v[i + 3], v[i + 4], v[i + 5]) - 1) < 1e-3 && v[i + 7] >= 0.25 && v[i + 7] <= 1);
}

// The pictures for the settings: the cursor fills them, in its colour, with nothing round it
for (const l of Object.keys(CURSOR_COLOURS)) {
  const px = 40, paint = cursorPictures(l, px), [a, b] = [0, 1].map((i) => paint(CURSOR_COLOURS[l][i])), rows = new Set(), cols = new Set();
  for (let i = 0; i < px * px; i++) if (a[i * 4 + 3]) { rows.add((i / px) | 0); cols.add(i % px); }
  assert.ok(Math.max(rows.size, cols.size) >= px - 4 && Math.min(rows.size, cols.size) > px * 0.6, `${l}: ${cols.size} x ${rows.size}`);
  assert.equal(a[3], 0, l + ': corner'); assert.notDeepEqual(a, b, l + ': two colours, two pictures');
}
console.log('location marker: all passed');
