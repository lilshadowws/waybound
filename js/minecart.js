// Block's cursor: a mine cart built of small cubes, loaded with blocks of a mineral, with a lantern and a
// plough in front that points the way. An original design: the cubes are set here, one by one, and nothing
// is taken from a game.
//
// Laid out in cubes: x to the right, y the way you face, z up; the cart stands on z 0.
import { CUBE, rgb } from './model.js';

const SIZE = 0.08, MIDDLE = 3.5; // one cube in the unit space of js/locmark.js, and which y lies on your position
const IRON = ['#2b2e33', '#53575e', '#646971', '#7b8088', '#9ea5ae', '#d5dae0'], FIXED = { black: '#17181b', lamp: '#ffcf5a', glow: '#fff1b8', tail: '#ff4a35' };
const PARTS = [...IRON.map((_, i) => 'iron' + i), ...[0, 1, 2, 3, 4].map((i) => 'gem' + i), ...Object.keys(FIXED)], ID = Object.fromEntries(PARTS.map((k, i) => [k, i]));
// One side of a block of the load: the tones of its cubes, 0 dark to 4 a glint, row by row from the top.
const FACE = ['433332', '322231', '322421', '323221', '332221', '211110'];

// The same "random" number for the same cube every time, 0 to 1.
const speck = (x, y, z) => { let h = Math.imul(x + 17, 374761393) ^ Math.imul(y + 31, 668265263) ^ Math.imul(z + 7, 1440662683); h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

function build() {
  const cubes = new Map(), key = (x, y, z) => x + 64 + (y + 64) * 128 + (z + 64) * 16384;
  // `part` is one part, or picks one for a side of a cube: which way it looks (axis 0 to 2, and -1 or 1) and where it is.
  const set = (x, y, z, part) => cubes.set(key(x, y, z), part);
  const box = (x0, x1, y0, y1, z0, z1, part) => { for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, z, part); };
  const wall = (x0, x1, y0, y1, z, part) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x === x0 || x === x1 || y === y0 || y === y1) set(x, y, z, part); };
  const sheet = (tone) => (axis, dir, x, y, z) => { const s = speck(x, y, z); return 'iron' + (s < 0.16 ? tone - 1 : s > 0.88 ? tone + 1 : tone); };

  // Wheels and floor.
  for (const x of [-9, 7]) for (const cy of [-6, 5]) for (let y = -2; y <= 2; y++) for (let z = 0; z <= 4; z++) {
    const rim = Math.abs(y) === 2 || z === 0 || z === 4; if (Math.abs(y) === 2 && (z === 0 || z === 4)) continue;
    box(x, x + 1, cy + y, cy + y, z, z, rim ? 'black' : y === 0 && z === 2 ? 'iron5' : 'iron2');
  }
  box(-6, 5, -9, 8, 2, 3, 'iron0');
  // The tub: a step out, five rows of sheet iron between corner posts, a bright rim.
  wall(-7, 6, -10, 9, 4, 'iron1');
  for (let z = 5; z <= 9; z++) wall(-8, 7, -11, 10, z, sheet(z < 6 ? 1 : 2));
  for (let z = 5; z <= 9; z++) for (const x of [-8, 7]) for (const y of [-11, 10]) set(x, y, z, 'iron4');
  for (const z of [6, 8]) { for (const y of [-9, 8]) for (const x of [-8, 7]) set(x, y, z, 'iron5'); for (const x of [-6, 5]) set(x, 10, z, 'iron5'); } // rivets
  for (let y = -11; y <= 10; y++) for (let x = -8; x <= 7; x++) if (x < -6 || x > 5 || y < -9 || y > 8) set(x, y, 10, x === -8 || y === 10 ? 'iron5' : x === 7 || y === -11 ? 'iron4' : 'iron3');
  // The load: six blocks, higher towards the front, and one on top of them.
  box(-7, 6, -10, 9, 5, 5, 'gem0');
  for (const [x0, y0, z0] of [[-6, -9, 4], [0, -9, 5], [-6, -3, 6], [0, -3, 5], [-6, 3, 6], [0, 3, 6], [-3, 2, 12]]) {
    box(x0, x0 + 5, y0, y0 + 5, z0, z0 + 5, (axis, dir, x, y, z) => {
      const [X, Y, Z] = [x - x0, y - y0, z - z0], row = axis === 2 ? 5 - Y : 5 - Z, col = axis === 2 ? X : axis === 1 ? (dir < 0 ? X : 5 - X) : dir < 0 ? 5 - Y : Y;
      return 'gem' + Math.max(0, FACE[row][col] - (axis === 2 ? 0 : 1)); // the sides one tone darker than the top
    });
  }
  // The plough, the lantern above it, two lamps at the back.
  for (let i = 0; i < 8; i++) { const w = Math.round(8 - (8 * (i + 0.6)) / 8.6); box(-w, w - 1, 11 + i, 11 + i, 1, 3, (axis, dir, x, y, z) => (x === -w || x === w - 1 || i === 7 ? (z === 3 ? 'iron5' : 'iron4') : axis === 2 ? 'iron' + (2 + (i % 2)) : 'iron4')); }
  box(-2, 1, 11, 12, 5, 8, (axis, dir, x, y, z) => ((axis === 1 ? x === -2 || x === 1 : false) || (axis < 2 && (z === 5 || z === 8)) ? 'black' : speck(x, y, z) < 0.4 ? 'lamp' : 'glow'));
  for (const x of [-6, 4]) { box(x, x + 1, -11, -11, 7, 7, 'tail'); }

  // The skin: the sides with nothing in front of them, darker where cubes meet in a corner.
  const out = [], has = (p) => p[2] < 0 || cubes.has(key(...p));
  for (const [k, part] of cubes) {
    const at = [(k % 128) - 64, (Math.floor(k / 128) % 128) - 64, Math.floor(k / 16384) - 64];
    for (const [axis, dir] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1]]) {
      const front = [...at]; front[axis] += dir; if (cubes.has(key(...front))) continue;
      const u = (axis + 1) % 3, w = (axis + 2) % 3, n = [0, 0, 0], id = ID[typeof part === 'function' ? part(axis, dir, ...at) : part]; n[axis] = dir;
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
        const next = (da, db) => { const p = [...front]; p[u] += da; p[w] += db; return has(p); }, A = next(a, 0), B = next(0, b), p = [...at];
        if (dir > 0) p[axis]++; if (a > 0) p[u]++; if (b > 0) p[w]++;
        return [p[0] * SIZE, (p[1] - MIDDLE) * SIZE, p[2] * SIZE, ...n, id, [1, 0.78, 0.6, 0.45][A && B ? 3 : A + B + next(a, b)]];
      });
      for (const i of q[0][7] + q[2][7] < q[1][7] + q[3][7] ? [1, 2, 3, 1, 3, 0] : [0, 1, 2, 0, 2, 3]) out.push(...q[i]);
    }
  }
  return new Float32Array(out);
}

let corners = null;
export const MINECART = {
  corners: () => (corners ||= build()),
  materials: ({ tones, second, hi }) => [...IRON, ...tones, second, hi, ...Object.values(FIXED)].map((hex, i) => [...rgb(hex), i < IRON.length || PARTS[i] === 'black' || PARTS[i] === 'gem0' ? 0 : PARTS[i].startsWith('gem') ? 0.35 : 1, CUBE]),
  box: [0.8, 1.3, 1.5],
  shadow: [0.4, 0.75, 0.32, 0.5],
};
