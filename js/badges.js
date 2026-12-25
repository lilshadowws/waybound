// Place icons for the vector looks (everything except block, which has pixel
// art in blockart.js): a round or shaped badge by kind of place, with a glyph
// from the map's own icon sprite drawn on top in the look's colours.
//
// Image ids come from the style as "nb-<look>-<key>|<class>|<subclass>", where
// key is the icon key shared with the block look (see blockart.js). Each look
// has its own badge shape and colours: normal (round discs), la (blips),
// souls (gold diamonds), cyber (neon hexagons), west (ink stamps), kart (item
// boxes) and lego (studded bricks).

const GLYPH = {
  train: 'railway', tram: 'railway_light', rail: 'railway_metro', bus: 'bus',
  cart: 'grocery', food: 'grocery', bread: 'bakery', bowl: 'restaurant', cafe: 'cafe', beer: 'bar',
  fuel: 'fuel', parking: 'parking', hospital: 'hospital', pharmacy: 'pharmacy', book: 'library',
  bank: 'bank', bed: 'lodging', park: 'park', worship: 'place_of_worship', star: 'attraction',
  shirt: 'clothing_store', scissors: 'hairdresser', phone: 'telephone', flower: 'florist',
  chair: 'furniture', pickaxe: 'warehouse', gift: 'gift', meat: 'butcher',
};

// Kinds of place, for colouring.
const GROUP = {
  food: 'food', bowl: 'food', bread: 'food', cafe: 'food', beer: 'food',
  cart: 'shop', shirt: 'shop', diamond: 'shop', scissors: 'shop', potion: 'shop', boot: 'shop', phone: 'shop',
  flower: 'shop', chair: 'shop', pickaxe: 'shop', gift: 'shop', glasses: 'shop', meat: 'shop', shop: 'shop',
  train: 'transit', tram: 'transit', rail: 'transit', bus: 'transit',
  fuel: 'service', parking: 'service',
  hospital: 'health', pharmacy: 'health',
  book: 'civic', bank: 'money', bed: 'lodging',
  park: 'nature', worship: 'culture', star: 'culture', torch: 'other',
};

// Colours per look and group: [fill, glyph/accent].
const SCHEMES = {
  normal: { food: '#e8833a', shop: '#4a7fe0', transit: '#0f8b8d', service: '#5b6f87', health: '#e0473c', civic: '#8a6a3a', money: '#1f9e74', lodging: '#d6457c', nature: '#3a9d4b', culture: '#8e5ac8', other: '#7d8896' },
  la: { food: '#f08a24', shop: '#2f7de1', transit: '#16a39a', service: '#6b7686', health: '#e23a3a', civic: '#a07c3a', money: '#2faa5a', lodging: '#d94f8a', nature: '#4aa83c', culture: '#9b5fd1', other: '#8a8f99' },
  cyber: { food: '#ff2fb3', shop: '#00f0ff', transit: '#fcee09', service: '#7d8bff', health: '#ff4d5e', civic: '#ffb000', money: '#39ff88', lodging: '#ff6ad5', nature: '#39ff88', culture: '#b56bff', other: '#7df9ff' },
  kart: { food: '#ff8a1f', shop: '#2f8cff', transit: '#17c3a8', service: '#8a6bff', health: '#ff3d4a', civic: '#b8741a', money: '#2fcf5a', lodging: '#ff4fa3', nature: '#35c235', culture: '#a24dff', other: '#6a7a9a' },
  stellar: { food: '#c9923f', shop: '#3b4052', transit: '#3b4052', service: '#3b4052', health: '#5a78c8', civic: '#3b4052', money: '#3b4052', lodging: '#3b4052', nature: '#4aa874', culture: '#a45fc8', other: '#c9923f' },
  lego: { food: '#fe8a18', shop: '#0055bf', transit: '#237841', service: '#6d6e5c', health: '#c91a09', civic: '#a95500', money: '#237841', lodging: '#e4adc8', nature: '#4b9f4a', culture: '#6c2e7c', other: '#f2cd37' },
};

const DPR = () => Math.max(1, Math.min(2, Math.round(window.devicePixelRatio || 1))); // map renders at most 2x
const SIZE = 24; // CSS px

let sprite = null; // { json, img }
const pending = new Set(); // badges drawn before the sprite arrived

export function loadSprite(base, map) {
  const json = fetch(`${base}@2x.json`).then((r) => r.json());
  const img = new Promise((resolve, reject) => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = `${base}@2x.png`;
  });
  Promise.all([json, img]).then(([j, i]) => {
    sprite = { json: j, img: i };
    glyphs.clear();
    // Redraw badges that went out without a glyph.
    for (const id of pending) {
      if (map.hasImage(id)) map.updateImage(id, draw(id).image);
    }
    pending.clear();
  }).catch(() => {});
}

function glyphName(key, cls, sub) {
  const has = (n) => n && sprite && sprite.json[n];
  if (GLYPH[key] && has(GLYPH[key])) return GLYPH[key];
  if (has(sub)) return sub;
  if (has(cls)) return cls;
  return has('circle') ? 'circle' : null;
}

// Sprite glyphs are dark shapes with a light halo; keep the dark part only,
// painted in one colour.
const glyphs = new Map();
function glyphCanvas(name, color) {
  const k = name + color;
  if (glyphs.has(k)) return glyphs.get(k);
  const s = sprite.json[name];
  const t = document.createElement('canvas');
  t.width = s.width; t.height = s.height;
  const tg = t.getContext('2d');
  tg.drawImage(sprite.img, s.x, s.y, s.width, s.height, 0, 0, s.width, s.height);
  const im = tg.getImageData(0, 0, s.width, s.height);
  const d = im.data;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  for (let i = 0; i < d.length; i += 4) {
    const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
    d[i + 3] = d[i + 3] * Math.max(0, Math.min(1, (200 - lum) / 120));
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  tg.putImageData(im, 0, 0);
  glyphs.set(k, t);
  return t;
}

function lighten(hex, f) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const m = (v) => Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f));
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}

function poly(g, cx, cy, r, n, rot = 0) {
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.closePath();
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// Each look: draws the badge shape on a px x px canvas and returns the glyph
// colour and how big the glyph is (share of the canvas).
const STYLES = {
  normal(g, px, u, c) {
    const r = px / 2;
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.arc(r, r + u * 0.8, r - u * 0.6, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(r, r, r - u * 1.2, 0, 7); g.fill();
    g.fillStyle = c; g.beginPath(); g.arc(r, r, r - u * 2.6, 0, 7); g.fill();
    return { color: '#ffffff', size: 0.78 };
  },
  la(g, px, u, c) { // radar blip: flat disc, thick black outline
    const r = px / 2;
    g.fillStyle = '#000'; g.beginPath(); g.arc(r, r, r - u * 0.6, 0, 7); g.fill();
    g.fillStyle = c; g.beginPath(); g.arc(r, r, r - u * 2.6, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = u * 0.9;
    g.beginPath(); g.arc(r, r, r - u * 3.5, Math.PI * 1.1, Math.PI * 1.75); g.stroke();
    return { color: '#ffffff', size: 0.74 };
  },
  souls(g, px, u) { // gold-rimmed diamond, like a bonfire sigil
    const r = px / 2;
    g.fillStyle = 'rgba(0,0,0,0.5)'; poly(g, r, r + u, r - u * 1.2, 4, Math.PI / 4); g.fill();
    g.fillStyle = '#17130e'; poly(g, r, r, r - u * 0.8, 4, Math.PI / 4); g.fill();
    g.strokeStyle = '#c9a24a'; g.lineWidth = u * 1.3; g.stroke();
    g.strokeStyle = 'rgba(201,162,74,0.45)'; g.lineWidth = u * 0.7; poly(g, r, r, r - u * 3.4, 4, Math.PI / 4); g.stroke();
    return { color: '#ecdca8', size: 0.5 };
  },
  cyber(g, px, u, c) { // neon hexagon
    const r = px / 2;
    g.shadowColor = c; g.shadowBlur = u * 5;
    g.fillStyle = '#0a0814'; poly(g, r, r, r - u * 3, 6, Math.PI / 6); g.fill();
    g.strokeStyle = c; g.lineWidth = u * 1.8; g.stroke();
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,0.08)'; poly(g, r, r, r - u * 5, 6, Math.PI / 6); g.fill();
    return { color: c, size: 0.58, glow: c };
  },
  west(g, px, u) { // ink stamp on parchment
    const r = px / 2;
    g.fillStyle = 'rgba(40,25,8,0.3)'; g.beginPath(); g.arc(r, r + u * 0.8, r - u * 0.8, 0, 7); g.fill();
    g.fillStyle = '#efe2c2'; g.beginPath(); g.arc(r, r, r - u * 1.2, 0, 7); g.fill();
    g.strokeStyle = '#5a3d1c'; g.lineWidth = u * 1.4; g.beginPath(); g.arc(r, r, r - u * 1.9, 0, 7); g.stroke();
    g.lineWidth = u * 0.6; g.beginPath(); g.arc(r, r, r - u * 4, 0, 7); g.stroke();
    return { color: '#3a2a14', size: 0.54 };
  },
  kart(g, px, u, c) { // item box: rounded square, thick white edge, tilted
    const r = px / 2;
    g.save(); g.translate(r, r); g.rotate(-0.12); g.translate(-r, -r);
    g.fillStyle = 'rgba(0,0,0,0.3)'; roundRect(g, u * 2, u * 3, px - u * 4, px - u * 4, u * 5); g.fill();
    g.fillStyle = '#fff'; roundRect(g, u * 1.4, u * 1.4, px - u * 4, px - u * 4, u * 5); g.fill();
    const gr = g.createLinearGradient(0, 0, 0, px);
    gr.addColorStop(0, lighten(c, 0.35)); gr.addColorStop(1, c);
    g.fillStyle = gr; roundRect(g, u * 3.4, u * 3.4, px - u * 8, px - u * 8, u * 3.4); g.fill();
    g.restore();
    return { color: '#ffffff', size: 0.58, shadow: 'rgba(0,0,40,0.55)' };
  },
  stellar(g, px, u, c, H) { // a map pin (tip at the bottom) with its own white symbol
    const W = px, cx = W / 2, r = W * 0.44, cy = r + u * 0.8, tip = H - u * 0.8;
    const pin = () => {
      g.beginPath(); g.moveTo(cx, tip);
      g.bezierCurveTo(cx - r * 0.2, tip - r * 0.55, cx - r, cy + r * 0.75, cx - r, cy);
      g.arc(cx, cy, r, Math.PI, 0);
      g.bezierCurveTo(cx + r, cy + r * 0.75, cx + r * 0.2, tip - r * 0.55, cx, tip);
      g.closePath();
    };
    g.save(); g.translate(0, u * 0.7); pin(); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fill(); g.restore();
    pin(); g.fillStyle = c; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.32)'; g.lineWidth = u * 0.8; g.stroke();
    return { custom: true, cx, cy, s: r * 1.0 };
  },
  lego(g, px, u, c) { // round brick top with a stud highlight
    const r = px / 2;
    g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.arc(r, r + u * 1.4, r - u * 1.4, 0, 7); g.fill();
    g.fillStyle = lighten(c, -0.35); g.beginPath(); g.arc(r, r + u * 0.7, r - u * 1.4, 0, 7); g.fill();
    g.fillStyle = c; g.beginPath(); g.arc(r, r, r - u * 1.4, 0, 7); g.fill();
    g.strokeStyle = lighten(c, 0.5); g.lineWidth = u * 1.1;
    g.beginPath(); g.arc(r, r, r - u * 3.4, Math.PI * 1.05, Math.PI * 1.6); g.stroke();
    return { color: '#ffffff', size: 0.6, shadow: 'rgba(0,0,0,0.35)' };
  },
};

// Symbols for the Stellar pins: drawn by hand, white, in a box of about 2s x 2s around (cx, cy).
const PIN_GLYPH = {
  food(g, x, y, s) { // fork and knife
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - s * 0.34, y - s * 0.5); g.lineTo(x - s * 0.34, y + s * 0.5); g.moveTo(x - s * 0.56, y - s * 0.5); g.lineTo(x - s * 0.56, y - s * 0.1); g.moveTo(x - s * 0.12, y - s * 0.5); g.lineTo(x - s * 0.12, y - s * 0.1); g.moveTo(x - s * 0.56, y - s * 0.1); g.quadraticCurveTo(x - s * 0.34, y + s * 0.15, x - s * 0.12, y - s * 0.1); g.stroke();
    g.beginPath(); g.moveTo(x + s * 0.4, y + s * 0.5); g.lineTo(x + s * 0.4, y - s * 0.5); g.quadraticCurveTo(x + s * 0.12, y - s * 0.3, x + s * 0.2, y + s * 0.1); g.lineTo(x + s * 0.4, y + s * 0.1); g.stroke();
  },
  shop(g, x, y, s) { // billboard on two legs
    g.strokeRect(x - s * 0.58, y - s * 0.5, s * 1.16, s * 0.76);
    g.beginPath(); g.moveTo(x - s * 0.34, y + s * 0.26); g.lineTo(x - s * 0.34, y + s * 0.6); g.moveTo(x + s * 0.34, y + s * 0.26); g.lineTo(x + s * 0.34, y + s * 0.6); g.stroke();
    g.fillRect(x - s * 0.36, y - s * 0.3, s * 0.72, s * 0.14); g.fillRect(x - s * 0.36, y - s * 0.02, s * 0.44, s * 0.12);
  },
  transit(g, x, y, s) { // arrow into a tray
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(x, y + s * 0.2); g.lineTo(x, y - s * 0.5); g.moveTo(x - s * 0.32, y - s * 0.18); g.lineTo(x, y - s * 0.52); g.lineTo(x + s * 0.32, y - s * 0.18); g.stroke();
    g.beginPath(); g.moveTo(x - s * 0.55, y + s * 0.1); g.lineTo(x - s * 0.55, y + s * 0.52); g.lineTo(x + s * 0.55, y + s * 0.52); g.lineTo(x + s * 0.55, y + s * 0.1); g.stroke();
  },
  service(g, x, y, s) { // telephone handset
    g.lineCap = 'round'; g.lineWidth = s * 0.3;
    g.beginPath(); g.moveTo(x - s * 0.42, y - s * 0.28); g.bezierCurveTo(x - s * 0.5, y + s * 0.3, x + s * 0.02, y + s * 0.5, x + s * 0.5, y + s * 0.44); g.stroke();
    g.fillRect(x - s * 0.62, y - s * 0.5, s * 0.34, s * 0.3); g.fillRect(x + s * 0.28, y + s * 0.2, s * 0.36, s * 0.3);
  },
  health(g, x, y, s) { // capsule
    g.save(); g.translate(x, y); g.rotate(-Math.PI / 4);
    g.beginPath(); g.roundRect ? g.roundRect(-s * 0.62, -s * 0.28, s * 1.24, s * 0.56, s * 0.28) : g.rect(-s * 0.62, -s * 0.28, s * 1.24, s * 0.56); g.fill();
    g.globalCompositeOperation = 'destination-out'; g.fillRect(-s * 0.03, -s * 0.3, s * 0.06, s * 0.6); g.restore();
  },
  civic(g, x, y, s) { // magnifier
    g.lineCap = 'round';
    g.beginPath(); g.arc(x - s * 0.1, y - s * 0.1, s * 0.38, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(x + s * 0.18, y + s * 0.18); g.lineTo(x + s * 0.55, y + s * 0.55); g.lineWidth = s * 0.3; g.stroke();
  },
  money(g, x, y, s) { // money bag
    g.beginPath(); g.moveTo(x - s * 0.22, y - s * 0.3); g.lineTo(x + s * 0.22, y - s * 0.3); g.bezierCurveTo(x + s * 0.7, y + s * 0.1, x + s * 0.6, y + s * 0.55, x, y + s * 0.55); g.bezierCurveTo(x - s * 0.6, y + s * 0.55, x - s * 0.7, y + s * 0.1, x - s * 0.22, y - s * 0.3); g.fill();
    g.fillRect(x - s * 0.3, y - s * 0.5, s * 0.6, s * 0.14);
  },
  lodging(g, x, y, s) { // bed
    g.fillRect(x - s * 0.6, y - s * 0.4, s * 0.14, s * 0.9); g.fillRect(x - s * 0.6, y + s * 0.18, s * 1.2, s * 0.14); g.fillRect(x + s * 0.46, y + s * 0.18, s * 0.14, s * 0.32);
    g.fillRect(x - s * 0.4, y - s * 0.12, s * 0.34, s * 0.22); g.fillRect(x - s * 0.02, y - s * 0.12, s * 0.6, s * 0.22);
  },
  nature(g, x, y, s) { // question mark
    g.lineCap = 'round'; g.lineWidth = s * 0.3;
    g.beginPath(); g.moveTo(x - s * 0.34, y - s * 0.2); g.bezierCurveTo(x - s * 0.34, y - s * 0.75, x + s * 0.4, y - s * 0.75, x + s * 0.4, y - s * 0.22); g.bezierCurveTo(x + s * 0.4, y + s * 0.1, x, y + s * 0.02, x, y + s * 0.3); g.stroke();
    g.beginPath(); g.arc(x, y + s * 0.62, s * 0.17, 0, 7); g.fill();
  },
  culture(g, x, y, s) { // camera
    g.beginPath(); g.moveTo(x - s * 0.6, y - s * 0.26); g.lineTo(x - s * 0.28, y - s * 0.26); g.lineTo(x - s * 0.16, y - s * 0.5); g.lineTo(x + s * 0.16, y - s * 0.5); g.lineTo(x + s * 0.28, y - s * 0.26); g.lineTo(x + s * 0.6, y - s * 0.26); g.lineTo(x + s * 0.6, y + s * 0.5); g.lineTo(x - s * 0.6, y + s * 0.5); g.closePath(); g.fill();
    g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(x, y + s * 0.12, s * 0.27, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over';
    g.beginPath(); g.arc(x, y + s * 0.12, s * 0.12, 0, 7); g.fill();
  },
  other(g, x, y, s) { // exclamation mark
    g.lineCap = 'round'; g.lineWidth = s * 0.34;
    g.beginPath(); g.moveTo(x, y - s * 0.5); g.lineTo(x, y + s * 0.12); g.stroke();
    g.beginPath(); g.arc(x, y + s * 0.5, s * 0.19, 0, 7); g.fill();
  },
};

// One symbol per kind of place, so a bakery, a bar and a cafe each look different.
const PIN_KEY = {
  bowl(g, x, y, s) { // bowl with steam
    g.lineCap = 'round'; g.beginPath(); g.moveTo(x - s * 0.6, y); g.lineTo(x + s * 0.6, y); g.arc(x, y, s * 0.6, 0, Math.PI); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(x - s * 0.2, y - s * 0.2); g.quadraticCurveTo(x - s * 0.4, y - s * 0.45, x - s * 0.2, y - s * 0.7); g.moveTo(x + s * 0.25, y - s * 0.2); g.quadraticCurveTo(x + s * 0.05, y - s * 0.45, x + s * 0.25, y - s * 0.7); g.stroke();
  },
  bread(g, x, y, s) { // loaf with cuts
    g.beginPath(); g.ellipse(x, y + s * 0.05, s * 0.68, s * 0.42, 0, 0, 7); g.fill();
    g.save(); g.globalCompositeOperation = 'destination-out'; g.lineWidth = s * 0.14; g.lineCap = 'round';
    for (const dx of [-0.3, 0, 0.3]) { g.beginPath(); g.moveTo(x + dx * s - s * 0.07, y - s * 0.2); g.lineTo(x + dx * s + s * 0.07, y + s * 0.2); g.stroke(); } g.restore();
  },
  cafe(g, x, y, s) { // cup on a saucer
    g.beginPath(); g.moveTo(x - s * 0.5, y - s * 0.3); g.lineTo(x + s * 0.4, y - s * 0.3); g.lineTo(x + s * 0.3, y + s * 0.3); g.quadraticCurveTo(x - s * 0.05, y + s * 0.5, x - s * 0.4, y + s * 0.3); g.closePath(); g.fill();
    g.beginPath(); g.arc(x + s * 0.5, y - s * 0.05, s * 0.22, -Math.PI / 2, Math.PI / 2); g.stroke(); g.fillRect(x - s * 0.6, y + s * 0.5, s * 1.2, s * 0.12);
  },
  beer(g, x, y, s) { // mug with foam
    g.fillRect(x - s * 0.45, y - s * 0.3, s * 0.8, s * 0.9);
    g.beginPath(); g.arc(x + s * 0.45, y + s * 0.15, s * 0.25, -Math.PI / 2, Math.PI / 2); g.stroke();
    for (const dx of [-0.35, -0.05, 0.25]) { g.beginPath(); g.arc(x + dx * s + s * 0.1, y - s * 0.32, s * 0.22, 0, 7); g.fill(); }
  },
  cart(g, x, y, s) { // shopping cart
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(x - s * 0.7, y - s * 0.5); g.lineTo(x - s * 0.4, y - s * 0.5); g.lineTo(x - s * 0.2, y + s * 0.25); g.lineTo(x + s * 0.5, y + s * 0.25); g.lineTo(x + s * 0.62, y - s * 0.2); g.lineTo(x - s * 0.34, y - s * 0.2); g.stroke();
    g.beginPath(); g.arc(x - s * 0.1, y + s * 0.55, s * 0.12, 0, 7); g.arc(x + s * 0.4, y + s * 0.55, s * 0.12, 0, 7); g.fill();
  },
  shirt(g, x, y, s) { // t-shirt
    g.beginPath(); g.moveTo(x - s * 0.3, y - s * 0.5); g.lineTo(x - s * 0.7, y - s * 0.25); g.lineTo(x - s * 0.5, y + s * 0.05); g.lineTo(x - s * 0.35, y - s * 0.05); g.lineTo(x - s * 0.35, y + s * 0.55); g.lineTo(x + s * 0.35, y + s * 0.55); g.lineTo(x + s * 0.35, y - s * 0.05); g.lineTo(x + s * 0.5, y + s * 0.05); g.lineTo(x + s * 0.7, y - s * 0.25); g.lineTo(x + s * 0.3, y - s * 0.5); g.quadraticCurveTo(x, y - s * 0.25, x - s * 0.3, y - s * 0.5); g.fill();
  },
  diamond(g, x, y, s) { // gem
    g.beginPath(); g.moveTo(x - s * 0.55, y - s * 0.15); g.lineTo(x - s * 0.3, y - s * 0.5); g.lineTo(x + s * 0.3, y - s * 0.5); g.lineTo(x + s * 0.55, y - s * 0.15); g.lineTo(x, y + s * 0.6); g.closePath(); g.fill();
  },
  scissors(g, x, y, s) { // scissors
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - s * 0.5, y + s * 0.5); g.lineTo(x + s * 0.5, y - s * 0.5); g.moveTo(x + s * 0.5, y + s * 0.5); g.lineTo(x - s * 0.5, y - s * 0.5); g.stroke();
    g.beginPath(); g.arc(x - s * 0.4, y + s * 0.5, s * 0.17, 0, 7); g.arc(x + s * 0.4, y + s * 0.5, s * 0.17, 0, 7); g.stroke();
  },
  potion(g, x, y, s) { // flask
    g.beginPath(); g.moveTo(x - s * 0.2, y - s * 0.55); g.lineTo(x + s * 0.2, y - s * 0.55); g.lineTo(x + s * 0.2, y - s * 0.1); g.lineTo(x + s * 0.6, y + s * 0.5); g.lineTo(x - s * 0.6, y + s * 0.5); g.lineTo(x - s * 0.2, y - s * 0.1); g.closePath(); g.fill();
  },
  boot(g, x, y, s) { // boot
    g.beginPath(); g.moveTo(x - s * 0.35, y - s * 0.55); g.lineTo(x + s * 0.15, y - s * 0.55); g.lineTo(x + s * 0.15, y + s * 0.05); g.lineTo(x + s * 0.6, y + s * 0.25); g.lineTo(x + s * 0.6, y + s * 0.55); g.lineTo(x - s * 0.35, y + s * 0.55); g.closePath(); g.fill();
  },
  flower(g, x, y, s) { // flower
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - Math.PI / 2; g.beginPath(); g.arc(x + Math.cos(a) * s * 0.34, y - s * 0.1 + Math.sin(a) * s * 0.34, s * 0.25, 0, 7); g.fill(); }
    g.save(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(x, y - s * 0.1, s * 0.13, 0, 7); g.fill(); g.restore();
    g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y + s * 0.3); g.lineTo(x, y + s * 0.65); g.stroke();
  },
  chair(g, x, y, s) { // sofa
    g.beginPath(); g.roundRect ? g.roundRect(x - s * 0.5, y - s * 0.5, s, s * 0.5, s * 0.2) : g.rect(x - s * 0.5, y - s * 0.5, s, s * 0.5); g.fill();
    g.beginPath(); g.roundRect ? g.roundRect(x - s * 0.7, y - s * 0.1, s * 1.4, s * 0.55, s * 0.18) : g.rect(x - s * 0.7, y - s * 0.1, s * 1.4, s * 0.55); g.fill();
    g.fillRect(x - s * 0.55, y + s * 0.45, s * 0.14, s * 0.18); g.fillRect(x + s * 0.41, y + s * 0.45, s * 0.14, s * 0.18);
  },
  pickaxe(g, x, y, s) { // crate
    g.strokeRect(x - s * 0.55, y - s * 0.4, s * 1.1, s * 0.9); g.beginPath(); g.moveTo(x - s * 0.55, y - s * 0.4); g.lineTo(x + s * 0.55, y + s * 0.5); g.moveTo(x + s * 0.55, y - s * 0.4); g.lineTo(x - s * 0.55, y + s * 0.5); g.stroke();
  },
  gift(g, x, y, s) { // gift box
    g.strokeRect(x - s * 0.55, y - s * 0.1, s * 1.1, s * 0.65); g.fillRect(x - s * 0.62, y - s * 0.32, s * 1.24, s * 0.22); g.fillRect(x - s * 0.09, y - s * 0.32, s * 0.18, s * 0.85);
    g.beginPath(); g.arc(x - s * 0.2, y - s * 0.5, s * 0.2, 0, 7); g.arc(x + s * 0.2, y - s * 0.5, s * 0.2, 0, 7); g.stroke();
  },
  glasses(g, x, y, s) { // glasses
    g.beginPath(); g.arc(x - s * 0.33, y + s * 0.05, s * 0.3, 0, 7); g.arc(x + s * 0.33, y + s * 0.05, s * 0.3, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(x - s * 0.03, y); g.lineTo(x + s * 0.03, y); g.stroke();
  },
  train(g, x, y, s) { // train front
    g.beginPath(); g.roundRect ? g.roundRect(x - s * 0.5, y - s * 0.6, s, s * 1.0, s * 0.2) : g.rect(x - s * 0.5, y - s * 0.6, s, s); g.fill();
    g.save(); g.globalCompositeOperation = 'destination-out'; g.fillRect(x - s * 0.34, y - s * 0.45, s * 0.68, s * 0.34); g.beginPath(); g.arc(x - s * 0.25, y + s * 0.15, s * 0.1, 0, 7); g.arc(x + s * 0.25, y + s * 0.15, s * 0.1, 0, 7); g.fill(); g.restore();
    g.lineCap = 'round'; g.beginPath(); g.moveTo(x - s * 0.4, y + s * 0.62); g.lineTo(x - s * 0.2, y + s * 0.4); g.moveTo(x + s * 0.4, y + s * 0.62); g.lineTo(x + s * 0.2, y + s * 0.4); g.stroke();
  },
  bus(g, x, y, s) { // bus side
    g.beginPath(); g.roundRect ? g.roundRect(x - s * 0.62, y - s * 0.5, s * 1.24, s * 0.85, s * 0.18) : g.rect(x - s * 0.62, y - s * 0.5, s * 1.24, s * 0.85); g.fill();
    g.save(); g.globalCompositeOperation = 'destination-out'; g.fillRect(x - s * 0.48, y - s * 0.36, s * 0.34, s * 0.3); g.fillRect(x - s * 0.06, y - s * 0.36, s * 0.34, s * 0.3); g.fillRect(x + s * 0.34, y - s * 0.36, s * 0.16, s * 0.3); g.restore();
    g.beginPath(); g.arc(x - s * 0.35, y + s * 0.45, s * 0.14, 0, 7); g.arc(x + s * 0.35, y + s * 0.45, s * 0.14, 0, 7); g.fill();
  },
  fuel(g, x, y, s) { // pump
    g.fillRect(x - s * 0.45, y - s * 0.55, s * 0.7, s * 1.1); g.save(); g.globalCompositeOperation = 'destination-out'; g.fillRect(x - s * 0.33, y - s * 0.42, s * 0.46, s * 0.3); g.restore();
    g.lineCap = 'round'; g.beginPath(); g.moveTo(x + s * 0.25, y - s * 0.3); g.lineTo(x + s * 0.55, y - s * 0.1); g.lineTo(x + s * 0.55, y + s * 0.4); g.stroke();
  },
  parking(g, x, y, s) { // P
    g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x - s * 0.3, y + s * 0.6); g.lineTo(x - s * 0.3, y - s * 0.6); g.lineTo(x + s * 0.1, y - s * 0.6); g.quadraticCurveTo(x + s * 0.6, y - s * 0.6, x + s * 0.6, y - s * 0.2); g.quadraticCurveTo(x + s * 0.6, y + s * 0.2, x + s * 0.1, y + s * 0.2); g.lineTo(x - s * 0.3, y + s * 0.2); g.stroke();
  },
  hospital(g, x, y, s) { // cross
    g.fillRect(x - s * 0.18, y - s * 0.6, s * 0.36, s * 1.2); g.fillRect(x - s * 0.6, y - s * 0.18, s * 1.2, s * 0.36);
  },
  book(g, x, y, s) { // open book
    g.beginPath(); g.moveTo(x, y - s * 0.3); g.quadraticCurveTo(x - s * 0.35, y - s * 0.55, x - s * 0.65, y - s * 0.4); g.lineTo(x - s * 0.65, y + s * 0.45); g.quadraticCurveTo(x - s * 0.35, y + s * 0.3, x, y + s * 0.55); g.quadraticCurveTo(x + s * 0.35, y + s * 0.3, x + s * 0.65, y + s * 0.45); g.lineTo(x + s * 0.65, y - s * 0.4); g.quadraticCurveTo(x + s * 0.35, y - s * 0.55, x, y - s * 0.3); g.fill();
  },
  bank(g, x, y, s) { // columns under a pediment
    g.beginPath(); g.moveTo(x - s * 0.65, y - s * 0.15); g.lineTo(x, y - s * 0.6); g.lineTo(x + s * 0.65, y - s * 0.15); g.closePath(); g.fill();
    for (const dx of [-0.42, -0.14, 0.14, 0.42]) g.fillRect(x + dx * s - s * 0.07, y - s * 0.05, s * 0.14, s * 0.55); g.fillRect(x - s * 0.65, y + s * 0.55, s * 1.3, s * 0.12);
  },
  park(g, x, y, s) { // tree
    g.beginPath(); g.arc(x, y - s * 0.15, s * 0.5, 0, 7); g.fill(); g.fillRect(x - s * 0.08, y + s * 0.2, s * 0.16, s * 0.42);
  },
  worship(g, x, y, s) { // dome and spire
    g.beginPath(); g.arc(x, y + s * 0.05, s * 0.5, Math.PI, 0); g.lineTo(x + s * 0.5, y + s * 0.6); g.lineTo(x - s * 0.5, y + s * 0.6); g.closePath(); g.fill();
    g.fillRect(x - s * 0.05, y - s * 0.7, s * 0.1, s * 0.3);
  },
  star(g, x, y, s) { // star
    g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? s * 0.3 : s * 0.68; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r + s * 0.05); } g.closePath(); g.fill();
  },
};
PIN_KEY.tram = PIN_KEY.train; PIN_KEY.rail = PIN_KEY.train; PIN_KEY.pharmacy = PIN_GLYPH.health; PIN_KEY.phone = PIN_GLYPH.service; PIN_KEY.shop = PIN_GLYPH.shop; PIN_KEY.bed = PIN_GLYPH.lodging; PIN_KEY.torch = PIN_GLYPH.other; PIN_KEY.food = PIN_GLYPH.food; PIN_KEY.meat = PIN_GLYPH.food;

// Stellar pins vary in colour by kind as well, within the reference palette.
const STELLAR_TINT = {
  bread: '#d1a24e', beer: '#b9792f', flower: '#4aa874', park: '#4aa874', gift: '#a45fc8', diamond: '#a45fc8', star: '#a45fc8', worship: '#8a6fd0',
  potion: '#5a78c8', glasses: '#5a78c8', train: '#2f8f9a', tram: '#2f8f9a', rail: '#2f8f9a', bus: '#2f8f9a', book: '#6d7a9a', meat: '#b9792f',
};

function draw(id) {
  const [head, cls, sub] = id.slice(3).split('|');
  const dash = head.indexOf('-');
  const look = STYLES[head.slice(0, dash)] ? head.slice(0, dash) : 'normal';
  const key = head.slice(dash + 1) || 'torch';
  const scheme = SCHEMES[look] || SCHEMES.normal;
  const fill = (look === 'stellar' && STELLAR_TINT[key]) || scheme[GROUP[key] || 'other'] || '#7d8896';
  const dpr = DPR();
  const px = SIZE * dpr;
  const tall = look === 'stellar'; // pins are taller than wide
  const H = tall ? Math.round(px * 1.3) : px;
  const c = document.createElement('canvas');
  c.width = px; c.height = H;
  const g = c.getContext('2d');
  const st = STYLES[look](g, px, dpr, fill, H);

  const name = !st.custom && sprite && glyphName(key, cls, sub);
  if (st.custom) {
    const grp = GROUP[key] || 'other';
    g.fillStyle = g.strokeStyle = '#ffffff'; g.lineWidth = st.s * 0.2;
    g.save(); (PIN_KEY[key] || PIN_GLYPH[grp] || PIN_GLYPH.other)(g, st.cx, st.cy, st.s * 0.78); g.restore();
  } else if (name) {
    const gc = glyphCanvas(name, st.color);
    const s = sprite.json[name];
    const gs = px * st.size;
    const w = gs * (s.width / Math.max(s.width, s.height));
    const h = gs * (s.height / Math.max(s.width, s.height));
    if (st.shadow) { g.shadowColor = st.shadow; g.shadowOffsetY = dpr; g.shadowBlur = dpr; }
    if (st.glow) { g.shadowColor = st.glow; g.shadowBlur = dpr * 3; }
    g.drawImage(gc, px / 2 - w / 2, px / 2 - h / 2, w, h);
  } else { // no icon sprite (yet): our own symbol, so a place always shows what it is
    pending.add(id);
    const grp = GROUP[key] || 'other', s = px * st.size * 0.42;
    if (st.glow) { g.shadowColor = st.glow; g.shadowBlur = dpr * 3; }
    const t = document.createElement('canvas'); t.width = t.height = px; // on its own sheet: some symbols cut holes
    const tg = t.getContext('2d'); tg.fillStyle = tg.strokeStyle = st.color; tg.lineWidth = s * 0.2;
    (PIN_KEY[key] || PIN_GLYPH[grp] || PIN_GLYPH.other)(tg, px / 2, px / 2, s); g.drawImage(t, 0, 0);
  }
  const data = g.getImageData(0, 0, px, H);
  return { image: { width: px, height: H, data: new Uint8Array(data.data.buffer) }, pixelRatio: dpr };
}

// { image, pixelRatio } for an "nb-..." id, or null.
export function badgeImage(id) {
  if (!id.startsWith('nb-') || typeof document === 'undefined') return null;
  return draw(id);
}
