// The things that stand on the map: trees, lamps, and what makes each world its
// own. All original low-poly models in metres, base at the origin. Each look
// says what grows where (WORLD below); js/scenery.js places them.
import { Mesh } from './mesh.js';

const M = (fn) => { const m = new Mesh(); fn(m); return m; };
const TAU = Math.PI * 2;

// ---------- trees ----------
const broad = (leaf, leafb) => M((m) => { // round-crowned tree
  m.tube(0, 0, 0, 0.26, 0.16, 3, 'trunk', 6, false);
  m.ball(0, 0, 5.2, 2.5, 2.2, leaf, 9, 5, 1, 0.09); m.tint(1.12).ball(0.9, -0.7, 6.3, 1.5, 1.35, leafb, 8, 4, 1, 0.1); m.tint(0.9).ball(-1.2, 0.8, 4.7, 1.5, 1.3, leafb, 7, 4, 1, 0.1);
});
const pine = (leaf) => M((m) => { m.tube(0, 0, 0, 0.24, 0.14, 1.8, 'trunk', 6, false); [[1.3, 2.3, 3.2], [3.2, 1.8, 2.9], [5, 1.25, 2.9]].forEach(([z, r, h], i) => m.tint(0.88 + i * 0.12).tube(0, 0, z, r, 0, h, leaf, 9, false)); });
const palm = () => M((m) => {
  let x = 0, z = 0; for (let i = 0; i < 6; i++) { m.tint(i % 2 ? 0.92 : 1.06).tube(x, 0, z, 0.24 - i * 0.02, 0.21 - i * 0.02, 1.6, 'trunk', 6, false, 0.12, 0); x += 0.12; z += 1.6; }
  for (let i = 0; i < 9; i++) { // fronds: two drooping leaves each
    const a = (i / 9) * TAU, c = Math.cos(a), s = Math.sin(a), P = (r, w, h) => [x + c * r - s * w, s * r + c * w, z + h];
    m.tint(i % 2 ? 0.85 : 1.1);
    m.quad(P(0.1, -0.1, 0), P(1.7, -0.45, 0.65), P(1.7, 0.45, 0.65), P(0.1, 0.1, 0), 'leaf'); m.quad(P(1.7, -0.45, 0.65), P(3.1, -0.06, -0.7), P(3.1, 0.06, -0.7), P(1.7, 0.45, 0.65), 'leafb');
  }
  m.tint(0.8).ball(x, 0, z - 0.2, 0.4, 0.35, 'trunk', 6, 3);
});
const dead = () => M((m) => { // bare, twisted
  m.tube(0, 0, 0, 0.34, 0.2, 2.6, 'trunk', 6, false, 0.3, 0.1);
  for (const [a, l, z, up] of [[0.4, 2.2, 2.4, 2], [2.4, 2.4, 2.2, 1.7], [4.2, 1.9, 1.9, 1.9], [5.4, 1.4, 2.5, 2.6]]) { const q = [0.3 * (z / 2.6), 0.1]; m.tube(q[0], q[1], z, 0.13, 0.07, up * 0.6, 'trunk', 5, false, Math.cos(a) * l * 0.6, Math.sin(a) * l * 0.6); m.tube(q[0] + Math.cos(a) * l * 0.6, q[1] + Math.sin(a) * l * 0.6, z + up * 0.6, 0.07, 0, up * 0.7, 'trunk', 4, false, Math.cos(a + 0.6) * l * 0.4, Math.sin(a + 0.6) * l * 0.4); }
});
const voxTree = () => M((m) => { // cubes only
  for (let i = 0; i < 3; i++) m.tint(i % 2 ? 0.92 : 1).box(0, 0, i * 1.5, 1.2, 1.2, 1.5, 'trunk');
  for (const [x, y, z, s] of [[0, 0, 4.5, 4.4], [0, 0, 6, 2.8]]) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { if (Math.abs(i) + Math.abs(j) === 2 && s < 3) continue; const k = s / 3; m.tint(0.86 + ((i * 3 + j * 5 + 9) % 4) * 0.08).box(x + i * k, y + j * k, z, k, k, 1.5, (i + j) % 2 ? 'leaf' : 'leafb'); }
});
const legoTree = () => M((m) => { // stacked round plates with studs
  m.tube(0, 0, 0, 0.45, 0.45, 1.6, 'trunk', 10, false);
  [[1.6, 2.2], [2.9, 1.8], [4.2, 1.35], [5.5, 0.8]].forEach(([z, r], i) => { m.tint(i % 2 ? 1.08 : 0.95).tube(0, 0, z, r, r * 0.72, 1.3, 'leaf', 10); if (i < 3) for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; m.tint(1.15).tube(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, z + 0.3, 0.2, 0.2, 0.55, 'leafb', 6); } });
  m.tint(1.2).tube(0, 0, 6.8, 0.3, 0.3, 0.3, 'leafb', 8);
});
const toonTree = () => M((m) => { m.tube(0, 0, 0, 0.42, 0.3, 2.2, 'trunk', 8, false); m.ball(0, 0, 4.4, 2.5, 2.4, 'leaf', 10, 6); m.tint(1.14).ball(0.9, 0.7, 5.6, 1.4, 1.3, 'leafb', 8, 5); for (const [a, z] of [[0.5, 4], [2.2, 4.8], [3.6, 3.7], [5, 4.6]]) m.tint(1).ball(Math.cos(a) * 2.35, Math.sin(a) * 2.35, z, 0.34, 0.34, 'red', 6, 4); });
const gold = () => M((m) => { // a young golden tree
  m.tube(0, 0, 0, 0.3, 0.12, 3.6, 'glowb', 6, false); for (const a of [0.3, 2.4, 4.5]) m.tube(0, 0, 2.2, 0.1, 0.04, 2, 'glowb', 5, false, Math.cos(a) * 1.3, Math.sin(a) * 1.3);
  m.tint(1).ball(0, 0, 5.2, 1.9, 1.5, 'leafc', 9, 4, 1, 0.16); m.tint(1.15).ball(0.9, 0.7, 5.8, 1.1, 0.9, 'leafc', 7, 4, 1, 0.16); m.tint(0.88).ball(-1.1, -0.5, 4.7, 1.1, 0.9, 'leafc', 7, 4, 1, 0.16);
});
const holoTree = () => M((m) => { m.tube(0, 0, 0, 0.9, 0.7, 0.5, 'dark', 8); m.tube(0, 0, 0.5, 0.07, 0.07, 5.4, 'glowb', 4, false); [[1.4, 1.7, 2.3], [3, 1.25, 2], [4.5, 0.8, 1.7]].forEach(([z, r, h], i) => m.tube(0, 0, z, r, 0, h, i % 2 ? 'leafb' : 'leaf', 6, false)); });
const shardTree = () => M((m) => { // light-lined ruin of a tree
  m.tube(0, 0, 0, 0.2, 0.1, 3, 'trunk', 5, false); for (let i = 0; i < 5; i++) { const a = i * 1.3, r = 0.9; const x = Math.cos(a) * r, y = Math.sin(a) * r, z = 3 + (i % 3) * 0.9; m.tint(0.85 + (i % 3) * 0.15).tube(x, y, z, 0, 0.75, 0.8, 'leaf', 4, false); m.tube(x, y, z + 0.8, 0.75, 0, 0.9, 'leafb', 4, false); }
});
const cactus = () => M((m) => { m.tube(0, 0, 0, 0.34, 0.32, 3.3, 'leafc', 8, false); m.ball(0, 0, 3.3, 0.32, 0.3, 'leafc', 8, 3, 0.5); for (const [s, z, h] of [[1, 1.2, 1.5], [-1, 1.8, 1]]) { m.tint(0.92).tube(s * 0.25, 0, z, 0.2, 0.2, 0.35, 'leafc', 6, false, s * 0.6, 0); m.tint(1.05).tube(s * 0.85, 0, z + 0.3, 0.22, 0.2, h, 'leafc', 6, false); m.ball(s * 0.85, 0, z + 0.3 + h, 0.2, 0.2, 'leafc', 6, 2, 0.5); } });
const bush = (leaf = 'leafb', bloom) => M((m) => { m.ball(0, 0, 0.45, 0.9, 0.65, leaf, 7, 3, 1, 0.12); m.tint(1.12).ball(0.6, 0.3, 0.4, 0.6, 0.5, leaf, 6, 3, 1, 0.12); if (bloom) for (let i = 0; i < 7; i++) { const a = i * 0.9; m.tint(1).ball(Math.cos(a) * 0.75, Math.sin(a) * 0.75, 0.6 + (i % 3) * 0.2, 0.13, 0.13, i % 2 ? bloom : 'bloomb', 5, 2); } });

// ---------- street lamps (light: height and reach of the glow at night) ----------
const lampModern = () => M((m) => { m.tube(0, 0, 0, 0.1, 0.07, 7, 'metal', 6, false); m.box(0.8, 0, 7, 1.7, 0.1, 0.1, 'metal'); m.box(1.5, 0, 6.88, 0.75, 0.26, 0.12, 'lamp'); });
const lampLantern = () => M((m) => { m.tube(0, 0, 0, 0.16, 0.08, 0.7, 'dark', 6, false); m.tube(0, 0, 0.7, 0.06, 0.06, 2.6, 'dark', 6, false); m.tube(0, 0, 3.3, 0.16, 0.26, 0.55, 'lamp', 6, false); m.tube(0, 0, 3.85, 0.34, 0.03, 0.35, 'dark', 6, false); });
const brazier = () => M((m) => { for (const a of [0, 2.1, 4.2]) m.tube(Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0, 0.06, 0.05, 1.25, 'dark', 4, false, -Math.cos(a) * 0.2, -Math.sin(a) * 0.2); m.tube(0, 0, 1.15, 0.26, 0.5, 0.42, 'metal', 8, false); m.tube(0, 0, 1.5, 0.4, 0, 1.15, 'lamp', 6, false); m.tint(1.2).tube(0.1, 0.08, 1.5, 0.22, 0, 0.75, 'glowb', 5, false); });
const lampNeon = () => M((m) => { m.box(0, 0, 0, 0.24, 0.24, 6.4, 'metal'); m.box(0, 0.14, 1, 0.08, 0.05, 5, 'lamp'); m.box(0.9, 0, 6.3, 2, 0.16, 0.12, 'metal'); m.box(1, 0, 6.22, 1.7, 0.12, 0.08, 'lamp'); m.box(-0.45, 0, 3.4, 0.6, 0.08, 1.7, 'glowc'); });
const lampToon = () => M((m) => { m.tube(0, 0, 0, 0.3, 0.2, 0.5, 'white', 8); m.tube(0, 0, 0.5, 0.12, 0.1, 3.7, 'blue', 8, false); m.ball(0, 0, 4.7, 0.62, 0.62, 'lamp', 9, 6); m.tube(0, 0, 5.25, 0.3, 0, 0.4, 'yellow', 8, false); });
const lampVox = () => M((m) => { for (let i = 0; i < 3; i++) m.tint(i % 2 ? 0.9 : 1).box(0, 0, i * 1.1, 0.42, 0.42, 1.1, 'trunk'); m.tint(1).box(0, 0, 3.3, 0.8, 0.8, 0.8, 'lamp'); m.box(0, 0, 4.1, 0.95, 0.95, 0.2, 'dark'); });
const lampLego = () => M((m) => { m.tube(0, 0, 0, 0.5, 0.5, 0.35, 'dark', 10); m.tube(0, 0, 0.35, 0.16, 0.16, 3.9, 'dark', 8, false); m.tube(0, 0, 4.25, 0.4, 0.4, 0.75, 'lamp', 10); m.tube(0, 0, 5, 0.22, 0.22, 0.2, 'lamp', 8); });
const beacon = () => M((m) => { m.tube(0, 0, 0, 0.7, 0.45, 0.4, 'dark', 6); m.tube(0, 0, 0.4, 0.13, 0.05, 3.6, 'metal', 4, false); m.tube(0, 0, 3.3, 0, 0.3, 0.35, 'lamp', 4, false); m.tube(0, 0, 3.65, 0.3, 0, 0.7, 'lamp', 4, false); });

// ---------- everything else ----------
const hydrant = () => M((m) => { m.tube(0, 0, 0, 0.2, 0.17, 0.62, 'red', 8, false); m.ball(0, 0, 0.62, 0.19, 0.17, 'red', 8, 3, 0.5); m.box(0, 0, 0.36, 0.56, 0.15, 0.15, 'yellow'); });
const billboard = () => M((m) => { for (const x of [-2.2, 2.2]) m.tube(x, 0, 0, 0.14, 0.14, 4.2, 'metal', 6, false); m.box(0, 0, 4, 7, 0.3, 3.2, 'metal'); m.box(0, -0.18, 4.2, 6.6, 0.06, 2.8, 'sign'); m.box(0, 0.18, 4.2, 6.6, 0.06, 2.8, 'glowc'); });
const signal = () => M((m) => { m.tube(0, 0, 0, 0.1, 0.08, 5.6, 'metal', 6, false); m.box(-1.6, 0, 5.4, 3.4, 0.1, 0.1, 'metal'); m.box(-3, 0, 4.35, 0.36, 0.3, 1.05, 'dark'); m.box(-3, -0.17, 5.05, 0.22, 0.05, 0.22, 'red'); m.box(-3, -0.17, 4.75, 0.22, 0.05, 0.22, 'yellow'); m.box(-3, -0.17, 4.45, 0.22, 0.05, 0.22, 'green'); });
const grave = () => M((m) => { m.tint(0.9).box(0, 0, 0, 0.9, 0.5, 0.18, 'stone'); m.tint(1).box(0, 0, 0.1, 0.62, 0.16, 0.95, 'stone', 0); m.tube(0, 0, 1.05, 0.31, 0.02, 0.3, 'stone', 4, false); });
const column = () => M((m) => { m.box(0, 0, 0, 1.3, 1.3, 0.35, 'stone'); m.tint(1.08).tube(0, 0, 0.35, 0.45, 0.4, 3.1, 'stone', 9, false); m.tint(0.85).tube(0, 0, 3.4, 0.42, 0.18, 0.5, 'stone', 6); m.tint(0.95).tube(1.5, 0.6, 0.35, 0.36, 0.36, 0.7, 'stone', 7); });
const statue = () => M((m) => { m.box(0, 0, 0, 1.6, 1.6, 1.1, 'stone'); m.tint(1.1).tube(0, 0, 1.1, 0.55, 0.28, 2, 'stone', 7, false); m.ball(0, 0, 3.35, 0.28, 0.33, 'stone', 7, 4); m.tint(0.95).box(0, -0.42, 1.5, 0.12, 0.08, 2.1, 'metal'); m.box(0, -0.42, 3.0, 0.62, 0.09, 0.1, 'metal'); });
const vending = () => M((m) => { m.box(0, 0, 0, 1.1, 0.8, 2, 'dark'); m.box(-0.12, -0.42, 0.5, 0.7, 0.04, 1.3, 'glowb'); m.box(0.4, -0.42, 0.9, 0.12, 0.04, 0.5, 'glowc'); m.box(0, -0.42, 1.85, 1.05, 0.04, 0.1, 'glow'); });
const holoAd = () => M((m) => { m.tube(0, 0, 0, 0.7, 0.55, 0.45, 'dark', 8); m.tube(0, 0, 0.45, 0.5, 1.4, 1, 'glowb', 8, false); m.box(0, 0, 1.6, 2.2, 0.05, 3.4, 'sign'); });
const neonSign = () => M((m) => { m.box(0, 0, 0, 0.18, 0.18, 7, 'metal'); m.box(0.8, 0, 2.6, 1.3, 0.22, 4.2, 'dark'); for (let i = 0; i < 4; i++) m.box(0.8, -0.13, 2.8 + i, 0.85, 0.05, 0.7, i % 2 ? 'glow' : 'glowc'); for (let i = 0; i < 4; i++) m.box(0.8, 0.13, 2.8 + i, 0.85, 0.05, 0.7, i % 2 ? 'glow' : 'glowc'); });
const wagon = () => M((m) => {
  m.box(0, 0, 0.9, 3.4, 1.5, 0.6, 'trunk'); for (const [x, y] of [[-1.1, -0.85], [1.1, -0.85], [-1.1, 0.85], [1.1, 0.85]]) for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU, b = ((k + 1) / 8) * TAU, r = 0.62; m.quad([x + Math.cos(a) * r, y, 0.64 + Math.sin(a) * r], [x + Math.cos(b) * r, y, 0.64 + Math.sin(b) * r], [x + Math.cos(b) * (r - 0.14), y, 0.64 + Math.sin(b) * (r - 0.14)], [x + Math.cos(a) * (r - 0.14), y, 0.64 + Math.sin(a) * (r - 0.14)], 'dark'); }
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI, b = ((k + 1) / 8) * Math.PI, P = (x, t) => [x, Math.cos(t) * 0.85, 1.5 + Math.sin(t) * 1.25]; m.quad(P(1.7, a), P(1.7, b), P(-1.7, b), P(-1.7, a), 'white'); }
});
const barrel = () => M((m) => { for (const [x, y] of [[0, 0], [0.8, 0.2], [0.35, 0.75]]) { m.tube(x, y, 0, 0.3, 0.37, 0.45, 'trunk', 8, false); m.tint(0.95).tube(x, y, 0.45, 0.37, 0.3, 0.45, 'trunk', 8); m.tint(1); } });
const hitch = () => M((m) => { for (const x of [-1.2, 1.2]) m.box(x, 0, 0, 0.14, 0.14, 1.1, 'trunk'); m.box(0, 0, 0.95, 2.9, 0.12, 0.12, 'trunk'); m.tint(0.9).box(0, 0.75, 0.15, 1.9, 0.6, 0.45, 'trunk'); m.tint(1).box(0, 0.75, 0.5, 1.7, 0.42, 0.06, 'glass'); });
const telegraph = () => M((m) => { m.tube(0, 0, 0, 0.14, 0.1, 7.4, 'trunk', 6, false); for (const z of [6.2, 6.9]) { m.box(0, 0, z, 2.2, 0.12, 0.12, 'trunk'); for (const x of [-0.95, -0.4, 0.4, 0.95]) m.tube(x, 0, z + 0.12, 0.05, 0.04, 0.16, 'glass', 5); } });
const waterTower = () => M((m) => { for (const [x, y] of [[-1.3, -1.3], [1.3, -1.3], [1.3, 1.3], [-1.3, 1.3]]) m.tube(x, y, 0, 0.13, 0.11, 5.4, 'trunk', 4, false, -x * 0.2, -y * 0.2); m.tint(1.1).tube(0, 0, 5.3, 1.75, 1.65, 2.7, 'trunk', 12, false); m.tint(1).tube(0, 0, 8, 1.95, 0, 1.1, 'roof', 12, false); });
const mushroom = (cap) => M((m) => { m.tube(0, 0, 0, 0.62, 0.5, 1.5, 'white', 10, false); m.ball(0, 0, 1.35, 1.65, 1.35, cap, 12, 5, 0.5); m.tube(0, 0, 1.2, 0.55, 1.65, 0.16, 'white', 12, false); for (const [a, t] of [[0.4, 0.5], [1.9, 0.6], [3.3, 0.45], [4.9, 0.62]]) m.ball(Math.cos(a) * 1.65 * Math.cos(t), Math.sin(a) * 1.65 * Math.cos(t), 1.35 + Math.sin(t) * 1.35, 0.36, 0.3, 'white', 7, 4); m.ball(0, 0, 2.62, 0.4, 0.14, 'white', 8, 3, 0.5); });
const pipe = () => M((m) => { m.tube(0, 0, 0, 0.85, 0.85, 1.7, 'green', 14, false); m.tint(1.12).tube(0, 0, 1.55, 1.08, 1.08, 0.6, 'green', 14, false); for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, b = ((i + 1) / 14) * TAU; m.quad([Math.cos(a) * 1.08, Math.sin(a) * 1.08, 2.15], [Math.cos(b) * 1.08, Math.sin(b) * 1.08, 2.15], [Math.cos(b) * 0.8, Math.sin(b) * 0.8, 2.15], [Math.cos(a) * 0.8, Math.sin(a) * 0.8, 2.15], 'green'); } m.tube(0, 0, 1.75, 0.8, 0.8, 0.05, 'dark', 14); });
const prizeBox = () => M((m) => { m.box(0, 0, 1.3, 1.25, 1.25, 1.25, 'glass', 0.6); m.box(0, 0, 1.62, 0.6, 0.6, 0.6, 'glow', 0.6); });
const tyres = () => M((m) => { for (const [x, y, n] of [[0, 0, 3], [0.95, 0.1, 2], [-0.95, 0.05, 3]]) for (let i = 0; i < n; i++) m.tint(i % 2 ? 1 : 1).tube(x, y, i * 0.36, 0.48, 0.48, 0.34, i % 2 ? 'white' : 'red', 10); });
const flags = () => M((m) => { m.tube(0, 0, 0, 0.09, 0.07, 6, 'white', 6, false); m.quad([0.07, 0, 4.2], [2.1, 0.25, 4.4], [2.1, 0.25, 5.7], [0.07, 0, 5.8], 'sign'); m.ball(0, 0, 6.1, 0.17, 0.17, 'yellow', 6, 4); });
const minifig = () => M((m) => { // a plain toy person
  m.box(-0.2, 0, 0, 0.36, 0.36, 0.7, 'blue'); m.box(0.2, 0, 0, 0.36, 0.36, 0.7, 'blue'); m.box(0, 0, 0.7, 0.9, 0.42, 0.75, 'red'); for (const x of [-0.56, 0.56]) m.box(x, -0.08, 0.8, 0.2, 0.26, 0.6, 'red'); m.tube(0, 0, 1.45, 0.27, 0.27, 0.46, 'yellow', 9); m.tube(0, 0, 1.91, 0.14, 0.14, 0.1, 'yellow', 7);
});
const legoFlower = () => M((m) => { for (const [x, y, k] of [[0, 0, 'red'], [0.7, 0.4, 'yellow'], [-0.5, 0.6, 'white']]) { m.tube(x, y, 0, 0.07, 0.07, 0.75, 'leaf', 5, false); m.tube(x, y, 0.7, 0.32, 0.32, 0.18, k, 8); m.tube(x, y, 0.88, 0.13, 0.13, 0.1, 'yellow', 6); } });
const flowers = () => M((m) => { for (let i = 0; i < 6; i++) { const a = i * 1.05, r = 0.35 + (i % 3) * 0.28, x = Math.cos(a) * r, y = Math.sin(a) * r; m.box(x, y, 0, 0.05, 0.05, 0.4, 'leaf'); m.box(x, y, 0.36, 0.2, 0.2, 0.2, i % 2 ? 'bloom' : 'bloomb'); } });
const pylon = () => M((m) => { // broken tower stump with light seams
  m.tint(1).tube(0, 0, 0, 1.2, 0.8, 5.2, 'stone', 5, false, 0.35, 0.1); m.tint(0.8).tube(0.35, 0.1, 5.2, 0.8, 0.12, 1.1, 'stone', 5, false, 0.4, 0); m.tint(1); for (const z of [1.2, 2.6, 4]) m.tube(0.35 * (z / 5.2), 0.1 * (z / 5.2), z, 1.26 - z * 0.075, 1.25 - z * 0.075, 0.12, 'glow', 5, false); m.tint(0.9).tube(1.9, 0.9, 0, 0.7, 0.2, 0.9, 'stone', 4);
});
const crystal = () => M((m) => { for (const [x, y, r, h, k] of [[0, 0, 0.5, 2.6, 'glow'], [0.7, 0.2, 0.32, 1.6, 'glowb'], [-0.45, 0.5, 0.28, 1.2, 'glow']]) { m.tube(x, y, 0, r * 0.7, r, h * 0.55, k, 5, false); m.tube(x, y, h * 0.55, r, 0, h * 0.45, k, 5, false); } });
const crate = () => M((m) => { m.tint(1).box(0, 0, 0, 1.3, 1.3, 1.3, 'metal'); m.box(0, 0, 0.55, 1.34, 1.34, 0.14, 'glow'); m.tint(0.85).box(1.2, 0.5, 0, 0.8, 0.8, 0.8, 'metal', 0.4); });
const rock = () => M((m) => { m.ball(0, 0, 0.25, 0.95, 0.75, 'rock', 6, 3, 1, 0.2); m.tint(0.88).ball(0.9, 0.35, 0.15, 0.5, 0.42, 'rock', 5, 3, 1, 0.2); });
const bench = () => M((m) => { m.box(0, 0, 0.42, 1.7, 0.5, 0.07, 'trunk'); m.box(0, 0.26, 0.55, 1.7, 0.06, 0.4, 'trunk'); for (const x of [-0.7, 0.7]) m.box(x, 0, 0, 0.08, 0.45, 0.42, 'metal'); });
const voxBox = () => M((m) => { m.box(0, 0, 0, 1.1, 1.1, 1.1, 'trunk'); m.tint(0.75).box(0, 0, 0.68, 1.13, 1.13, 0.12, 'dark'); m.tint(1).box(0, -0.57, 0.55, 0.2, 0.06, 0.32, 'yellow'); });
const voxGourd = () => M((m) => { m.tint(1).box(0, 0, 0, 1, 1, 1, 'bloom'); m.tint(0.88).box(1.1, 0.2, 0, 1, 1, 1, 'bloom'); m.tint(1).box(0, 0, 1, 0.2, 0.2, 0.22, 'leaf'); });

// ---------- on the roofs ----------
const ac = () => M((m) => { m.box(0, 0, 0, 1.5, 1.2, 0.95, 'metal'); m.tint(0.6).tube(0, 0, 0.95, 0.44, 0.44, 0.05, 'dark', 8); });
const solar = () => M((m) => { for (const x of [-1.05, 0, 1.05]) m.quad([x - 0.5, -0.75, 0.25], [x + 0.5, -0.75, 0.25], [x + 0.5, 0.75, 1], [x - 0.5, 0.75, 1], 'solar'); m.box(0, 0.7, 0, 3, 0.06, 0.95, 'metal'); });
const tank = () => M((m) => { for (const [x, y] of [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]]) m.box(x, y, 0, 0.13, 0.13, 1.7, 'metal'); m.tube(0, 0, 1.7, 1.25, 1.2, 2, 'trunk', 10, false); m.tube(0, 0, 3.7, 1.4, 0, 0.8, 'roofb', 10, false); });
const mast = () => M((m) => { m.tube(0, 0, 0, 0.16, 0.05, 8, 'metal', 5, false); m.box(0, 0, 3, 0.9, 0.06, 0.06, 'metal'); m.box(0, 0, 4.6, 0.6, 0.06, 0.06, 'metal'); m.ball(0, 0, 8.1, 0.16, 0.16, 'red', 5, 3); });
const chimney = () => M((m) => { m.box(0, 0, 0, 0.75, 0.6, 1.9, 'wallb'); m.tint(1.1).box(0, 0, 1.9, 0.9, 0.75, 0.16, 'trim'); m.tint(0.8).tube(0, 0, 2.06, 0.15, 0.12, 0.36, 'roof', 6); });
const dormer = () => M((m) => { // looks along -y, sits on a slope
  m.quad([-0.65, -0.9, 0], [0.65, -0.9, 0], [0.65, -0.9, 1.25], [-0.65, -0.9, 1.25], 'wall'); m.quad([-0.42, -0.93, 0.25], [0.42, -0.93, 0.25], [0.42, -0.93, 1.12], [-0.42, -0.93, 1.12], 'glass'); m.tri([-0.65, -0.9, 1.25], [0.65, -0.9, 1.25], [0, -0.9, 1.85], 'wall');
  m.quad([-0.65, 1.6, 0], [-0.65, -0.9, 0], [-0.65, -0.9, 1.25], [-0.65, 1.6, 1.25], 'wall'); m.quad([0.65, -0.9, 0], [0.65, 1.6, 0], [0.65, 1.6, 1.25], [0.65, -0.9, 1.25], 'wall');
  m.quad([0.82, -1.05, 1.12], [0.82, 1.6, 1.12], [0, 1.6, 1.9], [0, -1.05, 1.9], 'roof'); m.quad([-0.82, 1.6, 1.12], [-0.82, -1.05, 1.12], [0, -1.05, 1.9], [0, 1.6, 1.9], 'roof');
});
const roofAd = () => M((m) => { for (const x of [-2.4, 0, 2.4]) m.box(x, 0.2, 0, 0.12, 0.12, 1.4, 'metal'); m.box(0, 0, 1.2, 6.2, 0.22, 2.6, 'dark'); m.box(0, -0.14, 1.35, 5.8, 0.05, 2.3, 'sign'); m.box(0, 0.14, 1.35, 5.8, 0.05, 2.3, 'sign'); });
const dish = () => M((m) => { m.tube(0, 0, 0, 0.1, 0.08, 1.2, 'metal', 5, false); m.tube(0.1, -0.2, 1.1, 0.12, 0.85, 0.5, 'white', 9, false, 0.1, -0.35); });
const vent = () => M((m) => { m.tube(0, 0, 0, 0.3, 0.3, 0.9, 'metal', 7); m.tint(1.1).ball(0, 0, 1.05, 0.42, 0.34, 'metal', 7, 3); });
const pennant = () => M((m) => { m.tube(0, 0, 0, 0.07, 0.05, 3.2, 'white', 5, false); m.tri([0.05, 0, 2.2], [1.6, 0.2, 2.7], [0.05, 0, 3.1], 'red'); });

export const PROPS = {
  oak: broad('leaf', 'leafb'), oakb: broad('leafb', 'leafc'), pine: pine('leaf'), pineb: pine('leafb'), palm: palm(), dead: dead(), gold: gold(), voxTree: voxTree(), legoTree: legoTree(), toonTree: toonTree(), holoTree: holoTree(), shardTree: shardTree(), cactus: cactus(),
  bush: bush(), bloomBush: bush('leafb', 'bloom'), rock: rock(),
  lampModern: lampModern(), lampLantern: lampLantern(), brazier: brazier(), lampNeon: lampNeon(), lampToon: lampToon(), lampVox: lampVox(), lampLego: lampLego(), beacon: beacon(),
  hydrant: hydrant(), billboard: billboard(), signal: signal(), bench: bench(), grave: grave(), column: column(), statue: statue(), vending: vending(), holoAd: holoAd(), neonSign: neonSign(), wagon: wagon(), barrel: barrel(), hitch: hitch(), telegraph: telegraph(), waterTower: waterTower(),
  mushroom: mushroom('red'), mushroomb: mushroom('green'), pipe: pipe(), prizeBox: prizeBox(), tyres: tyres(), flags: flags(), minifig: minifig(), legoFlower: legoFlower(), flowers: flowers(), pylon: pylon(), crystal: crystal(), crate: crate(), voxBox: voxBox(), voxGourd: voxGourd(),
  ac: ac(), solar: solar(), tank: tank(), mast: mast(), chimney: chimney(), dormer: dormer(), roofAd: roofAd(), dish: dish(), vent: vent(), pennant: pennant(),
};

// What grows and stands where. Weights are relative; every look fills every
// slot, so all worlds have the same features (tests/themes.test.mjs checks it).
//   wood, park, yard   trees in forests, in parks, on open ground between houses
//   street             trees along roads
//   lamp               street lamp
//   verge              small things beside the road
//   open               small things in parks and on open ground
//   grave              cemeteries
export const WORLD = {
  block: { wood: { voxTree: 1 }, park: { voxTree: 1 }, yard: { voxTree: 1 }, street: { voxTree: 1 }, lamp: 'lampVox', verge: { voxBox: 1, flowers: 2 }, open: { flowers: 4, voxGourd: 1, voxBox: 0.4 }, grave: { grave: 1 } },
  normal: { wood: { oak: 2, pine: 1 }, park: { oak: 3, oakb: 1 }, yard: { oak: 1 }, street: { oak: 1 }, lamp: 'lampModern', verge: { bench: 1 }, open: { bush: 2, bench: 1 }, grave: { grave: 1 } },
  la: { wood: { oak: 2, palm: 1 }, park: { palm: 2, oak: 2 }, yard: { palm: 2, oak: 1 }, street: { palm: 1 }, lamp: 'lampModern', verge: { hydrant: 3, bench: 1, signal: 0.6, billboard: 0.35 }, open: { bush: 2, bloomBush: 2, bench: 1, rock: 1 }, grave: { grave: 1 } },
  souls: { wood: { dead: 2, pine: 2, gold: 0.5 }, park: { gold: 1.4, dead: 1, oakb: 1 }, yard: { dead: 2, gold: 1 }, street: { dead: 1, gold: 0.5 }, lamp: 'brazier', verge: { column: 1, grave: 1, statue: 0.5 }, open: { grave: 2, column: 1, rock: 2, statue: 0.5 }, grave: { grave: 6, statue: 0.6 } },
  cyber: { wood: { holoTree: 2, pine: 1 }, park: { holoTree: 1 }, yard: { holoTree: 1 }, street: { holoTree: 1 }, lamp: 'lampNeon', verge: { vending: 3, neonSign: 2, holoAd: 1 }, open: { holoAd: 1, crate: 1, bush: 1 }, grave: { grave: 1 } },
  west: { wood: { pine: 3, pineb: 1, dead: 0.3 }, park: { pine: 1, oak: 1, cactus: 0.6 }, yard: { cactus: 1, dead: 1, pine: 1 }, street: { telegraph: 1 }, lamp: 'lampLantern', verge: { hitch: 3, barrel: 3, wagon: 1 }, open: { cactus: 1, rock: 2, bush: 2, wagon: 0.3, waterTower: 0.12 }, grave: { grave: 1 } },
  kart: { wood: { toonTree: 3, pine: 1, mushroom: 0.4 }, park: { toonTree: 2, mushroom: 1, palm: 0.6 }, yard: { toonTree: 1, mushroomb: 0.6 }, street: { toonTree: 1, flags: 1 }, lamp: 'lampToon', verge: { tyres: 3, prizeBox: 2, pipe: 1, mushroom: 1 }, open: { flowers: 3, mushroomb: 1, pipe: 1, bloomBush: 2 }, grave: { grave: 1 } },
  lego: { wood: { legoTree: 1 }, park: { legoTree: 1 }, yard: { legoTree: 1 }, street: { legoTree: 1 }, lamp: 'lampLego', verge: { minifig: 3, hydrant: 1, signal: 0.7 }, open: { legoFlower: 4, minifig: 1 }, grave: { grave: 1 } },
  stellar: { wood: { shardTree: 3, dead: 1 }, park: { shardTree: 1 }, yard: { shardTree: 1 }, street: { shardTree: 1 }, lamp: 'beacon', verge: { crate: 2, crystal: 1, pylon: 0.5 }, open: { crystal: 2, pylon: 1, crate: 1 }, grave: { grave: 1 } },
};
// Reach of the ground glow at night in metres (0: no light).
export const LIGHTS = { lampModern: 9, lampLantern: 7, brazier: 9, lampNeon: 11, lampToon: 8, lampVox: 8, lampLego: 8, beacon: 7, holoAd: 5, vending: 4, neonSign: 6, prizeBox: 3, holoTree: 4, gold: 3.5, crystal: 3, pylon: 3 };
