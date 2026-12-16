// Game-inspired map looks. Each is original art in the mood of a game world:
// its own colours (day and night), building materials and roofs, label style,
// place badges and app chrome. Nothing here is taken from the games.
//
// A look is described by:
//   day / night   colour tables (night is derived from day unless given)
//   walls         texture name per building kind (omit for plain colours)
//   ground        texture name per ground layer (omit for flat colours)
//   shape         roof and height rules, see blocks.js (SHAPE)
//   label         text halo, and whether names are bold or upper case
//   curb          striped kerb along roads
//   sky           sky and fog colours per day / night
import { PALETTES } from './palettes.js';

const BASE = PALETTES.normal.day;

const hex2 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

// Darkens a colour towards a tint.
function shade(h, tint, amt, dark) {
  const c = hex2(h), t = hex2(tint);
  return toHex(c.map((v, i) => (v * (1 - amt) + t[i] * amt) * dark));
}

const LABEL_KEYS = ['label', 'labelHalo', 'roadLabel', 'poi', 'waterLabel', 'placeLabel'];

function full(over) {
  return { ...BASE, ...over, houses: { ...BASE.houses, ...(over.houses || {}) } };
}

// Night palette from a day palette: every colour is mixed towards a tint and
// darkened, except the ones listed in `keep` (neon) and the label colours.
function nightOf(day, { tint, amt = 0.3, dark = 0.32, keep = [], over = {}, labels = {} }) {
  const out = {};
  for (const [k, v] of Object.entries(day)) {
    if (k === 'houses') {
      out.houses = Object.fromEntries(Object.entries(v).map(([kk, vv]) => [kk, keep.includes('houses.' + kk) ? vv : shade(vv, tint, amt, dark)]));
    } else if (LABEL_KEYS.includes(k) || keep.includes(k)) out[k] = v;
    else out[k] = shade(v, tint, amt, dark);
  }
  return {
    ...out,
    label: '#e9e9ee', labelHalo: '#0c0c10', roadLabel: '#cfcfd6', poi: '#c9ced6', waterLabel: '#8fb6dd', placeLabel: '#f2f2f5',
    ...labels, ...over,
  };
}

function theme(def) {
  const day = full(def.day);
  const night = nightOf(day, def.night || {});
  return { ...def, palette: { day, night } };
}

// Kind names used by blocks.js for buildings, with a default colour for each
// in the textured looks.
export const KINDS = ['plank', 'brick', 'hall', 'stone', 'quartz', 'tile', 'slate', 'edge', 'box', 'slab'];

export const THEMES = {
  la: theme({
    id: 'la', name: 'Los Santos', short: 'Santos', icon: '🌴', dot: '#ff5a1f', blurb: 'Sun-bleached open-world crime city',
    day: {
      bg: '#eadfc4', water: '#6fa8cf', waterLine: '#5a93bb', park: '#a3c47b', wood: '#7fa863',
      grass: '#b9d292', sand: '#f1e3b2', residential: '#e4d6b6', industrial: '#d1c9b9', commercial: '#dfd1b6',
      hospital: '#efd7d0', school: '#e9dfae', cemetery: '#b9cba0', pitch: '#a8cf84', aeroway: '#d4d1c9',
      building: '#d9cdb4', buildingOutline: '#b9ab8c', extrusion: '#e4d8bf',
      motorway: '#f1a63a', motorwayCase: '#9c6a22', trunk: '#f5c34f', trunkCase: '#a8822f',
      primary: '#f8de86', primaryCase: '#b8964a', secondary: '#fffaf0', secondaryCase: '#bba98a',
      minor: '#fbf6ea', minorCase: '#c2b393', service: '#f6efdd', path: '#b99f78', rail: '#8d8372',
      boundary: '#b07a3a', label: '#ffffff', labelHalo: '#1c1c1c', roadLabel: '#ffffff', poi: '#ffffff', waterLabel: '#e1f0ff', placeLabel: '#ffffff',
      houses: { plank: '#f2e6cb', brick: '#e6bc9d', hall: '#d3d6d8', stone: '#ebe3d3', quartz: '#9fd0e8', tile: '#d98a63', slate: '#8f9ba6', edge: '#cfc5b0', slab: '#d9d3c7', box: '#bdb7ab' },
    },
    night: { tint: '#241a4a', amt: 0.38, dark: 0.36, labels: { label: '#ffffff', labelHalo: '#000000', roadLabel: '#f2f2f2', poi: '#ffffff' } },
    shape: 'la', label: { halo: 1.8, bold: true },
    sky: { day: { 'sky-color': '#5fb2ff', 'horizon-color': '#ffe6b8', 'fog-color': '#ffefd0' }, night: { 'sky-color': '#1a1240', 'horizon-color': '#a2457a', 'fog-color': '#3a2250' } },
  }),

  souls: theme({
    id: 'souls', name: 'Ashen Kingdom', short: 'Ashen', icon: '🔥', dot: '#e8c14a', blurb: 'Crumbling gothic ruins under grey skies',
    day: {
      bg: '#6c685c', water: '#4b5d5f', waterLine: '#3e4f52', park: '#59614a', wood: '#434f38',
      grass: '#626a50', sand: '#8a8068', residential: '#6a665b', industrial: '#5e5b55', commercial: '#716a5b',
      hospital: '#6e6560', school: '#706a58', cemetery: '#4e5546', pitch: '#5d6a4c', aeroway: '#5f5d58',
      building: '#5b574f', buildingOutline: '#3c382f', extrusion: '#625e55',
      motorway: '#c9a24a', motorwayCase: '#3a2e16', trunk: '#b8a46c', trunkCase: '#3a3020',
      primary: '#b3a785', primaryCase: '#3d3526', secondary: '#a69b82', secondaryCase: '#41392b',
      minor: '#948a73', minorCase: '#463e2f', service: '#7f765f', path: '#8d7a56', rail: '#4a4640',
      boundary: '#8a6a3a', label: '#ecdca8', labelHalo: '#15110c', roadLabel: '#e4d3a0', poi: '#e2cf96', waterLabel: '#a8c3c4', placeLabel: '#f5e6b4',
      houses: { plank: '#8a6f4e', brick: '#827e72', hall: '#74716a', stone: '#8c887d', quartz: '#8f8d86', tile: '#5a4a3c', slate: '#454b54', edge: '#615d53', slab: '#58544c', box: '#46423b' },
    },
    night: { tint: '#0d1018', amt: 0.3, dark: 0.55, labels: { label: '#e3d3a0', labelHalo: '#050403', roadLabel: '#d9c892', poi: '#d9c690', waterLabel: '#7f9fa0', placeLabel: '#f0e2ae' } },
    walls: { plank: 'ashhovel', brick: 'ashhouse', hall: 'ashkeep', stone: 'ashtower', quartz: 'ashspire', tile: 'rooftile', slate: 'roofslate', edge: 'roofedge', box: 'roofbox', slab: 'roofslab' },
    shape: 'souls', label: { halo: 2.2, bold: false, upperPlaces: true },
    sky: { day: { 'sky-color': '#8c8d86', 'horizon-color': '#b7b3a4', 'fog-color': '#a39f92' }, night: { 'sky-color': '#07090d', 'horizon-color': '#2a2218', 'fog-color': '#12100c' } },
  }),

  cyber: theme({
    id: 'cyber', name: 'Neon City', short: 'Neon', icon: '⚡', dot: '#00f0ff', blurb: 'Rain-soaked megacity glowing after dark',
    day: {
      bg: '#1c1631', water: '#10294a', waterLine: '#00b8d4', park: '#123530', wood: '#0d2a25',
      grass: '#15322d', sand: '#2c2540', residential: '#211b3a', industrial: '#1b1830', commercial: '#271d3f',
      hospital: '#301a3a', school: '#262040', cemetery: '#142a2c', pitch: '#15403a', aeroway: '#1d1a33',
      building: '#2b2347', buildingOutline: '#ff2fb3', extrusion: '#2b2347',
      motorway: '#00f0ff', motorwayCase: '#005f78', trunk: '#fcee09', trunkCase: '#6d6500',
      primary: '#ff3da5', primaryCase: '#6e1550', secondary: '#9d6bff', secondaryCase: '#35205f',
      minor: '#4a3b82', minorCase: '#1a1436', service: '#382d66', path: '#2fd6c4', rail: '#6a5fa0',
      boundary: '#ff2fb3', label: '#7df9ff', labelHalo: '#05040a', roadLabel: '#c9b8ff', poi: '#fcee09', waterLabel: '#5ad8ff', placeLabel: '#ff6ad5',
      houses: { plank: '#2c2548', brick: '#32254f', hall: '#241f3d', stone: '#2e2b52', quartz: '#203e63', tile: '#241d3a', slate: '#262040', edge: '#ff2fb3', slab: '#1f1a35', box: '#3a2f5e' },
    },
    night: { tint: '#05030c', amt: 0.35, dark: 0.55, keep: ['motorway', 'motorwayCase', 'trunk', 'primary', 'waterLine', 'boundary', 'buildingOutline', 'path', 'houses.edge'], labels: { label: '#7df9ff', labelHalo: '#030208', roadLabel: '#b9a6ff', poi: '#fcee09', waterLabel: '#4fcfff', placeLabel: '#ff6ad5' } },
    walls: { plank: 'neonplank', brick: 'neonbrick', hall: 'neonhall', stone: 'neonstone', quartz: 'neonquartz', tile: 'roofslab', slate: 'roofslab', edge: 'roofedge', box: 'roofbox', slab: 'roofslab' },
    shape: 'cyber', label: { halo: 2, bold: true },
    sky: { day: { 'sky-color': '#2a1850', 'horizon-color': '#c43a8f', 'fog-color': '#4a2262' }, night: { 'sky-color': '#05030c', 'horizon-color': '#4a1450', 'fog-color': '#12082a' } },
  }),

  west: theme({
    id: 'west', name: 'Wild West', short: 'West', icon: '🤠', dot: '#8c3a1a', blurb: 'Dusty frontier towns on a sepia chart',
    day: {
      bg: '#dcc9a0', water: '#8fa9a2', waterLine: '#6f8d86', park: '#aab27c', wood: '#8d9862',
      grass: '#bcb98a', sand: '#e8d6a6', residential: '#d4c096', industrial: '#c1af8d', commercial: '#d8c398',
      hospital: '#dcc2a2', school: '#dccb98', cemetery: '#b2b68a', pitch: '#b4b983', aeroway: '#c8b992',
      building: '#c2ab82', buildingOutline: '#8a6f45', extrusion: '#c9b58c',
      motorway: '#c9a24f', motorwayCase: '#6e4f1e', trunk: '#dcbf7a', trunkCase: '#7e6330',
      primary: '#e8d19a', primaryCase: '#8c6c36', secondary: '#f4ead0', secondaryCase: '#9a8052',
      minor: '#f1e6c8', minorCase: '#a28a5c', service: '#ece0bf', path: '#a98a55', rail: '#6d5636',
      boundary: '#8c5a2a', label: '#3a2a14', labelHalo: '#efe2c2', roadLabel: '#4a3820', poi: '#4a3416', waterLabel: '#38564f', placeLabel: '#2a1c0a',
      houses: { plank: '#a07a4c', plankb: '#8d7a62', plankc: '#e2dccb', plankd: '#7f9078', brick: '#cdb48a', brickb: '#b0583b', hall: '#8e3b2b', hallb: '#7c4a38', stone: '#a9513a', stonebank: '#b9ab92', stonejail: '#8f8576', stonecourt: '#d6c8a6', plankadobe: '#cfa979', bricksaloon: '#7e4a38', brickhotel: '#c9a982', brickgen: '#a8a07a', tile: '#8f7250', tileb: '#7a5a42', tilec: '#8b8579', slate: '#7a6549', edge: '#5a3f27', front: '#dccfb0', frontb: '#a8c2b2', frontc: '#d9b27a', frontd: '#b08a78', chim: '#8a8174', slab: '#7d6a4c', box: '#6a5a40' },
    },
    night: { tint: '#1c1230', amt: 0.3, dark: 0.64, labels: { label: '#efe0b8', labelHalo: '#120c05', roadLabel: '#e2cf9c', poi: '#e8d4a0', waterLabel: '#9cc0b8', placeLabel: '#f5e6bd' } },
    walls: { plank: 'westlog', plankb: 'westclapb', plankc: 'westclapc', plankd: 'westclapd', brick: 'weststore', brickb: 'weststoreb', hall: 'westbarn', hallb: 'westbarnb', stone: 'westbrick', stonebank: 'westbank', stonejail: 'westjail', stonecourt: 'westcourt', plankadobe: 'westadobe', bricksaloon: 'westsaloon', brickhotel: 'westhotel', brickgen: 'westgeneral', quartz: 'westbrick', front: 'westfront', frontb: 'westfrontb', frontc: 'westfrontc', frontd: 'westfrontd', chim: 'westchim', tile: 'westshingle', tileb: 'westshingle', tilec: 'westtin', slate: 'westshingle', edge: 'westedge', box: 'westflat', slab: 'westflat' },
    shape: 'west', label: { halo: 1.6, bold: false, upperPlaces: true },
    sky: { day: { 'sky-color': '#e0b074', 'horizon-color': '#f3deb0', 'fog-color': '#ecd6a8' }, night: { 'sky-color': '#140c24', 'horizon-color': '#6a3a2a', 'fog-color': '#241630' } },
  }),

  kart: theme({
    id: 'kart', name: 'Kart Circuit', short: 'Kart', icon: '🏁', dot: '#ff3d4a', blurb: 'Bright, chunky raceway world',
    day: {
      bg: '#8fd45a', water: '#2d8cff', waterLine: '#1b6fe0', park: '#52c234', wood: '#2f9c2a',
      grass: '#a3e066', sand: '#ffd96a', residential: '#b6e07a', industrial: '#c3c3d4', commercial: '#f6cf74',
      hospital: '#ffc9c9', school: '#ffe9a8', cemetery: '#9ccf7e', pitch: '#6fdc4a', aeroway: '#b8b8cc',
      building: '#ffcf3d', buildingOutline: '#d9a000', extrusion: '#ffcf3d',
      motorway: '#74748a', motorwayCase: '#e8402a', trunk: '#7e7e94', trunkCase: '#e8402a',
      primary: '#86869c', primaryCase: '#e8402a', secondary: '#9696ab', secondaryCase: '#e8402a',
      minor: '#a4a4b8', minorCase: '#e8402a', service: '#b4b4c6', path: '#d9a35a', rail: '#6a6a7c',
      boundary: '#a24dff', label: '#ffffff', labelHalo: '#12163a', roadLabel: '#ffffff', poi: '#ffffff', waterLabel: '#eaf4ff', placeLabel: '#fff36a',
      houses: { plank: '#ffcf3d', plankb: '#44c460', plankc: '#ff7a2e', plankd: '#e8e8f2', brick: '#ff5a3c', brickb: '#3d8cff', hall: '#ff9a1f', stone: '#f4f4fa', stoneb: '#e2c8ff', quartz: '#7fe0ff', tile: '#e8402a', tileb: '#3b6bff', tilec: '#2fb84a', slate: '#3b4fd8', edge: '#ffffff', check: '#9a9aa8', slab: '#ffb52e', box: '#35c25a' },
    },
    night: { tint: '#1a1850', amt: 0.4, dark: 0.4, labels: { label: '#ffffff', labelHalo: '#05071c', roadLabel: '#ffffff', poi: '#ffffff', placeLabel: '#fff36a' } },
    walls: { plank: 'kartfront', plankb: 'kartfrontb', plankc: 'kartfrontc', plankd: 'kartfrontd', brick: 'kartfronte', brickb: 'kartfrontf', hall: 'kartstand', stone: 'kartcastle', stoneb: 'kartcastleb', quartz: 'kartglass', tile: 'kartcap', tileb: 'kartcapb', tilec: 'kartcapc', slate: 'kartcone', edge: 'roofedge', check: 'kartcheck', box: 'roofbox', slab: 'roofslab' },
    shape: 'kart', label: { halo: 2.6, bold: true }, curb: true,
    sky: { day: { 'sky-color': '#58b4ff', 'horizon-color': '#c8ecff', 'fog-color': '#e8f6ff' }, night: { 'sky-color': '#0c1040', 'horizon-color': '#3a2a8a', 'fog-color': '#1a1a5a' } },
  }),

  stellar: theme({
    id: 'stellar', name: 'Stellar Ruins', short: 'Stellar', icon: '✦', dot: '#f0a32a', blurb: 'Bleached ruins, white ceramic towers and amber beacons',
    day: {
      bg: '#cdcfc3', water: '#6db3c2', waterLine: '#3f8fa3', park: '#a4b57b', wood: '#7f9a5c',
      grass: '#b2c08a', sand: '#e0d6b8', residential: '#c2c3b6', industrial: '#b4b6ae', commercial: '#c9c8b9',
      hospital: '#d6cfc4', school: '#d2cdb4', cemetery: '#a9b88a', pitch: '#a9c283', aeroway: '#b9bbb4',
      building: '#aeb0a8', buildingOutline: '#5b6770', extrusion: '#b9bbb2',
      motorway: '#f0a32a', motorwayCase: '#6a4510', trunk: '#e7d9b0', trunkCase: '#7b6c48',
      primary: '#8f9aa0', primaryCase: '#3c4850', secondary: '#a5adb0', secondaryCase: '#4d5a62',
      minor: '#e9e8df', minorCase: '#8a9096', service: '#dcdbd0', path: '#b8a77d', rail: '#5d666c',
      boundary: '#e0732a', label: '#24323c', labelHalo: '#f1f2ea', roadLabel: '#1f2b34', poi: '#2a3a46', waterLabel: '#1f5566', placeLabel: '#141d24',
      houses: { plank: '#c0b090', plankb: '#e9e7df', plankc: '#a95c3c', brick: '#b9b5a9', brickb: '#eeece6', brickc: '#8f6e50', stone: '#9fb3bb', stoneb: '#dcddd8', stonec: '#a8ab9a', hall: '#7d848a', quartz: '#86bfca', edge: '#f0a32a', slab: '#a2a59f', box: '#6f747a', moss: '#6f9446' },
    },
    night: { tint: '#0a1a2c', amt: 0.26, dark: 0.7, keep: ['motorway', 'waterLine', 'boundary', 'houses.edge'], labels: { label: '#cfe9ef', labelHalo: '#040a12', roadLabel: '#bcd6de', poi: '#ffd28a', waterLabel: '#7fc8d8', placeLabel: '#ffe6bd' } },
    walls: { plank: 'stellarshelter', plankb: 'stellarhab', plankc: 'stellarcargo', brick: 'stellarruin', brickb: 'stellartech', brickc: 'stellarindustrial', stone: 'stellarglass', stoneb: 'stellarspire', stonec: 'stellargrown', hall: 'stellarhangar', quartz: 'stellarobelisk', tile: 'stellarslab', slate: 'stellarslab', edge: 'stellaredge', box: 'stellarbox', slab: 'stellarslab', moss: 'stellarmoss' },
    shape: 'stellar', label: { halo: 2, bold: false, upperPlaces: true },
    sky: { day: { 'sky-color': '#7fc3e6', 'horizon-color': '#eef3ea', 'fog-color': '#dfe8e4' }, night: { 'sky-color': '#050c1a', 'horizon-color': '#27425a', 'fog-color': '#0d1c2c' } },
  }),

  lego: theme({
    id: 'lego', name: 'Brick Town', short: 'Brick', icon: '🧱', dot: '#0055bf', blurb: 'Plastic bricks on a green baseplate',
    day: {
      bg: '#3f9f3f', water: '#1d6fd0', waterLine: '#0b55b0', park: '#2f8f3a', wood: '#1f6f2c',
      grass: '#56b04a', sand: '#e4cd9a', residential: '#a9d68a', industrial: '#a3a29a', commercial: '#f2d06b',
      hospital: '#f3c6c6', school: '#f6e6a0', cemetery: '#7fb26f', pitch: '#78c85a', aeroway: '#9b9b94',
      building: '#c91a09', buildingOutline: '#8f1206', extrusion: '#c91a09',
      motorway: '#6d6e5c', motorwayCase: '#3b3b32', trunk: '#7a7b69', trunkCase: '#3b3b32',
      primary: '#8a8b78', primaryCase: '#4a4a3f', secondary: '#a3a490', secondaryCase: '#5a5a4d',
      minor: '#bdbdb0', minorCase: '#7d7d70', service: '#cfcfc2', path: '#e4cd9a', rail: '#4a4a40',
      boundary: '#6c2e7c', label: '#ffffff', labelHalo: '#161616', roadLabel: '#ffffff', poi: '#ffffff', waterLabel: '#eaf4ff', placeLabel: '#fff0a0',
      houses: { plank: '#f2cd37', plankb: '#ececE6', plankc: '#fe8a18', plankd: '#d9bb7b', brick: '#c91a09', brickb: '#0055bf', brickc: '#237841', hall: '#f2cd37', stone: '#ececE6', stoneb: '#fe8a18', quartz: '#7ec4e8', edge: '#e4e4de', slab: '#f2cd37', slabp: '#f2cd37', box: '#fe8a18' },
    },
    night: { tint: '#0a1030', amt: 0.3, dark: 0.55, labels: { label: '#ffffff', labelHalo: '#05070d', roadLabel: '#ffffff', poi: '#ffffff', placeLabel: '#fff0a0' } },
    walls: { plank: 'legoplank', plankb: 'legoplankb', plankc: 'legoplankc', plankd: 'legoplankd', brick: 'legobrick', brickb: 'legobrickb', brickc: 'legobrickc', hall: 'legohall', stone: 'legostone', stoneb: 'legostoneb', quartz: 'legoquartz', slab: 'legoplate', slabp: 'legoplatep' },
    studs: true, // roofs carry raised 3D studs (see blocks.js)
    ground: { bg: 'studbg', water: 'studwater', park: 'studpark', wood: 'studwood', grass: 'studgrass' },
    shape: 'lego', label: { halo: 2, bold: true },
    sky: { day: { 'sky-color': '#7ac0f2', 'horizon-color': '#dff1ff', 'fog-color': '#f2f8ff' }, night: { 'sky-color': '#0a1030', 'horizon-color': '#2a3a78', 'fog-color': '#141c48' } },
  }),
};

// Order and grouping in the style menu.
export const LOOK_GROUPS = [
  { title: 'Classic', looks: ['block', 'normal', 'satellite'] },
  { title: 'Game worlds', looks: ['la', 'souls', 'cyber', 'west', 'kart', 'lego', 'stellar'] },
];

export const LOOKS = {
  block: { name: 'Block', short: 'Block', icon: '▦', blurb: 'Blocky pixel world' },
  normal: { name: 'Normal', short: 'Normal', icon: '🗺', blurb: 'A familiar maps look' },
  satellite: { name: 'Satellite', short: 'Satellite', icon: '🛰', blurb: 'Aerial imagery' },
  ...Object.fromEntries(Object.values(THEMES).map((t) => [t.id, { name: t.name, short: t.short, icon: t.icon, blurb: t.blurb }])),
};

export const isLook = (id) => Object.prototype.hasOwnProperty.call(LOOKS, id);
