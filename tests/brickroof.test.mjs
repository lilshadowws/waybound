// Brick Town's roofs: bricks and studs follow the building, stay on it and share one colour per roof.
import assert from 'node:assert/strict';
const { blockFeatures } = await import('../js/blocks.js');
const { brickPlan } = await import('../js/brickroof.js');
const { pitchMetres } = await import('../js/brickgrid.js');
const { MAT_KEYS, STRIDE } = await import('../js/mesh.js');

const LAT = 48.2, LON = 16.35, KX = 111320 * Math.cos((LAT * Math.PI) / 180), KY = 110540, p = pitchMetres(LAT);
assert.ok(p > 1.5 && p < 1.7, 'a stud every 1.6 m in Vienna');
const turn = (pts, a, dx = 0) => pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a) + dx, x * Math.sin(a) + y * Math.cos(a)]);
const ll = (pts) => [...pts, pts[0]].map(([x, y]) => [LON + x / KX, LAT + y / KY]);
const inside = ([x, y], rings) => { let inn = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inn = !inn; return inn; };

const SHAPES = {
  house: [[[0, 0], [12, 0], [12, 9], [0, 9]]],
  shed: [[[0, 0], [3, 0], [3, 2.4], [0, 2.4]]],
  L: [[[0, 0], [26, 0], [26, 12], [12, 12], [12, 30], [0, 30]]],
  court: [[[0, 0], [44, 0], [44, 38], [0, 38]], [[14, 12], [14, 26], [30, 26], [30, 12]]],
  round: [Array.from({ length: 24 }, (_, i) => [15 * Math.cos((i / 24) * 6.2832), 15 * Math.sin((i / 24) * 6.2832)])],
  notched: [[[0, 0], [30, 0], [30, 0.4], [32, 0.4], [32, 20], [18, 20], [18, 19.2], [16.8, 19.2], [16.8, 20], [0, 20]]],
  hall: [[[0, 0], [90, 0], [90, 60], [0, 60]]],
};
const kinds = new Set(); let studs = 0;
for (const [name, rings] of Object.entries(SHAPES)) for (const h of [4, 9, 17, 40, 90]) for (let s = 0; s < 12; s++) {
  const a = s * 0.37, dx = s * 61, own = rings.map((r) => turn(r, a, dx)), made = blockFeatures(own.map(ll), { render_height: h, render_min_height: 0 }, 'lego');
  assert.ok(made.every((f) => !['stud', 'rbrick'].includes(f.properties.t)), 'no roof pieces among the walls');
  const { mesh, rows } = made.roof(), info = made.info, what = `${name} ${h} m #${s}`;
  assert.ok(mesh.count > 0 && mesh.v.every(Number.isFinite), `${what}: complete geometry`);
  const plan = brickPlan(info.kind, info.top, info.h1, info.h2, info.wall); kinds.add(plan.type);
  assert.notEqual(plan.slope, plan.wall, `${what}: roof and wall differ in colour`);
  for (const c of [plan.wall, plan.slope, plan.floor, plan.trim, plan.far]) assert.ok(MAT_KEYS.includes(c), c);
  // metres around the first corner, like the roof itself
  const O = own[0][0], R = own.map((r) => r.map(([x, y]) => [x - O[0], y - O[1]]));
  const walls = R.flatMap((r) => r.map((q, i) => { const t = r[(i + 1) % r.length]; return Math.atan2(t[1] - q[1], t[0] - q[0]); }));
  for (const [x, y, ux, uy, n, z, mat, tint] of rows) {
    const l = Math.hypot(ux, uy), d = Math.atan2(uy, ux); studs += n;
    assert.ok(n >= 1 && z >= info.top - 0.01 && MAT_KEYS.includes(mat) && tint > 0.8, what);
    // The spacing only gives way along parapets, where the studs run from corner to corner.
    assert.ok(n === 1 || Math.abs(l / p - 1) < 0.34, `${what}: studs ${(l / p).toFixed(2)} pitches apart`);
    if (n > 1 && name !== 'round' && name !== 'notched') assert.ok(walls.some((w) => Math.abs(Math.sin(2 * (w - d))) < 0.02), `${what}: rows run along the walls`);
    for (const i of [0, n - 1]) assert.ok(inside([x + ux * i, y + uy * i], R) || name === 'notched' || name === 'shed' || plan.type === 'pitched', `${what}: studs stand on the building`);
  }
}
assert.deepEqual([...kinds].sort(), ['flat', 'hall', 'mansard', 'pitched', 'tower'], 'all kinds of roofs');
assert.ok(studs > 5000);

// Row houses: a roof does not lean over the house next door.
let tested = 0;
for (let s = 0; s < 60; s++) {
  const own = [[[0, 0], [11, 0], [11, 12], [0, 12]].map(([x, y]) => [x + s * 37, y])], made = blockFeatures(own.map(ll), { render_height: 9 }, 'lego');
  const { type } = brickPlan(made.info.kind, made.info.top, made.info.h1, made.info.h2, made.info.wall); if (type !== 'pitched' && type !== 'mansard') continue;
  const side = made.roof((x) => x < 0 || x > 11).mesh.v, free = made.roof().mesh.v; let lo = 9, hi = 0, out = 0;
  for (let i = 0; i < side.length; i += STRIDE) { lo = Math.min(lo, side[i]); hi = Math.max(hi, side[i]); }
  for (let i = 0; i < free.length; i += STRIDE) out = Math.max(out, free[i] - 11);
  assert.ok(lo > -0.05 && hi < 11.05, `${type}: stays between its neighbours (${lo.toFixed(2)} to ${hi.toFixed(2)})`); assert.ok(out > 0.2, `${type}: eaves on the free side`); tested++;
}
assert.ok(tested > 10);
// Buildings cut at a tile border get a floor of plates without a parapet along the cut.
assert.ok(blockFeatures(SHAPES.L.map(ll), { render_height: 12 }, 'lego', true).roof().rows.length > 0);
console.log('brickroof: all passed');
