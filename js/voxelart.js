// Facades of the Block look, built from whole blocks: planks, logs, cobble,
// stone bricks, glass panes, doors. A block is 2 m, 16 pixels across; a tile is
// 8 blocks wide and two storeys (4 blocks) tall, ground floors one storey.
// All block faces are drawn here.

const mul = (c, f) => c.map((v) => Math.max(0, Math.min(255, v * f)));

const WOOD = { oak: [176, 141, 86], spruce: [115, 84, 50], birch: [214, 201, 148], dark: [78, 52, 28] };
const BLOCKS = {
  planks: (col) => (x, y, r) => mul(WOOD[col], (y % 4 === 3 ? 0.68 : 1) * ((x === (y >> 2) * 5 % 16) ? 0.76 : 1) * (0.93 + r() * 0.14)),
  log: (col) => (x, y, r) => mul(WOOD[col], (x % 4 === 0 ? 0.55 : 0.78) * (0.86 + r() * 0.26)),
  cobble: () => { const seeds = [[2, 3], [8, 2], [13, 5], [4, 9], [10, 9], [15, 12], [1, 14], [7, 14]]; return (x, y, r) => { let a = 99, b = 99; for (const [u, v] of seeds) { const dx = Math.min(Math.abs(x - u), 16 - Math.abs(x - u)), dy = Math.min(Math.abs(y - v), 16 - Math.abs(y - v)), d = Math.hypot(dx, dy); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return mul([132, 132, 132], b - a < 1.1 ? 0.58 : (1.08 - a * 0.05) * (0.92 + r() * 0.16)); }; },
  bricks: (c) => (x, y, r) => (y % 4 === 3 || (x + (y >> 2) % 2 * 4) % 8 === 7 ? [168, 154, 142] : mul(c, 0.86 + r() * 0.28)),
  sbrick: (c) => (x, y, r) => mul(c, (y % 8 === 7 || (x + (y >> 3) % 2 * 8) % 16 === 15 ? 0.62 : y % 8 === 0 ? 1.12 : 1) * (0.94 + r() * 0.12)),
  smooth: (c) => (x, y, r) => mul(c, (x === 15 || y === 15 ? 0.86 : x === 0 || y === 0 ? 1.07 : 1) * (0.97 + r() * 0.06)),
};
const S = {
  oak: BLOCKS.planks('oak'), spruce: BLOCKS.planks('spruce'), birch: BLOCKS.planks('birch'),
  olog: BLOCKS.log('oak'), slog: BLOCKS.log('spruce'), dlog: BLOCKS.log('dark'),
  cobble: BLOCKS.cobble(), brick: BLOCKS.bricks([150, 84, 70]), stone: BLOCKS.sbrick([124, 124, 126]), sand: BLOCKS.sbrick([218, 205, 160]),
  quartz: BLOCKS.smooth([232, 228, 220]), conc: BLOCKS.smooth([128, 136, 142]), terra: BLOCKS.smooth([162, 90, 60]), white: BLOCKS.smooth([206, 210, 212]), blue: BLOCKS.smooth([60, 90, 150]),
};
const glass = (edge) => (x, y, r, night, on) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) return edge;
  if (night && on) return mul([255, 206, 120], (x + y) % 9 === 0 ? 1 : 0.88);
  if (x === y + 3 || x === y + 4 || x === y - 6) return night ? [54, 66, 84] : [232, 246, 252];
  return night ? [30, 40, 56] : [150, 198, 222];
};
const door = (c) => (top) => (x, y) => {
  if (x === 0 || x === 15) return mul(c, 0.5);
  if (top && y > 2 && y < 10 && ((x > 2 && x < 7) || (x > 8 && x < 13))) return [150, 198, 222];
  if (!top && x === 12 && y === 1) return [40, 36, 32];
  return mul(c, (x === 7 || x === 8 ? 0.72 : 1) * (y % 8 === 7 ? 0.7 : 1));
};
const DOOR = door(WOOD.oak), DOORS = door(WOOD.dark);
const G = glass([236, 240, 240]), GD = glass([64, 70, 78]), GB = glass([70, 104, 150]);
const torch = (under) => (x, y, r, night) => { if (x >= 7 && x <= 8 && y >= 6 && y <= 13) return y < 8 ? [255, 236, 150] : [120, 88, 48]; const d = Math.hypot(x - 7.5, y - 6); if (night && d < 7) return mul(under(x, y, r), 3 - d * 0.28).map((v, i) => v * [1, 0.8, 0.5][i]); return under(x, y, r); };

// Rows top to bottom, one letter per block.
export const VOXEL = {
  voxoak: { k: { L: S.olog, P: S.oak, G }, rows: ['LPGPPGPP', 'LPPPPPPP', 'LPGPPGPP', 'LPPPPPPP'] },
  voxspruce: { k: { L: S.dlog, P: S.spruce, G, C: S.cobble }, rows: ['LPPGGPPP', 'LCCCCCCC', 'LPPGGPPP', 'LCCCCCCC'] },
  voxbirch: { k: { L: S.slog, P: S.birch, G, W: S.white }, rows: ['LWGWLWGW', 'LWWWLWWW', 'LWGWLWGW', 'LPPPLPPP'] },
  voxbrick: { k: { B: S.brick, G, Q: S.quartz }, rows: ['BGBBGBBG', 'BBBBBBBB', 'BGBBGBBG', 'QQQQQQQQ'] },
  voxsand: { k: { B: S.sand, G: GD, T: S.terra }, rows: ['BBGBBBGB', 'BBGBBBGB', 'TBBBTBBB', 'BTTTBTTT'] },
  voxterra: { k: { B: S.terra, G, W: S.white }, rows: ['WBGGWBGG', 'WBBBWBBB', 'WBGGWBGG', 'WBBBWBBB'] },
  voxstone: { k: { B: S.stone, G: GD, C: S.cobble }, rows: ['CGBGCGBG', 'CGBGCGBG', 'CBBBCBBB', 'CBBBCBBB'] },
  voxquartz: { k: { B: S.quartz, G: GB, C: S.conc }, rows: ['BGGGBGGG', 'BCCCBCCC', 'BGGGBGGG', 'BCCCBCCC'] },
  voxglass: { k: { G: GB, B: S.white, C: S.blue }, rows: ['GGGBGGGB', 'GGGBGGGB', 'GGGBGGGB', 'CCCBCCCB'] },
  voxhall: { k: { B: S.conc, G: GD, C: S.stone }, rows: ['BGGGBGGG', 'BBBBBBBB', 'BBBBBBBB', 'CCCCCCCC'] },
  voxdoor: { g: true, k: { C: S.cobble, L: S.olog, P: S.oak, G, D: DOOR(true), E: DOOR(false), T: torch(S.oak) }, rows: ['LTDPLGGP', 'CCECCCCC'] },
  voxdoorb: { g: true, k: { C: S.stone, G, D: DOORS(true), E: DOORS(false), T: torch(S.stone), Q: S.sand }, rows: ['QTDQGGGQ', 'CCECCCCC'] },
  voxshop: { g: true, k: { C: S.stone, G, D: DOOR(true), E: DOOR(false), Q: S.quartz }, rows: ['QGGGQGDG', 'CGGGCGEG'] },
};

export function voxelFacade(name, W, H, rand, night) {
  const v = VOXEL[name], TW = 128, TH = v.rows.length * 16, art = new Uint8ClampedArray(TW * TH * 3), dim = night ? 0.4 : 1;
  v.rows.forEach((row, by) => [...row].forEach((ch, bx) => {
    const on = rand() < 0.62, f = v.k[ch];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const c = f(x, y, rand, night, on), light = night && c[0] > 200 && c[2] < 170 && c[0] > c[2] * 1.4;
      const glassy = f === G || f === GD || f === GB;
      const k = (light || (glassy && night && x > 0 && y > 0 && x < 15 && y < 15)) ? 1 : dim;
      art.set([c[0] * k, c[1] * k, c[2] * k], ((by * 16 + y) * TW + bx * 16 + x) * 3);
    }
  }));
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = (Math.floor((y * TH) / H) * TW + Math.floor((x * TW) / W)) * 3, i = (y * W + x) * 4; out[i] = art[s]; out[i + 1] = art[s + 1]; out[i + 2] = art[s + 2]; out[i + 3] = 255; }
  return out;
}
