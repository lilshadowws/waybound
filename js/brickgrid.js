// The Brick Town stud grid, shared by the roof texture (smoothart.js) and the
// raised 3D studs (blocks.js) so that they line up exactly.
//
// Roof textures repeat in a fixed pattern anchored to the world, one stud
// every 8 "tile units" (1/1024 of a z14 map tile, about 1.6 m at 48 degrees
// north). Studs sit at the centre of each 8 x 8 cell, and the cells form a
// mosaic of bricks that repeats every 8 studs.

export const WORLD = 2 ** 27; // z14 tile units around the world (16384 tiles of 8192)
export const PITCH = 8; // tile units per stud
export const TILE_STUDS = 8; // the mosaic repeats every 8 studs
export const STUD_RADIUS = 0.31; // of the pitch
export const STUD_HEIGHT = 0.5; // metres

// Primary brick colours (red, blue, yellow, green, orange, white).
export const PALETTE = [[201, 26, 9], [0, 85, 191], [242, 205, 55], [35, 120, 65], [254, 138, 24], [236, 236, 230]];
export const PALETTE_HEX = PALETTE.map(([r, g, b]) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`);

// A fixed mosaic of bricks 1 to 4 studs long and 1 or 2 wide, colours from the palette.
function makeMosaic() {
  let s = 20231;
  const rnd = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
  const N = TILE_STUDS;
  const cell = Array.from({ length: N }, () => Array(N).fill(-1));
  const bricks = [];
  const LENS = [1, 2, 2, 3, 4];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (cell[y][x] >= 0) continue;
      let w = LENS[Math.floor(rnd() * LENS.length)], h = rnd() < 0.3 ? 2 : 1;
      if (rnd() < 0.5) [w, h] = [h, w]; // some bricks run across, some down
      w = Math.min(w, 4); h = Math.min(h, 4);
      const fits = (ww, hh) => {
        if (x + ww > N || y + hh > N) return false;
        for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) if (cell[y + j][x + i] >= 0) return false;
        return true;
      };
      while (!fits(w, h)) { if (w > 1 && (h === 1 || rnd() < 0.5)) w--; else h--; }
      let k = Math.floor(rnd() * PALETTE.length);
      const left = x > 0 ? bricks[cell[y][x - 1]].k : -1, up = y > 0 ? bricks[cell[y - 1][x]].k : -1;
      for (let t = 0; t < 4 && (k === left || k === up); t++) k = Math.floor(rnd() * PALETTE.length);
      const id = bricks.length;
      bricks.push({ x, y, w, h, k });
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) cell[y + j][x + i] = id;
    }
  }
  return { bricks, cell };
}
export const MOSAIC = makeMosaic();

// Colour index of the brick under the stud at lattice position (i, j).
export const studColour = (i, j) => {
  const N = TILE_STUDS;
  return MOSAIC.bricks[MOSAIC.cell[((j % N) + N) % N][((i % N) + N) % N]].k;
};

// World position (tile units) of lattice stud i / j, and back to degrees.
export const lonOfX = (X) => (X / WORLD) * 360 - 180;
export const latOfY = (Y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * Y) / WORLD))) * 180) / Math.PI;
export const xOfLon = (lon) => ((lon + 180) / 360) * WORLD;
export const yOfLat = (lat) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * WORLD;
};
export const studLon = (i) => lonOfX(PITCH * i + PITCH / 2);
export const studLat = (j) => latOfY(PITCH * j + PITCH / 2);
// Metres between studs at a latitude.
export const pitchMetres = (lat) => (PITCH / WORLD) * 40075016.686 * Math.cos((lat * Math.PI) / 180);
