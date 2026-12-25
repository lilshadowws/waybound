// Road surfaces seen close up: asphalt with cracks and tyre marks, cobbles,
// rutted dirt, wet neon streets, road plates, voxel gravel, hologram lanes.
// Each is a see-through overlay on the road's own colour, painted for a piece
// of road LENGTH metres long and as wide as the road class, one image per
// zoom level so a cobble keeps its real size.
import { metresToPx } from './roads.js';

export const LENGTH = 16; // metres of road per image
export const SURFACE_WIDTHS = [10, 8, 6, 3.6]; // metres; the style picks the nearest for a class
export const SURFACE_ZOOMS = [17, 18, 19, 20];

const PAINT = {
  asphalt(t) { t.speck(520, 0.09, 0.09); t.wheel(0.1); t.cracks(3, 0.3); t.patch(1); t.manhole(0.5); },
  track(t) { t.speck(260, 0.07, 0.08); t.skid(3, 0.2); t.wheel(0.06); },
  wet(t) { t.speck(420, 0.16, 0.1); t.pools(4, ['#ff2fa0', '#00e5ff', '#8a5bff', '#ffc24a']); t.cracks(2, 0.35); t.manhole(0.6); },
  cobble(t) { t.setts(0.42, 0.3); },
  dirt(t) { t.speck(420, 0.13, 0.12); t.ruts(0.2); t.pebbles(26); t.tufts(10); },
  plate(t) { t.speck(60, 0.03, 0.06); t.seams(); },
  voxel(t) { t.blocks(1); },
  holo(t) { t.scan('#6fc2ff'); },
};
export const SURFACES = Object.keys(PAINT);

function kit(g, L, W, rand) {
  const dark = (a) => `rgba(0,0,0,${a})`, light = (a) => `rgba(255,255,255,${a})`;
  const dot = (x, y, r) => { for (const dx of [0, -L, L]) { g.beginPath(); g.arc(x + dx, y, r, 0, 7); g.fill(); } };
  const line = (pts) => { for (const dx of [0, -L, L]) { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y) : g.moveTo(x + dx, y))); g.stroke(); } };
  const n = (k) => Math.round((k * W) / 8);
  return {
    speck(k, a, b) { for (let i = 0; i < n(k); i++) { g.fillStyle = i % 2 ? dark(a * rand() * 2) : light(b * rand() * 2); dot(rand() * L, rand() * W, 0.03 + rand() * 0.07); } },
    wheel(a) { for (const f of W > 5 ? [0.17, 0.35, 0.65, 0.83] : [0.3, 0.7]) { const y = f * W, gr = g.createLinearGradient(0, y - 0.45, 0, y + 0.45); gr.addColorStop(0, dark(0)); gr.addColorStop(0.5, dark(a)); gr.addColorStop(1, dark(0)); g.fillStyle = gr; g.fillRect(0, y - 0.45, L, 0.9); } },
    cracks(k, a) { g.strokeStyle = dark(a); g.lineWidth = 0.05; for (let i = 0; i < k; i++) { let x = rand() * L, y = rand() * W; const p = [[x, y]]; for (let j = 0; j < 7; j++) { x += 0.3 + rand() * 0.5; y += (rand() - 0.5) * 0.7; p.push([x, y]); } line(p); } },
    patch(k) { for (let i = 0; i < k; i++) { g.fillStyle = dark(0.13); const w = 1.4 + rand() * 2, h = 0.9 + rand(); g.fillRect(rand() * (L - w), 0.5 + rand() * (W - h - 1), w, h); } },
    manhole(p) { if (W < 5 || rand() > p + 0.4) return; const x = 2 + rand() * (L - 4), y = W * (rand() < 0.5 ? 0.27 : 0.73); g.fillStyle = dark(0.4); dot(x, y, 0.36); g.strokeStyle = light(0.18); g.lineWidth = 0.05; for (const r of [0.31, 0.18]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); } },
    skid(k, a) { g.strokeStyle = dark(a); g.lineWidth = 0.24; for (let i = 0; i < k; i++) { const x = rand() * L, y = W * (0.2 + rand() * 0.6), l = 3 + rand() * 4, b = (rand() - 0.5) * 1.6; for (const o of [-0.75, 0.75]) { const p = []; for (let j = 0; j <= 8; j++) p.push([x + (l * j) / 8, y + o + b * (j / 8) ** 2]); line(p); } } },
    pools(k, cols) { for (let i = 0; i < k; i++) { const c = cols[i % cols.length], x = rand() * L, y = W * (0.12 + rand() * 0.76), l = 1.2 + rand() * 2.4, h = 0.25 + rand() * 0.5; for (const dx of [0, -L, L]) { g.save(); g.translate(x + dx, y); g.scale(l, h); const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, c + '66'); gr.addColorStop(0.6, c + '2e'); gr.addColorStop(1, c + '00'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); } } },
    setts(s, a) { const cols = Math.round(L / s), rows = Math.max(2, Math.round(W / (s * 0.82))), w = L / cols, h = W / rows; g.fillStyle = dark(a); g.fillRect(0, 0, L, W); for (let r = 0; r < rows; r++) for (let c = -1; c < cols; c++) { const v = rand(), x = (c + (r % 2) / 2) * w, m = 0.05; if (c < 0 && !(r % 2)) continue; const col = v < 0.5 ? light(0.1 + v * 0.4) : dark((v - 0.5) * 0.24); g.save(); g.beginPath(); g.roundRect(x + m, r * h + m, w - 2 * m, h - 2 * m, 0.09); g.clip(); g.clearRect(x, r * h, w, h); g.fillStyle = col; g.fillRect(x, r * h, w, h); g.fillStyle = light(0.12); g.fillRect(x, r * h + m, w, 0.06); g.restore(); } },
    ruts(a) { for (const f of W > 5 ? [0.22, 0.42, 0.6, 0.8] : [0.3, 0.7]) { g.lineWidth = 0.26; g.strokeStyle = dark(a); const p = [], q = []; for (let j = 0; j <= 16; j++) { const y = f * W + Math.sin((j / 16) * Math.PI * 4 + f * 9) * 0.14; p.push([(L * j) / 16, y]); q.push([(L * j) / 16, y + 0.2]); } line(p); g.strokeStyle = light(a * 0.7); g.lineWidth = 0.1; line(q); } },
    pebbles(k) { for (let i = 0; i < n(k); i++) { const x = rand() * L, y = rand() * W, r = 0.06 + rand() * 0.1; g.fillStyle = dark(0.25); dot(x + 0.04, y + 0.05, r); g.fillStyle = light(0.3); dot(x, y, r); } },
    tufts(k) { g.strokeStyle = 'rgba(90,96,48,0.55)'; g.lineWidth = 0.06; for (let i = 0; i < k; i++) { const x = rand() * L, y = rand() < 0.5 ? rand() * 0.6 : W - rand() * 0.6; for (let j = -2; j <= 2; j++) line([[x, y], [x + j * 0.12, y - 0.32]]); } },
    seams() { g.strokeStyle = dark(0.35); g.lineWidth = 0.1; line([[0.05, 0], [0.05, W]]); g.strokeStyle = light(0.3); g.lineWidth = 0.08; line([[0.16, 0], [0.16, W]]); const gr = g.createLinearGradient(0, 0, 0, W); gr.addColorStop(0, light(0.16)); gr.addColorStop(0.3, light(0)); gr.addColorStop(1, dark(0.1)); g.fillStyle = gr; g.fillRect(0, 0, L, W); },
    blocks(s) { const q = s / 4; for (let y = 0; y < W; y += q) for (let x = 0; x < L; x += q) { const v = rand(); g.fillStyle = v < 0.5 ? dark(0.02 + v * 0.3) : light((v - 0.5) * 0.3); g.fillRect(x, y, q + 0.01, q + 0.01); } g.fillStyle = dark(0.14); for (let x = 0; x < L; x += s) g.fillRect(x, 0, 0.05, W); for (let y = 0; y < W; y += s) g.fillRect(0, y, L, 0.05); },
    scan(c) { g.fillStyle = c + '24'; for (let x = 0; x < L; x += 1) g.fillRect(x, 0, 0.05, W); g.strokeStyle = c + '66'; g.lineWidth = 0.09; for (const x of [3, 11]) for (const o of [0, 0.5, 1]) line([[x + o, W * 0.32], [x + o + 0.7, W * 0.5], [x + o, W * 0.68]]); },
  };
}

// Image for an id "rt-<surface>-<width in dm>-<zoom>", or null.
export function roadSurface(id, dpr) {
  const m = /^rt-([a-z]+)-(\d+)-(\d+)$/.exec(id);
  if (!m || !PAINT[m[1]]) return null;
  const W = m[2] / 10, z = +m[3], css = metresToPx(LENGTH, z), cw = Math.round(css * dpr), ch = Math.max(2, Math.round(metresToPx(W, z) * dpr));
  const el = document.createElement('canvas'); el.width = cw; el.height = ch;
  const g = el.getContext('2d', { willReadFrequently: true });
  if (!g.roundRect) g.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
  g.scale(cw / LENGTH, ch / W);
  let s = m[1].length * 977 + +m[2];
  const rand = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
  PAINT[m[1]](kit(g, LENGTH, W, rand));
  return { image: { width: cw, height: ch, data: g.getImageData(0, 0, cw, ch).data }, pixelRatio: cw / css };
}
// The style's line-pattern: nearest painted width per road class, one image per zoom.
export function surfaceExpr(surface, classes, metres) {
  const near = (w) => SURFACE_WIDTHS.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a));
  const at = (z) => ['match', ['get', 'class'], ...classes.flatMap((c) => [c, `rt-${surface}-${near(metres(c)) * 10}-${z}`]), `rt-${surface}-60-${z}`];
  return ['step', ['zoom'], at(SURFACE_ZOOMS[0]), ...SURFACE_ZOOMS.slice(1).flatMap((z) => [z, at(z)])];
}
