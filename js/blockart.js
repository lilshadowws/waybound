// Pixel art for the block look: place icons and building textures.
// Everything is drawn here at the device's pixel density so it stays crisp
// (each art pixel becomes a whole block of screen pixels, never blurred).

import { SMOOTH, paintSmooth, wordFor } from './smoothart.js';
import { FACADES, isGroundFloor, paintFacade } from './facades.js';
import { GROUND_CSS, isGround, paintGround } from './groundart.js';
import { VOXEL, voxelFacade } from './voxelart.js';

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
  const WH = night ? [175, 175, 184] : [255, 255, 255]; // white that dims at night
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
    // ---- Ashen Kingdom: weathered gothic stone ----
    case 'gothic': {
      const st = opts.style || 'house';
      const lit = (x, y, x0, x1, y0, y1) => (x === x0 || x === x1 || y === y0 ? tone(0.5) : glass(x, y));
      // ashlar: rows of irregular blocks, dark mortar, a little moss
      const stone = (x, y, rows = 4, w = 6) => {
        const row = Math.floor(y / rows), off = (row * 5) % w;
        if (y % rows === rows - 1) return tone(0.6);
        if ((x + off) % w === w - 1) return tone(0.66);
        if ((x * 5 + row * 3) % 19 === 0) return [r0 * 0.8, g0 * 0.98, b0 * 0.72];
        return tone(((x * 3 + row * 7) % 5 === 0 ? 0.9 : 1) * noise(0.24));
      };
      if (st === 'hovel') { // half-timbered hut on a stone foundation
        return (x, y) => {
          if (y >= 11) return stone(x, y, 4, 5);
          if (x >= 15 && x <= 18 && y >= 2 && y <= 7) return lit(x, y, 15, 18, 2, 7);
          const brace = y >= 1 && y <= 8 && x <= 10 && Math.round((8 - y) * 1.25) + 1 === x;
          if (x === 0 || x === 11 || x === 12 || x === 23 || y === 0 || y === 9 || brace) return tone(0.55);
          return tone(1.32 * noise(0.2));
        };
      }
      if (st === 'house') { // masonry with a narrow pointed window
        return (x, y) => {
          if (x >= 10 && x <= 13 && y >= 4 && y <= 12) return lit(x, y, 10, 13, 4, 12);
          if ((x === 11 || x === 12) && y === 3) return tone(0.5);
          if (y === 13 && x >= 9 && x <= 14) return tone(1.2);
          return stone(x, y);
        };
      }
      if (st === 'tower') { // buttresses, two lancet windows, a string course
        return (x, y) => {
          if (x % 12 === 0) return tone(1.18);
          if (x % 12 === 11) return tone(0.7);
          for (const x0 of [3, 7]) {
            if (x >= x0 && x <= x0 + 1 && y >= 4 && y <= 11) return glass(x, y);
            if (x >= x0 - 1 && x <= x0 + 2 && (y === 3 || y === 12 || (y >= 4 && y <= 11 && (x === x0 - 1 || x === x0 + 2)))) return tone(0.5);
          }
          if (y === 14 || y === 15) return tone(y === 14 ? 1.15 : 0.7);
          return stone(x, y, 4, 7);
        };
      }
      if (st === 'keep') { // huge blocks, one arrow slit, battered foot
        return (x, y) => {
          if (x === 11 && y >= 3 && y <= 10) return tone(0.25);
          if ((x === 10 || x === 12) && y >= 2 && y <= 11) return tone(0.55);
          if (y >= 14) return tone(0.72 * noise(0.2));
          return stone(x, y, 5, 9);
        };
      }
      // spire: tall pointed windows with a cross mullion, pilasters
      return (x, y) => {
        if (x % 8 === 0) return tone(1.15);
        if (x % 8 === 7) return tone(0.68);
        if (x % 8 >= 2 && x % 8 <= 5) {
          const inX = x % 8;
          if (y >= 3 && y <= 13) {
            if (inX === 2 || inX === 5) return tone(0.5);
            if (y === 8) return tone(0.55);
            return glass(x, y);
          }
          if (y === 2 && (inX === 3 || inX === 4)) return tone(0.5);
        }
        return stone(x, y, 4, 8);
      };
    }

    // ---- Kart Circuit ----
    case 'kartwall': {
      const st = opts.style || 'house';
      if (st === 'house') { // chunky house: round window, flower box, trim
        return (x, y) => {
          const d = Math.hypot(x - 9.5, y - 6);
          if (d < 3.4) return glass(x, y);
          if (d < 4.6) return WH;
          if (y === 11) return (x >= 5 && x <= 14) ? (x % 3 === 0 ? [255, 120, 170] : [60, 170, 70]) : tone(1);
          if (y <= 1) return tone(1.3);
          if (y >= 13) return tone(0.72);
          return tone(1);
        };
      }
      if (st === 'castle') { // pale stone, a hanging banner, a blue band
        return (x, y) => {
          if (x >= 8 && x <= 11 && y >= 3 && y <= 11) return (y === 11 && (x === 8 || x === 11)) ? WH : (x === 8 || x === 11 ? [170, 40, 30] : [226, 64, 48]);
          if (y === 14 || y === 15) return [60, 90, 230];
          if (y % 4 === 3 || (Math.floor(y / 4) % 2 ? x % 6 === 2 : x % 6 === 5)) return tone(0.82);
          return tone(noise(0.1));
        };
      }
      if (st === 'stand') { // grandstand: chequered top, bold stripes
        return (x, y) => {
          if (y <= 3) return ((x >> 1) + (y >> 1)) % 2 ? [20, 20, 24] : WH;
          if (y === 15) return tone(0.7);
          if (x % 4 < 2) return (y >= 8 && y <= 10 && x % 4 === 1) ? [30, 30, 50] : tone(1);
          return tone(0.8);
        };
      }
      // glass tower: big panes, white mullions
      return (x, y) => {
        if (x % 5 === 0 || y === 0 || y === 14 || y === 15) return WH;
        return glass(x, y);
      };
    }
    case 'kartcap': // mushroom cap: bright with white spots
      return (x, y) => {
        for (const [sx, sy, r] of [[4, 4, 2.8], [12, 10, 3.4], [14, 1, 1.8]]) {
          if (Math.hypot(x - sx, y - sy) < r) return WH;
        }
        return tone(noise(0.05));
      };
    case 'kartstripe': // candy-striped cone
      return (x, y) => ((y >> 1) % 2 ? WH : tone(1));
    case 'kartcheck': // chequered flag trim
      return (x, y) => (((x >> 2) + (y >> 2)) % 2 ? [20, 20, 24] : WH);

    // ---- Brick Town ----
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
  // Game-inspired looks (see themes.js).
  ashhovel: 'gothic', ashhouse: 'gothic', ashtower: 'gothic', ashkeep: 'gothic', ashspire: 'gothic',
  westlog: 'wlog', westclap: 'wclap', westclapb: 'wclap', westclapc: 'wclap', westclapd: 'wclap',
  weststore: 'wstore', weststoreb: 'wstore', westbarn: 'wbarn', westbrick: 'wbrick', westfront: 'wfront', westchim: 'wchim',
  westshingle: 'wshingle', westedge: 'wedge', westflat: 'wflat', westtin: 'wtin',
  westadobe: 'wadobe', westsaloon: 'wsaloon', westhotel: 'whotel', westgeneral: 'wgeneral', westbank: 'wbank', westjail: 'wjail', westcourt: 'wcourt',
  westbarnb: 'wbarn', westfrontb: 'wfront', westfrontc: 'wfront', westfrontd: 'wfront', westfrontp: 'wfront', westfrontbp: 'wfront', westfrontcp: 'wfront', westfrontdp: 'wfront', weststorec: 'wstore',
  neonplank: 'wallneon', neonbrick: 'wallneon', neonstone: 'wallneon', neonhall: 'wallneon', neonquartz: 'wallneon',
  kartfront: 'kcot', kartfrontb: 'kcotb', kartfrontc: 'kitem', kartfrontd: 'kgarage', kartfronte: 'kcot', kartfrontf: 'kcotb',
  kartcastle: 'kcastle', kartcastleb: 'kcastle', kartstand: 'kstand', kartglass: 'kglass',
  kartcap: 'kcap', kartcapb: 'kcap', kartcapc: 'kcap', kartcone: 'kcone', kartcheck: 'kcheck',
  legoplank: 'lwall', legoplankb: 'lwall', legoplankc: 'lwall', legoplankd: 'lwall',
  legobrick: 'lwall', legobrickb: 'lwall', legobrickc: 'lwall', legohall: 'lwall',
  legostone: 'lwall', legostoneb: 'lwall', legoquartz: 'lwall',
  legoplate: 'lmosaic', legoplatep: 'lmosaicp',
  legoshop: 'lshop', legoshopb: 'lshop', legoshopc: 'lshop',
  studres: 'lstud', studind: 'lstud', studcom: 'lstud', studhos: 'lstud', studsch: 'lstud', studcem: 'lstud', studpitch: 'lstud', studaero: 'lstud', studsand: 'lstud',
  studbg: 'lstud', studwater: 'lstud', studpark: 'lstud', studwood: 'lstud', studgrass: 'lstud',
};
// Window glass by texture: lit amber (ruins), dusty (old town). Default is day/night glass.
const TEXTURE_OPTS = {
  ashhovel: { glass: 'amber', style: 'hovel' }, ashhouse: { glass: 'amber', style: 'house' }, ashtower: { glass: 'amber', style: 'tower' },
  ashkeep: { glass: 'amber', style: 'keep' }, ashspire: { glass: 'amber', style: 'spire' },
  kartfront: { style: 'house' }, kartfrontb: { style: 'house' }, kartfrontc: { style: 'house' }, kartfrontd: { style: 'house' },
  kartcastle: { style: 'castle' }, kartcastleb: { style: 'castle' }, kartstand: { style: 'stand' }, kartglass: { style: 'glass' },
};

// Texture size in texels (width, height) by painter; everything else is 16 x 16.
const KIND_SIZE = {
  wallplank: [24, 16], wallbrick: [28, 16], wallstone: [24, 16], wallhall: [32, 16], wallquartz: [24, 16],
  wallneon: [24, 16], wallkart: [20, 16], lwall: [64, 32], lshop: [64, 16], lmosaic: [64, 64], lmosaicp: [64, 64],
  gothic: [24, 16], wlog: [36, 16], wclap: [36, 16], wstore: [30, 16], wfront: [32, 16], wbarn: [32, 16], wbrick: [30, 16], wadobe: [30, 16], wsaloon: [34, 16], whotel: [34, 16], wgeneral: [30, 16], wbank: [30, 16], wjail: [30, 16], wcourt: [34, 16], wtin: [16, 16], kartwall: [20, 16], kcot: [24, 16], kcotb: [24, 16], kitem: [28, 16], kgarage: [28, 16], kcastle: [24, 16], kstand: [28, 16], kglass: [24, 16],
};

// Building textures have one fixed ground size at every zoom: a texel is
// 1 CSS px at zoom 19 (Brick Town's studs 2 CSS px), which makes a wall tile's
// storey 2 m, and the patched map library (vendor/maplibre-gl.js, see the
// README) draws building patterns at that world size instead of the stock
// "fixed in screen pixels within a zoom level" size. So windows never change
// size or position when you zoom. The image is painted 4 CSS px per texel
// so it stays sharp at the closest zoom, and the library's shader averages
// several samples when the texels get smaller than a pixel.
// Ids end in "-z19", the zoom the size is defined at (ground patterns have no suffix).
export const TEXTURE_LEVELS = [19];
const GRID_KINDS = new Set(['lstud', 'lmosaic', 'lmosaicp']);
const PAINT_CSS = 4;
// Painted fronts whose 16 texels are one 4 m storey.
const STOREY_KINDS = new Set(['wstore', 'wfront', 'wbarn', 'wadobe', 'wsaloon', 'whotel', 'wgeneral', 'wbank', 'wjail', 'wcourt', 'wlog', 'wclap', 'wbrick', 'kcot', 'kcotb', 'kitem', 'kgarage', 'kcastle', 'kstand', 'kglass', 'lwall', 'lshop']);

export const hasTexture = (name) => !!(FACADES[name] || VOXEL[name] || TEXTURE_KINDS[name]);

// level 0: a texel is 2 CSS px on screen, drawn 1:1 (ground patterns).
// level 19: the fixed ground size above, painted PAINT_CSS per texel.
export function makeTexture(name, baseHex, level = 0) {
  const seeded = mulberry32([...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7) + parseInt(baseHex.slice(1), 16) % 997);
  const base = hex(baseHex), isNight = Math.max(...base) < 120;
  if (isGround(name)) { // lawns, water, paving (groundart.js)
    const W = GROUND_CSS * DPR();
    return { image: { width: W, height: W, data: paintGround(name, base, W, seeded) }, pixelRatio: DPR() };
  }
  // Facades: 64 texels are 16 m of wall, one texel is 2 CSS px at zoom 19.
  if (FACADES[name] || VOXEL[name]) {
    // 20 pixels a metre whatever the screen: finer only costs samples when the map filters it far away.
    const W = VOXEL[name] ? 256 : 320, H = W / (isGroundFloor(name) || VOXEL[name]?.g ? 4 : 2);
    const data = VOXEL[name] ? voxelFacade(name, W, H, seeded, isNight) : paintFacade(name, base, W, H, seeded, isNight);
    return { image: { width: W, height: H, data }, pixelRatio: W / 128 };
  }
  const kind = TEXTURE_KINDS[name] || 'noise';
  const [NW, NH] = KIND_SIZE[kind] || [16, 16];
  const dpr = DPR();
  const baseCss = GRID_KINDS.has(kind) || STOREY_KINDS.has(kind) ? 2 : 1;
  const shownCss = level ? baseCss : 2; // how big a texel is drawn on screen (at zoom 19 for level 19)
  const texelCss = level ? (STOREY_KINDS.has(kind) ? 5 : PAINT_CSS * dpr) / dpr : 2; // how finely it is painted
  const rand = mulberry32(name.length * 7919 + baseHex.charCodeAt(2) * 31 + baseHex.charCodeAt(4));
  const W = Math.max(1, Math.round(NW * texelCss * dpr));
  const H = Math.max(1, Math.round(NH * texelCss * dpr));
  if (SMOOTH[kind]) { // painted, anti-aliased look (Brick Town, Wild West)
    const base = hex(baseHex);
    const data = paintSmooth(kind, base, NW, NH, W, H, rand, Math.max(...base) < 120, wordFor(name), level);
    if (!GRID_KINDS.has(kind) && !level) bandLimit(data, W, H, texelCss * dpr);
    return { image: { width: W, height: H, data }, pixelRatio: W / (NW * shownCss) };
  }
  const paint = painter(kind, baseHex, rand, TEXTURE_OPTS[name]);
  const art = [];
  for (let ty = 0; ty < NH; ty++) for (let tx = 0; tx < NW; tx++) art.push(paint(tx, ty));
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
  if (!level) bandLimit(data, W, H, per);
  return { image: { width: W, height: H, data }, pixelRatio: W / (NW * shownCss) };
}

// Map textures have no mipmaps, so detail smaller than a device pixel shimmers
// (moire) on walls seen at a slant, worst when you move. Far-out levels, where
// a texel is under about a pixel and a half, are therefore softened: a 3 x 3
// blur (twice when really small) and a pull towards the tile's average colour,
// so windows fade out gracefully instead of flickering. `px` is device pixels
// per texel at that level. The tile wraps, so it stays seamless.
function bandLimit(data, W, H, px) {
  if (px >= 1.5 || W < 3 || H < 3) return;
  const passes = px < 0.8 ? 2 : 1;
  const tmp = new Uint8ClampedArray(data.length);
  for (let n = 0; n < passes; n++) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // horizontal
      const i = (y * W + x) * 4, a = (y * W + (x + W - 1) % W) * 4, b = (y * W + (x + 1) % W) * 4;
      for (let c = 0; c < 3; c++) tmp[i + c] = (data[a + c] + data[i + c] * 2 + data[b + c]) / 4;
      tmp[i + 3] = data[i + 3];
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // vertical
      const i = (y * W + x) * 4, a = (((y + H - 1) % H) * W + x) * 4, b = (((y + 1) % H) * W + x) * 4;
      for (let c = 0; c < 3; c++) data[i + c] = (tmp[a + c] + tmp[i + c] * 2 + tmp[b + c]) / 4;
    }
  }
  const mix = Math.min(0.3, (1.2 - px) / 1.2);
  if (mix <= 0) return;
  const mean = [0, 0, 0], N = W * H;
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) mean[c] += data[i + c];
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] += (mean[c] / N - data[i + c]) * mix;
}
