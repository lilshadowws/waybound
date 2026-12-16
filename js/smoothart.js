// Smooth, painted building textures for Brick Town and Wild West.
// The other looks use chunky pixel art (blockart.js); these two draw with
// anti-aliased shapes and gradients: glossy plastic bricks, weathered timber.
// Each painter draws one tile on a canvas whose units are texels (the same
// tile sizes as the pixel textures), so storeys and windows line up exactly.

import { MOSAIC, PALETTE as BRICKS, TILE_STUDS } from './brickgrid.js';

const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

// o: { c: [r, g, b] base colour, night, rand, word }
function tools(g, o) {
  const { c, night, rand } = o;
  const rgb = (f = 1, a = 1) => `rgba(${clamp(c[0] * f)},${clamp(c[1] * f)},${clamp(c[2] * f)},${a})`;
  const K = night ? 0.5 : 1; // fixed colours dim at night, like the palette
  const fix = (r, gg, b, a = 1) => `rgba(${clamp(r * K)},${clamp(gg * K)},${clamp(b * K)},${a})`;
  const rect = (x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
  const rr = (x, y, w, h, r, fill) => {
    g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
  };
  const vgrad = (y0, y1, stops) => {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    for (const [t, col] of stops) gr.addColorStop(t, col);
    return gr;
  };
  // Window glass: lit at night, a sky reflection by day.
  const glass = (x, y, w, h, warm) => {
    const gr = g.createLinearGradient(x, y, x, y + h);
    if (night) { gr.addColorStop(0, 'rgb(255,226,140)'); gr.addColorStop(1, 'rgb(240,170,80)'); }
    else if (warm) { gr.addColorStop(0, 'rgb(196,200,190)'); gr.addColorStop(1, 'rgb(122,128,120)'); }
    else { gr.addColorStop(0, 'rgb(190,226,250)'); gr.addColorStop(1, 'rgb(96,156,214)'); }
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    if (!night) { // a diagonal reflection
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      g.fillStyle = 'rgba(255,255,255,0.28)';
      g.beginPath(); g.moveTo(x + w * 0.15, y + h); g.lineTo(x + w * 0.55, y); g.lineTo(x + w * 0.8, y); g.lineTo(x + w * 0.4, y + h); g.fill();
      g.restore();
    }
  };
  const WHITE = night ? 'rgb(176,176,186)' : 'rgb(246,246,244)';
  return { c, rgb, fix, rect, rr, vgrad, glass, WHITE, night, rand, K };
}

// ---------- Brick Town: glossy plastic ----------


// A brick colour: the building's own colour most of the time, otherwise one of
// the primary plastic colours (dimmed at night like the rest of the palette).
function pickColour(t, own) {
  if (t.rand() < own) return t.c;
  const p = BRICKS[Math.floor(t.rand() * BRICKS.length)];
  const k = t.night ? 0.3 : 1;
  return [p[0] * k, p[1] * k, p[2] * k];
}

// One glossy brick: rounded body, bright top edge, dark outline.
function brick(g, c, x, y, w, h) {
  const col = (f, a = 1) => `rgba(${clamp(c[0] * f)},${clamp(c[1] * f)},${clamp(c[2] * f)},${a})`;
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, col(1.3)); gr.addColorStop(0.2, col(1.1)); gr.addColorStop(0.75, col(0.98)); gr.addColorStop(1, col(0.8));
  g.beginPath(); g.roundRect(x + 0.2, y + 0.25, w - 0.4, h - 0.5, 0.7);
  g.fillStyle = gr; g.fill();
  g.lineWidth = 0.16; g.strokeStyle = 'rgba(0,0,0,0.26)'; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(x + 0.9, y + 0.55, w - 1.8, 0.42); // gloss
  g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x + 0.45, y + 1, 0.4, h - 2.4);
}

// Walls use the same bricks as the roof: whole studs long (1 to 4, like the
// roof mosaic), one stud = 8 texels across, the same palette. A tile is
// 8 studs wide and two storeys (four courses) tall, laid like real bricks:
// each course breaks the joints of the one below.
const LENGTHS = [1, 2, 2, 3, 4];
function course(t, studs) {
  const out = [];
  for (let left = studs; left > 0;) {
    const l = Math.min(left, LENGTHS[Math.floor(t.rand() * LENGTHS.length)]);
    out.push(l); left -= l;
  }
  return out;
}
const joints = (c) => { const s = new Set(); let x = 0; for (const l of c.slice(0, -1)) s.add((x += l)); return s; };

function bricks(g, t, w, h, own = 1) {
  t.rect(0, 0, w, h, 'rgb(20,20,22)');
  const studs = w / 8;
  let prev = null;
  for (let row = 0; row < h / 8; row++) {
    let widths = course(t, studs);
    for (let tries = 0; prev && tries < 8; tries++) { // avoid joints stacked over each other
      const pj = joints(prev);
      if (![...joints(widths)].some((j) => pj.has(j))) break;
      widths = course(t, studs);
    }
    prev = widths;
    let x = 0;
    widths.forEach((bw) => {
      brick(g, pickColour(t, own), x * 8, row * 8, bw * 8, 8);
      x += bw;
    });
  }
}

// The roof mosaic from the shared grid (see brickgrid.js): 8 x 8 studs.
function mosaic(g, t, studs) {
  const k = t.night ? 0.3 : 1, S = 8;
  if (!studs) { t.rect(0, 0, TILE_STUDS * S, TILE_STUDS * S, t.night ? 'rgb(14,14,17)' : 'rgb(64,66,76)'); return; } // the bricks are real geometry on top
  t.rect(0, 0, TILE_STUDS * S, TILE_STUDS * S, 'rgb(20,20,22)');
  for (const b of MOSAIC.bricks) {
    const p = BRICKS[b.k], c = [p[0] * k, p[1] * k, p[2] * k];
    brick(g, c, b.x * S, b.y * S, b.w * S, b.h * S);
    if (!studs) continue;
    const tt = { ...t, rgb: (f = 1, a = 1) => `rgba(${clamp(c[0] * f)},${clamp(c[1] * f)},${clamp(c[2] * f)},${a})` };
    for (let i = 0; i < b.w; i++) for (let j = 0; j < b.h; j++) stud(g, tt, (b.x + i) * S + S / 2, (b.y + j) * S + S / 2);
  }
}

function lwindow(g, t, x, y, w, h) {
  const { rect, rr, glass, WHITE } = t;
  rr(x, y, w, h, 0.5, WHITE);
  const gw = (w - 3) / 2, gh = (h - 3) / 2;
  for (const dx of [1, 2 + gw]) for (const dy of [1, 2 + gh]) glass(x + dx, y + dy, gw, gh);
  rect(x - 0.7, y + h, w + 1.4, 0.9, WHITE); // sill plate
  rect(x - 0.7, y + h + 0.9, w + 1.4, 0.35, 'rgba(0,0,0,0.25)');
}

// A stud is a short cylinder, the same size everywhere (radius 2.5 on a pitch
// of 8 texels): a soft shadow, the darker side wall, then the lit round top.
const STUD_R = 2.5;
function stud(g, t, cx, cy) {
  const { rgb } = t, r = STUD_R;
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.beginPath(); g.ellipse(cx + 0.45, cy + 0.65, r + 0.35, r + 0.2, 0, 0, Math.PI * 2); g.fill();
  const side = g.createLinearGradient(cx - r, 0, cx + r, 0); // the side wall, shaded left to right
  side.addColorStop(0, rgb(1.0)); side.addColorStop(0.55, rgb(0.82)); side.addColorStop(1, rgb(0.62));
  g.fillStyle = side; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.lineWidth = 0.14; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.stroke();
  const top = g.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r * 0.88); // the lit top disc
  top.addColorStop(0, rgb(1.38)); top.addColorStop(0.7, rgb(1.14)); top.addColorStop(1, rgb(1.02));
  g.fillStyle = top; g.beginPath(); g.arc(cx - 0.12, cy - 0.16, r * 0.86, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(cx - r * 0.32, cy - r * 0.38, r * 0.26, r * 0.15, -0.6, 0, Math.PI * 2); g.fill();
}

// ---------- Wild West: weathered timber ----------

function board(g, t, x, y, w, h, f = 1) {
  const { rgb, vgrad } = t;
  g.fillStyle = vgrad(y, y + h, [[0, rgb(1.08 * f)], [0.55, rgb(0.98 * f)], [1, rgb(0.8 * f)]]);
  g.fillRect(x, y, w, h);
}

// Weather streaks and grain over a rectangle.
function weather(g, t, w, h, n, vertical = true) {
  const { rand } = t;
  g.lineWidth = 0.12;
  for (let i = 0; i < n; i++) {
    const x = rand() * w, y = rand() * h, l = 1 + rand() * 4;
    g.strokeStyle = rand() < 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,240,210,0.07)';
    g.beginPath(); g.moveTo(x, y); g.lineTo(vertical ? x : x + l, vertical ? y + l : y); g.stroke();
  }
}

const WORDS = ['SALOON', 'HOTEL', 'BANK', 'STORE', 'SMITH', 'DINER', 'MERCANTILE', 'BARBER'];

function sign(g, t, x, y, w, h, word) {
  const { rect, rr, fix } = t;
  rr(x, y, w, h, 0.3, fix(52, 38, 24));
  rect(x + 0.35, y + 0.35, w - 0.7, h - 0.7, fix(224, 204, 160));
  rect(x + 0.7, y + 0.7, w - 1.4, h - 1.4, fix(52, 38, 24));
  g.fillStyle = fix(236, 216, 168);
  g.font = `bold ${Math.max(1.4, h - 1.9).toFixed(2)}px Georgia, "Times New Roman", serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(word, x + w / 2, y + h / 2 + 0.1, w - 1.8);
}

function wwindow(g, t, x, y, w, h, shutters) {
  const { rect, rr, glass, WHITE, fix, rand } = t;
  if (shutters) {
    const col = rand() < 0.5 ? [64, 84, 66] : [96, 58, 42];
    const sw = 2.2;
    for (const sx of [x - sw - 0.15, x + w + 0.15]) {
      rect(sx, y - 0.2, sw, h + 0.4, fix(col[0], col[1], col[2]));
      for (let ly = y + 0.3; ly < y + h; ly += 0.7) rect(sx + 0.2, ly, sw - 0.4, 0.14, 'rgba(0,0,0,0.3)');
    }
  }
  rr(x - 0.35, y - 0.35, w + 0.7, h + 0.7, 0.2, WHITE);
  glass(x, y, w, h, true);
  rect(x, y + h / 2 - 0.15, w, 0.3, WHITE); // sash
  rect(x + w / 2 - 0.12, y, 0.24, h, WHITE);
  rect(x - 0.6, y + h + 0.35, w + 1.2, 0.5, WHITE); // sill
}

function wdoor(g, t, x, y, w, h, fine) {
  const { rect, rr, fix, WHITE, c } = t;
  rr(x - 0.4, y - 0.4, w + 0.8, h + 0.4, 0.2, WHITE);
  rect(x, y, w, h, fix(c[0] * 0.5 + 20, c[1] * 0.42 + 14, c[2] * 0.36 + 8));
  if (fine) { // panelled
    for (const [px, py, pw, ph] of [[x + 0.6, y + 0.6, w / 2 - 0.9, 2.6], [x + w / 2 + 0.3, y + 0.6, w / 2 - 0.9, 2.6], [x + 0.6, y + 3.8, w / 2 - 0.9, h - 4.6], [x + w / 2 + 0.3, y + 3.8, w / 2 - 0.9, h - 4.6]]) {
      rect(px, py, pw, ph, 'rgba(0,0,0,0.22)'); rect(px + 0.2, py + 0.2, pw - 0.4, ph - 0.4, 'rgba(255,255,255,0.07)');
    }
  } else { // planks with strap hinges
    for (let px = x + w / 4; px < x + w; px += w / 4) rect(px - 0.06, y, 0.12, h, 'rgba(0,0,0,0.35)');
    rect(x, y + 1.4, w, 0.35, fix(30, 28, 26)); rect(x, y + h - 2.2, w, 0.35, fix(30, 28, 26));
  }
  g.fillStyle = fix(226, 190, 90); g.beginPath(); g.arc(x + w - 0.9, y + h * 0.56, 0.32, 0, Math.PI * 2); g.fill();
}

// ---------- the painters ----------

export const SMOOTH = {
  // Brick Town
  lwall(g, t) { // two courses a storey, the roof's bricks and colours, a white four-pane window per storey and bay
    bricks(g, t, 64, 32, 0.3);
    for (const x of [10, 42]) for (const y of [2.2, 18.2]) lwindow(g, t, x, y, 12, 10.4);
  },
  lmosaic(g, t) { // roof: a mosaic of bricks; painted studs unless 3D studs stand on it
    mosaic(g, t, !(t.level >= 18)); // map patterns cross-fade between zoom levels: plain by zoom 19, where the 3D bricks and studs are fully shown
  },
  lmosaicp(g, t) { mosaic(g, t, true); }, // always painted studs (roofs too big for 3D studs)
  lstud(g, t) { // plate with 2 x 2 studs
    const { rgb, rect } = t;
    rect(0, 0, 16, 16, rgb(0.92));
    for (const cx of [4, 12]) for (const cy of [4, 12]) stud(g, t, cx, cy);
  },

  // Wild West
  wlog(g, t) { // log cabin
    const { rect, rr, rgb, fix, glass } = t;
    rect(0, 0, 36, 16, rgb(0.45));
    for (let y = 0; y < 16; y += 2) board(g, t, 0, y + 0.08, 36, 1.84, 1);
    weather(g, t, 36, 16, 70, false);
    for (let i = 0; i < 7; i++) { // knots
      const kx = t.rand() * 36, ky = Math.floor(t.rand() * 8) * 2 + 1;
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.ellipse(kx, ky, 0.5, 0.32, 0, 0, Math.PI * 2); g.fill();
    }
    for (const x0 of [5, 26]) { // small windows with dark frames
      rr(x0 - 0.45, 3.55, 6.9, 7.9, 0.2, fix(38, 28, 20));
      glass(x0, 4, 6, 7, true);
      rect(x0, 7.35, 6, 0.3, fix(38, 28, 20)); rect(x0 + 2.85, 4, 0.3, 7, fix(38, 28, 20));
      rect(x0 - 0.7, 11.5, 7.4, 0.6, fix(38, 28, 20));
    }
    wdoor(g, t, 15, 3.2, 6, 12.8, false);
  },
  wclap(g, t) { // clapboard house with shutters and a panelled door
    const { rect } = t;
    rect(0, 0, 36, 16, t.rgb(0.6));
    for (let y = 0; y < 16; y += 1.6) { board(g, t, 0, y, 36, 1.6, 1); rect(0, y + 1.38, 36, 0.22, 'rgba(0,0,0,0.3)'); }
    weather(g, t, 36, 16, 90, true);
    wwindow(g, t, 6, 3.4, 4, 8.6, true);
    wwindow(g, t, 27, 3.4, 4, 8.6, true);
    wdoor(g, t, 15, 3.4, 6, 12.6, true);
  },
  wstore(g, t) { // store front: sign board, shop windows, a glazed door
    const { rect, rr, rgb, WHITE, glass, fix } = t;
    rect(0, 0, 30, 16, rgb(0.6));
    for (let y = 0; y < 16; y += 1.6) { board(g, t, 0, y, 30, 1.6, 1); rect(0, y + 1.38, 30, 0.22, 'rgba(0,0,0,0.28)'); }
    weather(g, t, 30, 16, 60, true);
    sign(g, t, 3, 0.35, 24, 3, t.word);
    for (const x0 of [2, 20]) {
      rr(x0, 4.6, 8.4, 8, 0.2, WHITE);
      glass(x0 + 0.5, 5.1, 7.4, 6.2, true); rect(x0 + 4, 5.1, 0.4, 6.2, WHITE);
      rect(x0, 12.6, 8.4, 3.4, rgb(0.55)); rect(x0 + 0.5, 13.1, 7.4, 2.4, 'rgba(0,0,0,0.18)'); // kick panel
    }
    rr(12.8, 4.6, 5.4, 11.4, 0.2, WHITE);
    glass(13.4, 5.2, 4.2, 5.4, true);
    rect(13.4, 10.9, 4.2, 5, fix(70, 52, 36));
  },
  wfront(g, t) { // false front board
    const { rect } = t;
    rect(0, 0, 32, 16, t.rgb(0.6));
    for (let y = 0; y < 16; y += 1.6) { board(g, t, 0, y, 32, 1.6, 1); rect(0, y + 1.38, 32, 0.22, 'rgba(0,0,0,0.25)'); }
    weather(g, t, 32, 16, 60, true);
    sign(g, t, 3, 7.3, 26, 5, t.word);
  },
  wadobe(g, t) { // adobe house: plastered wall, log beam ends under the roof, small arched window and door
    const { rect, rr, rgb, fix, rand } = t;
    rect(0, 0, 30, 16, rgb(0.98));
    for (let i = 0; i < 90; i++) { const x = rand() * 30, y = rand() * 16; rect(x, y, 0.3 + rand() * 0.9, 0.2 + rand() * 0.5, rand() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,240,215,0.09)'); }
    for (let x = 1.4; x < 30; x += 3.6) { g.fillStyle = fix(96, 66, 42); g.beginPath(); g.ellipse(x, 0.9, 0.55, 0.45, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(x, 0.9, 0.22, 0.2, 0, 0, Math.PI * 2); g.fill(); }
    rect(0, 2, 30, 0.3, 'rgba(0,0,0,0.16)');
    for (const x0 of [3.5, 22.5]) { // deep set window with a wooden lintel and sill
      rect(x0 - 0.5, 4.3, 5, 0.7, fix(92, 62, 40)); rect(x0, 5, 4, 5.6, fix(30, 24, 22));
      rect(x0 + 0.25, 5.25, 3.5, 5.1, t.night ? 'rgb(236,190,100)' : 'rgb(120,128,124)'); rect(x0 + 1.85, 5.25, 0.3, 5.1, fix(60, 44, 30));
      rect(x0 - 0.4, 10.6, 4.8, 0.5, 'rgba(0,0,0,0.2)');
    }
    g.fillStyle = fix(36, 26, 20); g.beginPath(); g.moveTo(12.4, 16); g.lineTo(12.4, 7.3); g.arc(15, 7.3, 2.6, Math.PI, 0); g.lineTo(17.6, 16); g.fill();
    g.fillStyle = fix(112, 74, 44); g.beginPath(); g.moveTo(12.9, 16); g.lineTo(12.9, 7.3); g.arc(15, 7.3, 2.1, Math.PI, 0); g.lineTo(17.1, 16); g.fill();
    for (const px of [13.9, 15, 16.1]) rect(px, 6, 0.1, 10, 'rgba(0,0,0,0.3)');
  },
  wsaloon(g, t) { // saloon: painted boards, two upstairs-style windows, batwing doors
    const { rect, rr, rgb, WHITE, glass, fix } = t;
    rect(0, 0, 34, 16, rgb(0.6));
    for (let y = 0; y < 16; y += 1.6) { board(g, t, 0, y, 34, 1.6, 1); rect(0, y + 1.38, 34, 0.22, 'rgba(0,0,0,0.28)'); }
    weather(g, t, 34, 16, 70, true);
    sign(g, t, 8, 0.35, 18, 3, t.word);
    for (const x0 of [2, 25]) { rr(x0 - 0.4, 4.6, 7.4, 8.4, 0.2, WHITE); glass(x0, 5, 6.6, 7.6, true); rect(x0 + 3.15, 5, 0.3, 7.6, WHITE); rect(x0, 8.6, 6.6, 0.3, WHITE); rect(x0 - 0.7, 13, 8, 0.5, WHITE); }
    rr(12.2, 5.6, 9.6, 10.4, 0.2, fix(40, 30, 22)); // doorway
    for (const dx of [12.7, 17]) { rect(dx, 8.1, 4.3, 5.9, fix(120, 80, 48)); rect(dx + 0.35, 8.5, 3.6, 5.1, 'rgba(0,0,0,0.2)'); for (let ly = 8.8; ly < 13.4; ly += 0.8) rect(dx + 0.35, ly, 3.6, 0.16, 'rgba(0,0,0,0.3)'); }
    rect(12.2, 5.6, 9.6, 0.5, WHITE);
  },
  whotel(g, t) { // hotel: three shuttered windows over a porch door
    const { rect, rr, rgb, WHITE, fix } = t;
    rect(0, 0, 34, 16, rgb(0.62));
    for (let y = 0; y < 16; y += 1.6) { board(g, t, 0, y, 34, 1.6, 1); rect(0, y + 1.38, 34, 0.22, 'rgba(0,0,0,0.26)'); }
    weather(g, t, 34, 16, 80, true);
    sign(g, t, 10, 0.3, 14, 2.6, t.word);
    for (const x0 of [3.5, 15, 26.5]) wwindow(g, t, x0, 4.4, 4, 8.4, true);
    rect(9.6, 14.4, 14.8, 1.6, 'rgba(0,0,0,0.18)');
    rect(8.6, 3.6, 0.35, 0.1, WHITE);
  },
  wgeneral(g, t) { // general store: striped awning, display window, crates
    const { rect, rr, rgb, WHITE, glass, fix } = t;
    rect(0, 0, 30, 16, rgb(0.62));
    for (let y = 0; y < 16; y += 1.6) { board(g, t, 0, y, 30, 1.6, 1); rect(0, y + 1.38, 30, 0.22, 'rgba(0,0,0,0.26)'); }
    weather(g, t, 30, 16, 60, true);
    sign(g, t, 7, 0.3, 16, 2.6, t.word);
    for (let x = 0; x < 30; x += 2.5) { // awning
      g.fillStyle = ((x / 2.5) | 0) % 2 ? t.fix(236, 232, 222) : t.fix(176, 48, 40);
      g.beginPath(); g.moveTo(x, 3.6); g.lineTo(x + 2.5, 3.6); g.lineTo(x + 2.5, 6.4); g.quadraticCurveTo(x + 1.25, 7.1, x, 6.4); g.fill();
    }
    rect(0, 3.5, 30, 0.35, 'rgba(0,0,0,0.3)');
    rr(1.6, 7.6, 11, 7.2, 0.2, WHITE); glass(2.1, 8.1, 10, 6.2, true); rect(7, 8.1, 0.3, 6.2, WHITE);
    rr(17.2, 7.6, 5.4, 8.4, 0.2, WHITE); rect(17.7, 8.1, 4.4, 7.9, fix(96, 66, 42)); glass(18.1, 8.5, 3.6, 3.4, true);
    for (const [cx, cy] of [[25, 13], [28, 13]]) { rect(cx - 1.2, cy, 2.4, 3, fix(150, 112, 70)); rect(cx - 1.2, cy + 1, 2.4, 0.2, 'rgba(0,0,0,0.3)'); }
  },
  wbank(g, t) { // bank: sandstone blocks, columns round the door, barred windows
    const { rect, rgb, rand, WHITE, fix, glass } = t;
    rect(0, 0, 30, 16, rgb(0.66));
    for (let row = 0; row < 8; row++) { const off = row % 2 ? 2.2 : 0; for (let x = -off; x < 30; x += 4.4) rect(x + 0.1, row * 2 + 0.08, 4.2, 1.84, rgb(0.93 + rand() * 0.14)); }
    weather(g, t, 30, 16, 40, false);
    rect(0, 0, 30, 1.5, WHITE); rect(0, 1.5, 30, 0.3, 'rgba(0,0,0,0.28)');
    sign(g, t, 10.5, 2.3, 9, 2.4, t.word);
    for (const x0 of [2.4, 21.2]) { rect(x0 - 0.3, 6.2, 6.7, 9.8, WHITE); glass(x0, 6.6, 6.1, 8.2, true); for (let bx = x0 + 0.9; bx < x0 + 6; bx += 1.2) rect(bx, 6.6, 0.22, 8.2, fix(30, 28, 28)); rect(x0 - 0.6, 14.8, 7.3, 0.6, WHITE); }
    rect(11, 6, 8, 10, WHITE); rect(11.7, 7.3, 6.6, 8.7, fix(76, 52, 36)); rect(14.9, 7.3, 0.2, 8.7, 'rgba(0,0,0,0.4)');
    for (const cx of [10.4, 19.6]) { rect(cx - 0.35, 5.2, 0.7, 10.8, WHITE); rect(cx - 0.35, 5.2, 0.15, 10.8, 'rgba(0,0,0,0.2)'); }
    rect(10, 4.8, 10, 0.5, WHITE);
  },
  wjail(g, t) { // jail: heavy grey blocks, small barred windows, studded door
    const { rect, rr, rgb, rand, fix } = t;
    rect(0, 0, 30, 16, rgb(0.55));
    for (let row = 0; row < 5; row++) { const off = row % 2 ? 3 : 0; for (let x = -off; x < 30; x += 6) rect(x + 0.12, row * 3.2 + 0.1, 5.76, 3, rgb(0.86 + rand() * 0.28)); }
    weather(g, t, 30, 16, 50, false);
    for (const x0 of [3.2, 22.4]) { rect(x0 - 0.4, 4.6, 5, 5.4, rgb(1.25)); rect(x0, 5, 4.2, 4.6, fix(20, 18, 18)); for (let bx = x0 + 0.7; bx < x0 + 4; bx += 0.9) rect(bx, 5, 0.25, 4.6, fix(120, 118, 116)); }
    rr(11.6, 5.2, 6.8, 10.8, 0.3, rgb(1.25)); rect(12.2, 5.8, 5.6, 10.2, fix(58, 44, 34));
    for (let sy = 6.8; sy < 15.6; sy += 1.8) for (const sx of [13, 15, 17]) { g.fillStyle = fix(150, 140, 130); g.beginPath(); g.arc(sx, sy, 0.3, 0, Math.PI * 2); g.fill(); }
    sign(g, t, 11.8, 1.2, 6.4, 2.6, t.word);
  },
  wcourt(g, t) { // courthouse: painted brick, pilasters, tall arched windows, cornice
    const { rect, rgb, rand, WHITE, glass, fix } = t;
    rect(0, 0, 34, 16, rgb(0.62));
    for (let row = 0; row < 16 / 1.3; row++) { const off = row % 2 ? 1.4 : 0; for (let x = -off; x < 34; x += 2.8) rect(x + 0.1, row * 1.3 + 0.08, 2.6, 1.14, rgb(0.9 + rand() * 0.2)); }
    rect(0, 0, 34, 1.4, WHITE); rect(0, 1.4, 34, 0.3, 'rgba(0,0,0,0.3)');
    for (const px of [0, 8.4, 25.2]) { rect(px, 1.7, 1, 14.3, WHITE); rect(px + 0.8, 1.7, 0.2, 14.3, 'rgba(0,0,0,0.2)'); }
    for (const x0 of [2.4, 10.8, 19.2, 27.6]) {
      g.fillStyle = WHITE; g.beginPath(); g.moveTo(x0 - 0.5, 14.8); g.lineTo(x0 - 0.5, 6.3); g.arc(x0 + 2, 6.3, 2.5, Math.PI, 0); g.lineTo(x0 + 4.5, 14.8); g.fill();
      g.save(); g.beginPath(); g.moveTo(x0, 14.3); g.lineTo(x0, 6.3); g.arc(x0 + 2, 6.3, 2, Math.PI, 0); g.lineTo(x0 + 4, 14.3); g.clip(); glass(x0, 4.2, 4, 10.2, true); rect(x0, 9.4, 4, 0.25, WHITE); rect(x0 + 1.9, 4.2, 0.25, 10.2, WHITE); g.restore();
      rect(x0 - 0.8, 14.8, 5.6, 0.5, WHITE);
    }
  },
  wtin(g, t) { // corrugated tin roof
    const { rect, rgb, rand } = t;
    rect(0, 0, 16, 16, rgb(0.9));
    for (let x = 0; x < 16; x += 2) { g.fillStyle = t.vgrad(0, 0, [[0, rgb(1.2)], [1, rgb(0.7)]]); const gr = g.createLinearGradient(x, 0, x + 2, 0); gr.addColorStop(0, rgb(1.25)); gr.addColorStop(0.5, rgb(0.92)); gr.addColorStop(1, rgb(0.66)); g.fillStyle = gr; g.fillRect(x, 0, 2, 16); }
    for (let i = 0; i < 40; i++) { const x = rand() * 16, y = rand() * 16; g.fillStyle = rand() < 0.5 ? 'rgba(120,60,30,0.16)' : 'rgba(255,255,255,0.08)'; g.fillRect(x, y, 0.4 + rand() * 1.2, 0.5 + rand() * 2); }
    rect(0, 7.7, 16, 0.2, 'rgba(0,0,0,0.25)');
  },
  // ---------- Kart Circuit: toy-bright architecture ----------
  kcot(g, t) { // cottage: porthole windows, flower boxes, pennant trim
    const { rect, rr, rgb, WHITE, glass, fix } = t;
    rect(0, 0, 24, 16, rgb(1));
    rect(0, 0, 24, 1.2, rgb(1.25)); rect(0, 14.4, 24, 1.6, rgb(0.7));
    for (let x = 0; x < 24; x += 3) { g.fillStyle = (x / 3) % 2 ? WHITE : fix(230, 50, 40); g.beginPath(); g.moveTo(x, 14.4); g.lineTo(x + 3, 14.4); g.lineTo(x + 1.5, 16); g.fill(); }
    for (const cx of [6.5, 17.5]) {
      g.beginPath(); g.arc(cx, 6.2, 3.9, 0, 7); g.fillStyle = WHITE; g.fill();
      g.save(); g.beginPath(); g.arc(cx, 6.2, 3.1, 0, 7); g.clip(); glass(cx - 3.1, 3.1, 6.2, 6.2); g.restore();
      rect(cx - 0.18, 3.1, 0.36, 6.2, WHITE); rect(cx - 3.1, 6.02, 6.2, 0.36, WHITE);
      rr(cx - 3.6, 10.6, 7.2, 1.6, 0.4, fix(120, 70, 40));
      for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(cx - 2.8 + i * 1.4, 10.3, 0.75, 0, 7); g.fillStyle = [fix(255, 90, 150), fix(255, 214, 60), fix(120, 200, 255), fix(255, 90, 150), fix(255, 214, 60)][i]; g.fill(); }
    }
  },
  kcotb(g, t) { // cottage: arched door and shuttered windows under a star
    const { rect, rr, rgb, WHITE, glass, fix } = t;
    rect(0, 0, 24, 16, rgb(1)); rect(0, 0, 24, 1.2, rgb(1.25)); rect(0, 14.6, 24, 1.4, rgb(0.7));
    for (const x0 of [1.5, 17.5]) {
      rect(x0 - 1.1, 4.2, 1.1, 6.6, fix(40, 150, 90)); rect(x0 + 5, 4.2, 1.1, 6.6, fix(40, 150, 90));
      rr(x0, 4.2, 5, 6.6, 0.3, WHITE); glass(x0 + 0.5, 4.7, 4, 5.6); rect(x0 + 2.3, 4.7, 0.4, 5.6, WHITE);
    }
    g.beginPath(); g.moveTo(9, 15); g.lineTo(9, 8); g.arc(12, 8, 3, Math.PI, 0); g.lineTo(15, 15); g.closePath(); g.fillStyle = WHITE; g.fill();
    g.beginPath(); g.moveTo(9.6, 15); g.lineTo(9.6, 8); g.arc(12, 8, 2.4, Math.PI, 0); g.lineTo(14.4, 15); g.closePath(); g.fillStyle = fix(150, 80, 50); g.fill();
    g.beginPath(); g.arc(13.6, 11.6, 0.35, 0, 7); g.fillStyle = fix(255, 214, 60); g.fill();
    g.fillStyle = fix(255, 214, 60); g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.7 : 1.7; g.lineTo(12 + Math.cos(a) * r, 2.6 + Math.sin(a) * r); }
    g.fill();
  },
  kitem(g, t) { // item shop: a "?" box over a striped awning and big window
    const { rect, rr, rgb, WHITE, glass, fix } = t;
    rect(0, 0, 28, 16, rgb(1)); rect(0, 15, 28, 1, rgb(0.7));
    const bx = 11, by = 0.8, bs = 5.2;
    const gr = g.createLinearGradient(bx, by, bx + bs, by + bs);
    gr.addColorStop(0, fix(255, 90, 90)); gr.addColorStop(0.35, fix(255, 214, 60)); gr.addColorStop(0.65, fix(90, 220, 120)); gr.addColorStop(1, fix(70, 150, 255));
    rr(bx, by, bs, bs, 0.8, WHITE); rr(bx + 0.3, by + 0.3, bs - 0.6, bs - 0.6, 0.6, gr);
    g.fillStyle = WHITE; g.font = 'bold 4px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', bx + bs / 2, by + bs / 2 + 0.2);
    for (let x = 0; x < 28; x += 2) { g.fillStyle = (x / 2) % 2 ? WHITE : fix(235, 55, 50); g.beginPath(); g.moveTo(x, 6.4); g.lineTo(x + 2, 6.4); g.lineTo(x + 2, 8); g.arc(x + 1, 8, 1, 0, Math.PI); g.lineTo(x, 8); g.fill(); }
    rr(1.5, 9.4, 15, 5.6, 0.3, WHITE); glass(2, 9.9, 14, 5.1);
    for (const x of [4.5, 8, 11.5]) rr(x, 12.2, 2, 2, 0.5, fix(255, 214, 60));
    rr(19.5, 8.8, 6, 6.4, 0.3, WHITE); rr(20, 9.3, 5, 5.9, 0.2, fix(60, 100, 220));
    g.beginPath(); g.arc(24, 12.4, 0.35, 0, 7); g.fillStyle = fix(255, 214, 60); g.fill();
  },
  kgarage(g, t) { // pit garage: chequered band, roller door with chevrons, sign
    const { rect, rr, rgb, WHITE, fix } = t;
    rect(0, 0, 28, 16, rgb(1));
    for (let x = 0; x < 28; x += 1) for (let y = 0; y < 2; y++) rect(x, y, 1, 1, (x + y) % 2 ? fix(20, 20, 26) : WHITE);
    rr(3.6, 4.2, 20.8, 11, 0.4, WHITE);
    rect(4.2, 4.8, 19.6, 10.2, fix(170, 176, 190));
    for (let y = 4.8; y < 15; y += 1.4) { rect(4.2, y, 19.6, 1.1, fix(200, 206, 218)); rect(4.2, y + 1.1, 19.6, 0.3, fix(110, 116, 130)); }
    for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? fix(250, 210, 30) : fix(30, 30, 36); g.beginPath(); g.moveTo(4.2 + i * 5, 14.4); g.lineTo(6.2 + i * 5, 14.4); g.lineTo(9.2 + i * 5, 15); g.lineTo(7.2 + i * 5, 15); g.fill(); }
    rr(10.4, 2.2, 7.2, 2.4, 0.5, fix(235, 55, 50)); g.fillStyle = WHITE; g.font = 'bold 1.9px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('PIT', 14, 3.45);
  },
  kcastle(g, t) { // fortress: pale blocks, hanging banners
    const { rect, rgb, fix } = t;
    rect(0, 0, 24, 16, rgb(1));
    for (let y = 0; y < 16; y += 4) { rect(0, y + 3.7, 24, 0.3, rgb(0.78)); for (let x = (y / 4) % 2 ? 0 : 3; x < 24; x += 6) rect(x, y, 0.3, 4, rgb(0.8)); }
    rect(0, 0, 24, 1.2, rgb(1.2)); rect(0, 14, 24, 2, fix(55, 90, 230));
    for (const x of [4, 15]) {
      g.fillStyle = fix(226, 64, 48); g.beginPath(); g.moveTo(x, 2); g.lineTo(x + 5, 2); g.lineTo(x + 5, 11); g.lineTo(x + 2.5, 9.2); g.lineTo(x, 11); g.fill();
      g.fillStyle = fix(255, 214, 60); g.beginPath(); g.arc(x + 2.5, 5.2, 1.3, 0, 7); g.fill();
      rect(x - 0.4, 1.6, 5.8, 0.5, fix(120, 70, 40));
    }
    rect(11, 5, 1.2, 5, fix(40, 44, 70));
  },
  kstand(g, t) { // grandstand: chequered header, bold stripes, little fans
    const { rect, rgb, WHITE, fix } = t;
    rect(0, 0, 28, 16, rgb(1));
    for (let x = 0; x < 28; x += 4) rect(x, 4, 2, 11, rgb(0.8));
    for (let x = 0; x < 28; x += 1) for (let y = 0; y < 3; y++) rect(x, y, 1, 1, (x + y) % 2 ? fix(20, 20, 26) : WHITE);
    for (let i = 0; i < 7; i++) { const x = 1 + i * 4; g.beginPath(); g.arc(x + 0.9, 9, 0.8, 0, 7); g.fillStyle = [fix(255, 224, 160), fix(240, 190, 140), fix(210, 150, 110)][i % 3]; g.fill(); rect(x + 0.1, 9.8, 1.6, 1.8, [fix(235, 55, 50), fix(60, 120, 240), fix(250, 210, 30)][(i + 1) % 3]); }
    rect(0, 14, 28, 2, rgb(0.62));
  },
  kglass(g, t) { // glass tower: big panes, white mullions, chevron band
    const { rect, WHITE, glass, fix } = t;
    rect(0, 0, 24, 16, WHITE);
    for (let x = 0; x < 24; x += 6) glass(x + 0.5, 1, 5, 12.4);
    for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? fix(250, 210, 30) : fix(40, 40, 50); g.beginPath(); g.moveTo(i * 4, 14); g.lineTo(i * 4 + 2, 14); g.lineTo(i * 4 + 4, 16); g.lineTo(i * 4 + 2, 16); g.fill(); }
  },
  kcap(g, t) { // mushroom cap: bright with soft white spots
    const { rect, rgb, WHITE } = t;
    rect(0, 0, 16, 16, rgb(1));
    for (const [sx, sy, r] of [[3.5, 4, 2.8], [11.5, 10, 3.4], [13.5, 1.5, 1.8], [2, 13, 1.6]]) { g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fillStyle = WHITE; g.fill(); }
  },
  kcone(g, t) { // candy-striped cone
    const { rect, rgb, WHITE } = t;
    rect(0, 0, 16, 16, rgb(1));
    for (let y = 0; y < 16; y += 4) rect(0, y + 2, 16, 2, WHITE);
  },
  kcheck(g, t) { // chequered flag trim
    const { rect, WHITE, fix } = t;
    for (let x = 0; x < 16; x += 4) for (let y = 0; y < 16; y += 4) rect(x, y, 4, 4, ((x + y) / 4) % 2 ? fix(20, 20, 26) : WHITE);
  },
  // ---------- Stellar Ruins: bleached ruins, white ceramic and amber light ----------
  stellarshelter(g, t) { // prefab shelter: corrugated ribs, slit window, hazard foot
    const { rect, rr, rgb, glass, fix, WHITE } = t;
    rect(0, 0, 28, 16, rgb(1));
    for (let x = 0; x < 28; x += 0.9) { rect(x, 0, 0.45, 16, rgb(1.1)); rect(x + 0.45, 0, 0.45, 16, rgb(0.88)); }
    rect(0, 0, 28, 1, rgb(0.7)); rect(0, 14.2, 28, 1.8, rgb(0.62));
    for (let x = 0; x < 28; x += 3) { g.fillStyle = (x / 3) % 2 ? fix(30, 32, 36) : fix(240, 163, 42); g.beginPath(); g.moveTo(x, 14.6); g.lineTo(x + 1.8, 14.6); g.lineTo(x + 1.2, 15.8); g.lineTo(x - 0.6, 15.8); g.fill(); }
    rr(3, 4.4, 8.5, 3.6, 0.4, fix(60, 66, 72)); glass(3.5, 4.9, 7.5, 2.6);
    rr(16.4, 3.6, 7, 10.6, 0.5, fix(70, 76, 82)); rect(16.9, 4.1, 6, 9.6, fix(140, 146, 150)); rect(19.7, 4.1, 0.4, 9.6, fix(60, 66, 72));
    g.beginPath(); g.arc(21.7, 9, 0.4, 0, 7); g.fillStyle = fix(240, 163, 42); g.fill();
    rect(24.6, 6.4, 2, 1.2, fix(240, 163, 42));
    weather(g, t, 28, 16, 60, true);
  },
  stellarhab(g, t) { // white ceramic habitat: panel seams, amber light strip, pod window
    const { rect, rr, rgb, glass, fix, WHITE } = t;
    rect(0, 0, 24, 16, rgb(1));
    for (let y = 0; y < 16; y += 4) rect(0, y + 3.8, 24, 0.2, rgb(0.78));
    for (let x = 0; x < 24; x += 6) rect(x, 0, 0.2, 16, rgb(0.82));
    rect(0, 11, 24, 0.7, fix(240, 163, 42)); rect(0, 11.7, 24, 0.15, 'rgba(255,255,255,0.5)');
    for (const cx of [6, 18]) { rr(cx - 3.2, 2.6, 6.4, 5.8, 2.4, fix(60, 66, 74)); glass(cx - 2.7, 3.1, 5.4, 4.8); rect(cx - 2.7, 3.1, 5.4, 0.35, 'rgba(255,255,255,0.4)'); }
    for (let x = 9.4; x < 15; x += 1) rect(x, 4, 0.5, 4, rgb(0.7));
    rect(0, 14.4, 24, 1.6, rgb(0.62));
    weather(g, t, 24, 16, 36, true);
  },
  stellarcargo(g, t) { // rusted cargo container wall: ridges, stencil, door bars
    const { rect, rr, rgb, fix } = t;
    rect(0, 0, 28, 16, rgb(1));
    for (let x = 0; x < 28; x += 1.4) { rect(x, 0.8, 0.7, 14.4, rgb(0.84)); rect(x + 0.7, 0.8, 0.7, 14.4, rgb(1.08)); }
    rect(0, 0, 28, 1, rgb(0.62)); rect(0, 15, 28, 1, rgb(0.62));
    rr(2, 3, 9, 3.6, 0.3, 'rgba(240,236,224,0.85)'); g.fillStyle = rgb(0.55); g.font = 'bold 2.4px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('X-07', 6.5, 4.9);
    rect(16, 1, 0.5, 14, rgb(0.5)); rect(23, 1, 0.5, 14, rgb(0.5));
    for (const x of [17.5, 24.5]) { rect(x, 4, 0.5, 8, fix(60, 64, 68)); rect(x + 1.2, 4, 0.5, 8, fix(60, 64, 68)); }
    for (let i = 0; i < 9; i++) { const x = (i * 7.9 + 3) % 28; g.fillStyle = 'rgba(70,30,12,0.22)'; g.fillRect(x, 1, 0.5, 4 + (i * 5) % 9); }
    weather(g, t, 28, 16, 80, true);
  },
  stellarruin(g, t) { // ruined concrete: window grid, broken holes with rebar, vines
    const { rect, rgb, glass, fix, rand } = t;
    rect(0, 0, 30, 16, rgb(1));
    for (let y = 0; y < 16; y += 4) rect(0, y + 3.7, 30, 0.25, rgb(0.8));
    for (let c = 0; c < 5; c++) {
      const x = 1.4 + c * 5.8, broken = (c * 7 + 3) % 5 < 2;
      rect(x - 0.3, 3.4, 4.4, 7.4, rgb(0.72));
      if (broken) { rect(x, 3.7, 3.8, 6.8, fix(24, 28, 32)); for (let b = 0; b < 4; b++) rect(x + 0.4 + b * 0.9, 3.7, 0.2, 3 + (b * 2) % 3, fix(130, 80, 56)); }
      else { glass(x, 3.7, 3.8, 6.8, true); rect(x + 1.8, 3.7, 0.25, 6.8, rgb(0.72)); }
    }
    g.strokeStyle = rgb(0.5); g.lineWidth = 0.14;
    for (let i = 0; i < 4; i++) { const x = rand() * 30, y = rand() * 8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand() * 2 - 1, y + 2); g.lineTo(x + rand() * 2 - 1, y + 4.5); g.stroke(); }
    g.strokeStyle = 'rgba(96,140,64,0.9)'; g.lineWidth = 0.3;
    for (let i = 0; i < 6; i++) { const x = 2 + i * 5 + rand() * 2; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 1, 3, x - 1, 5, x + 0.5, 4 + rand() * 6); g.stroke(); g.fillStyle = 'rgba(110,160,70,0.9)'; g.beginPath(); g.arc(x + 0.5, 4 + rand() * 4, 0.45, 0, 7); g.fill(); }
    weather(g, t, 30, 16, 60, true);
  },
  stellartech(g, t) { // ceramic tech facade: slit glass, amber accent, ring emblem
    const { rect, rr, rgb, glass, fix, WHITE } = t;
    rect(0, 0, 32, 16, rgb(1));
    rect(0, 0, 32, 0.8, rgb(0.72)); rect(0, 15.2, 32, 0.8, rgb(0.6));
    for (let x = 1.5; x < 32; x += 5.4) { rr(x, 2, 3.2, 11.2, 1.4, fix(46, 54, 62)); glass(x + 0.3, 2.3, 2.6, 10.6); }
    rect(0, 7, 32, 0.45, fix(240, 163, 42)); rect(0, 7.45, 32, 0.12, 'rgba(255,255,255,0.5)');
    g.beginPath(); g.arc(28.6, 3.2, 1.6, 0, 7); g.strokeStyle = fix(240, 163, 42); g.lineWidth = 0.4; g.stroke();
    g.beginPath(); g.arc(28.6, 3.2, 0.5, 0, 7); g.fillStyle = fix(60, 200, 210); g.fill();
    weather(g, t, 32, 16, 30, true);
  },
  stellarindustrial(g, t) { // plant wall: pipes, hazard band, lit slit windows, fan
    const { rect, rr, rgb, fix, vgrad } = t;
    rect(0, 0, 28, 16, rgb(1));
    for (const y of [2.2, 3.6]) { g.fillStyle = vgrad(y, y + 1, [[0, rgb(1.3)], [1, rgb(0.6)]]); g.fillRect(0, y, 28, 1); }
    for (const x of [6, 14, 24]) { g.fillStyle = vgrad(0, 1, [[0, rgb(0.7)], [1, rgb(1.2)]]); g.fillRect(x, 0, 0.9, 16); }
    for (let x = 0; x < 28; x += 4) { g.fillStyle = (x / 4) % 2 ? fix(30, 32, 36) : fix(240, 163, 42); g.beginPath(); g.moveTo(x, 6.6); g.lineTo(x + 2.4, 6.6); g.lineTo(x + 3.2, 7.8); g.lineTo(x + 0.8, 7.8); g.fill(); }
    for (const x of [2, 9, 17]) { rr(x, 9.6, 4, 2.2, 0.3, fix(40, 44, 50)); rect(x + 0.4, 10, 3.2, 1.4, t.night ? fix(255, 214, 120) : fix(240, 170, 60)); }
    g.beginPath(); g.arc(23, 11, 2.2, 0, 7); g.fillStyle = fix(50, 54, 60); g.fill();
    for (let a = 0; a < 3; a++) { g.save(); g.translate(23, 11); g.rotate((a * Math.PI) / 1.5); g.fillStyle = fix(150, 156, 160); g.fillRect(-0.3, 0, 0.6, 1.9); g.restore(); }
    weather(g, t, 28, 16, 70, true);
  },
  stellarglass(g, t) { // cracked glass curtain wall with dark missing panes
    const { rect, rgb, glass, fix, rand } = t;
    rect(0, 0, 24, 16, fix(58, 66, 74));
    for (let y = 0; y < 16; y += 4) for (let x = 0; x < 24; x += 6) {
      const k = (x * 3 + y * 5) % 7;
      if (k === 2) rect(x + 0.3, y + 0.3, 5.4, 3.4, fix(22, 26, 30)); else glass(x + 0.3, y + 0.3, 5.4, 3.4);
      if (k === 4 || k === 5) { g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 0.1; g.beginPath(); const cx = x + 1 + rand() * 4, cy = y + 1 + rand() * 2; for (let a = 0; a < 5; a++) { g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a * 1.3) * 2.2, cy + Math.sin(a * 1.3) * 1.6); } g.stroke(); }
    }
    rect(0, 0, 24, 0.5, rgb(1.2)); rect(0, 15.5, 24, 0.5, rgb(0.6));
  },
  stellarspire(g, t) { // white spire fins with teal light slits and a gold line
    const { rect, rgb, fix } = t;
    rect(0, 0, 24, 16, rgb(1));
    for (let x = 0; x < 24; x += 4) { rect(x, 0, 0.35, 16, rgb(0.76)); rect(x + 0.35, 0, 0.5, 16, rgb(1.12)); rect(x + 1.6, 1.5, 0.7, 11.5, t.night ? fix(110, 240, 240) : fix(60, 190, 200)); }
    rect(0, 13.4, 24, 0.5, fix(214, 170, 70)); rect(0, 14, 24, 2, rgb(0.66));
  },
  stellargrown(g, t) { // concrete swallowed by greenery
    const { rect, rgb, glass, fix, rand } = t;
    rect(0, 0, 24, 16, rgb(1));
    for (let y = 0; y < 16; y += 4) rect(0, y + 3.7, 24, 0.25, rgb(0.8));
    for (let c = 0; c < 4; c++) { const x = 1.2 + c * 5.8; rect(x - 0.25, 3.5, 4.1, 7, rgb(0.7)); if ((c + 1) % 3) glass(x, 3.8, 3.6, 6.4, true); else rect(x, 3.8, 3.6, 6.4, fix(24, 28, 32)); }
    for (let i = 0; i < 46; i++) { const x = rand() * 24, y = 16 - Math.pow(rand(), 1.8) * 16; g.fillStyle = `rgba(${70 + rand() * 40},${120 + rand() * 50},${50 + rand() * 30},${0.6 + rand() * 0.4})`; g.beginPath(); g.arc(x, y, 0.5 + rand() * 1.1, 0, 7); g.fill(); }
    weather(g, t, 24, 16, 30, true);
  },
  stellarhangar(g, t) { // hangar: dark bay door, amber stripe, ribs
    const { rect, rr, rgb, fix } = t;
    rect(0, 0, 32, 16, rgb(1));
    for (let x = 0; x < 32; x += 4) rect(x, 0, 0.3, 16, rgb(0.8));
    rr(5, 3, 22, 13, 0.5, fix(34, 38, 44)); for (let y = 3.6; y < 16; y += 1.3) rect(5.4, y, 21.2, 0.2, fix(70, 76, 84));
    rect(5, 3, 22, 0.8, fix(240, 163, 42)); for (let x = 5; x < 27; x += 2) { g.fillStyle = fix(30, 32, 36); g.beginPath(); g.moveTo(x, 3); g.lineTo(x + 1, 3); g.lineTo(x + 0.4, 3.8); g.lineTo(x - 0.6, 3.8); g.fill(); }
    rect(0, 0, 32, 1, rgb(0.68));
    weather(g, t, 32, 16, 40, true);
  },
  stellarobelisk(g, t) { // sleek dark-glass obelisk: vertical light lines
    const { rect, rgb, fix, vgrad } = t;
    g.fillStyle = vgrad(0, 16, [[0, rgb(1.25)], [1, rgb(0.55)]]); g.fillRect(0, 0, 24, 16);
    for (let x = 1.5; x < 24; x += 3) { rect(x, 0, 0.18, 16, 'rgba(255,255,255,0.5)'); rect(x + 0.18, 0, 0.5, 16, t.night ? 'rgba(120,240,240,0.9)' : 'rgba(40,150,170,0.55)'); }
    for (let y = 3.9; y < 16; y += 4) rect(0, y, 24, 0.2, 'rgba(20,30,40,0.55)');
  },
  stellarslab(g, t) { // roof deck: panel seams and small teal solar cells
    const { rect, rgb, fix } = t;
    rect(0, 0, 16, 16, rgb(1));
    rect(0, 0, 16, 0.3, rgb(0.8)); rect(0, 0, 0.3, 16, rgb(0.8)); rect(8, 0, 0.2, 16, rgb(0.86)); rect(0, 8, 16, 0.2, rgb(0.86));
    for (const [x, y] of [[2.5, 2.5]]) { rect(x, y, 5, 5, fix(30, 62, 84)); for (let k = 1; k < 5; k++) { rect(x + k, y, 0.12, 5, 'rgba(255,255,255,0.35)'); rect(x, y + k, 5, 0.12, 'rgba(255,255,255,0.35)'); } }
    weather(g, t, 16, 16, 20, false);
  },
  stellaredge(g, t) { // amber light strip trim
    const { rect, rgb, fix } = t;
    rect(0, 0, 16, 16, rgb(1));
    rect(0, 5, 16, 6, fix(255, 214, 120)); rect(0, 7, 16, 2, fix(255, 244, 210));
  },
  stellarbox(g, t) { // rooftop housing: louvres and a status light
    const { rect, rgb, fix } = t;
    rect(0, 0, 16, 16, rgb(1));
    for (let y = 2; y < 15; y += 2) { rect(1, y, 14, 0.9, rgb(0.6)); rect(1, y + 0.9, 14, 0.3, rgb(1.2)); }
    rect(13, 0.5, 1.8, 1.2, fix(60, 220, 210));
  },
  stellarmoss(g, t) { // overgrowth on roofs
    const { rect, rgb, rand } = t;
    rect(0, 0, 16, 16, rgb(1));
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${60 + rand() * 50},${110 + rand() * 60},${40 + rand() * 30},0.7)`; g.beginPath(); g.arc(rand() * 16, rand() * 16, 0.6 + rand() * 1.6, 0, 7); g.fill(); }
    for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(255,230,120,0.9)'; g.beginPath(); g.arc(rand() * 16, rand() * 16, 0.28, 0, 7); g.fill(); }
  },
  wchim(g, t) { // fieldstone chimney
    const { rect, rr, rgb, rand } = t;
    rect(0, 0, 16, 16, rgb(0.5));
    for (let row = 0; row < 4; row++) {
      let x = -((row * 3) % 5);
      while (x < 16) {
        const w = 3.4 + rand() * 2.4, f = 0.86 + rand() * 0.3;
        rr(x + 0.2, row * 4 + 0.25, w - 0.4, 3.5, 0.9, t.vgrad(row * 4, row * 4 + 4, [[0, rgb(f * 1.1)], [1, rgb(f * 0.85)]]));
        x += w;
      }
    }
  },
  wbarn(g, t) { // board-and-batten barn with braced doors
    const { rect, rgb, WHITE, fix } = t;
    rect(0, 0, 32, 16, rgb(0.55));
    for (let x = 0; x < 32; x += 1.1) { rect(x, 0, 1, 16, rgb(0.9 + ((x * 7) % 5) * 0.03)); rect(x + 0.95, 0, 0.18, 16, 'rgba(0,0,0,0.3)'); }
    weather(g, t, 32, 16, 80, true);
    rect(9.4, 2.4, 13.2, 14, WHITE);
    rect(10.2, 3.2, 5.4, 12.8, rgb(0.7)); rect(16.4, 3.2, 5.4, 12.8, rgb(0.7));
    g.strokeStyle = WHITE; g.lineWidth = 0.7;
    for (const x0 of [10.2, 16.4]) { g.beginPath(); g.moveTo(x0, 3.2); g.lineTo(x0 + 5.4, 16); g.moveTo(x0 + 5.4, 3.2); g.lineTo(x0, 16); g.stroke(); }
    rect(9.4, 2.4, 13.2, 0.7, fix(80, 60, 44));
  },
  wbrick(g, t) { // brick hall: cornice, stone surrounds, arched windows
    const { rect, rgb, rand, glass } = t;
    const STONE = t.night ? 'rgb(120,112,100)' : 'rgb(214,204,184)';
    rect(0, 0, 30, 16, rgb(0.62));
    for (let row = 0; row < 16 / 1.3; row++) {
      const off = row % 2 ? 1.4 : 0;
      for (let x = -off; x < 30; x += 2.8) {
        const f = 0.9 + rand() * 0.2;
        rect(x + 0.1, row * 1.3 + 0.08, 2.6, 1.14, rgb(f));
      }
    }
    rect(0, 0, 30, 1.7, STONE); rect(0, 1.7, 30, 0.35, 'rgba(0,0,0,0.3)'); // cornice
    for (const x0 of [3, 12.5, 22]) {
      g.fillStyle = STONE; g.beginPath(); g.moveTo(x0 - 0.7, 14.9); g.lineTo(x0 - 0.7, 6.2); g.arc(x0 + 2.5, 6.2, 3.2, Math.PI, 0); g.lineTo(x0 + 5.7, 14.9); g.fill();
      g.save(); g.beginPath(); g.moveTo(x0, 14); g.lineTo(x0, 6.2); g.arc(x0 + 2.5, 6.2, 2.5, Math.PI, 0); g.lineTo(x0 + 5, 14); g.clip();
      glass(x0, 3.6, 5, 10.4, true); rect(x0, 9.1, 5, 0.3, STONE); rect(x0 + 2.4, 3.6, 0.3, 10.4, STONE);
      g.restore();
      rect(x0 - 1, 14.9, 7, 0.55, STONE);
    }
  },
  wshingle(g, t) { // wood shingles, staggered rows
    const { rgb, rand, rect } = t;
    rect(0, 0, 16, 16, rgb(0.5));
    for (let row = 0; row < 8; row++) {
      const off = row % 2 ? 1 : 0;
      for (let x = -off; x < 16; x += 2) {
        const f = 0.82 + rand() * 0.34;
        g.beginPath(); g.roundRect(x + 0.08, row * 2, 1.84, 2.1, [0, 0, 0.5, 0.5]);
        g.fillStyle = t.vgrad(row * 2, row * 2 + 2, [[0, rgb(f * 1.05)], [1, rgb(f * 0.8)]]); g.fill();
      }
    }
  },
  wedge(g, t) { // roof trim and porch boards
    const { rect } = t;
    for (let y = 0; y < 16; y += 4) { board(g, t, 0, y, 16, 4, 1); rect(0, y + 3.7, 16, 0.3, 'rgba(0,0,0,0.3)'); }
    weather(g, t, 16, 16, 30, false);
  },
  wflat(g, t) { // flat roofs: tarred boards
    const { rect, rgb } = t;
    rect(0, 0, 16, 16, rgb(1));
    for (let x = 0; x < 16; x += 4) rect(x, 0, 0.2, 16, 'rgba(0,0,0,0.22)');
    weather(g, t, 16, 16, 40, true);
  },
};

// Names the painter needs beyond colour (the sign word).
const WORD_OF = {
  weststore: 'STORE', weststoreb: 'MERCANTILE', westgeneral: 'GENERAL', westsaloon: 'SALOON', westhotel: 'HOTEL', westbank: 'BANK',
  westjail: 'JAIL', westcourt: 'COURT', kartitem: 'ITEMS', westfront: 'SALOON', westfrontb: 'BARBER', westfrontc: 'DINER', westfrontd: 'SMITH',
};
export function wordFor(name) {
  if (WORD_OF[name]) return WORD_OF[name];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return WORDS[Math.abs(h) % WORDS.length];
}

// Paints one tile at W x H device pixels; returns RGBA pixels.
export function paintSmooth(kind, base, NW, NH, W, H, rand, night, word, level = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g.roundRect) g.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); }; // older browsers: square corners
  g.scale(W / NW, H / NH);
  const t = tools(g, { c: base, night, rand });
  t.word = word;
  t.level = level;
  SMOOTH[kind](g, t);
  return g.getImageData(0, 0, W, H).data;
}
