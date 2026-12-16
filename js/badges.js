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
  stellar: { food: '#f0a32a', shop: '#3fb8c8', transit: '#58d6a8', service: '#9aa8b4', health: '#ee5a4a', civic: '#c9b27a', money: '#e8c14a', lodging: '#d98fb0', nature: '#7fb64a', culture: '#9a8ae0', other: '#aab4bc' },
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
  stellar(g, px, u, c) { // white ceramic plate with cut corners, a thin colour ring and amber ticks
    const r = px / 2, k = u * 3.4, a = u * 1.2;
    const plate = (inset) => { const i = inset, e = px - inset; g.beginPath(); g.moveTo(i + k, i); g.lineTo(e - k, i); g.lineTo(e, i + k); g.lineTo(e, e - k); g.lineTo(e - k, e); g.lineTo(i + k, e); g.lineTo(i, e - k); g.lineTo(i, i + k); g.closePath(); };
    g.fillStyle = 'rgba(10,20,30,0.35)'; g.save(); g.translate(0, u * 0.9); plate(u * 1.2); g.fill(); g.restore();
    g.fillStyle = '#eef0ec'; plate(u * 1.2); g.fill();
    g.strokeStyle = '#26323c'; g.lineWidth = u * 0.9; g.stroke();
    g.strokeStyle = c; g.lineWidth = u * 1.6; plate(u * 3.4); g.stroke();
    g.fillStyle = '#f0a32a'; g.fillRect(r - u * 1.6, u * 1.2 - 0.1, u * 3.2, a); g.fillRect(r - u * 1.6, px - u * 1.2 - a + 0.1, u * 3.2, a);
    return { color: '#1f2a33', size: 0.5 };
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

function draw(id) {
  const [head, cls, sub] = id.slice(3).split('|');
  const dash = head.indexOf('-');
  const look = STYLES[head.slice(0, dash)] ? head.slice(0, dash) : 'normal';
  const key = head.slice(dash + 1) || 'torch';
  const scheme = SCHEMES[look] || SCHEMES.normal;
  const fill = scheme[GROUP[key] || 'other'] || '#7d8896';
  const dpr = DPR();
  const px = SIZE * dpr;
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  const st = STYLES[look](g, px, dpr, fill);

  const name = sprite && glyphName(key, cls, sub);
  if (name) {
    const gc = glyphCanvas(name, st.color);
    const s = sprite.json[name];
    const gs = px * st.size;
    const w = gs * (s.width / Math.max(s.width, s.height));
    const h = gs * (s.height / Math.max(s.width, s.height));
    if (st.shadow) { g.shadowColor = st.shadow; g.shadowOffsetY = dpr; g.shadowBlur = dpr; }
    if (st.glow) { g.shadowColor = st.glow; g.shadowBlur = dpr * 3; }
    g.drawImage(gc, px / 2 - w / 2, px / 2 - h / 2, w, h);
  } else {
    pending.add(id);
  }
  const data = g.getImageData(0, 0, px, px);
  return { image: { width: px, height: px, data: new Uint8Array(data.data.buffer) }, pixelRatio: dpr };
}

// { image, pixelRatio } for an "nb-..." id, or null.
export function badgeImage(id) {
  if (!id.startsWith('nb-') || typeof document === 'undefined') return null;
  return draw(id);
}
