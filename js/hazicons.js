// Map and banner icons for speed cameras and police reports, drawn per look as
// original art: round emoji badges in Normal and Satellite, pixel icons in
// Block, and a frame in the mood of each game look around a small vector glyph.

const SIZE = 64;
const TYPE_COLOR = { police: '#2563eb', mobile: '#f59e0b', camera: '#dc2626' };

function canvas() {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  return c;
}
const rr = (g, x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };

// ---- vector glyphs, centred in a 64 box, about 32 px wide -------------------
function glyph(g, type, ink, accent) {
  g.save();
  g.fillStyle = ink; g.strokeStyle = ink; g.lineCap = 'round'; g.lineJoin = 'round';
  if (type === 'camera') {
    rr(g, 15, 24, 34, 21, 4); g.fill();
    rr(g, 24, 19, 14, 7, 2); g.fill();
    g.fillStyle = accent; g.beginPath(); g.arc(32, 35, 7.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = ink; g.beginPath(); g.arc(32, 35, 3.4, 0, Math.PI * 2); g.fill();
    g.fillStyle = accent; g.fillRect(42, 27, 4, 3);
  } else if (type === 'mobile') {
    rr(g, 17, 14, 30, 18, 4); g.fill();
    g.fillStyle = accent; g.beginPath(); g.arc(32, 23, 5.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = ink; g.beginPath(); g.arc(32, 23, 2.4, 0, Math.PI * 2); g.fill();
    g.lineWidth = 3.4; g.beginPath(); g.moveTo(32, 32); g.lineTo(32, 38); g.moveTo(32, 36); g.lineTo(20, 52); g.moveTo(32, 36); g.lineTo(44, 52); g.moveTo(32, 36); g.lineTo(32, 52); g.stroke();
  } else { // police: a siren light
    g.beginPath(); g.arc(32, 38, 13, Math.PI, 0); g.closePath(); g.fill();
    rr(g, 16, 38, 32, 7, 2); g.fill();
    g.fillStyle = accent; g.beginPath(); g.arc(32, 33, 4, 0, Math.PI * 2); g.fill();
    g.lineWidth = 3; g.strokeStyle = ink;
    for (const deg of [-65, -32, 32, 65]) { const r = deg * Math.PI / 180, sx = Math.sin(r), cy = Math.cos(r); g.beginPath(); g.moveTo(32 + sx * 17, 38 - cy * 17); g.lineTo(32 + sx * 24, 38 - cy * 24); g.stroke(); }
  }
  g.restore();
}

// ---- pixel glyphs for Block (12 x 12, one letter per pixel) -----------------
const PIX = {
  camera: [
    '............',
    '...XXXXX....',
    '.XXXXXXXXXX.',
    '.XXXXXXXXXX.',
    '.XX.LLLL.XX.',
    '.XX.LWLL.XX.',
    '.XX.LLLL.XX.',
    '.XXXXXXXXXX.',
    '.XXXXXXXXXX.',
    '............',
  ],
  mobile: [
    '............',
    '..XXXXXXX...',
    '.XXXXXXXXX..',
    '.XX.LL.XXX..',
    '.XXXXXXXXX..',
    '....X..X....',
    '...X.XX.X...',
    '..X..XX..X..',
    '.X...XX...X.',
    '............',
  ],
  police: [
    '.....XX.....',
    '..R..XX..R..',
    '...RRRRRR...',
    '..RRRWRRRR..',
    '..RRRWRRRR..',
    '..RRRRRRRR..',
    '.XXXXXXXXXX.',
    '.XXXXXXXXXX.',
    '............',
  ],
};
const PIX_COLORS = { X: '#2b2b2b', L: '#4fa3ff', W: '#ffffff', R: '#e03131' };

function blockIcon(type) {
  const c = canvas(), g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#000000'; g.fillRect(0, 0, SIZE, SIZE);
  g.fillStyle = type === 'police' ? '#7da8ff' : type === 'mobile' ? '#ffd45e' : '#ff8c7a';
  g.fillRect(4, 4, SIZE - 8, SIZE - 8);
  const rows = PIX[type], s = 4;
  const ox = (SIZE - 12 * s) / 2, oy = (SIZE - rows.length * s) / 2 + 2;
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    g.fillStyle = PIX_COLORS[ch]; g.fillRect(ox + x * s, oy + y * s, s, s);
  }));
  return c;
}

// ---- frames ------------------------------------------------------------------
function framed(look, type, emoji) {
  const col = TYPE_COLOR[type];
  const c = canvas(), g = c.getContext('2d');
  switch (look) {
    case 'block': return blockIcon(type);
    case 'la': {
      g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fillStyle = '#0f172a'; g.fill();
      g.lineWidth = 6; g.strokeStyle = col; g.stroke();
      glyph(g, type, '#ffffff', col); break;
    }
    case 'souls': {
      g.save(); g.translate(32, 32); g.rotate(Math.PI / 4); g.fillStyle = '#17120b'; g.fillRect(-21, -21, 42, 42);
      g.lineWidth = 4; g.strokeStyle = '#c9a24a'; g.strokeRect(-21, -21, 42, 42); g.restore();
      g.save(); g.translate(32, 32); g.scale(0.72, 0.72); g.translate(-32, -32); glyph(g, type, '#e8c15a', '#8f6b1c'); g.restore(); break;
    }
    case 'cyber': {
      const neon = type === 'police' ? '#00f0ff' : type === 'mobile' ? '#ffe600' : '#ff2a6d';
      g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3; g.lineTo(32 + Math.cos(a) * 28, 32 + Math.sin(a) * 28); } g.closePath();
      g.fillStyle = '#0d0b1a'; g.fill(); g.shadowColor = neon; g.shadowBlur = 8; g.lineWidth = 4; g.strokeStyle = neon; g.stroke(); g.shadowBlur = 0;
      glyph(g, type, neon, '#0d0b1a'); break;
    }
    case 'west': {
      rr(g, 5, 7, 54, 50, 9); g.fillStyle = '#efe2c2'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#5a3d1c'; g.stroke();
      g.save(); g.setLineDash([4, 3]); g.lineWidth = 1.5; rr(g, 10, 12, 44, 40, 5); g.stroke(); g.restore();
      glyph(g, type, '#3a2a14', '#efe2c2'); break;
    }
    case 'kart': {
      const grad = g.createLinearGradient(0, 0, 0, SIZE);
      grad.addColorStop(0, type === 'police' ? '#5b8cff' : type === 'mobile' ? '#ffb23a' : '#ff6b5a');
      grad.addColorStop(1, type === 'police' ? '#2a4fd6' : type === 'mobile' ? '#ee7d00' : '#d92b1a');
      rr(g, 5, 5, 54, 54, 14); g.fillStyle = grad; g.fill(); g.lineWidth = 5; g.strokeStyle = '#ffffff'; g.stroke();
      glyph(g, type, '#ffffff', 'rgba(0,0,0,0.35)'); break;
    }
    case 'stellar': {
      const amber = type === 'police' ? '#37d9cf' : type === 'mobile' ? '#f0a32a' : '#ff5a36';
      g.beginPath(); [[18, 4], [46, 4], [60, 18], [60, 46], [46, 60], [18, 60], [4, 46], [4, 18]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
      g.fillStyle = '#eef0ec'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#26323c'; g.stroke();
      g.beginPath(); [[20, 10], [44, 10], [54, 20], [54, 44], [44, 54], [20, 54], [10, 44], [10, 20]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
      g.lineWidth = 3; g.strokeStyle = amber; g.stroke();
      glyph(g, type, '#26323c', '#eef0ec'); break;
    }
    case 'lego': {
      g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fillStyle = col; g.fill();
      g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.stroke();
      g.beginPath(); g.arc(32, 32, 22, 0.9 * Math.PI, 1.55 * Math.PI); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.45)'; g.stroke();
      glyph(g, type, '#ffffff', 'rgba(0,0,0,0.3)'); break;
    }
    default: { // normal and satellite: white round badge with the emoji
      g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
      g.lineWidth = 6; g.strokeStyle = col; g.stroke();
      g.font = '32px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emoji, 32, 35);
    }
  }
  return c;
}

const cache = new Map();
function get(look, type, emoji) {
  const key = look + '|' + type;
  if (!cache.has(key)) cache.set(key, framed(look, type, emoji));
  return cache.get(key);
}

// ImageData for map.addImage (use pixelRatio 2).
export function hazardImage(look, type, emoji) {
  return get(look, type, emoji).getContext('2d').getImageData(0, 0, SIZE, SIZE);
}

const urls = new Map();
// A data URL for <img> tags in the banner and sheets.
export function hazardURL(look, type, emoji) {
  const key = look + '|' + type;
  if (!urls.has(key)) urls.set(key, get(look, type, emoji).toDataURL('image/png'));
  return urls.get(key);
}
