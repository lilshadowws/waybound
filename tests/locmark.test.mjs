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
const { KART } = await import('../js/kart.js'), { MINECART } = await import('../js/minecart.js'), { FLOATS } = await import('../js/model.js');
let data = null, repaints = 0, look = 'kart', pick = CURSOR_COLOURS.kart[3];
layers = [{ id: 'building-3d' }]; sources = {}; map.addSource = (id) => { sources[id] = { setData(d) { data = d; } }; }; map.triggerRepaint = () => { repaints++; }; map.removeLayer = (id) => { layers = layers.filter((l) => l.id !== id); };
const c = createLocationMarker(map, () => look, () => pick);
const worn = () => { c.redraw(); const seen = data.features.map((f) => f.properties.c); assert.ok(seen.includes(pick.main) && seen.includes(pick.second) && seen.every((x) => /^#[0-9a-f]{6}$/.test(x)), `${look} ${pick.name}`); };
// The kart and the mine cart are models, with one layer for both
c.set([16.37, 48.2], 30);
assert.deepEqual(layers.map((l) => [l.id, l.type]), [['building-3d', undefined], ['wb-me-3d', 'custom']]);
assert.deepEqual(sources, {}); assert.equal(repaints, 1);
const model = layers[1];
layers = [{ id: 'building-3d' }]; look = 'block'; pick = CURSOR_COLOURS.block[0]; c.redraw();
assert.equal(layers[1], model); assert.deepEqual(sources, {});
layers = [{ id: 'building-3d' }]; for (look of Object.keys(CURSOR_COLOURS)) if (!['kart', 'block'].includes(look)) for (pick of CURSOR_COLOURS[look]) worn();
check();
// A phone that can not draw the models gets both as a stack of flat shapes, and keeps them
layers = [{ id: 'building-3d' }]; sources = {}; look = 'kart'; pick = CURSOR_COLOURS.kart[0]; data = null; c.redraw();
assert.equal(layers[1], model); assert.equal(data, null);
const warn = console.warn; console.warn = () => {};
model.prerender({ isContextLost: () => true }, {}); assert.equal(data, null, 'a graphics chip that is taken away for a moment is no reason');
model.prerender({ isContextLost: () => false }, {}); console.warn = warn;
check(); assert.equal(layers[2].type, 'fill-extrusion'); for (look of ['kart', 'block']) for (pick of CURSOR_COLOURS[look]) worn();

// The models: whole triangles, lengths of one, a material for every part, and inside the box the layer cuts out of the screen
for (const [l, { corners, materials, box }] of Object.entries({ kart: KART, block: MINECART })) {
  const v = corners(), count = v.length / FLOATS; let parts = 0;
  assert.ok(count % 3 === 0 && count < 30000, `${l}: ${count}`);
  for (let i = 0; i < v.length; i += FLOATS) {
    assert.ok(Math.abs(v[i]) <= box[0] && Math.abs(v[i + 1]) <= box[1] && v[i + 2] >= 0 && v[i + 2] <= box[2], `${l}, corner ${i / FLOATS}: ${v.slice(i, i + 3)}`);
    assert.ok(Math.abs(Math.hypot(v[i + 3], v[i + 4], v[i + 5]) - 1) < 1e-3 && v[i + 7] >= 0.25 && v[i + 7] <= 1);
    parts = Math.max(parts, v[i + 6]);
  }
  for (const colour of CURSOR_COLOURS[l]) { const m = materials(colour); assert.ok(m.length > parts && m.length <= 24); assert.ok(m.flat().every(Number.isFinite) && m.every((q) => q.length === 5), `${l} ${colour.name}`); }
}

// The pictures for the settings: the cursor fills them, in its colour, with nothing round it
for (const l of Object.keys(CURSOR_COLOURS)) {
  const px = 40, paint = cursorPictures(l, px), [a, b] = [0, 1].map((i) => paint(CURSOR_COLOURS[l][i])), rows = new Set(), cols = new Set();
  for (let i = 0; i < px * px; i++) if (a[i * 4 + 3]) { rows.add((i / px) | 0); cols.add(i % px); }
  assert.ok(Math.max(rows.size, cols.size) >= px - 4 && Math.min(rows.size, cols.size) > px * 0.6, `${l}: ${cols.size} x ${rows.size}`);
  assert.equal(a[3], 0, l + ': corner'); assert.notDeepEqual(a, b, l + ': two colours, two pictures');
}
console.log('location marker: all passed');
