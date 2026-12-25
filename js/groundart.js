// Ground and water textures for the game looks: lawns, forest canopy, sand,
// waves, paving, cobbles, dirt, map paper, hologram grids. Painted here, seamless
// (everything drawn over an edge is drawn again on the other side), in the
// layer's own colour so day and night follow the palette. A tile is 128 px wide
// on screen.

const N = 128;
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

const P = {
  // Mown grass: short blades in two tones and soft patches.
  glawn(t) { t.patches(9, 34, 0.05); t.blades(620, 4, 0.13); },
  // Rough meadow with flowers.
  gmeadow(t) { t.patches(10, 30, 0.09); t.blades(560, 6, 0.18); t.dots(26, 1.1, ['#f4e9a8', '#f7f7ef', '#d98fb0'], 0.8); },
  // Dry grass with bare earth.
  gscrub(t) { t.patches(12, 26, 0.12, '#8a6a3a'); t.blades(420, 5, 0.18); t.dots(40, 1, ['#5d5030', '#d8c48e'], 0.45); },
  // Race-track lawn: broad mown chequers.
  gstripe(t) { t.sq(0, 0, 64, 1.07); t.sq(64, 64, 64, 1.07); t.sq(64, 0, 64, 0.955); t.sq(0, 64, 64, 0.955); t.blades(240, 4, 0.08); },
  // A forest seen from above: overlapping round crowns, lit from the upper left.
  gcanopy(t) { t.crowns(190, 3.6, 7.5, false); },
  gpines(t) { t.crowns(210, 2.8, 5.5, true); },
  gsand(t) { t.speck(700, 0.1); t.ripples(9, 0.07, 3.2); },
  gdirt(t) { t.patches(12, 30, 0.08); t.speck(900, 0.14); t.pebbles(34, 0.8, 2, 0.8); },
  gmud(t) { t.patches(14, 26, 0.13); t.speck(700, 0.16); t.pebbles(30, 1, 2.6, 0.75); t.blades(120, 5, 0.2, '#5f6a3a'); },
  gconc(t) { t.speck(700, 0.05); t.patches(7, 34, 0.035); t.grid(64, 0.09, 1); },
  gpave(t) { t.slabs(16, 16, 0.07, 0.2); },
  gcobble(t) { t.setts(11, 0.14, 0.34); },
  gwet(t) { t.speck(700, 0.16); t.grid(64, 0.3, 1); t.patches(8, 26, 0.16, '#7a5cff'); t.patches(5, 20, 0.12, '#00c8e8'); },
  gpanel(t) { t.speck(260, 0.08); t.grid(32, 0.28, 1); t.grid(128, 0.4, 2); },
  gfield(t) { for (let y = 0; y < N; y += 8) { t.bar(0, y, N, 3.4, 0.9); t.bar(0, y + 3.4, N, 1.4, 1.08); } t.speck(500, 0.1); },
  // Paved ground seen from far away, where single stones would look like boulders.
  gplain(t) { t.speck(420, 0.05); t.patches(8, 30, 0.04); },
  gclay(t) { t.speck(500, 0.06); t.grid(64, 0.06, 2); },
  // Old map paper: fibres, stains, fine speckle.
  gpaper(t) { t.patches(9, 40, 0.05, '#8a6a3a'); t.speck(520, 0.07); t.fibres(60, 0.08); },
  // Drawn symbols on map paper: tufts, little trees.
  gtufts(t) { t.speck(420, 0.07); t.patches(7, 34, 0.05, '#6a6a34'); t.tufts(15); },
  gwoodink(t) { t.speck(420, 0.07); t.patches(9, 30, 0.08, '#3f4a24'); t.treeink(17); },
  // Water.
  gwaves(t) { t.patches(8, 40, 0.05, '#ffffff'); t.ripples(13, 0.13, 2.4); t.glints(26, 0.2); },
  gdark(t) { t.patches(9, 36, 0.1, '#000000'); t.ripples(10, 0.09, 2); t.glints(10, 0.1); },
  gneonsea(t) { t.ripples(12, 0.22, 2.2); t.streaks(16, ['#ff2fa0', '#00e5ff', '#ffe14a'], 0.2); },
  gtoon(t) { t.toon(9); },
  gink(t) { t.speck(260, 0.05); t.inkwaves(14); },
  // Hologram ground.
  gholo(t) { t.lines(16, '#6fc2ff', 0.1); t.lines(64, '#6fc2ff', 0.2); t.ticks(64, '#9fdcff', 0.55); t.speck(120, 0.12); },
  gholot(t) { t.lines(64, '#6fc2ff', 0.14); t.contours(6, '#6fe0d0', 0.22); },
  gholow(t) { t.ripples(14, 0.24, 1.6); t.lines(64, '#6fc2ff', 0.12); },
  gholoh(t) { t.hatch(8, '#6fc2ff', 0.14); t.lines(64, '#6fc2ff', 0.16); },
};

function kit(g, c, rand) {
  const col = (f, a = 1) => `rgba(${clamp(c[0] * f)},${clamp(c[1] * f)},${clamp(c[2] * f)},${a})`;
  const K = Math.max(...c) < 120 ? 0.45 : 1; // night palettes are dark
  const hx = (h, a, k = K) => { const v = [1, 3, 5].map((i) => clamp(parseInt(h.slice(i, i + 2), 16) * k)); return `rgba(${v[0]},${v[1]},${v[2]},${a})`; };
  // Runs fn at every wrapped copy of a spot that reaches over an edge.
  const wrap = (x, y, r, fn) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) if (x + dx > -r && x + dx < N + r && y + dy > -r && y + dy < N + r) fn(x + dx, y + dy); };
  const tone = () => (rand() < 0.5 ? 1 : -1);
  const ang = (a) => (a > 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${-a})`);
  return {
    patches(n, r, a, tint) { for (let i = 0; i < n; i++) { const q = r * (0.6 + rand() * 0.8), s = tone(); wrap(rand() * N, rand() * N, q, (x, y) => { const gr = g.createRadialGradient(x, y, 0, x, y, q); const k = tint ? hx(tint, a) : ang(a * s); gr.addColorStop(0, k); gr.addColorStop(1, k.replace(/[\d.]+\)$/, '0)')); g.fillStyle = gr; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); }); } },
    blades(n, l, a, tint) { g.lineWidth = 0.9; g.lineCap = 'round'; for (let i = 0; i < n; i++) { const x = rand() * N, y = rand() * N, d = (rand() - 0.5) * l * 0.7, h = l * (0.6 + rand() * 0.6), s = tint ? hx(tint, a * 2) : ang(a * tone()); wrap(x, y, l, (u, v) => { g.strokeStyle = s; g.beginPath(); g.moveTo(u, v); g.lineTo(u + d, v - h); g.stroke(); }); } },
    dots(n, r, cols, a) { for (let i = 0; i < n; i++) { const k = hx(cols[Math.floor(rand() * cols.length)], a); wrap(rand() * N, rand() * N, 3, (x, y) => { g.fillStyle = k; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }); } },
    speck(n, a) { for (let i = 0; i < n; i++) { g.fillStyle = ang(a * tone() * (0.4 + rand())); g.fillRect(rand() * (N - 1), rand() * (N - 1), 1, 1); } },
    sq(x, y, s, f) { g.fillStyle = col(f); g.fillRect(x, y, s, s); },
    bar(x, y, w, h, f) { g.fillStyle = col(f); g.fillRect(x, y, w, h); },
    crowns(n, r0, r1, pine) {
      g.fillStyle = col(0.55); g.fillRect(0, 0, N, N);
      for (let i = 0; i < n; i++) {
        const r = r0 + rand() * (r1 - r0), f = 0.85 + rand() * 0.35, seed = rand() * 6;
        wrap(rand() * N, rand() * N, r + 4, (x, y) => {
          g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.arc(x + 2, y + 3, r, 0, 7); g.fill();
          g.fillStyle = col(f * 0.86); g.beginPath();
          const k = pine ? 9 : 11;
          for (let j = 0; j <= k * 2; j++) { const a = (j / (k * 2)) * 6.283 + seed, q = r * (j % 2 ? (pine ? 0.62 : 0.88) : 1); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
          g.fill();
          g.fillStyle = col(f * 1.14); g.beginPath(); g.arc(x - r * 0.24, y - r * 0.26, r * 0.55, 0, 7); g.fill();
          if (pine) { g.fillStyle = col(f * 1.35); g.beginPath(); g.arc(x - r * 0.1, y - r * 0.12, r * 0.18, 0, 7); g.fill(); }
          else for (let j = 0; j < 5; j++) { const a = seed * 3 + j * 1.3; g.fillStyle = col(f * (j % 2 ? 1.28 : 0.98)); g.beginPath(); g.arc(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45, r * 0.2, 0, 7); g.fill(); }
        });
      }
    },
    ripples(n, a, w) { g.lineWidth = w * 0.5; for (let i = 0; i < n; i++) { const y0 = (i + rand() * 0.5) * (N / n), am = 1.5 + rand() * 2, ph = rand() * 6, k = 1 + Math.floor(rand() * 2), s = ang(a * (i % 2 ? 1 : -1)); for (const dy of [-N, 0, N]) { g.strokeStyle = s; g.beginPath(); for (let x = -2; x <= N + 2; x += 4) { const y = y0 + dy + Math.sin((x / N) * 6.2832 * k + ph) * am * 1.6; if (x < 0) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); } } },
    glints(n, a) { g.lineCap = 'round'; g.lineWidth = 1; for (let i = 0; i < n; i++) { const l = 3 + rand() * 7; wrap(rand() * N, rand() * N, 12, (x, y) => { g.strokeStyle = `rgba(255,255,255,${a})`; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 1.6, x + l, y); g.stroke(); }); } },
    streaks(n, cols, a) { for (let i = 0; i < n; i++) { const k = cols[i % cols.length], h = 8 + rand() * 22; wrap(rand() * N, rand() * N, 32, (x, y) => { const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, hx(k, 0, 1)); gr.addColorStop(0.5, hx(k, a, 1)); gr.addColorStop(1, hx(k, 0, 1)); g.fillStyle = gr; g.fillRect(x, y, 2 + rand(), h); }); } },
    pebbles(n, r0, r1, a) { for (let i = 0; i < n; i++) { const r = r0 + rand() * (r1 - r0), f = 0.8 + rand() * 0.5; wrap(rand() * N, rand() * N, 5, (x, y) => { g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.arc(x + 0.7, y + 0.8, r, 0, 7); g.fill(); g.fillStyle = col(f, a); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }); } },
    grid(s, a, w) { g.fillStyle = `rgba(0,0,0,${a})`; for (let i = 0; i < N; i += s) { g.fillRect(i, 0, w, N); g.fillRect(0, i, N, w); } g.fillStyle = `rgba(255,255,255,${a * 0.5})`; for (let i = 0; i < N; i += s) { g.fillRect(i + w, 0, 1, N); g.fillRect(0, i + w, N, 1); } },
    slabs(w, h, v, joint) { g.fillStyle = `rgba(0,0,0,${joint})`; g.fillRect(0, 0, N, N); for (let r = 0; r < N / h; r++) for (let x = r % 2 ? -w / 2 : 0; x < N; x += w) { const f = 1 + (rand() - 0.5) * v * 2; if (x < 0) { g.fillStyle = col(1); g.fillRect(x + 0.6, r * h + 0.6, w - 1.2, h - 1.2); g.fillRect(x + N + 0.6, r * h + 0.6, w - 1.2, h - 1.2); } else if (x + w <= N) { g.fillStyle = col(f); g.fillRect(x + 0.6, r * h + 0.6, w - 1.2, h - 1.2); } } },
    setts(s, v, joint) { g.fillStyle = `rgba(0,0,0,${joint})`; g.fillRect(0, 0, N, N); const k = N / Math.round(N / s); for (let r = 0; r * k < N - 1; r++) { const o = r % 2 ? k / 2 : 0; for (let x = 0; x < N - 1; x += k) { const f = 1 + (rand() - 0.5) * v * 2.4; wrap(x + o + k / 2, r * k + k / 2, k, (u, y) => { g.fillStyle = col(f); g.beginPath(); g.roundRect(u - k / 2 + 0.7, y - k / 2 + 0.7, k - 1.4, k - 1.4, 2.4); g.fill(); g.fillStyle = 'rgba(255,255,255,0.09)'; g.fillRect(u - k / 2 + 2, y - k / 2 + 1.6, k - 5, 1.2); }); } } },
    fibres(n, a) { g.lineWidth = 0.6; for (let i = 0; i < n; i++) { const l = 6 + rand() * 12, d = rand() * 6.28, s = ang(a * tone()); wrap(rand() * N, rand() * N, 20, (x, y) => { g.strokeStyle = s; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(d) * l * 0.5 + 1.5, y + Math.sin(d) * l * 0.5, x + Math.cos(d) * l, y + Math.sin(d) * l); g.stroke(); }); } },
    tufts(n) { g.lineWidth = 1; for (let i = 0; i < n; i++) wrap(rand() * N, rand() * N, 8, (x, y) => { g.strokeStyle = col(0.62, 0.75); g.beginPath(); for (const d of [-3, -1, 1, 3]) { g.moveTo(x + d * 0.6, y); g.lineTo(x + d * 1.3, y - 5 + Math.abs(d) * 0.7); } g.stroke(); }); },
    treeink(n) { for (let i = 0; i < n; i++) { const s = 5 + rand() * 3; wrap(rand() * N, rand() * N, 14, (x, y) => { g.fillStyle = col(0.72); g.strokeStyle = col(0.45); g.lineWidth = 0.9; g.beginPath(); g.moveTo(x, y - s * 1.5); g.lineTo(x + s * 0.75, y); g.lineTo(x - s * 0.75, y); g.closePath(); g.fill(); g.stroke(); g.fillStyle = col(0.5); g.beginPath(); g.moveTo(x, y - s * 1.5); g.lineTo(x + s * 0.75, y); g.lineTo(x + s * 0.1, y); g.closePath(); g.fill(); g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 2.5); g.stroke(); }); } },
    toon(n) { g.lineCap = 'round'; for (let i = 0; i < n; i++) { const w = 7 + rand() * 8; wrap(rand() * N, rand() * N, 22, (x, y) => { g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 2.2; g.beginPath(); g.arc(x, y, w / 2, Math.PI * 1.1, Math.PI * 1.9); g.moveTo(x + w * 0.52, y - 1.5); g.arc(x + w, y, w / 2, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.strokeStyle = 'rgba(0,40,140,0.16)'; g.beginPath(); g.moveTo(x - w * 0.4, y + 4); g.lineTo(x + w * 1.2, y + 4); g.stroke(); }); } },
    inkwaves(n) { g.lineWidth = 0.9; for (let i = 0; i < n; i++) { const l = 14 + rand() * 24; wrap(rand() * N, rand() * N, 44, (x, y) => { g.strokeStyle = col(0.62, 0.7); g.beginPath(); g.moveTo(x, y); for (let k = 1; k <= 4; k++) g.quadraticCurveTo(x + (l * (k - 0.5)) / 4, y + (k % 2 ? -1.8 : 1.8), x + (l * k) / 4, y); g.stroke(); }); } },
    lines(s, h, a) { g.fillStyle = hx(h, a, 1); for (let i = 0; i < N; i += s) { g.fillRect(i, 0, 1, N); g.fillRect(0, i, N, 1); } },
    ticks(s, h, a) { g.fillStyle = hx(h, a, 1); for (let x = 0; x < N; x += s) for (let y = 0; y < N; y += s) { g.fillRect(x, y, 5, 1); g.fillRect(x, y, 1, 5); g.fillRect((x + N - 4) % N, y, 4, 1); g.fillRect(x, (y + N - 4) % N, 1, 4); } },
    hatch(s, h, a) { g.strokeStyle = hx(h, a, 1); g.lineWidth = 1; for (let i = -N; i < N * 2; i += s) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + N, N); g.stroke(); } },
    contours(n, h, a) { g.strokeStyle = hx(h, a, 1); g.lineWidth = 1; for (let i = 0; i < n; i++) { const r = 8 + rand() * 12, p = rand() * 6; wrap(rand() * N, rand() * N, 60, (x, y) => { for (const k of [1, 1.7, 2.4]) { g.beginPath(); for (let j = 0; j <= 24; j++) { const q = (j / 24) * 6.2832, rr = r * k * (1 + 0.16 * Math.sin(q * 2 + p) + 0.1 * Math.sin(q * 3 + p * 2)); g.lineTo(x + Math.cos(q) * rr, y + Math.sin(q) * rr); } g.stroke(); } }); } },
  };
}

export const isGround = (name) => Object.prototype.hasOwnProperty.call(P, name);
export const GROUND_CSS = N;

export function paintGround(name, c, W, rand) {
  const el = document.createElement('canvas');
  el.width = el.height = W;
  const g = el.getContext('2d', { willReadFrequently: true });
  g.scale(W / N, W / N);
  g.fillStyle = `rgb(${c.join(',')})`; g.fillRect(0, 0, N, N);
  P[name](kit(g, c, rand));
  return new Uint8ClampedArray(g.getImageData(0, 0, W, W).data.buffer);
}
