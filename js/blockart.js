// Pixel art for the block look: place icons and building textures.
// Everything is drawn here at the device's pixel density so it stays crisp
// (each art pixel becomes a whole block of screen pixels, never blurred).

const DPR = () => Math.max(1, Math.min(4, Math.round(window.devicePixelRatio || 1)));

// ---------- Place icons (drawn on a grid, then outlined) ----------

const PAL = {
  r: '#d42b2b', R: '#ff8a80', d: '#8a1414', b: '#6b4020', B: '#a0703a', g: '#2fbf5f', G: '#8ff0a8',
  e: '#13753a', y: '#f5c842', Y: '#fff1a0', o: '#e08a10', O: '#ff9a20', w: '#f4f4f4', W: '#c9c9c9',
  k: '#2a2a2a', s: '#8a8a8a', S: '#505050', c: '#6b3e1e', u: '#2f6fe0', U: '#9fd3ff', l: '#3fa63f',
  L: '#7bd35a', t: '#7a5230', p: '#e6c88f',
};

const ICONS = {
  food: [ // apple
    '....b.....',
    '....bll...',
    '..rr.rr...',
    '.rRrrrrr..',
    '.rRrrrrrr.',
    '.rrrrrrrr.',
    '.rrrrrrrd.',
    '.rrrrrrrd.',
    '..rrrrdd..',
    '...rd.d...',
  ],
  cafe: [ // mug of coffee
    '..W..W....',
    '...W..W...',
    '..........',
    'wwwwwwww..',
    'wccccccwww',
    'wccccccw.w',
    'wccccccw.w',
    'wwwwwwwwww',
    'wwwwwwww..',
    '.WWWWWW...',
  ],
  beer: [
    '.wwwwww...',
    'wwwwwwww..',
    'yYyyyyy...',
    'yYyyyyyoo.',
    'yYyyyyy..o',
    'yYyyyyy..o',
    'yYyyyyyoo.',
    'yyyyyyy...',
    'WWWWWWW...',
  ],
  shop: [ // chest
    'bbbbbbbbbb',
    'bBBBBBBBBb',
    'bBBBBBBBBb',
    'bbbbbbbbbb',
    'bBBByyBBBb',
    'bBBByyBBBb',
    'bBBBBBBBBb',
    'bBBBBBBBBb',
    'bbbbbbbbbb',
  ],
  fuel: [
    '.rrrrrr...',
    '.rUUUUr...',
    '.rUUUUr.k.',
    '.rrrrrr..k',
    '.rrrrrr..k',
    '.rwwwwr..k',
    '.rrrrrr.kk',
    '.rrrrrr...',
    'kkkkkkkk..',
  ],
  parking: [
    'uuuuuuuuuu',
    'uwwwwwwuuu',
    'uwwuuuwwuu',
    'uwwuuuwwuu',
    'uwwwwwwuuu',
    'uwwuuuuuuu',
    'uwwuuuuuuu',
    'uwwuuuuuuu',
    'uuuuuuuuuu',
  ],
  hospital: [
    'wwwwwwwwww',
    'wwwwrrwwww',
    'wwwwrrwwww',
    'wwrrrrrrww',
    'wwrrrrrrww',
    'wwwwrrwwww',
    'wwwwrrwwww',
    'wwwwwwwwww',
  ],
  pharmacy: [
    'wwwwwwwwww',
    'wwwwggwwww',
    'wwwwggwwww',
    'wwggggggww',
    'wwggggggww',
    'wwwwggwwww',
    'wwwwggwwww',
    'wwwwwwwwww',
  ],
  book: [
    '.bbbbbbbb.',
    'bBBBBBBBBp',
    'bByyBBBBBp',
    'bByyBBBBBp',
    'bBBBBBBBBp',
    'bBBBBBBBBp',
    'bBBBBBBBBp',
    'bBBBBBBBBp',
    '.pppppppp.',
  ],
  bank: [ // emerald
    '....gg....',
    '...gGGg...',
    '..gGgggg..',
    '.gGgggggg.',
    '.ggggggge.',
    '..ggggee..',
    '...geee...',
    '....ee....',
  ],
  bed: [
    '..........',
    'ww........',
    'wwrrrrrrrr',
    'wwrRrrrrrr',
    'pppppppppp',
    'tttttttttt',
    't........t',
  ],
  bus: [
    '.rrrrrrrr.',
    'rUUUUUUUUr',
    'rUUUUUUUUr',
    'rUUUUUUUUr',
    'rrrrrrrrrr',
    'rYrrrrrrYr',
    'rrrrrrrrrr',
    '.kk....kk.',
  ],
  rail: [ // minecart
    's........s',
    'ssssssssss',
    'sSSSSSSSSs',
    'sSSSSSSSSs',
    'ssssssssss',
    '.kk....kk.',
    '.kk....kk.',
  ],
  park: [ // tree
    '...llll...',
    '..lLllll..',
    '.llllLlll.',
    '.lLllllll.',
    '.lllllLll.',
    '..llllll..',
    '....tt....',
    '....tt....',
    '....tt....',
  ],
  worship: [ // bell
    '....bb....',
    '...yyyy...',
    '..yYyyyy..',
    '..yYyyyy..',
    '..yYyyyy..',
    '.yyyyyyyy.',
    'yyyyyyyyyy',
    '....kk....',
  ],
  star: [
    '....y.....',
    '...yYy....',
    'yyyyYyyyy.',
    '.yyYYYyy..',
    '..yyYyy...',
    '..yy.yy...',
    '.yy...yy..',
  ],
  torch: [ // default
    '...yy...',
    '..yOOy..',
    '..yOOy..',
    '...yy...',
    '...tt...',
    '...tt...',
    '...tt...',
    '...tt...',
  ],
};

// OpenMapTiles poi class -> icon
export const ICON_FOR_CLASS = [
  'match', ['get', 'class'],
  ['restaurant', 'fast_food', 'food_court', 'bakery', 'ice_cream', 'grocery'], 'mc-food',
  ['cafe'], 'mc-cafe',
  ['bar', 'beer', 'pub', 'alcohol_shop'], 'mc-beer',
  ['fuel', 'charging_station'], 'mc-fuel',
  ['parking', 'bicycle_parking', 'car'], 'mc-parking',
  ['hospital', 'doctors', 'dentist', 'veterinary'], 'mc-hospital',
  ['pharmacy'], 'mc-pharmacy',
  ['school', 'college', 'library', 'kindergarten', 'university'], 'mc-book',
  ['bank', 'atm'], 'mc-bank',
  ['lodging'], 'mc-bed',
  ['bus'], 'mc-bus',
  ['railway', 'rail', 'tram', 'subway', 'ferry_terminal'], 'mc-rail',
  ['park', 'garden', 'playground', 'campsite', 'zoo'], 'mc-park',
  ['place_of_worship'], 'mc-worship',
  ['attraction', 'museum', 'castle', 'monument', 'art_gallery', 'theatre', 'cinema', 'stadium'], 'mc-star',
  ['shop', 'clothing_store', 'department_store', 'furniture', 'hardware', 'jewelry', 'shoes', 'books', 'gift', 'electronics', 'mobile_phone', 'music', 'toys', 'florist', 'hairdresser', 'laundry', 'bicycle'], 'mc-shop',
  'mc-torch',
];

export const ICON_IDS = Object.keys(ICONS).map((k) => 'mc-' + k);

function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

// Draws an icon with a 1-art-pixel dark outline, each art pixel = 2 CSS px.
export function iconImage(id) {
  const grid = ICONS[id.replace(/^mc-/, '')];
  if (!grid) return null;
  const dpr = DPR();
  const k = 2 * dpr;
  const gw = Math.max(...grid.map((r) => r.length)) + 2;
  const gh = grid.length + 2;
  const at = (x, y) => (y >= 1 && y <= grid.length ? (grid[y - 1][x - 1] || '.') : '.');
  const W = gw * k, H = gh * k;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    let col = null, a = 255;
    const ch = x >= 1 ? at(x, y) : '.';
    if (ch !== '.' && PAL[ch]) col = hex(PAL[ch]);
    else {
      // outline: next to a filled pixel
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
        const c2 = x + dx >= 1 ? at(x + dx, y + dy) : '.';
        return c2 !== '.' && PAL[c2];
      });
      if (near) { col = [20, 20, 20]; a = 230; }
    }
    if (!col) continue;
    for (let sy = 0; sy < k; sy++) for (let sx = 0; sx < k; sx++) {
      const i = ((y * k + sy) * W + (x * k + sx)) * 4;
      data[i] = col[0]; data[i + 1] = col[1]; data[i + 2] = col[2]; data[i + 3] = a;
    }
  }
  return { image: { width: W, height: H, data }, pixelRatio: dpr };
}

// ---------- Textures ----------

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Returns a function (x, y) -> [r, g, b] for a 16x16 tile.
function painter(kind, base, rand) {
  const [r0, g0, b0] = hex(base);
  const night = Math.max(r0, g0, b0) < 120; // night palettes are dark: light the windows
  const tone = (f) => [r0 * f, g0 * f, b0 * f];
  const noise = (amt) => 1 + (rand() - 0.5) * amt;
  const glass = (x, y) => {
    if (night) return (x + y) % 5 === 0 ? [255, 236, 170] : [255, 205, 100]; // lit windows
    return (x === y + 1 || x === y - 3) ? [220, 240, 255] : [150, 200, 235];
  };
  // A window: frame + glass inside [x0..x1] x [y0..y1]
  const win = (x, y, x0, x1, y0, y1) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return null;
    if (x === x0 || x === x1 || y === y0 || y === y1) return tone(0.55);
    return glass(x, y);
  };
  switch (kind) {
    // Walls: one window per texture tile with plenty of wall around it, so
    // windows sit well apart like on real facades.
    case 'wallplank': // timber house: planks, log corners, one small window
      return (x, y) => win(x, y, 8, 15, 4, 11)
        || (x === 0 || x === 23 ? tone(0.68) : null)
        || tone((y % 4 === 3 ? 0.72 : 1) * ((x + (y >> 2) * 7) % 12 === 0 ? 0.82 : 1) * noise(0.16));
    case 'wallbrick': // brick house: window with a stone sill
      return (x, y) => {
        const w = win(x, y, 10, 17, 4, 12);
        if (w) return w;
        if (y === 13 && x >= 9 && x <= 18) return [205, 198, 186];
        if (y % 3 === 2) return [196, 186, 170];
        const off = Math.floor(y / 3) % 2 ? 3 : 0;
        if ((x + off) % 6 === 5) return [196, 186, 170];
        return tone(noise(0.2));
      };
    case 'wallstone': // apartment block: stone bricks, framed window, floor band
      return (x, y) => {
        const w = win(x, y, 8, 15, 4, 12);
        if (w) return w;
        if (y === 15) return tone(0.72);
        if (y % 5 === 4 || ((Math.floor(y / 5)) % 2 ? x % 8 === 3 : x % 8 === 7)) return tone(0.78);
        return tone(noise(0.14));
      };
    case 'wallhall': // big low halls: concrete panels with a high strip window
      return (x, y) => {
        if (y >= 3 && y <= 6 && x >= 3 && x <= 28) return (x === 3 || x === 28 || y === 3 || y === 6) ? tone(0.6) : glass(x, y);
        if (x % 16 === 0) return tone(0.75);
        return tone((y % 8 === 7 ? 0.9 : 1) * noise(0.08));
      };
    case 'wallquartz': // tower: glass between solid floor bands and pillars
      return (x, y) => {
        if (y >= 3 && y <= 12 && x >= 3 && x <= 20) {
          if (x === 11 || x === 12) return tone(0.78);
          return glass(x, y);
        }
        return tone(noise(0.06) * (y === 14 ? 0.85 : 1));
      };
    case 'rooftile': // dark roof tiles in rows
      return (x, y) => tone((y % 4 === 0 ? 0.7 : 1) * ((x + (y >> 2) * 3) % 6 === 0 ? 0.85 : 1) * noise(0.16));
    case 'roofslab': // flat roof: gravel with seams
      return (x, y) => tone((x === 0 || y === 0 ? 0.82 : 1) * noise(0.14) * (rand() < 0.06 ? 0.85 : 1));
    case 'roofedge': // roof trim and parapet
      return (x, y) => tone((y % 4 === 0 ? 1.15 : 1) * (x % 8 === 0 ? 0.85 : 1) * noise(0.08));
    case 'roofbox': // rooftop block: stair or lift housing with a vent
      return (x, y) => {
        if (x >= 5 && x <= 10 && y >= 5 && y <= 10) return tone((x + y) % 2 ? 0.55 : 0.7);
        return tone((x === 0 || y === 0 ? 0.85 : 1) * noise(0.06));
      };
    case 'planks':
      return (x, y) => tone((y % 4 === 3 ? 0.72 : 1) * ((y >> 2) % 2 === 0 ? (x === 5 ? 0.8 : 1) : (x === 12 ? 0.8 : 1)) * noise(0.28));
    case 'bricks':
      return (x, y) => {
        if (y % 4 === 3) return tone(0.68);
        const off = (y >> 2) % 2 === 0 ? 0 : 4;
        return (x + off) % 8 === 7 ? tone(0.68) : tone(noise(0.28));
      };
    case 'cobble':
      return (x, y) => tone(noise(0.45) * ((x * 7 + y * 13) % 11 === 0 ? 0.7 : 1));
    case 'water':
      return (x, y) => tone(1 + Math.sin((x + y * 0.5) * 0.9) * 0.06 + (rand() - 0.5) * 0.1);
    case 'leaves':
      return () => tone(rand() < 0.18 ? 0.65 : noise(0.35));
    default:
      return () => tone(noise(0.28));
  }
}

const TEXTURE_KINDS = {
  bg: 'noise', grass: 'noise', park: 'noise', wood: 'leaves', sand: 'noise', residential: 'noise',
  industrial: 'cobble', commercial: 'planks', hospital: 'bricks', school: 'planks', cemetery: 'noise',
  pitch: 'noise', aeroway: 'cobble', water: 'water', building: 'roofslab', extrusion: 'bricks', road: 'cobble',
  wallplank: 'wallplank', wallbrick: 'wallbrick', wallstone: 'wallstone', wallquartz: 'wallquartz',
  rooftile: 'rooftile', roofslab: 'roofslab', wallhall: 'wallhall', roofedge: 'roofedge', roofbox: 'roofbox', roofslate: 'rooftile',
};

// Texture size in texels (width, height); everything else is 16 x 16.
const TEXTURE_SIZE = {
  wallplank: [24, 16], wallbrick: [28, 18], wallstone: [24, 16], wallhall: [32, 16], wallquartz: [24, 16],
};

// Each texel is 2 CSS px, drawn at full device resolution.
export function makeTexture(name, baseHex) {
  const [NW, NH] = TEXTURE_SIZE[name] || [16, 16];
  const dpr = DPR();
  const k = 2 * dpr;
  const W = NW * k, H = NH * k;
  const data = new Uint8ClampedArray(W * H * 4);
  const rand = mulberry32(name.length * 7919 + baseHex.charCodeAt(2) * 31 + baseHex.charCodeAt(4));
  const paint = painter(TEXTURE_KINDS[name] || 'noise', baseHex, rand);
  for (let ty = 0; ty < NH; ty++) for (let tx = 0; tx < NW; tx++) {
    const [r, g, b] = paint(tx, ty);
    for (let sy = 0; sy < k; sy++) for (let sx = 0; sx < k; sx++) {
      const i = ((ty * k + sy) * W + (tx * k + sx)) * 4;
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
    }
  }
  return { image: { width: W, height: H, data }, pixelRatio: dpr };
}
