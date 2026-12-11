// Pixel art for the block look: place icons and building textures.
// Everything is drawn here at the device's pixel density so it stays crisp
// (each art pixel becomes a whole block of screen pixels, never blurred).

// Matches the map's render resolution, which app.js caps at 2x.
const DPR = () => Math.max(1, Math.min(2, Math.round(window.devicePixelRatio || 1)));

// ---------- Place icons (drawn on a grid, then outlined) ----------

const PAL = {
  r: '#d42b2b', R: '#ff8a80', d: '#8a1414', b: '#6b4020', B: '#a0703a', g: '#2fbf5f', G: '#8ff0a8',
  e: '#13753a', y: '#f5c842', Y: '#fff1a0', o: '#e08a10', O: '#ff9a20', w: '#f4f4f4', W: '#c9c9c9',
  k: '#2a2a2a', s: '#8a8a8a', S: '#505050', c: '#6b3e1e', u: '#2f6fe0', U: '#9fd3ff', l: '#3fa63f',
  L: '#7bd35a', t: '#7a5230', p: '#e6c88f', m: '#d63a9a', M: '#ff9ad5', n: '#24408f',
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
  bowl: [ // stew bowl: restaurants
    '..W..W....',
    '...W..W...',
    '..........',
    'bbbbbbbbbb',
    'bopoyopyob',
    '.bBBBBBBb.',
    '..bBBBBb..',
    '...bbbb...',
  ],
  bread: [ // loaf: bakeries
    '...oooo...',
    '.oooooooo.',
    'oyooyooyoo',
    'ooyooyooyo',
    'oooooooooo',
    '.bbbbbbbb.',
  ],
  cart: [ // shopping cart: supermarkets
    'k.........',
    '.k........',
    '.kuuuuuuuu',
    '.kuUuUuUu.',
    '..uuuuuuu.',
    '..uUuUuu..',
    '..kkkkkk..',
    '..k....k..',
    '.kk...kk..',
  ],
  shirt: [ // clothes
    '..uu..uu..',
    '.uuuwwuuu.',
    'uuuuuuuuuu',
    'uuuuuuuuuu',
    '..uuuuuu..',
    '..uUuuuu..',
    '..uUuuuu..',
    '..uuuuuu..',
  ],
  diamond: [ // jewellery
    '..UUUUUU..',
    '.UwUUUUuU.',
    'UUUUUUUUuu',
    '.UUUUUUuu.',
    '..UUUUuu..',
    '...UUuu...',
    '....uu....',
  ],
  scissors: [ // hairdressers
    'S.......S.',
    '.S.....S..',
    '..S...S...',
    '...S.S....',
    '....S.....',
    '...r.r....',
    '..r...r...',
    '.rr...rr..',
    'r..r.r..r.',
    '.rr...rr..',
  ],
  potion: [ // beauty, cosmetics, chemists
    '...ww...',
    '...bb...',
    '...ww...',
    '..wmmw..',
    '.wmmmmw.',
    '.wmMmmw.',
    '.wmmmmw.',
    '..wwww..',
  ],
  boot: [ // shoes
    '..bbb.....',
    '..bBb.....',
    '..bBb.....',
    '..bBb.....',
    '..bBbbbb..',
    '.bBBBBBBb.',
    '.bbbbbbbbb',
  ],
  phone: [ // electronics, phones
    'kkkkkk',
    'kUUUUk',
    'kUwUUk',
    'kUUUUk',
    'kUUUUk',
    'kkkkkk',
    'kkwwkk',
    'kkkkkk',
  ],
  flower: [ // florists
    '...rr.....',
    '..rYYr....',
    '..rYYr....',
    '...rr.....',
    '....l..l..',
    '..l.l.ll..',
    '..lll.l...',
    '....ll....',
    '...bbbb...',
    '...bbbb...',
  ],
  chair: [ // furniture
    'b.....',
    'b.....',
    'b.....',
    'bbbbbb',
    'bBBBBb',
    'b....b',
    'b....b',
  ],
  pickaxe: [ // hardware, DIY
    '..sssss...',
    '.s..b..s..',
    's...b...s.',
    '....b.....',
    '....b.....',
    '....b.....',
    '....b.....',
  ],
  gift: [ // gifts, toys, sweets
    '.r...r...',
    '..r.r....',
    'uuuurUuuu',
    'uuuurUuuu',
    'rrrrrrrrr',
    'uuuurUuuu',
    'uuuurUuuu',
    'uuuurUuuu',
  ],
  glasses: [ // opticians
    'kkkk..kkkk',
    'kUUk..kUUk',
    'kUUkkkkUUk',
    'kkkk..kkkk',
  ],
  meat: [ // butchers
    '..rrrrr...',
    '.rRrrrrr..',
    'rrrrRrrrr.',
    'rrrrrrrrw.',
    '.rrrrrrww.',
    '...rrr.ww.',
    '.......ww.',
  ],
  train: [ // side view of a train: railway stations
    '.uuuuuuuuuuu',
    'uUUwUUwUUwUu',
    'uUUwUUwUUwUu',
    'uuuuuuuuuuuu',
    'yyyyyyyyyyyy',
    'uuuuuuuuuuuu',
    '.kk.kk.kk.kk',
    'ssssssssssss',
  ],
  tram: [ // tram with pantograph: tram stops
    '...k...k....',
    '....k.k.....',
    '.....k......',
    '.rrrrrrrrrr.',
    'rUUrUUrUUrUr',
    'rUUrUUrUUrUr',
    'rrrrrrrrrrrr',
    'wwwwwwwwwwww',
    'rrrrrrrrrrrr',
    '.kk......kk.',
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

// Which icon a place gets, from its OpenMapTiles subclass first, then class.
// Shared by the block look (pixel icons) and the normal look (round badges).
const SUBCLASS_RULES = [
  [['station', 'halt', 'train_station_entrance'], 'train'],
  [['tram_stop'], 'tram'],
  [['subway', 'subway_entrance'], 'rail'],
  [['bus_stop', 'bus_station'], 'bus'],
  [['supermarket', 'convenience', 'general', 'department_store', 'mall', 'wholesale'], 'cart'],
  [['greengrocer', 'deli', 'marketplace', 'ice_cream'], 'food'],
  [['bakery'], 'bread'],
  [['restaurant', 'fast_food', 'food_court', 'sushi'], 'bowl'],
  [['clothes', 'bag', 'tailor', 'fabric', 'second_hand', 'boutique', 'fashion'], 'shirt'],
  [['jewelry', 'watches'], 'diamond'],
  [['hairdresser', 'tattoo'], 'scissors'],
  [['beauty', 'cosmetics', 'perfumery', 'chemist', 'massage'], 'potion'],
  [['shoes'], 'boot'],
  [['mobile_phone', 'electronics', 'computer', 'hifi', 'camera', 'video_games', 'telecommunication'], 'phone'],
  [['florist', 'garden_centre'], 'flower'],
  [['furniture', 'interior_decoration', 'bed', 'carpet', 'antiques'], 'chair'],
  [['hardware', 'doityourself', 'paint', 'locksmith'], 'pickaxe'],
  [['gift', 'toys', 'confectionery', 'chocolate'], 'gift'],
  [['optician', 'hearing_aids'], 'glasses'],
  [['butcher'], 'meat'],
  [['books', 'stationery', 'newsagent'], 'book'],
  [['wine', 'alcohol', 'beverages'], 'beer'],
];
const CLASS_RULES = [
  [['restaurant', 'fast_food', 'food_court'], 'bowl'],
  [['bakery'], 'bread'],
  [['ice_cream', 'grocery'], 'food'],
  [['cafe'], 'cafe'],
  [['bar', 'beer', 'pub', 'alcohol_shop'], 'beer'],
  [['fuel', 'charging_station'], 'fuel'],
  [['parking', 'bicycle_parking', 'car'], 'parking'],
  [['hospital', 'doctors', 'dentist', 'veterinary'], 'hospital'],
  [['pharmacy'], 'pharmacy'],
  [['school', 'college', 'library', 'kindergarten', 'university'], 'book'],
  [['bank', 'atm'], 'bank'],
  [['lodging'], 'bed'],
  [['bus'], 'bus'],
  [['railway', 'rail', 'subway'], 'rail'],
  [['tram'], 'tram'],
  [['ferry_terminal'], 'train'],
  [['park', 'garden', 'playground', 'campsite', 'zoo'], 'park'],
  [['place_of_worship'], 'worship'],
  [['attraction', 'museum', 'castle', 'monument', 'art_gallery', 'theatre', 'cinema', 'stadium'], 'star'],
  [['clothing_store'], 'shirt'],
  [['hairdresser'], 'scissors'],
  [['butcher'], 'meat'],
  [['florist'], 'flower'],
  [['furniture'], 'chair'],
  [['hardware'], 'pickaxe'],
  [['gift'], 'gift'],
  [['jewelry'], 'diamond'],
  [['shoes'], 'boot'],
  [['electronics', 'mobile_phone'], 'phone'],
  [['books'], 'book'],
  [['shop', 'department_store', 'music', 'laundry', 'bicycle'], 'shop'],
];

// Style expression giving prefix + icon key for a poi feature.
export function iconKeyExpr(prefix) {
  const cls = ['match', ['get', 'class']];
  for (const [names, key] of CLASS_RULES) cls.push(names, prefix + key);
  cls.push(prefix + 'torch');
  const sub = ['match', ['coalesce', ['get', 'subclass'], '']];
  for (const [names, key] of SUBCLASS_RULES) sub.push(names, prefix + key);
  sub.push(cls);
  return sub;
}

// The same rules in JS.
export function iconKey(cls, subclass) {
  for (const [names, key] of SUBCLASS_RULES) if (names.includes(subclass)) return key;
  for (const [names, key] of CLASS_RULES) if (names.includes(cls)) return key;
  return 'torch';
}

export const ICON_FOR_CLASS = iconKeyExpr('mc-');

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
function painter(kind, base, rand, opts = {}) {
  const [r0, g0, b0] = hex(base);
  const night = Math.max(r0, g0, b0) < 120; // night palettes are dark: light the windows
  const tone = (f) => [r0 * f, g0 * f, b0 * f];
  const noise = (amt) => 1 + (rand() - 0.5) * amt;
  const glass = (x, y) => {
    if (opts.glass === 'amber') return (x + y) % 4 === 0 ? [240, 176, 84] : [200, 122, 44]; // candlelit, day and night
    if (night) return (x + y) % 5 === 0 ? [255, 236, 170] : [255, 205, 100]; // lit windows
    if (opts.glass === 'dusty') return (x === y + 1 || x === y - 3) ? [232, 220, 176] : [168, 152, 106];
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
        const w = win(x, y, 10, 17, 3, 10);
        if (w) return w;
        if (y === 11 && x >= 9 && x <= 18) return [205, 198, 186];
        if (y % 3 === 2) return [196, 186, 170];
        const off = Math.floor(y / 3) % 2 ? 3 : 0;
        if ((x + off) % 6 === 5) return [196, 186, 170];
        return tone(noise(0.2));
      };
    case 'wallstone': // apartment block: stone bricks, framed window, floor band
      return (x, y) => {
        const w = win(x, y, 8, 15, 3, 11);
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
    case 'wallneon': { // dark panel, rows of neon-lit windows (lit in day and night)
      const NEON = [[0, 240, 255], [255, 47, 179], [252, 238, 9], [190, 150, 255], [255, 255, 255]];
      const cols = [1, 9, 17].map(() => ({ on: rand() < 0.85, c: NEON[Math.floor(rand() * NEON.length)], tall: rand() < 0.4 }));
      const stripe = NEON[Math.floor(rand() * 3)];
      return (x, y) => {
        for (let i = 0; i < 3; i++) {
          const x0 = 1 + i * 8, c = cols[i];
          const y1 = c.tall ? 11 : 8;
          if (x >= x0 && x <= x0 + 5 && y >= 2 && y <= y1) {
            if (!c.on) return tone(0.55);
            const k = (x + y) % 6 === 0 ? 1 : 0.8;
            return [c.c[0] * k, c.c[1] * k, c.c[2] * k];
          }
        }
        if (y === 14) return stripe;
        if (x % 8 === 0) return tone(0.7);
        return tone(noise(0.12));
      };
    }
    case 'wallkart': // chunky bright wall: big windows, trim and a dark base band
      return (x, y) => {
        const w = win(x, y, 3, 8, 3, 9) || win(x, y, 11, 16, 3, 9);
        if (w) return w;
        if (y === 11) return [255, 255, 255];
        if (y >= 12) return tone(0.78);
        if (y <= 1) return tone(1.15);
        return tone(1);
      };
    case 'legowall': // plastic bricks: lit top edge, dark seam, one window
      return (x, y) => {
        const w = win(x, y, 9, 16, 3, 11);
        if (w) return (x === 12 || x === 13 || y === 7) ? [240, 240, 240] : w;
        const row = Math.floor(y / 4), off = row % 2 ? 4 : 0;
        if (y % 4 === 3) return tone(0.72);
        if ((x + off) % 8 === 7) return tone(0.78);
        if (y % 4 === 0) return tone(1.12);
        return tone(1);
      };
    case 'studs': { // baseplate studs, one per 8 x 8 texels
      return (x, y) => {
        const dx = (x % 8) - 3.5, dy = (y % 8) - 3.5, d = Math.hypot(dx, dy);
        if (d < 2.6) return tone(dx + dy < -1.5 ? 1.32 : 1.1);
        if (d < 3.4) return tone(0.72);
        return tone(0.93);
      };
    }
    case 'roofstuds': // plate with 2 x 2 studs, lighter top edge
      return (x, y) => {
        const dx = (x % 8) - 3.5, dy = (y % 8) - 3.5, d = Math.hypot(dx, dy);
        if (d < 2.4) return tone(dx + dy < -1.5 ? 1.35 : 1.12);
        if (d < 3.2) return tone(0.7);
        return tone(0.92);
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
  // Game-inspired looks (see themes.js): same painters, other colours and glass.
  ashplank: 'wallplank', ashbrick: 'wallbrick', ashstone: 'wallstone', ashhall: 'wallhall', ashquartz: 'wallquartz',
  westplank: 'wallplank', westbrick: 'wallbrick', weststone: 'wallbrick', westhall: 'wallplank', westquartz: 'wallstone',
  neonplank: 'wallneon', neonbrick: 'wallneon', neonstone: 'wallneon', neonhall: 'wallneon', neonquartz: 'wallneon',
  kartplank: 'wallkart', kartbrick: 'wallkart', kartstone: 'wallkart', karthall: 'wallkart', kartquartz: 'wallkart',
  legoplank: 'legowall', legobrick: 'legowall', legostone: 'legowall', legohall: 'legowall', legoquartz: 'legowall',
  legoslope: 'rooftile', legoslopeb: 'rooftile', legoedge: 'roofedge', legoplate: 'roofstuds', legobox: 'roofstuds',
  studbg: 'studs', studwater: 'studs', studpark: 'studs', studwood: 'studs', studgrass: 'studs',
};
// Window glass by texture: lit amber (ruins), dusty (old town). Default is day/night glass.
const TEXTURE_OPTS = {
  ashplank: { glass: 'amber' }, ashbrick: { glass: 'amber' }, ashstone: { glass: 'amber' }, ashhall: { glass: 'amber' }, ashquartz: { glass: 'amber' },
  westplank: { glass: 'dusty' }, westbrick: { glass: 'dusty' }, weststone: { glass: 'dusty' }, westhall: { glass: 'dusty' }, westquartz: { glass: 'dusty' },
};

// Texture size in texels (width, height) by painter; everything else is 16 x 16.
const KIND_SIZE = {
  wallplank: [24, 16], wallbrick: [28, 16], wallstone: [24, 16], wallhall: [32, 16], wallquartz: [24, 16],
  wallneon: [24, 16], wallkart: [20, 16], legowall: [24, 16],
};

// Building textures come in one version per zoom level so that a window
// keeps the same size on the ground at every zoom: map patterns are fixed in
// screen pixels within a zoom level, so without this a window would double
// in size with every step out. At zoom 19 a texel is 2 CSS px, so a 16-texel
// wall tile is about one 3 m storey; each level below halves it.
export const TEXTURE_LEVELS = [16, 17, 18, 19];

// Each texel is 2 CSS px (or the zoom level's share of that), drawn at full
// device resolution. Below one device pixel per texel, texels are averaged.
export function makeTexture(name, baseHex, level = 0) {
  const kind = TEXTURE_KINDS[name] || 'noise';
  const [NW, NH] = KIND_SIZE[kind] || [16, 16];
  const dpr = DPR();
  const texelCss = level ? 2 * 2 ** (level - 19) : 2;
  const rand = mulberry32(name.length * 7919 + baseHex.charCodeAt(2) * 31 + baseHex.charCodeAt(4));
  const paint = painter(kind, baseHex, rand, TEXTURE_OPTS[name]);
  const art = [];
  for (let ty = 0; ty < NH; ty++) for (let tx = 0; tx < NW; tx++) art.push(paint(tx, ty));
  const W = Math.max(1, Math.round(NW * texelCss * dpr));
  const H = Math.max(1, Math.round(NH * texelCss * dpr));
  const data = new Uint8ClampedArray(W * H * 4);
  // Samples per axis per output pixel: one when texels land on whole pixels.
  const per = texelCss * dpr;
  const SS = per >= 1 && Number.isInteger(per) ? 1 : 4;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const tx = Math.min(NW - 1, Math.floor(((x + (sx + 0.5) / SS) / W) * NW));
      const ty = Math.min(NH - 1, Math.floor(((y + (sy + 0.5) / SS) / H) * NH));
      const c = art[ty * NW + tx];
      r += c[0]; g += c[1]; b += c[2];
    }
    const i = (y * W + x) * 4, n = SS * SS;
    data[i] = r / n; data[i + 1] = g / n; data[i + 2] = b / n; data[i + 3] = 255;
  }
  return { image: { width: W, height: H, data }, pixelRatio: W / (NW * texelCss) };
}
