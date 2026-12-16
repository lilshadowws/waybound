// The speed-limit meter that sits left of the speed circle. One shape per look,
// all drawn here in canvas as original art: a bar filling from bottom to top as
// your speed approaches the limit, with a mark at the limit (80 % of the height).
//
//   Normal, Satellite  red-yellow-green bar
//   Block              stack of TNT-style crates
//   Los Santos         five wanted-level stars
//   Ashen Kingdom      slender golden sword
//   Neon City          neon monoblade
//   Wild West          stick of dynamite
//   Kart Circuit       lightning bolt
//   Brick Town         stack of studded bricks

export const LIMIT_MARK = 0.8;   // the limit sits at 80 % of the height
export const SCALE = 1 / LIMIT_MARK; // meter full = 125 % of the limit

const mk = (extra) => Object.assign({ w: 22, pixel: false }, extra);

// Colours per style: [below 80 % of the limit, 80 to 100 %, over the limit]
export const METERS = {
  bars:     mk({ w: 14, colors: ['#22c55e', '#facc15', '#ef4444'], flash: 'glow', glow: '#ffffff' }),
  tnt:      mk({ w: 20, pixel: true, colors: ['#b5372c', '#d9631f', '#f7c12b'], flash: 'glow', glow: '#ffffff' }),
  stars:    mk({ w: 22, colors: ['#f5c518', '#f5c518', '#e11d48'], flash: 'police', glow: '#3b82f6' }),
  sword:    mk({ w: 22, colors: ['#b8892a', '#f0cb6a', '#e5532b'], flash: 'glow', glow: '#ffd36b' }),
  blade:    mk({ w: 20, colors: ['#00f0ff', '#ffe600', '#ff2a6d'], flash: 'glitch', glow: '#ff2a6d' }),
  dynamite: mk({ w: 20, colors: ['#a8381d', '#d2561e', '#f2b01e'], flash: 'glow', glow: '#ffb02e' }),
  bolt:     mk({ w: 22, colors: ['#ffd93a', '#ffd93a', '#ff5a3c'], flash: 'glow', glow: '#ffffff' }),
  pylon:    mk({ w: 20, colors: ['#37d9cf', '#f0a32a', '#ff5a36'], flash: 'glow', glow: '#f0a32a' }),
  bricks:   mk({ w: 22, colors: ['#2fa84f', '#f5c518', '#d01012'], flash: 'glow', glow: '#ffffff' }),
};

const STYLE_OF = {
  block: 'tnt', normal: 'bars', satellite: 'bars', la: 'stars', souls: 'sword',
  cyber: 'blade', west: 'dynamite', kart: 'bolt', lego: 'bricks', stellar: 'pylon',
};
export const meterStyle = (look) => METERS[STYLE_OF[look] || 'bars'];
export const meterId = (look) => STYLE_OF[look] || 'bars';

// ---- silhouettes -----------------------------------------------------------
// Each returns the Path2D that gets filled, and an optional function drawing
// fixed details on top.

function rrect(p, x, y, w, h, r) {
  if (p.roundRect) p.roundRect(x, y, w, h, r); else p.rect(x, y, w, h);
}

function starPath(p, cx, cy, R) {
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? R * 0.42 : R;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i) p.lineTo(x, y); else p.moveTo(x, y);
  }
  p.closePath();
}

const SHAPES = {
  bars(W, H) {
    const p = new Path2D(); rrect(p, 0, 0, W, H, W / 2); return { p };
  },

  tnt(W, H) {
    const p = new Path2D(); const n = 4, slot = Math.floor(H / n);
    for (let i = 0; i < n; i++) p.rect(0, Math.round(H - (i + 1) * slot) + 1, W, slot - 2);
    const detail = (g) => {
      for (let i = 0; i < n; i++) {
        const y = Math.round(H - (i + 1) * slot) + 1;
        g.fillStyle = 'rgba(245,235,215,0.92)'; g.fillRect(0, y + Math.round(slot * 0.36), W, Math.round(slot * 0.26));
        g.fillStyle = 'rgba(0,0,0,0.55)';
        g.fillRect(0, y, W, 1); g.fillRect(0, y + slot - 3, W, 1); g.fillRect(0, y, 1, slot - 2); g.fillRect(W - 1, y, 1, slot - 2);
        g.fillRect(W / 2 - 1, y + Math.round(slot * 0.36), 2, Math.round(slot * 0.26)); // fuse-block mark
      }
    };
    return { p, detail };
  },

  stars(W, H) {
    const p = new Path2D(); const n = 5, slot = H / n;
    for (let i = 0; i < n; i++) starPath(p, W / 2, H - (i + 0.5) * slot, Math.min(W / 2, slot / 2 + 1.5));
    return { p };
  },

  sword(W, H) {
    const p = new Path2D(); const cx = W / 2;
    // blade with a point, long and slender
    p.moveTo(cx, 0); p.lineTo(cx + 3.4, 7); p.lineTo(cx + 3.4, H * 0.7); p.lineTo(cx - 3.4, H * 0.7); p.lineTo(cx - 3.4, 7); p.closePath();
    // swept cross-guard
    p.moveTo(1, H * 0.71 - 3); p.lineTo(W / 2, H * 0.71 - 1); p.lineTo(W - 1, H * 0.71 - 3); p.lineTo(W - 3, H * 0.71 + 3); p.lineTo(W / 2 + 2, H * 0.71 + 2); p.lineTo(W / 2 - 2, H * 0.71 + 2); p.lineTo(3, H * 0.71 + 3); p.closePath();
    p.rect(cx - 2, H * 0.71 + 2, 4, H * 0.19);            // grip
    p.arc(cx, H - 4.5, 4, 0, Math.PI * 2);                 // pommel
    const detail = (g) => {
      g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(cx - 0.5, 6, 1, H * 0.7 - 8);   // fuller
      g.fillStyle = 'rgba(0,0,0,0.35)';
      for (let y = H * 0.74; y < H * 0.88; y += 4) g.fillRect(cx - 2, y, 4, 1);           // grip wrap
    };
    return { p, detail };
  },

  blade(W, H) {
    const p = new Path2D(); const cx = W / 2;
    p.moveTo(cx, 0); p.lineTo(W - 3, H * 0.72); p.lineTo(cx + 2, H * 0.72); p.lineTo(cx + 2, H * 0.78); p.lineTo(cx - 2, H * 0.78); p.lineTo(cx - 2, H * 0.72); p.lineTo(3, H * 0.72); p.closePath();
    // hex housing
    p.moveTo(cx - 5, H * 0.8); p.lineTo(cx + 5, H * 0.8); p.lineTo(W - 1, H * 0.9); p.lineTo(cx + 5, H); p.lineTo(cx - 5, H); p.lineTo(1, H * 0.9); p.closePath();
    const detail = (g) => {
      g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(cx, 6); g.lineTo(cx, H * 0.7); g.stroke();                  // groove
      g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(cx - 4, H * 0.9 - 1, 8, 2);       // light strip on the housing
    };
    return { p, detail };
  },

  dynamite(W, H) {
    const p = new Path2D(); const top = 9;
    rrect(p, 2, top, W - 4, H - top, 3);
    const detail = (g) => {
      g.strokeStyle = '#c9b48a'; g.lineWidth = 2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(W / 2, top); g.bezierCurveTo(W / 2 + 1, 5, W / 2 + 5, 6, W / 2 + 4, 1); g.stroke(); // fuse
      g.fillStyle = 'rgba(235,220,185,0.9)';
      g.fillRect(2, top + 7, W - 4, 3); g.fillRect(2, H - 12, W - 4, 3);                                   // paper bands
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(W / 2 - 0.5, top + 10, 1, H - top - 22);
    };
    return { p, detail };
  },

  pylon(W, H) { // a stack of chamfered ceramic cells, like a charge gauge
    const p = new Path2D(); const n = 6, slot = H / n, c = 3.2;
    for (let i = 0; i < n; i++) {
      const y = i * slot + 1, h = slot - 2;
      p.moveTo(c, y); p.lineTo(W - c, y); p.lineTo(W, y + Math.min(c, h / 2)); p.lineTo(W, y + h - Math.min(c, h / 2)); p.lineTo(W - c, y + h);
      p.lineTo(c, y + h); p.lineTo(0, y + h - Math.min(c, h / 2)); p.lineTo(0, y + Math.min(c, h / 2)); p.closePath();
    }
    return { p };
  },

  bolt(W, H) {
    const p = new Path2D();
    const pts = [[0.66, 0], [0.1, 0.56], [0.44, 0.56], [0.28, 1], [0.92, 0.4], [0.56, 0.4], [0.9, 0]];
    pts.forEach(([x, y], i) => (i ? p.lineTo(x * W, y * H) : p.moveTo(x * W, y * H)));
    p.closePath();
    return { p };
  },

  bricks(W, H) {
    const p = new Path2D(); const n = 5, slot = H / n;
    for (let i = 0; i < n; i++) {
      const y = H - (i + 1) * slot;
      p.rect(0, y + 3, W, slot - 3.5);
      p.rect(3, y + 0.5, 6, 3); p.rect(W - 9, y + 0.5, 6, 3); // studs
    }
    const detail = (g) => {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      for (let i = 0; i < n; i++) { const y = H - (i + 1) * slot; g.fillRect(0, y + slot - 1.5, W, 1); }
      g.fillStyle = 'rgba(255,255,255,0.35)';
      for (let i = 0; i < n; i++) { const y = H - (i + 1) * slot; g.fillRect(1, y + 3.5, W - 2, 1); }
    };
    return { p, detail };
  },
};

// ---- drawing ---------------------------------------------------------------

// Draws the meter into `canvas`. `frac` is the fill (0 to 1 of the height).
export function drawMeter(canvas, look, frac) {
  const id = meterId(look);
  const st = METERS[id];
  const H = Math.max(40, Math.round(canvas.clientHeight || 76));
  const W = st.w;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }
  canvas.style.width = W + 'px';
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);

  const { p, detail } = SHAPES[id](W, H);
  const pad = 0;
  // dark backing so it reads on any map
  g.lineJoin = 'round';
  g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.stroke(p);
  g.fillStyle = 'rgba(25,25,30,0.6)'; g.fill(p);

  // filled part, in colour zones by height
  const f = Math.max(0, Math.min(1, frac));
  if (f > 0) {
    const top = H * (1 - f);
    const y0 = H * (1 - 0.64), y1 = H * (1 - LIMIT_MARK);
    g.save(); g.clip(p);
    for (const [a, b, c] of [[y0, H, st.colors[0]], [y1, y0, st.colors[1]], [0, y1, st.colors[2]]]) {
      const ya = Math.max(a, top);
      if (ya < b) { g.fillStyle = c; g.fillRect(-1, ya, W + 2, b - ya); }
    }
    g.restore();
  }
  if (detail) { g.save(); g.clip(p); detail(g); g.restore(); }

  g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.55)'; g.stroke(p);

  // the limit mark
  const ly = Math.round(H * (1 - LIMIT_MARK)) + 0.5;
  g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(-0, ly - 1.5, W, 4);
  g.fillStyle = '#ffffff'; g.fillRect(0, ly - 0.5, W, 2);
  return { id, w: W + pad };
}
