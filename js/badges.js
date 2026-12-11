// Place icons for the normal look: a round badge coloured by the kind of
// place (food, shops, transport, health...) with a white glyph from the map's
// icon sprite. Image ids come from the style as "nb-<key>|<class>|<subclass>",
// where key is the same icon key the block look uses (see blockart.js).

const COLORS = {
  food: '#e8833a', bowl: '#e8833a', bread: '#e8833a', cafe: '#c46f32', beer: '#d9822b',
  cart: '#4a7fe0', shirt: '#4a7fe0', diamond: '#4a7fe0', scissors: '#4a7fe0', potion: '#4a7fe0',
  boot: '#4a7fe0', phone: '#4a7fe0', flower: '#4a7fe0', chair: '#4a7fe0', pickaxe: '#4a7fe0',
  gift: '#4a7fe0', glasses: '#4a7fe0', meat: '#4a7fe0', shop: '#4a7fe0',
  train: '#0f8b8d', tram: '#0f8b8d', rail: '#0f8b8d', bus: '#0f8b8d',
  fuel: '#5b6f87', parking: '#5b6f87',
  hospital: '#e0473c', pharmacy: '#e0473c',
  book: '#8a6a3a', bank: '#1f9e74', bed: '#d6457c',
  park: '#3a9d4b', worship: '#8e5ac8', star: '#8e5ac8',
  torch: '#7d8896',
};

// Glyph from the OpenFreeMap (Maki) sprite for each key; shops and anything
// else first try the place's own subclass or class.
const GLYPH = {
  train: 'railway', tram: 'railway_light', rail: 'railway_metro', bus: 'bus',
  cart: 'grocery', food: 'grocery', bread: 'bakery', bowl: 'restaurant', cafe: 'cafe', beer: 'bar',
  fuel: 'fuel', parking: 'parking', hospital: 'hospital', pharmacy: 'pharmacy', book: 'library',
  bank: 'bank', bed: 'lodging', park: 'park', worship: 'place_of_worship', star: 'attraction',
  shirt: 'clothing_store', scissors: 'hairdresser', phone: 'telephone', flower: 'florist',
  chair: 'furniture', pickaxe: 'warehouse', gift: 'gift', meat: 'butcher',
};

const DPR = () => Math.max(1, Math.min(2, Math.round(window.devicePixelRatio || 1))); // map renders at most 2x
const SIZE = 22; // CSS px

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

function draw(id) {
  const [rawKey, cls, sub] = id.slice(3).split('|');
  const key = rawKey || 'torch';
  const dpr = DPR();
  const px = SIZE * dpr;
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  const r = px / 2;
  // soft shadow, white ring, coloured disc
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.beginPath(); g.arc(r, r + dpr * 0.8, r - dpr * 0.6, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(r, r, r - dpr * 1.2, 0, Math.PI * 2); g.fill();
  g.fillStyle = COLORS[key] || COLORS.torch;
  g.beginPath(); g.arc(r, r, r - dpr * 2.6, 0, Math.PI * 2); g.fill();

  const name = sprite && glyphName(key, cls, sub);
  if (name) {
    const s = sprite.json[name];
    const t = document.createElement('canvas');
    t.width = s.width; t.height = s.height;
    const tg = t.getContext('2d');
    tg.drawImage(sprite.img, s.x, s.y, s.width, s.height, 0, 0, s.width, s.height);
    // Sprite icons are dark glyphs on a light halo: keep only the dark part,
    // as white.
    const im = tg.getImageData(0, 0, s.width, s.height);
    const d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
      d[i + 3] = d[i + 3] * Math.max(0, Math.min(1, (200 - lum) / 120));
      d[i] = d[i + 1] = d[i + 2] = 255;
    }
    tg.putImageData(im, 0, 0);
    const gs = px * 0.78; // sprite icons carry a margin around the glyph
    const w = gs * (s.width / Math.max(s.width, s.height));
    const h = gs * (s.height / Math.max(s.width, s.height));
    g.drawImage(t, r - w / 2, r - h / 2, w, h);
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
