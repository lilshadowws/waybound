// Buildings on a map tile border come once per tile; drawn twice their windows flicker.
import assert from 'node:assert/strict';
import { joinTiles } from '../js/blocks.js';
const n = 2 ** 14, D = 360 / n, W = (8936 / n) * 360 - 180, lat = 48.21;
const tileY = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
const box = (x0, x1, y0 = lat, y1 = lat + 0.0002) => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]];
const props = { render_height: 14 }, b = D / 64; // tiles overlap by 1/64
const at = (poly, x) => ({ poly, props, z: 14, x, y: tileY });
const xs = (it) => it.poly[0].map((p) => p[0]);

// whole in the right tile, cut off in the left one: only the whole one stays
let r = joinTiles([at(box(W + 0.0002, W + b), 8935), at(box(W + 0.0002, W + b + 0.0003), 8936)]);
assert.equal(r.length, 1); assert.ok(!r[0].cut); assert.equal(Math.max(...xs(r[0])), W + b + 0.0003);

// longer than the overlap on both sides: two halves that meet at the border
r = joinTiles([at(box(W - 0.001, W + b), 8935), at(box(W - b, W + 0.001), 8936)]);
assert.equal(r.length, 2); assert.ok(r.every((it) => it.cut));
assert.ok(Math.abs(Math.max(...xs(r[0])) - W) < 1e-9 && Math.abs(Math.min(...xs(r[1])) - W) < 1e-9);

// inside one tile, or without tile numbers: untouched
r = joinTiles([at(box(W + 0.002, W + 0.003), 8936), { poly: box(1, 2), props }]);
assert.equal(r.length, 2); assert.ok(r.every((it) => !it.cut));

// neighbours that touch the border but are different buildings both stay
r = joinTiles([at(box(W - 0.0002, W + 0.0001), 8935), at(box(W + 0.0001, W + b + 0.0002), 8936)]);
assert.equal(r.length, 2);
console.log('tile border: all passed');
