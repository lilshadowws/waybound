// Little preview pictures for the map style menu, drawn from each look's own
// colours (so they follow day and night) instead of shipping image files.
import { palette } from './style.js';
import { roofHex } from './worldmats.js';

const W = 96, H = 64;

function rng(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

function houseSet(look, p) {
  if (look === 'block') return { walls: [p.wallplank, p.wallbrick, p.wallstone], roofs: [p.rooftile, p.roofslab], trim: p.roofedge };
  const h = Object.values(p.houses), [a, b, trim] = roofHex(look);
  return { walls: [h[0], h[1], h[Math.min(4, h.length - 1)]], roofs: [a, b], trim };
}

// One small building: front wall with windows and a pitched or flat roof.
function box(g, x, y, w, h, wall, roof, pitched, lit, trim) {
  const top = y + h * 0.38;
  g.fillStyle = wall; g.fillRect(x, top, w, h - (top - y));
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x + w * 0.72, top, w * 0.28, h - (top - y)); // shaded side
  if (pitched) {
    g.fillStyle = roof;
    g.beginPath(); g.moveTo(x - 1, top); g.lineTo(x + w * 0.2, y); g.lineTo(x + w * 0.8, y); g.lineTo(x + w + 1, top); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(x + w * 0.2, y, w * 0.6, 1);
  } else {
    g.fillStyle = roof; g.fillRect(x - 0.5, top - 3, w + 1, 3);
    if (trim) { g.fillStyle = trim; g.fillRect(x - 0.5, top - 3, w + 1, 1); }
  }
  const cols = Math.max(1, Math.floor(w / 7));
  for (let i = 0; i < cols; i++) {
    g.fillStyle = Array.isArray(lit) ? lit[i % lit.length] : lit;
    g.fillRect(x + 3 + i * 7, top + 3, 3.4, 4);
  }
}

function roads(g, p, look) {
  const line = (pts, w, c, cc) => {
    for (const [col, ww] of [[cc, w + 2.4], [c, w]]) {
      g.strokeStyle = col; g.lineWidth = ww; g.lineCap = look === 'block' ? 'butt' : 'round';
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    }
  };
  if (look === 'kart') {
    g.strokeStyle = '#ffffff'; g.lineWidth = 8; g.setLineDash([3, 3]);
    g.beginPath(); g.moveTo(-4, 36); g.lineTo(100, 36); g.stroke(); g.setLineDash([]);
  }
  if (look === 'cyber') { g.shadowColor = p.motorway; g.shadowBlur = 6; }
  line([[-4, 36], [100, 36]], 5.5, p.primary, p.primaryCase);
  g.shadowBlur = 0;
  line([[60, -4], [58, 70]], 4.5, p.secondary, p.secondaryCase);
  line([[-4, 14], [26, 22], [44, 36]], 3, p.minor, p.minorCase);
}

function scene(g, look, theme) {
  const p = palette(look, theme);
  const night = theme === 'night';
  const r = rng(7);
  g.fillStyle = p.bg; g.fillRect(0, 0, W, H);
  // park (top left) and water (bottom right)
  g.fillStyle = p.park; g.beginPath(); g.moveTo(0, 0); g.lineTo(40, 0); g.lineTo(34, 16); g.lineTo(0, 22); g.fill();
  g.fillStyle = p.water; g.beginPath(); g.moveTo(66, H); g.lineTo(70, 46); g.lineTo(W, 44); g.lineTo(W, H); g.fill();
  if (look === 'lego') { // studs on the ground
    for (let y = 3; y < H; y += 8) for (let x = 3; x < W; x += 8) {
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.arc(x + 0.5, y + 0.6, 2.7, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.beginPath(); g.arc(x - 0.5, y - 0.5, 2.1, 0, 7); g.fill();
    }
  }
  roads(g, p, look);

  const hs = houseSet(look, p);
  const flatLook = look === 'cyber' || look === 'la' || look === 'stellar'; // flat roofs on the tall buildings
  let lit;
  if (look === 'cyber') lit = ['#00f0ff', '#ff2fb3', '#fcee09'];
  else if (look === 'souls') lit = '#f0b054';
  else if (look === 'stellar') lit = night ? '#ffc86a' : '#5fc6d4';
  else lit = night ? '#ffd27a' : (look === 'west' ? '#cdbd8a' : '#bfe0f5');
  const spots = [[5, 41, 20, 19, 0], [28, 41, 16, 19, 1], [66, 40, 13, 8, 2], [8, 24, 0, 0, 0], [64, 6, 22, 20, 2], [44, 8, 12, 15, 1]];
  for (const [x, y, w, h, k] of spots) {
    if (!w) continue;
    const tall = y < 30;
    box(g, x, y, w, h, hs.walls[k], hs.roofs[tall && flatLook ? 1 : k % 2], look !== 'cyber' && !(tall && flatLook), lit, look === 'cyber' ? hs.trim : null);
  }
  if (look === 'cyber') { // neon rim glow
    g.strokeStyle = 'rgba(255,47,179,0.7)'; g.lineWidth = 1; g.shadowColor = '#ff2fb3'; g.shadowBlur = 5;
    g.strokeRect(64.5, 6.5, 21, 8); g.shadowBlur = 0;
  }
  if (look === 'souls') { // dark vignette
    const v = g.createRadialGradient(W / 2, H / 2, 14, W / 2, H / 2, 62);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)');
    g.fillStyle = v; g.fillRect(0, 0, W, H);
  }
  if (look === 'west') { // aged paper
    const v = g.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, 64);
    v.addColorStop(0, 'rgba(110,70,20,0)'); v.addColorStop(1, 'rgba(110,70,20,0.35)');
    g.fillStyle = v; g.fillRect(0, 0, W, H);
  }
  if (look === 'block') { // pixel grain
    for (let i = 0; i < 80; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.1)'; g.fillRect(Math.floor(r() * W), Math.floor(r() * H), 2, 2); }
  }
}

function satellite(g, theme) {
  const r = rng(11);
  const night = theme === 'night';
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#46583a'); grad.addColorStop(1, '#6d6a4c');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 150; i++) {
    const t = r();
    g.fillStyle = t < 0.4 ? 'rgba(40,60,30,0.5)' : t < 0.7 ? 'rgba(130,120,90,0.4)' : 'rgba(30,40,25,0.45)';
    g.fillRect(r() * W, r() * H, 2 + r() * 5, 2 + r() * 4);
  }
  g.fillStyle = '#3d5568'; g.beginPath(); g.moveTo(66, H); g.lineTo(72, 46); g.lineTo(W, 44); g.lineTo(W, H); g.fill();
  const roofs = ['#b9754f', '#a8a59a', '#8d8f93', '#c9bda4', '#7a5a48'];
  for (const [x, y, w, h] of [[6, 40, 20, 18], [30, 41, 14, 18], [66, 8, 18, 18], [44, 6, 12, 14], [8, 24, 16, 10], [68, 40, 12, 7]]) {
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x + 2, y + 2, w, h);
    g.fillStyle = roofs[Math.floor(r() * roofs.length)]; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x, y, w, 2);
  }
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2.4; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-4, 36); g.lineTo(100, 36); g.stroke();
  g.lineWidth = 1.8; g.beginPath(); g.moveTo(60, -4); g.lineTo(58, 70); g.stroke();
  if (night) { g.fillStyle = 'rgba(5,8,20,0.45)'; g.fillRect(0, 0, W, H); }
}

// Draws the preview for `look` into a canvas (sized here, at 2x for sharpness).
export function drawPreview(canvas, look, theme) {
  const dpr = 2;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const out = canvas.getContext('2d');
  const pixel = look === 'block' || look === 'kart' ? 3 : 1;
  const draw = (g) => (look === 'satellite' ? satellite(g, theme) : scene(g, look, theme));
  if (pixel > 1) {
    const small = document.createElement('canvas');
    small.width = Math.round(W / pixel); small.height = Math.round(H / pixel);
    const g = small.getContext('2d');
    g.scale(1 / pixel, 1 / pixel);
    draw(g);
    out.imageSmoothingEnabled = false;
    out.drawImage(small, 0, 0, W * dpr, H * dpr);
  } else {
    out.scale(dpr, dpr);
    draw(out);
  }
}
