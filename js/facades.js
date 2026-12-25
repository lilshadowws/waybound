// Building facades of the game looks, painted in metres.
//
// One tile is 16 m wide and two storeys (8 m) tall; ground floors are one
// storey (4 m) with shopfronts, arcades and doors, drawn on their own piece of
// wall. Every facade is described by a small recipe (wall material, window
// shape and rhythm, trims, extras) and painted here from scratch: original art
// in the mood of each game world, no game files.

export const STOREY_M = 4;
export const TILE_M = 16;

const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
const css = (c, a = 1) => `rgba(${clamp(c[0])},${clamp(c[1])},${clamp(c[2])},${a})`;

// Painting tools for one tile. `c` is the wall colour (already dark at night).
function kit(g, c, night, rand, H) {
  const K = night ? 0.42 : 1;
  const t = {
    g, c, night, rand, H, K,
    W: TILE_M,
    wall: (f = 1, a = 1) => css(c.map((v) => v * f), a),
    // a fixed colour, dimmed at night with the rest of the wall
    fix: (hex, f = 1, a = 1) => css(hexc(hex).map((v) => v * f * K), a),
    // a light: the same day and night
    lit: (hex, a = 1) => css(hexc(hex), a),
    rect: (x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); },
    rr: (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); },
    path: (pts, fill) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); },
    lg: (x0, y0, x1, y1, stops) => { const q = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([p, k]) => q.addColorStop(p, k)); return q; },
    glow: (hex, blur, fn) => { g.save(); g.shadowColor = hex; g.shadowBlur = blur * t.px; fn(); g.restore(); },
  };
  return t;
}
const hexc = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// ---------- wall materials ----------
const WALLS = {
  plain() {},
  stucco({ g, rand, W, H, rect }) {
    for (let i = 0; i < 260; i++) rect(rand() * W, rand() * H, 0.04 + rand() * 0.12, 0.03 + rand() * 0.08, rand() < 0.5 ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.05)');
    for (let i = 0; i < 9; i++) { // rain streaks
      const x = rand() * W, y = rand() * H * 0.6, l = 0.6 + rand() * 1.8;
      const q = g.createLinearGradient(0, y, 0, y + l); q.addColorStop(0, 'rgba(40,30,20,0.12)'); q.addColorStop(1, 'rgba(40,30,20,0)');
      rect(x, y, 0.08 + rand() * 0.2, l, q);
    }
  },
  brick({ wall, rand, W, H, rect }) {
    const bw = 0.5, bh = 0.2;
    rect(0, 0, W, H, wall(0.72));
    for (let r = 0; r < H / bh; r++) for (let x = r % 2 ? -bw / 2 : 0; x < W; x += bw) rect(x + 0.02, r * bh + 0.02, bw - 0.04, bh - 0.04, wall(0.86 + rand() * 0.28));
  },
  ashlar({ wall, rand, W, H, rect }) { // big dressed stone
    rect(0, 0, W, H, wall(0.62));
    const bh = 0.5;
    for (let r = 0; r < H / bh; r++) for (let x = r % 2 ? -0.5 : 0; x < W; x += 1) {
      const f = 0.86 + rand() * 0.24;
      rect(x + 0.025, r * bh + 0.025, 0.95, bh - 0.05, wall(f));
      rect(x + 0.025, r * bh + 0.025, 0.95, 0.05, wall(f * 1.12));
      if (rand() < 0.12) rect(x + 0.1 + rand() * 0.5, r * bh + 0.1, 0.25, 0.2, 'rgba(70,90,40,0.22)'); // moss
    }
  },
  rubble({ wall, rand, W, H, g, rect }) { // fieldstone
    rect(0, 0, W, H, wall(0.58));
    for (let y = 0; y < H; y += 0.4) for (let x = -0.4 * (Math.round(y / 0.4) % 2); x < W;) {
      const w = Math.min(0.4 + rand() * 0.55, 0.95);
      g.beginPath(); g.roundRect(x + 0.02, y + 0.02, w - 0.04, 0.36, 0.1); g.fillStyle = wall(0.82 + rand() * 0.36); g.fill();
      x += w;
    }
  },
  panel({ wall, rand, W, H, rect }) { // concrete or steel panels
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      rect(x, y, 2, 2, wall(0.94 + rand() * 0.12));
      rect(x, y, 2, 0.04, 'rgba(0,0,0,0.3)'); rect(x, y, 0.04, 2, 'rgba(0,0,0,0.3)');
      rect(x + 0.05, y + 0.05, 1.9, 0.03, 'rgba(255,255,255,0.12)');
    }
  },
  clap({ wall, rand, W, H, rect }) { // overlapping boards
    for (let y = 0; y < H; y += 0.25) {
      rect(0, y, W, 0.25, wall(0.96 + rand() * 0.08)); rect(0, y + 0.2, W, 0.05, 'rgba(0,0,0,0.26)'); rect(0, y, W, 0.03, 'rgba(255,255,255,0.14)');
      rect(rand() * W, y, 0.03, 0.22, 'rgba(0,0,0,0.25)');
    }
  },
  logs({ wall, W, H, rect, lg }) {
    for (let y = 0; y < H; y += 0.4) rect(0, y, W, 0.4, lg(0, y, 0, y + 0.4, [[0, wall(1.12)], [0.5, wall(0.95)], [1, wall(0.5)]]));
  },
  corrugated({ wall, W, H, rect, lg, rand }) {
    for (let x = 0; x < W; x += 0.25) rect(x, 0, 0.25, H, lg(x, 0, x + 0.25, 0, [[0, wall(0.75)], [0.4, wall(1.14)], [1, wall(0.75)]]));
    for (let i = 0; i < 26; i++) rect(rand() * W, rand() * H, 0.1 + rand() * 0.3, 0.2 + rand() * 1.1, 'rgba(130,60,20,0.14)');
  },
  timber({ g, wall, fix, W, H, rect, rand }) { // half-timbered: dark frame, pale plaster
    WALLS.stucco({ g, rand, W, H, rect });
    const beam = fix('#4a3524');
    for (let y = 0; y < H; y += 4) {
      rect(0, y, W, 0.24, beam); rect(0, y + 3.76, W, 0.24, beam); rect(0, y + 2.35, W, 0.16, beam);
      for (let x = 0; x < W; x += 2) rect(x - 0.1, y, 0.2, 4, beam);
      g.strokeStyle = beam; g.lineWidth = 0.18;
      for (const x of [2, 10]) { g.beginPath(); g.moveTo(x, y + 3.8); g.lineTo(x + 2, y + 0.2); g.stroke(); }
      for (const x of [6, 14]) { g.beginPath(); g.moveTo(x + 2, y + 3.8); g.lineTo(x, y + 0.2); g.stroke(); }
    }
    rect(W - 0.1, 0, 0.1, H, beam);
    void wall;
  },
};

// ---------- openings ----------
// The outline of a window or door: rect, arch (round top), lancet (pointed), round.
function outline(g, shape, x, y, w, h, grow = 0) {
  x -= grow; y -= grow; w += grow * 2; h += grow * 2;
  g.beginPath();
  if (shape === 'arch') { g.moveTo(x, y + h); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); }
  else if (shape === 'lancet') { const k = Math.min(h * 0.5, w * 0.95); g.moveTo(x, y + h); g.lineTo(x, y + k); g.quadraticCurveTo(x + w * 0.04, y + k * 0.4, x + w / 2, y); g.quadraticCurveTo(x + w * 0.96, y + k * 0.4, x + w, y + k); g.lineTo(x + w, y + h); }
  else if (shape === 'round') g.arc(x + w / 2, y + h / 2, Math.min(w, h) / 2, 0, 7);
  else g.rect(x, y, w, h);
  g.closePath();
}

function pane(t, s, x, y, w, h) {
  const { g, rand, night, lg } = t;
  const on = night ? rand() < (s.lit ?? 0.55) : !!s.always && rand() < s.always;
  const warm = s.glow || ['#ffd58a', '#ffbf66', '#ffe6b8', '#f4c98a'];
  g.save(); outline(g, s.shape, x, y, w, h); g.clip();
  if (on) {
    const c = hexc(warm[Math.floor(rand() * warm.length)]);
    g.fillStyle = lg(0, y, 0, y + h, [[0, css(c)], [1, css(c.map((v) => v * 0.72))]]); g.fillRect(x, y, w, h);
    if (rand() < 0.45) { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x, y, w * (0.15 + rand() * 0.2), h); g.fillRect(x + w * 0.8, y, w * 0.2, h); } // curtains
  } else {
    const a = hexc(s.glass?.[0] || '#a9cbe4'), b = hexc(s.glass?.[1] || '#3f5f7c'), k = night ? 0.2 : 1;
    g.fillStyle = lg(0, y, 0, y + h, [[0, css(a.map((v) => v * k))], [1, css(b.map((v) => v * k))]]); g.fillRect(x, y, w, h);
    if (!night && rand() < 0.4) { g.fillStyle = 'rgba(250,245,232,0.45)'; g.fillRect(x, y, w, h * (0.2 + rand() * 0.4)); } // blinds
    if (!night) { g.fillStyle = 'rgba(255,255,255,0.2)'; g.beginPath(); g.moveTo(x + w * 0.1, y + h); g.lineTo(x + w * 0.6, y); g.lineTo(x + w * 0.85, y); g.lineTo(x + w * 0.35, y + h); g.fill(); }
  }
  g.fillStyle = 'rgba(0,0,0,0.38)'; g.fillRect(x, y, w, 0.12); g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x, y, 0.08, h); // the reveal's shadow
  const f = s.bar || s.frame;
  if (f) {
    g.fillStyle = t.fix(f);
    for (let i = 1; i < (s.cols || 1); i++) g.fillRect(x + (w * i) / s.cols - 0.035, y, 0.07, h);
    for (let i = 1; i < (s.rows || 1); i++) g.fillRect(x, y + (h * i) / s.rows - 0.035, w, 0.07);
  }
  g.restore();
}

function opening(t, s, x, y, w, h) {
  const { g, rect, fix, wall, rand } = t;
  const sur = s.surround ? (s.surround === 'wall' ? wall(1.2) : fix(s.surround)) : null;
  if (sur) { outline(g, s.shape, x, y, w, h, s.sw ?? 0.16); g.fillStyle = sur; g.fill(); }
  if (s.frame) { outline(g, s.shape, x, y, w, h, 0.07); g.fillStyle = fix(s.frame); g.fill(); }
  pane(t, s, x, y, w, h);
  if (s.sill) { rect(x - 0.18, y + h, w + 0.36, 0.12, fix(s.sill)); rect(x - 0.18, y + h + 0.12, w + 0.36, 0.08, 'rgba(0,0,0,0.25)'); }
  if (s.hood) { rect(x - 0.2, y - 0.34, w + 0.4, 0.16, fix(s.hood)); rect(x - 0.2, y - 0.18, w + 0.4, 0.05, 'rgba(0,0,0,0.3)'); }
  if (s.pediment && (Math.floor(x) % 4) < 2) t.path([[x - 0.25, y - 0.2], [x + w / 2, y - 0.62], [x + w + 0.25, y - 0.2]], fix(s.pediment));
  if (s.shutters) {
    const col = s.shutters[Math.floor(rand() * s.shutters.length)], sw = w * 0.42;
    for (const sx of [x - sw - 0.08, x + w + 0.08]) { rect(sx, y, sw, h, fix(col)); for (let ly = y + 0.12; ly < y + h; ly += 0.16) rect(sx + 0.05, ly, sw - 0.1, 0.04, 'rgba(0,0,0,0.3)'); }
  }
  if (s.box && rand() < s.box) { // flower box
    rect(x - 0.05, y + h - 0.02, w + 0.1, 0.26, fix('#7a5232'));
    for (let i = 0; i < 7; i++) { g.fillStyle = [fix('#d8344a'), fix('#f3c23c'), fix('#3f8f3a')][i % 3]; g.beginPath(); g.arc(x + (w * (i + 0.5)) / 7, y + h - 0.05, 0.12, 0, 7); g.fill(); }
  }
  if (s.ac && rand() < s.ac) { rect(x + w * 0.2, y + h - 0.05, w * 0.6, 0.5, fix('#b9bdc0')); rect(x + w * 0.26, y + h + 0.05, w * 0.48, 0.28, fix('#6b7076')); }
}

function balcony(t, b, x, y, w) {
  const { rect, fix, wall } = t;
  rect(x, y, w, 0.2, b.slab ? fix(b.slab) : wall(1.16)); rect(x, y + 0.2, w, 0.16, 'rgba(0,0,0,0.3)');
  if (b.solid) { rect(x, y - 0.95, w, 0.95, fix(b.solid)); rect(x, y - 0.95, w, 0.08, 'rgba(255,255,255,0.3)'); }
  else if (b.glass) { rect(x, y - 0.95, w, 0.95, t.night ? 'rgba(120,150,170,0.22)' : 'rgba(190,220,235,0.5)'); rect(x, y - 1, w, 0.07, fix('#e8ecee')); }
  else { rect(x, y - 1, w, 0.08, fix(b.rail || '#26282b')); for (let i = x + 0.05; i < x + w; i += 0.22) rect(i, y - 0.95, 0.05, 0.95, fix(b.rail || '#26282b')); }
}

// ---------- signs ----------
const FONT = { sans: 'Arial, Helvetica, sans-serif', serif: 'Georgia, "Times New Roman", serif' };
function word(t, txt, x, y, w, h, { bg, fg, glow, font = 'sans', edge }) {
  const { g, rr, fix, lit } = t;
  if (bg) rr(x, y, w, h, 0.08, fix(bg));
  if (edge) { g.strokeStyle = glow ? lit(edge) : fix(edge); g.lineWidth = 0.07; g.beginPath(); g.roundRect(x + 0.06, y + 0.06, w - 0.12, h - 0.12, 0.08); g.stroke(); }
  g.save(); g.fillStyle = glow ? lit(fg) : fix(fg); if (glow) { g.shadowColor = fg; g.shadowBlur = 0.25 * t.px; }
  g.font = `bold ${(h * 0.7).toFixed(2)}px ${FONT[font]}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(txt, x + w / 2, y + h / 2 + h * 0.04, w - 0.25); g.restore();
}
// Made-up signage: strokes that look like lettering but say nothing.
function runes(t, x, y, w, h, col, vertical) {
  const { g, rand } = t, n = Math.max(1, Math.round((vertical ? h / w : w / h) * 1));
  g.save(); g.strokeStyle = t.lit(col); g.shadowColor = col; g.shadowBlur = 0.3 * t.px;
  const s = vertical ? w : h; g.lineWidth = s * 0.11; g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const cx = vertical ? x : x + (i * w) / n, cy = vertical ? y + (i * h) / n : y, q = s * 0.7, o = s * 0.15;
    for (let k = 0; k < 4; k++) { const a = Math.floor(rand() * 3) / 2, b = Math.floor(rand() * 3) / 2; g.beginPath(); if (rand() < 0.5) { g.moveTo(cx + o, cy + o + a * q); g.lineTo(cx + o + q, cy + o + a * q); } else { g.moveTo(cx + o + b * q, cy + o); g.lineTo(cx + o + b * q, cy + o + q); } g.stroke(); }
  }
  g.restore();
}

// ---------- the painter for upper floors ----------
// win: n windows per 16 m, w x h metres, y down from the storey's ceiling.
function upper(t, s) {
  const { rect, wall, fix, H, W, lg, g } = t;
  rect(0, 0, W, H, wall(1));
  (WALLS[s.wall] || WALLS.plain)(t);
  if (s.pilaster) for (let x = 0; x < W; x += s.pilaster) { rect(x, 0, 0.5, H, wall(1.12)); rect(x + 0.5, 0, 0.12, H, 'rgba(0,0,0,0.28)'); }
  for (let fl = 0; fl < H; fl += STOREY_M) {
    if (s.under) s.under(t, fl);
    if (s.win) {
      const w = s.win, step = W / w.n;
      for (let i = 0; i < w.n; i++) {
        if (w.skip && w.skip(i, fl)) continue;
        const x = i * step + (step - w.w) / 2 + (w.dx || 0);
        opening(t, w, x, fl + w.y, w.w, w.h);
        if (s.balcony && s.balcony.at.includes(i)) balcony(t, s.balcony, x - 0.5, fl + w.y + w.h, w.w + 1);
      }
    }
    if (s.band) { // floor band with a shadow under it
      rect(0, fl + STOREY_M - 0.3, W, 0.22, s.band === 'wall' ? wall(1.16) : fix(s.band)); rect(0, fl + STOREY_M - 0.08, W, 0.08, 'rgba(0,0,0,0.3)');
      rect(0, fl, W, 0.12, 'rgba(0,0,0,0.1)');
    }
    if (s.over) s.over(t, fl);
  }
  if (s.grime) { g.fillStyle = lg(0, 0, 0, H, [[0, 'rgba(0,0,0,0)'], [1, `rgba(20,14,8,${s.grime})`]]); g.fillRect(0, 0, W, H); }
}

// ---------- the painter for ground floors ----------
function ground(t, s) {
  const { rect, wall, W, H } = t;
  rect(0, 0, W, H, wall(1));
  (WALLS[s.wall] || WALLS.plain)(t);
  s.draw(t);
  rect(0, H - 0.35, W, 0.35, s.plinth ? t.fix(s.plinth) : wall(0.6)); // plinth, darker with dirt
  rect(0, H - 0.8, W, 0.8, t.lg(0, H - 0.8, 0, H, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.26)']]));
}

function door(t, x, w, h, col, { shape = 'rect', surround, glass } = {}) {
  const { g, H, fix, rect } = t, y = H - h;
  if (surround) { outline(g, shape, x, y, w, h + 0.3, 0.2); g.fillStyle = fix(surround); g.fill(); }
  g.save(); outline(g, shape, x, y, w, h); g.clip();
  rect(x, y, w, h, fix(col)); rect(x + w / 2 - 0.03, y, 0.06, h, 'rgba(0,0,0,0.45)');
  for (const dx of [0.12, w / 2 + 0.08]) { rect(x + dx, y + h * 0.5, w / 2 - 0.2, h * 0.36, 'rgba(0,0,0,0.2)'); if (glass) pane(t, { shape: 'rect', lit: 0.9 }, x + dx, y + h * 0.12, w / 2 - 0.2, h * 0.32); else rect(x + dx, y + h * 0.14, w / 2 - 0.2, h * 0.3, 'rgba(0,0,0,0.2)'); }
  rect(x, y, w, 0.12, 'rgba(0,0,0,0.4)');
  g.restore();
}
function awning(t, x, y, w, a, b) {
  const { g } = t, n = Math.max(3, Math.round(w / 0.5)), k = w / n;
  for (let i = 0; i < n; i++) { g.fillStyle = t.fix(i % 2 ? a : b); g.beginPath(); g.moveTo(x + i * k, y); g.lineTo(x + (i + 1) * k, y); g.lineTo(x + (i + 1) * k, y + 0.8); g.arc(x + (i + 0.5) * k, y + 0.8, k / 2, 0, Math.PI); g.closePath(); g.fill(); }
  t.rect(x, y + 0.85, w, 0.35, 'rgba(0,0,0,0.22)'); t.rect(x, y, w, 0.12, 'rgba(255,255,255,0.25)');
}
function shopwin(t, x, y, w, h, frame, opt = {}) {
  opening(t, { shape: 'rect', frame, bar: frame, cols: Math.max(1, Math.round(w / 1.3)), rows: 1, lit: 0.95, glass: ['#9fb9c6', '#38474f'], ...opt }, x, y, w, h);
  const { g, rand, fix } = t; // goods on display
  for (let i = 0; i < w * 2; i++) { g.fillStyle = fix(['#c94f3a', '#e0b04a', '#4f7fa8', '#6b9a57', '#d9d2c2'][Math.floor(rand() * 5)], 1, 0.7); const k = 0.18 + rand() * 0.35; g.fillRect(x + 0.1 + rand() * (w - 0.5), y + h - k, 0.25, k); }
}

// ---------- extras used by several recipes ----------
const ivy = (n) => (t) => { const { g, rand, W, H, fix } = t; for (let k = 0; k < n; k++) { const x0 = rand() * W, y0 = rand() * H; for (let i = 0; i < 60; i++) { g.fillStyle = fix(rand() < 0.5 ? '#4c6134' : '#6a7a3c', 0.8 + rand() * 0.4, 0.85); g.beginPath(); g.arc(x0 + (rand() - 0.5) * 1.6, y0 + rand() * 2.6, 0.05 + rand() * 0.09, 0, 7); g.fill(); } } };
const banner = (t, x, y, a, b) => { // a hanging cloth with a plain device
  t.path([[x, y], [x + 1, y], [x + 1, y + 2.7], [x + 0.5, y + 2.2], [x, y + 2.7]], t.fix(a)); t.rect(x - 0.1, y - 0.08, 1.2, 0.1, t.fix('#3a2c1c'));
  t.g.strokeStyle = t.fix(b); t.g.lineWidth = 0.07; t.g.beginPath(); t.g.arc(x + 0.5, y + 0.9, 0.26, 0, 7); t.g.moveTo(x + 0.5, y + 0.4); t.g.lineTo(x + 0.5, y + 1.8); t.g.stroke();
};
const NEON = ['#00e5ff', '#ff2fa0', '#ffe14a', '#a06bff', '#ff6a3c', '#39ffb0'];

// ---------- the recipes ----------
// u: upper floors, g: ground floor
const R = {
  // ---- Los Santos: Spanish revival, dingbats, old downtown brick, deco, corporate glass ----
  lastucco: { u: { wall: 'stucco', band: null, win: { n: 5, w: 1.3, h: 1.5, y: 1.1, frame: '#f4f1ea', cols: 2, rows: 1, sill: '#efe6d6', ac: 0.25 }, grime: 0.08 } },
  laspanish: { u: { wall: 'stucco', win: { n: 4, w: 1.3, h: 2, y: 0.9, shape: 'arch', frame: '#5a3a24', cols: 2, rows: 3, surround: '#d8a988', sw: 0.14, box: 0.4 }, balcony: { at: [1], rail: '#2a211c' }, grime: 0.08 } },
  laapart: { u: { wall: 'stucco', band: 'wall', win: { n: 4, w: 2.3, h: 2.1, y: 0.8, frame: '#d8dcdc', cols: 2, ac: 0.15 }, balcony: { at: [0, 2], solid: '#e9e4da' }, grime: 0.06 } },
  labrick: { u: { wall: 'brick', band: '#cdbfa6', win: { n: 6, w: 1.25, h: 2.1, y: 0.85, frame: '#e9e2d2', cols: 2, rows: 2, sill: '#cdbfa6', hood: '#cdbfa6', ac: 0.2 }, over: (t, fl) => { if (fl) return; const { rect, fix } = t; rect(10.9, 3.2, 3.6, 0.1, fix('#2b2a2a')); rect(10.9, 7.2, 3.6, 0.1, fix('#2b2a2a')); for (let i = 0; i < 12; i++) rect(11 + i * 0.28, 7 - i * 0.33, 0.34, 0.09, fix('#2b2a2a')); for (const y of [2.3, 6.3]) { rect(10.9, y, 3.6, 0.06, fix('#2b2a2a')); for (let x = 10.9; x < 14.5; x += 0.3) rect(x, y, 0.04, 0.95, fix('#2b2a2a')); } }, grime: 0.1 } },
  ladeco: { u: { wall: 'stucco', win: { n: 8, w: 0.95, h: 2.5, y: 0.7, frame: '#2f6f6f', cols: 1, rows: 3 }, over: ({ rect, fix, wall }, fl) => { for (let x = 0; x < 16; x += 2) { rect(x - 0.18, fl, 0.36, 4, wall(1.14)); rect(x + 0.18, fl, 0.08, 4, 'rgba(0,0,0,0.25)'); } rect(0, fl + 3.4, 16, 0.12, fix('#3aa39a')); rect(0, fl + 3.62, 16, 0.12, fix('#e58a6a')); } } },
  laware: { u: { wall: 'panel', win: { n: 4, w: 2.8, h: 0.8, y: 0.7, frame: '#6a6f73', cols: 4 }, grime: 0.14 } },
  laoffice: { u: { wall: 'panel', band: 'wall', win: { n: 2, w: 7.6, h: 1.9, y: 0.9, frame: '#3a4044', cols: 7, glass: ['#8fb2c9', '#2f4a60'] } } },
  lahotel: { u: { wall: 'stucco', win: { n: 4, w: 2.5, h: 2.4, y: 0.75, frame: '#eceff0', cols: 2, glass: ['#a7cbd6', '#40677a'] }, balcony: { at: [0, 1, 2, 3], glass: true } } },
  laglass: { u: { wall: 'plain', win: { n: 8, w: 1.9, h: 3.3, y: 0.05, bar: '#c9d6de', cols: 1, glass: ['#a5d0ea', '#3b7fae'], lit: 0.5, glow: ['#ffe3b0', '#ffd48a', '#dff2ff'] }, over: ({ rect, fix }, fl) => rect(0, fl + 3.4, 16, 0.55, fix('#5f8aa6')) } },
  laglassb: { u: { wall: 'plain', win: { n: 8, w: 1.75, h: 3, y: 0.2, bar: '#3a2f26', cols: 1, glass: ['#d9b98a', '#6a4c30'], lit: 0.5 }, over: ({ rect, fix }, fl) => rect(0, fl + 3.3, 16, 0.6, fix('#3f342a')) } },
  lashop: { g: { wall: 'stucco', draw: (t) => { shopwin(t, 0.6, 1.4, 3.4, 2.2, '#2a2d30'); door(t, 4.3, 1.4, 2.6, '#33383c', { glass: true }); awning(t, 0.4, 0.95, 3.8, '#f4efe4', '#c8432f'); shopwin(t, 8.6, 1.4, 4.4, 2.2, '#2a2d30'); door(t, 13.4, 1.4, 2.6, '#2d5b6b', { glass: true }); word(t, 'LIQUOR', 0.6, 0.12, 3.4, 0.75, { bg: '#2a2230', fg: '#ff5a8a', glow: true }); word(t, 'TACOS', 8.8, 0.3, 4, 0.9, { bg: '#1f6f6a', fg: '#ffe08a', glow: true, edge: '#ffe08a' }); t.rect(6.3, 1.2, 1.7, 2.4, t.fix('#d8c7a4', 0.8)); } } },
  lashopb: { g: { wall: 'brick', draw: (t) => { for (const x of [0.5, 5.6, 10.7]) shopwin(t, x, 1.3, 4, 2.3, '#1f2326'); awning(t, 5.4, 0.95, 4.4, '#e9ded0', '#2f7f8a'); word(t, 'PAWN', 0.8, 0.3, 3.2, 0.8, { bg: '#e8c84a', fg: '#20201c' }); word(t, 'MOTEL', 11, 0.25, 3.4, 0.85, { bg: '#22203a', fg: '#ff9a3c', glow: true, edge: '#46e0ff' }); door(t, 14.9, 0.95, 2.4, '#4a2f22'); } } },
  lalobby: { g: { wall: 'panel', draw: (t) => { for (let x = 0; x < 16; x += 4) { shopwin(t, x + 0.7, 0.6, 3, 3, '#d5dadd', { glass: ['#9fc0d2', '#2f4a5a'] }); t.rect(x, 0, 0.6, 4, t.wall(1.14)); t.rect(x + 0.6, 0, 0.1, 4, 'rgba(0,0,0,0.3)'); } } } },
  lagarage: { g: { wall: 'stucco', draw: (t) => { for (const x of [0.8, 8.8]) { t.rect(x, 1.1, 3.6, 2.9, t.fix('#ece7db')); for (let y = 1.1; y < 4; y += 0.7) { t.rect(x, y, 3.6, 0.05, 'rgba(0,0,0,0.3)'); for (let k = 0; k < 4; k++) t.rect(x + 0.12 + k * 0.9, y + 0.14, 0.66, 0.42, 'rgba(0,0,0,0.08)'); } } door(t, 5.6, 1.2, 2.5, '#2f5f6f', { surround: '#efe8da' }); opening(t, { shape: 'rect', frame: '#f4f1ea', cols: 2, sill: '#e6dccb' }, 13.4, 1.4, 1.7, 1.4); } } },

  // ---- Ashen Kingdom: gothic masonry, half-timber, moss, gold banners ----
  ashtimber: { u: { wall: 'timber', win: { n: 4, w: 1.1, h: 1.25, y: 0.75, dx: 1, frame: '#3a2a1c', cols: 3, rows: 3, glow: ['#ffb24d', '#ff9a34'], glass: ['#8a8a6c', '#33342c'], always: 0.35, lit: 0.75 }, grime: 0.18 } },
  ashcottage: { u: { wall: 'rubble', win: { n: 4, w: 0.9, h: 1.5, y: 1, shape: 'arch', surround: 'wall', sw: 0.2, frame: '#33261a', cols: 2, rows: 3, glow: ['#ffb24d', '#ff9a34'], glass: ['#85876c', '#2f312a'], always: 0.3, lit: 0.75 }, over: (t, fl) => { if (!fl) ivy(5)(t); }, grime: 0.15 } },
  ashgothic: { u: { wall: 'ashlar', pilaster: 4, band: 'wall', win: { n: 8, w: 0.7, h: 2.5, y: 0.6, dx: 0.28, shape: 'lancet', surround: 'wall', sw: 0.14, frame: '#2b241c', cols: 2, rows: 5, glow: ['#ffb84d', '#ff9e3a'], glass: ['#7f8a7c', '#262b2c'], always: 0.3, lit: 0.7 }, grime: 0.14 } },
  ashmanor: { u: { wall: 'ashlar', band: 'wall', win: { n: 4, w: 1.6, h: 2.1, y: 0.95, shape: 'arch', surround: 'wall', sw: 0.24, frame: '#2b241c', cols: 3, rows: 4, glow: ['#ffb84d', '#ffce7a'], glass: ['#8a917c', '#2c302f'], always: 0.3, lit: 0.7, hood: null }, over: (t, fl) => { if (fl) ivy(3)(t); }, grime: 0.12 } },
  ashkeep: { u: { wall: 'ashlar', pilaster: 8, win: { n: 4, w: 0.28, h: 1.7, y: 1, dx: 1.2, surround: 'wall', sw: 0.22, glass: ['#1c1a18', '#0c0b0a'], lit: 0.5, glow: ['#ff9a34'], always: 0.2 }, over: (t, fl) => { if (!fl) { banner(t, 5.4, 1, '#6e1f1c', '#d9ae4a'); banner(t, 13.4, 1, '#23323f', '#d9ae4a'); } }, grime: 0.2 } },
  ashcath: { u: { wall: 'ashlar', pilaster: 4, win: { n: 4, w: 2.1, h: 3.3, y: 0.35, dx: 0.28, shape: 'lancet', surround: 'wall', sw: 0.22, frame: '#2b241c', cols: 4, rows: 6, glow: ['#ffb84d', '#e86a3a', '#7fb0c9'], glass: ['#6f8790', '#2a2730'], always: 0.55, lit: 0.85 }, grime: 0.1 } },
  asharcade: { g: { wall: 'ashlar', plinth: '#4c483f', draw: (t) => { for (let i = 0; i < 4; i++) { const x = i * 4 + 0.6; outline(t.g, 'lancet', x, 0.35, 2.8, 3.65, 0.22); t.g.fillStyle = t.wall(1.24); t.g.fill(); outline(t.g, 'lancet', x, 0.35, 2.8, 3.65); t.g.fillStyle = t.lg(0, 0, 0, 4, [[0, t.fix('#0f0d0b')], [1, t.night ? '#7a4214' : t.fix('#4a3a28')]]); t.g.fill(); if (i % 2) door(t, x + 0.6, 1.6, 2.7, '#4a3120', { shape: 'lancet' }); } } } },
  ashbase: { g: { wall: 'rubble', plinth: '#4a463d', draw: (t) => { door(t, 2.2, 1.4, 2.7, '#4a3120', { shape: 'arch', surround: '#a09880' }); door(t, 10.6, 1.4, 2.7, '#3d3a2a', { shape: 'arch', surround: '#a09880' }); for (const x of [5.6, 7.6, 13.8]) opening(t, { shape: 'arch', surround: 'wall', frame: '#33261a', cols: 2, rows: 2, always: 0.5, lit: 0.9, glow: ['#ffb24d'], glass: ['#85876c', '#2f312a'] }, x, 1.4, 0.9, 1.3); for (const x of [4.5, 12.9]) { t.rect(x, 1.4, 0.12, 0.7, t.fix('#2b2620')); t.glow('#ff9a34', 0.8, () => { t.g.fillStyle = t.lit('#ffc058'); t.g.beginPath(); t.g.ellipse(x + 0.06, 1.2, 0.13, 0.26, 0, 0, 7); t.g.fill(); }); } } } },

  // ---- Neon City: prefab flats, kitsch balconies, military slabs, corporate light ----
  neoflat: { u: { wall: 'panel', win: { n: 6, w: 1.5, h: 1.4, y: 1, frame: '#1a1c26', cols: 2, ac: 0.55, always: 0.45, lit: 0.6, glow: ['#ffcf8a', '#8fe8ff', '#ff8ac8', '#ffe9c0'], glass: ['#4a5a78', '#141a2a'] }, over: (t, fl) => { const { rect, fix } = t; rect(5.2, fl, 0.14, 4, fix('#7a4b3a')); rect(5.45, fl, 0.09, 4, fix('#5a6a7a')); if (fl) { runes(t, 10.4, 0.5, 0.7, 4.2, '#ff2fa0', true); } }, grime: 0.25 } },
  neokitsch: { u: { wall: 'panel', win: { n: 4, w: 2.2, h: 1.9, y: 0.9, frame: '#20222e', cols: 3, always: 0.5, lit: 0.65, glow: ['#ffb36a', '#ff7ab8', '#7fe6ff', '#ffe08a'], glass: ['#50688a', '#161c2e'] }, balcony: { at: [0, 1, 2, 3], solid: '#e0a21c' }, over: ({ rect, lit }, fl) => rect(0, fl + 3.86, 16, 0.08, lit('#00e5ff')), grime: 0.18 } },
  neomil: { u: { wall: 'panel', win: { n: 16, w: 0.35, h: 2.9, y: 0.4, always: 0.75, lit: 0.8, glow: ['#bfefff', '#8fe0ff', '#ffffff'], glass: ['#2a3448', '#0c1018'] }, over: ({ rect, wall }, fl) => { rect(0, fl + 3.5, 16, 0.5, wall(1.35)); rect(0, fl + 3.94, 16, 0.06, 'rgba(0,0,0,0.5)'); } } },
  neomega: { u: { wall: 'plain', win: { n: 8, w: 1.6, h: 1.5, y: 0.45, frame: '#12131d', cols: 2, always: 0.6, lit: 0.72, glow: ['#ffc27a', '#ffd9a0', '#8fd8ff', '#ff86c0', '#ffe9c8'], glass: ['#3a4866', '#10141f'] }, over: ({ rect, wall, rand, fix }, fl) => { rect(0, fl + 2.35, 16, 0.9, wall(1.28)); rect(0, fl + 3.25, 16, 0.3, 'rgba(0,0,0,0.45)'); for (let i = 0; i < 5; i++) rect(rand() * 15, fl + 2.45, 0.7, 0.5, fix(['#8a93a6', '#c94f3a', '#3a8f9a', '#d9b23a'][i % 4])); }, grime: 0.15 } },
  neohangar: { u: { wall: 'corrugated', win: { n: 2, w: 5.6, h: 0.7, y: 0.6, frame: '#20222e', cols: 8, always: 0.6, glow: ['#bfefff', '#ffe08a'] }, over: ({ path, fix, rect }, fl) => { rect(0, fl + 3.5, 16, 0.5, fix('#17181f')); for (let x = 0; x < 16; x += 1) path([[x, fl + 4], [x + 0.5, fl + 4], [x + 0.95, fl + 3.5], [x + 0.45, fl + 3.5]], fix('#f2c21a')); }, grime: 0.2 } },
  neocorp: { u: { wall: 'plain', win: { n: 8, w: 1.86, h: 3.6, y: 0.1, bar: '#0c1322', cols: 1, always: 0.42, lit: 0.55, glow: ['#6fd8ff', '#b8ecff', '#4a8cff', '#d9c0ff'], glass: ['#3f6a9a', '#0f1c34'] }, over: (t, fl) => { const { rect, lit } = t; rect(0, fl + 3.8, 16, 0.1, lit('#00e5ff')); if (!fl) t.glow('#ff2fa0', 0.4, () => rect(7.92, 0, 0.16, 8, lit('#ff2fa0'))); } } },
  neoshop: { g: { wall: 'panel', plinth: '#11121a', draw: (t) => { const { rect, fix, rand } = t; for (let i = 0; i < 4; i++) { const x = i * 4 + 0.3, c = NEON[(i * 2 + 1) % NEON.length]; if (i === 2) { rect(x, 1.1, 3.4, 2.9, fix('#4a5268')); for (let y = 1.1; y < 4; y += 0.24) rect(x, y, 3.4, 0.08, 'rgba(0,0,0,0.4)'); runes(t, x + 0.4, 1.9, 2.4, 0.8, '#39ffb0'); } else shopwin(t, x, 1.2, 3.4, 2.5, '#1a1c26', { always: 1, lit: 1, glow: [['#ffd9a0', '#9fe8ff', '#ff9ad0', '#ffe08a'][i]] }); t.rr(x, 0.2, 3.4, 0.8, 0.06, fix('#0d0e16')); t.glow(c, 0.4, () => { t.g.strokeStyle = t.lit(c); t.g.lineWidth = 0.08; t.g.strokeRect(x + 0.1, 0.28, 3.2, 0.64); }); runes(t, x + 0.4, 0.32, 2.6, 0.56, c); } void rand; } } },
  neogate: { g: { wall: 'panel', plinth: '#11121a', draw: (t) => { const { rect, fix, lit } = t; for (let x = 0; x < 16; x += 8) { rect(x + 1, 0.7, 5, 3.3, fix('#0c0e16')); for (let y = 0.7; y < 4; y += 0.5) rect(x + 1, y, 5, 0.05, 'rgba(255,255,255,0.08)'); t.glow('#ffe14a', 0.4, () => rect(x + 1, 0.55, 5, 0.12, lit('#ffe14a'))); rect(x + 6.6, 1.2, 0.8, 2.8, fix('#2a3044')); t.glow('#00e5ff', 0.5, () => rect(x + 6.75, 1.5, 0.5, 0.35, lit('#00e5ff'))); } } } },

  // ---- Wild West: upper floors (the ground floors are the painted fronts in smoothart.js) ----
  wupclap: { u: { wall: 'clap', win: { n: 4, w: 1, h: 1.9, y: 1, frame: '#efe6d2', cols: 2, rows: 2, surround: '#e2d6bc', sill: '#e2d6bc', shutters: ['#40543f', '#5c3a2c', '#3f5260'], lit: 0.6, glass: ['#b9bca6', '#55594c'] }, over: ({ rect, fix }, fl) => { rect(0, fl, 16, 0.2, fix('#e2d6bc')); rect(0, fl + 0.2, 16, 0.08, 'rgba(0,0,0,0.3)'); }, grime: 0.12 } },
  wuplog: { u: { wall: 'logs', win: { n: 3, w: 1.1, h: 1.2, y: 1.2, frame: '#33271c', surround: '#4a3826', cols: 2, rows: 2, lit: 0.7, glass: ['#b0ab8e', '#4a4a3c'] }, grime: 0.12 } },
  wupbrick: { u: { wall: 'brick', win: { n: 5, w: 1.1, h: 2.2, y: 0.9, shape: 'arch', frame: '#ece3cf', surround: '#c9bb9c', sw: 0.18, cols: 2, rows: 2, sill: '#c9bb9c', lit: 0.6, glass: ['#b9bca6', '#4f544a'] }, over: ({ rect, fix, wall }, fl) => { rect(0, fl, 16, 0.3, fix('#c9bb9c')); rect(0, fl + 0.3, 16, 0.08, 'rgba(0,0,0,0.35)'); for (let x = 0.2; x < 16; x += 0.5) rect(x, fl + 0.38, 0.24, 0.16, wall(1.2)); }, grime: 0.08 } },
  wupstone: { u: { wall: 'ashlar', win: { n: 4, w: 1.1, h: 2, y: 1, frame: '#e8dfca', surround: 'wall', sw: 0.2, cols: 2, rows: 2, lit: 0.6, glass: ['#b9bca6', '#4f544a'], pediment: '#ded2b4' }, band: 'wall', grime: 0.08 } },

  // ---- Brick Town ground floor is in smoothart.js ----

  // ---- Stellar Ruins: a hologram of broken towers, thin light lines ----
  stelwall: { u: { wall: 'plain', win: { n: 8, w: 1.1, h: 1.7, y: 1, glass: ['#1d3c70', '#122a54'], lit: 0.16, always: 0.12, glow: ['#9fdcff', '#ffc46a', '#6fc2ff'] }, over: holo(0.5) } },
  stelwallb: { u: { wall: 'plain', win: { n: 4, w: 3, h: 1.2, y: 1.2, glass: ['#1d3c70', '#10264c'], lit: 0.14, always: 0.1, cols: 3, bar: '#5fb2f0', glow: ['#9fdcff', '#ffc46a'] }, over: holo(0.7) } },
  stelrib: { u: { wall: 'plain', over: (t, fl) => { const { rect, lit } = t; for (let x = 0; x < 16; x += 1) rect(x, fl, 0.06, 4, lit('#6fc2ff', x % 4 ? 0.28 : 0.7)); holo(0.35)(t, fl); } } },
  stelcore: { u: { wall: 'plain', win: { n: 8, w: 1.9, h: 3.4, y: 0.2, glass: ['#3f86d8', '#173a72'], bar: '#8fd2ff', cols: 2, lit: 0.2, always: 0.15, glow: ['#bfe8ff', '#ffc46a'] }, over: holo(0.8) } },
  stelbase: { g: { wall: 'plain', plinth: '#0b1730', draw: (t) => { const { rect, lit, g } = t; for (let x = 0; x < 16; x += 4) { rect(x + 0.4, 0.8, 2.6, 3.2, t.fix('#0c1c3a')); g.strokeStyle = lit('#6fc2ff', 0.8); g.lineWidth = 0.06; g.strokeRect(x + 0.4, 0.8, 2.6, 3.4); g.beginPath(); g.moveTo(x + 0.4, 0.8); g.lineTo(x + 3, 4); g.moveTo(x + 3, 0.8); g.lineTo(x + 0.4, 4); g.strokeStyle = lit('#6fc2ff', 0.22); g.stroke(); } rect(0, 0.3, 16, 0.08, lit('#ffb43a', 0.85)); } } },

  // ---- Normal: quiet modern facades ----
  norm: { u: { wall: 'plain', win: { n: 5, w: 1.5, h: 1.9, y: 1, glass: ['#c9d6e0', '#aebfcd'], lit: 0.4, glow: ['#e8c890', '#d9b878'] } } },
  normglass: { u: { wall: 'plain', win: { n: 8, w: 1.8, h: 3.4, y: 0.2, glass: ['#cfe0ee', '#a6c2d8'], lit: 0.4, glow: ['#e8c890', '#cfdbe6'] } } },
  normbase: { g: { wall: 'plain', draw: (t) => { for (let x = 0; x < 16; x += 4) opening(t, { shape: 'rect', glass: ['#b9c8d4', '#94a8b8'], lit: 0.7, glow: ['#ecd09a'] }, x + 0.5, 0.9, 3, 2.8); } } },
};
// Hologram extras: scan lines, floor lines of light and cracks.
function holo(a) {
  return (t, fl) => {
    const { rect, lit, g, rand } = t;
    rect(0, fl + 3.92, 16, 0.08, lit('#9fd6ff', a * 0.55));
    g.strokeStyle = lit('#040b1a', 0.55); g.lineWidth = 0.12;
    for (let i = 0; i < 2; i++) { let x = rand() * 16, y = fl + rand(); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (rand() - 0.5) * 1.4; y += 0.6; g.lineTo(x, y); } g.stroke(); }
  };
}

export const FACADES = R;
export const isGroundFloor = (name) => !!(R[name] && R[name].g);

// Paints a facade tile; returns RGBA pixels.
export function paintFacade(name, c, W, H, rand, night) {
  const spec = R[name], el = document.createElement('canvas');
  el.width = W; el.height = H;
  const g = el.getContext('2d', { willReadFrequently: true });
  g.scale(W / TILE_M, H / (spec.g ? STOREY_M : STOREY_M * 2));
  const t = kit(g, c, night, rand, spec.g ? STOREY_M : STOREY_M * 2);
  t.px = W / TILE_M;
  if (spec.g) ground(t, spec.g); else upper(t, spec.u);
  return new Uint8ClampedArray(g.getImageData(0, 0, W, H).data.buffer);
}
