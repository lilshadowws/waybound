// Game-inspired map looks. Each is original art in the mood of a game world:
// its own colours (day and night), building materials and roofs, label style,
// place badges and app chrome. Nothing here is taken from the games.
//
// A look is described by:
//   day / night   colour tables (night is derived from day unless given)
//   build         facade texture and colour per building kind (js/blocks.js picks the kind)
//   ground        texture name per ground layer (js/groundart.js, or studs)
//   roads         close-up surface (js/roadart.js), lane markings, pavements, kerbs, glow
//   relief        colours of the hill shading
//   label         text halo, and whether names are bold or upper case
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

// Painters read "night" from how dark a facade colour is (blockart.js): keep night walls under that line.
const lit = (h) => { const c = hex2(h), m = Math.max(...c); return m > 116 ? toHex(c.map((v) => (v * 116) / m)) : h; };

const full = (over) => ({ ...BASE, ...over });

// Night palette from a day palette: every colour is mixed towards a tint and
// darkened, except the ones listed in `keep` (neon) and the label colours.
function nightOf(day, { tint, amt = 0.3, dark = 0.32, keep = [], over = {}, labels = {} }) {
  const out = {};
  for (const [k, v] of Object.entries(day)) {
    if (k === 'houses') {
      out.houses = Object.fromEntries(Object.entries(v).map(([kk, vv]) => [kk, lit(shade(vv, tint, amt, dark))]));
    } else if (LABEL_KEYS.includes(k) || keep.includes(k)) out[k] = v;
    else out[k] = shade(v, tint, amt, k === 'mark' || k === 'markb' ? Math.min(0.75, dark * 1.6) : dark);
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

// Buildings of a look: kind -> [facade texture, colour by day]. Which building gets
// which kind is decided in js/blocks.js (FACADE_OF).
const build = (t) => ({ walls: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v[0]])), houses: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v[1]])) });

function world(def) {
  const { walls, houses } = build(def.build);
  return theme({ ...def, walls, day: { ...def.day, houses } });
}

export const THEMES = {
  // Sun-bleached atlas from afar, asphalt with double yellow lines close up.
  la: world({
    id: 'la', name: 'Los Santos', short: 'Santos', icon: '🌴', dot: '#ff5a1f', blurb: 'Sun-bleached open-world crime city',
    day: {
      bg: '#e3d6b8', water: '#3c93b8', waterLine: '#3787ab', shore: '#f3e6bd', foam: '#d9f1f2', park: '#9dbb67', wood: '#7f9a58',
      grass: '#c3c78a', sand: '#f2e2b2', residential: '#dfd1b2', industrial: '#cbc3b3', commercial: '#dccdb0',
      hospital: '#ead0c4', school: '#e6d9a4', cemetery: '#aebf86', pitch: '#8fc06a', aeroway: '#c9c5bb',
      building: '#d3c5a8', buildingOutline: '#ad9d7c', extrusion: '#e4d8bf',
      motorway: '#f0a13a', motorwayCase: '#8f5c1c', trunk: '#f5c04a', trunkCase: '#a07a2b',
      primary: '#f9dc82', primaryCase: '#b08d42', secondary: '#fffaf0', secondaryCase: '#b5a27f',
      minor: '#fbf5e6', minorCase: '#c0b08d', service: '#f4ecd6', path: '#b4986c', rail: '#7d7466',
      asphalt: '#63615f', asphaltMinor: '#75726e', asphaltService: '#8a867f', walk: '#d2cabb', mark: '#f2efe6', markb: '#f2b322',
      boundary: '#b07a3a', label: '#ffffff', labelHalo: '#1c1c1c', roadLabel: '#ffffff', poi: '#ffffff', waterLabel: '#e4f5ff', placeLabel: '#ffffff',
    },
    night: { tint: '#241a4a', amt: 0.38, dark: 0.4, labels: { label: '#ffffff', labelHalo: '#000000', roadLabel: '#f2f2f2', poi: '#ffffff' } },
    build: {
      stucco: ['lastucco', '#efdcb8'], stuccob: ['lastucco', '#e8b796'], stuccoc: ['lastucco', '#c8d6c4'], spanish: ['laspanish', '#f3e7d2'], apart: ['laapart', '#ecd9b0'], apartb: ['laapart', '#bcd3d2'],
      brick: ['labrick', '#b5694c'], deco: ['ladeco', '#e9e0cb'], ware: ['laware', '#c9c2b2'], wareb: ['laware', '#b7a98f'], office: ['laoffice', '#c8c6bf'], hotel: ['lahotel', '#e9d3bd'],
      glass: ['laglass', '#9cc6dc'], glassb: ['laglassb', '#b99a70'], shop: ['lashop', '#e6d5b6'], shopb: ['lashopb', '#a7664e'], lobby: ['lalobby', '#d0ccc2'], garage: ['lagarage', '#ead9b8'], slab: ['roofslab', '#d9d3c7'],
    },
    ground: { bg: 'gscrub', residential: 'gdirt', industrial: 'gconc', commercial: 'gpave', hospital: 'gconc', school: 'gclay', cemetery: 'glawn', pitch: 'gstripe', aeroway: 'gconc', park: 'glawn', wood: 'gcanopy', grass: 'gscrub', sand: 'gsand', water: 'gwaves' },
    roads: { surface: 'asphalt', centre: 'double', edge: true, walk: true },
    relief: { shadow: '#7a5a34', light: '#fff3cf', strength: 0.4 },
    label: { halo: 1.8, bold: true },
    sky: { day: { 'sky-color': '#4aa6f5', 'horizon-color': '#ffdfae', 'fog-color': '#ffeccb' }, night: { 'sky-color': '#1a1240', 'horizon-color': '#a2457a', 'fog-color': '#3a2250' } },
  }),

  // A washed ink map lit by golden light; cobbled streets close up.
  souls: world({
    id: 'souls', name: 'Ashen Kingdom', short: 'Ashen', icon: '🔥', dot: '#e8c14a', blurb: 'Crumbling gothic ruins in golden light',
    day: {
      bg: '#a59d80', water: '#55777a', waterLine: '#4e6e70', shore: '#c2b68f', foam: '#a9bdb0', park: '#8d9360', wood: '#6b7448',
      grass: '#9c9b6c', sand: '#c4b385', residential: '#a89f86', industrial: '#968f7f', commercial: '#ab9f80',
      hospital: '#a8968a', school: '#ac9f7a', cemetery: '#7d8264', pitch: '#90966a', aeroway: '#9a9484',
      building: '#8d8570', buildingOutline: '#4a4232', extrusion: '#8f8772',
      motorway: '#f0cf76', motorwayCase: '#4a3718', trunk: '#e6d096', trunkCase: '#4e3e22',
      primary: '#e4d5a8', primaryCase: '#55452a', secondary: '#dacda6', secondaryCase: '#5c4e34',
      minor: '#cdc09b', minorCase: '#6b5d42', service: '#bfb28e', path: '#7a6540', rail: '#4f483a',
      asphalt: '#7f7866', asphaltMinor: '#88806c', asphaltService: '#938a73', walk: '#a79d85', mark: '#d8c68e', markb: '#d9b45a',
      boundary: '#7a4a22', label: '#f4e6b8', labelHalo: '#1d170e', roadLabel: '#f0e2b4', poi: '#f0dfa8', waterLabel: '#d2e4de', placeLabel: '#fdf0c4',
    },
    night: { tint: '#0d1424', amt: 0.42, dark: 0.42, labels: { label: '#e9d9a6', labelHalo: '#060504', roadLabel: '#dfce98', poi: '#dfcc96', waterLabel: '#8fb0b2', placeLabel: '#f5e7b4' } },
    build: {
      timber: ['ashtimber', '#cbbb98'], timberb: ['ashtimber', '#b9a78a'], cottage: ['ashcottage', '#a89f8a'], gothic: ['ashgothic', '#b3a98f'], gothicb: ['ashgothic', '#9d9484'], manor: ['ashmanor', '#bcae8c'], manorb: ['ashmanor', '#a3957e'],
      keep: ['ashkeep', '#9a917d'], cath: ['ashcath', '#c2b797'], arcade: ['asharcade', '#a89e86'], base: ['ashbase', '#978d78'], slab: ['roofslab', '#7d776a'],
    },
    ground: { bg: 'gmeadow', residential: 'gmud', industrial: 'gcobble', commercial: 'gcobble', hospital: 'gcobble', school: 'gmud', cemetery: 'gmud', pitch: 'gscrub', aeroway: 'gcobble', park: 'gmeadow', wood: 'gpines', grass: 'gscrub', sand: 'gsand', water: 'gdark' },
    roads: { surface: 'cobble', centre: null, edge: false, walk: true },
    relief: { shadow: '#2c2413', light: '#ffe9a8', strength: 0.6 },
    label: { halo: 2, bold: false, upperPlaces: true },
    sky: { day: { 'sky-color': '#b7a878', 'horizon-color': '#f1d993', 'fog-color': '#dcc78c' }, night: { 'sky-color': '#080c18', 'horizon-color': '#4a3a20', 'fog-color': '#1a1712' } },
  }),

  // A smog-lit dusk by day, deep night after dark; neon roads on the atlas, wet asphalt close up.
  cyber: world({
    id: 'cyber', name: 'Neon City', short: 'Neon', icon: '⚡', dot: '#00f0ff', blurb: 'Rain-soaked megacity glowing after dark',
    day: {
      bg: '#38344f', water: '#1c3f63', waterLine: '#00a7c4', shore: '#5a5676', foam: '#3fd6e8', park: '#2f5a50', wood: '#24483f',
      grass: '#36584f', sand: '#544c60', residential: '#3b3753', industrial: '#34324a', commercial: '#423a5a',
      hospital: '#4b3652', school: '#443e5a', cemetery: '#2f4a4a', pitch: '#2f6a5a', aeroway: '#3a384c',
      building: '#4a4666', buildingOutline: '#c93a94', extrusion: '#4a4666',
      motorway: '#00e0f2', motorwayCase: '#00485c', trunk: '#fcee09', trunkCase: '#5a5300',
      primary: '#ff3da5', primaryCase: '#5a1242', secondary: '#a883ff', secondaryCase: '#35205f',
      minor: '#756ca8', minorCase: '#26223c', service: '#5e578a', path: '#2fd6c4', rail: '#8a80b8',
      asphalt: '#26263a', asphaltMinor: '#2e2d44', asphaltService: '#37354e', walk: '#5b5876', mark: '#d8f6ff', markb: '#ffe14a',
      boundary: '#ff2fb3', label: '#8ffbff', labelHalo: '#07060e', roadLabel: '#e2d8ff', poi: '#fcee09', waterLabel: '#8fe2ff', placeLabel: '#ff8ade',
    },
    night: { tint: '#05030c', amt: 0.35, dark: 0.5, keep: ['motorway', 'trunk', 'primary', 'waterLine', 'boundary', 'path', 'mark', 'markb'], labels: { label: '#7df9ff', labelHalo: '#030208', roadLabel: '#c9b8ff', poi: '#fcee09', waterLabel: '#4fcfff', placeLabel: '#ff6ad5' } },
    build: {
      flat: ['neoflat', '#6e7086'], flatb: ['neoflat', '#75667c'], kitsch: ['neokitsch', '#6b7694'], kitschb: ['neokitsch', '#76685f'], mil: ['neomil', '#4d5264'], mega: ['neomega', '#4c4f6a'], megab: ['neomega', '#5a4c64'],
      hangar: ['neohangar', '#5c6072'], corp: ['neocorp', '#33466c'], shop: ['neoshop', '#454860'], gate: ['neogate', '#4a4e62'], slab: ['roofslab', '#3a3d54'],
    },
    ground: { bg: 'gwet', residential: 'gwet', industrial: 'gpanel', commercial: 'gpanel', hospital: 'gpanel', school: 'gpanel', cemetery: 'gmud', pitch: 'gholot', aeroway: 'gpanel', park: 'glawn', wood: 'gcanopy', grass: 'gscrub', sand: 'gsand', water: 'gneonsea' },
    roads: { surface: 'wet', centre: 'dash', edge: true, walk: true, glow: true },
    relief: { shadow: '#0a0616', light: '#ff7ad0', strength: 0.5 },
    label: { halo: 2, bold: true },
    sky: { day: { 'sky-color': '#5a3f7a', 'horizon-color': '#f08a6a', 'fog-color': '#8a5a86' }, night: { 'sky-color': '#05030c', 'horizon-color': '#7a1c6a', 'fog-color': '#1c0c34' } },
  }),

  // An inked frontier chart on old paper; dirt streets with wheel ruts close up.
  west: world({
    id: 'west', name: 'Wild West', short: 'West', icon: '🤠', dot: '#8c3a1a', blurb: 'Dusty frontier towns on a sepia chart',
    day: {
      bg: '#dec29b', water: '#a9b3a0', waterLine: '#6d7466', shore: '#5b5a4c', foam: '#7d8374', park: '#c0b67e', wood: '#a7a06b',
      grass: '#cdbb88', sand: '#ead4a6', residential: '#d8bb90', industrial: '#c7ac84', commercial: '#dabf92',
      hospital: '#dcb896', school: '#dcc48c', cemetery: '#bcb184', pitch: '#c3b980', aeroway: '#cbb48a',
      building: '#a88a62', buildingOutline: '#40423d', extrusion: '#c9b58c',
      motorway: '#cf9440', motorwayCase: '#40302a', trunk: '#dcae62', trunkCase: '#40382f',
      primary: '#e8cf9c', primaryCase: '#40423d', secondary: '#f0dfba', secondaryCase: '#4d4c42',
      minor: '#efdeb8', minorCase: '#716454', service: '#ead6ab', path: '#5a4a38', rail: '#40382f',
      asphalt: '#ae8a5e', asphaltMinor: '#b69467', asphaltService: '#bd9d70', walk: '#a48058', mark: '#8a6a44', markb: '#8a6a44',
      boundary: '#8c3a1a', label: '#33291c', labelHalo: '#efdcb6', roadLabel: '#33291c', poi: '#3f2e18', waterLabel: '#3c4f49', placeLabel: '#241a0e',
    },
    night: { tint: '#141a38', amt: 0.42, dark: 0.5, labels: { label: '#efe0b8', labelHalo: '#120c05', roadLabel: '#e2cf9c', poi: '#e8d4a0', waterLabel: '#a9c8c0', placeLabel: '#f5e6bd' } },
    build: {
      log: ['wuplog', '#8f6c48'], logdoor: ['westlog', '#8f6c48'], clap: ['wupclap', '#e6ddc6'], clapdoor: ['westclap', '#e6ddc6'], clapb: ['wupclap', '#b0a58c'], clapbdoor: ['westclapb', '#b0a58c'], clapc: ['wupclap', '#8fa08a'], clapcdoor: ['westclapc', '#8fa08a'], clapd: ['wupclap', '#b4785a'],
      adobe: ['westadobe', '#d2a878'], store: ['weststore', '#cbb084'], storeb: ['weststoreb', '#9c5a44'], saloon: ['westsaloon', '#8a4f3a'], hotel: ['westhotel', '#c9a982'], general: ['westgeneral', '#9aa07c'],
      brick: ['wupbrick', '#a4573f'], stone: ['wupstone', '#b9ab8e'], court: ['westcourt', '#d6c8a6'], bank: ['westbank', '#b9ab92'], jail: ['westjail', '#8f8576'], barn: ['westbarn', '#8e3b2b'], barnb: ['westbarnb', '#7c5a3e'],
      front: ['westfront', '#dccfb0'], frontb: ['westfrontb', '#a8c2b2'], frontc: ['westfrontc', '#d9b27a'], frontd: ['westfrontd', '#b08a78'], frontp: ['westfrontp', '#dccfb0'], frontbp: ['westfrontbp', '#a8c2b2'], frontcp: ['westfrontcp', '#d9b27a'], frontdp: ['westfrontdp', '#b08a78'], deck: ['westedge', '#9a7a54'], edge: ['westedge', '#6a4a30'], slab: ['westflat', '#7d6a4c'],
    },
    ground: { bg: 'gpaper', residential: 'gdirt', industrial: 'gdirt', commercial: 'gdirt', hospital: 'gdirt', school: 'gdirt', cemetery: 'gtufts', pitch: 'gtufts', aeroway: 'gdirt', park: 'gtufts', wood: 'gwoodink', grass: 'gtufts', sand: 'gsand', water: 'gink' },
    roads: { surface: 'dirt', centre: null, edge: false, walk: true },
    relief: { shadow: '#4a3a24', light: '#fff0cc', strength: 0.6 },
    label: { halo: 1.5, bold: false, upperPlaces: true },
    sky: { day: { 'sky-color': '#8fb4bd', 'horizon-color': '#f6d9a0', 'fog-color': '#efd3a2' }, night: { 'sky-color': '#0e1230', 'horizon-color': '#7a4530', 'fog-color': '#241c38' } },
  }),

  // Toy-bright race world; grey track with red and white kerbs.
  kart: world({
    id: 'kart', name: 'Kart Circuit', short: 'Kart', icon: '🏁', dot: '#ff3d4a', blurb: 'Bright, chunky raceway world',
    day: {
      bg: '#97d95c', water: '#25a5f2', waterLine: '#1f8fe0', shore: '#ffe7a0', foam: '#ffffff', park: '#6fcf45', wood: '#3fab38',
      grass: '#a6e268', sand: '#ffe08a', residential: '#aadf6c', industrial: '#cdc9da', commercial: '#f3d79a',
      hospital: '#ffd3cc', school: '#ffe9a8', cemetery: '#93cf74', pitch: '#7ddc50', aeroway: '#c3c3d4',
      building: '#f3dca6', buildingOutline: '#c79a4a', extrusion: '#ffcf3d',
      motorway: '#6c6e84', motorwayCase: '#e8402a', trunk: '#75778d', trunkCase: '#e8402a',
      primary: '#7d7f96', primaryCase: '#ffffff', secondary: '#8a8ca2', secondaryCase: '#ffffff',
      minor: '#979ab0', minorCase: '#ffffff', service: '#aaacbf', path: '#d9a35a', rail: '#6a6a7c',
      asphalt: '#686a7e', asphaltMinor: '#76788d', asphaltService: '#8d8fa4', walk: '#f4e3b4', mark: '#ffffff', markb: '#ffd23a',
      boundary: '#a24dff', label: '#ffffff', labelHalo: '#12163a', roadLabel: '#ffffff', poi: '#ffffff', waterLabel: '#eaf4ff', placeLabel: '#fff36a',
    },
    night: { tint: '#1a1850', amt: 0.38, dark: 0.46, labels: { label: '#ffffff', labelHalo: '#05071c', roadLabel: '#ffffff', poi: '#ffffff', placeLabel: '#fff36a' } },
    build: {
      cot: ['kartfront', '#ffd45a'], cotdoor: ['kartfrontb', '#ffd45a'], cotb: ['kartfront', '#7fd6c4'], cotbdoor: ['kartfrontb', '#7fd6c4'], cotc: ['kartfront', '#ff9f7a'], cotd: ['kartfront', '#f4efe2'], item: ['kartfrontc', '#fff0cc'], itemb: ['kartfrontc', '#bfe0ff'],
      garage: ['kartfrontd', '#e8e8f2'], stand: ['kartstand', '#3f8cff'], castle: ['kartcastle', '#efe2cc'], castleb: ['kartcastleb', '#e2d2f4'], glass: ['kartglass', '#8fe0ff'], slab: ['roofslab', '#ffb52e'],
    },
    ground: { bg: 'gstripe', residential: 'glawn', industrial: 'gconc', commercial: 'gpave', hospital: 'gpave', school: 'gclay', cemetery: 'glawn', pitch: 'gstripe', aeroway: 'gconc', park: 'gstripe', wood: 'gcanopy', grass: 'gmeadow', sand: 'gsand', water: 'gtoon' },
    roads: { surface: 'track', centre: 'dash', edge: true, walk: true, curb: true },
    relief: { shadow: '#2f7a2a', light: '#f6ffb0', strength: 0.35 },
    label: { halo: 2.6, bold: true },
    sky: { day: { 'sky-color': '#3fa8ff', 'horizon-color': '#c8f0ff', 'fog-color': '#e8f8ff' }, night: { 'sky-color': '#0c1040', 'horizon-color': '#5a3aa8', 'fog-color': '#22206a' } },
  }),

  // A hologram table: thin light lines over deep blue.
  stellar: world({
    id: 'stellar', name: 'Stellar Ruins', short: 'Stellar', icon: '✦', dot: '#4fa8ff', blurb: 'A holographic map of glowing blue ruins',
    day: {
      bg: '#40558a', water: '#1b2a4a', waterLine: '#6fb0e6', shore: '#9fd6ff', foam: '#5f9fd6', park: '#45628f', wood: '#3a5580',
      grass: '#466490', sand: '#56699a', residential: '#3f5488', industrial: '#3a4d7e', commercial: '#43588e',
      hospital: '#4a5a92', school: '#46598f', cemetery: '#3f5a86', pitch: '#4a6c9a', aeroway: '#4a5f94',
      building: '#1b2847', buildingOutline: '#9fd6ff', extrusion: '#1c2a4a',
      motorway: '#ff9f45', motorwayCase: '#4a2c14', trunk: '#d6ecff', trunkCase: '#2a3f6c',
      primary: '#b9dcfb', primaryCase: '#2a3f6c', secondary: '#9cc4ee', secondaryCase: '#2c4270',
      minor: '#7d9fd2', minorCase: '#31487a', service: '#6684ba', path: '#8fd8e6', rail: '#a6c0e6',
      asphalt: '#4f679f', asphaltMinor: '#4c6399', asphaltService: '#4a6095', walk: '#8fc0ec', mark: '#cdeaff', markb: '#ff9f45',
      boundary: '#9fd6ff', label: '#e4f2ff', labelHalo: '#13203c', roadLabel: '#dcedff', poi: '#eef6ff', waterLabel: '#a9d6f8', placeLabel: '#8ff0f4',
    },
    night: { tint: '#0a1430', amt: 0.35, dark: 0.6, keep: ['motorway', 'waterLine', 'boundary', 'buildingOutline', 'path', 'markb'], labels: { label: '#b8dcff', labelHalo: '#030914', roadLabel: '#a6cdf5', poi: '#d4e8ff', waterLabel: '#6fb6f0', placeLabel: '#e6f2ff' } },
    build: { wall: ['stelwall', '#24365e'], wallb: ['stelwallb', '#283d68'], rib: ['stelrib', '#22345a'], core: ['stelcore', '#2c4676'], base: ['stelbase', '#1e2e50'], slab: ['roofslab', '#1b2847'] },
    ground: { bg: 'gholo', residential: 'gholo', industrial: 'gholo', commercial: 'gholo', hospital: 'gholoh', school: 'gholo', cemetery: 'gholot', pitch: 'gholoh', aeroway: 'gholo', park: 'gholot', wood: 'gholot', grass: 'gholot', sand: 'gholot', water: 'gholow' },
    roads: { surface: null, centre: 'dash', edge: false, walk: true },
    relief: { shadow: '#141f3c', light: '#a9d0ff', strength: 0.7 },
    label: { halo: 2, bold: false },
    sky: { day: { 'sky-color': '#10284f', 'horizon-color': '#4a86d0', 'fog-color': '#20457a' }, night: { 'sky-color': '#040a18', 'horizon-color': '#1c4478', 'fog-color': '#0c1c38' } },
  }),

  // Baseplates, grey road plates and glossy bricks.
  lego: world({
    id: 'lego', name: 'Brick Town', short: 'Brick', icon: '🧱', dot: '#0055bf', blurb: 'Plastic bricks on a green baseplate',
    day: {
      bg: '#4a9f4a', water: '#1f77d4', waterLine: '#0b55b0', shore: '#e4cd9a', foam: '#7fb8f0', park: '#3d9a45', wood: '#237841',
      grass: '#5fb552', sand: '#e4cd9a', residential: '#58ab4a', industrial: '#a0a5a9', commercial: '#d9bb7b',
      hospital: '#f0c2c2', school: '#f3dd8e', cemetery: '#6aa35c', pitch: '#78c85a', aeroway: '#9ba19d',
      building: '#b8bcbe', buildingOutline: '#5f6568', extrusion: '#c91a09',
      motorway: '#5a6064', motorwayCase: '#f2cd37', trunk: '#636a6e', trunkCase: '#f4f4f0',
      primary: '#6c7276', primaryCase: '#e6e8e8', secondary: '#7d8488', secondaryCase: '#d6d9da',
      minor: '#8f9699', minorCase: '#c4c9cb', service: '#a0a6a9', path: '#e4cd9a', rail: '#3b3f45',
      asphalt: '#5a6064', asphaltMinor: '#666d71', asphaltService: '#7b8286', walk: '#b4babd', mark: '#f8f8f4', markb: '#f2cd37',
      boundary: '#6c2e7c', label: '#ffffff', labelHalo: '#161616', roadLabel: '#ffffff', poi: '#ffffff', waterLabel: '#eaf4ff', placeLabel: '#fff0a0',
    },
    night: { tint: '#0a1030', amt: 0.32, dark: 0.5, labels: { label: '#ffffff', labelHalo: '#05070d', roadLabel: '#ffffff', poi: '#ffffff', placeLabel: '#fff0a0' } },
    build: {
      plank: ['legoplank', '#f2cd37'], plankb: ['legoplankb', '#f4f4ee'], plankc: ['legoplankc', '#fe8a18'], plankd: ['legoplankd', '#d9bb7b'], brick: ['legobrick', '#c91a09'], brickb: ['legobrickb', '#0a63c4'], brickc: ['legobrickc', '#2b8a4a'],
      hall: ['legohall', '#a0a5a9'], stone: ['legostone', '#e4e4de'], stoneb: ['legostoneb', '#8f5f9f'], quartz: ['legoquartz', '#7ec4e8'], shop: ['legoshop', '#c91a09'], shopb: ['legoshopb', '#0a63c4'], shopc: ['legoshopc', '#2b8a4a'], edge: ['legoplate', '#e4e4de'], slab: ['legoplate', '#f2cd37'], slabp: ['legoplatep', '#f2cd37'],
    },
    studs: true, // roofs carry raised 3D studs (see blocks.js)
    ground: { bg: 'studbg', residential: 'studres', industrial: 'studind', commercial: 'studcom', hospital: 'studhos', school: 'studsch', cemetery: 'studcem', pitch: 'studpitch', aeroway: 'studaero', park: 'studpark', wood: 'studwood', grass: 'studgrass', sand: 'studsand', water: 'studwater' },
    roads: { surface: 'plate', centre: 'dash', edge: true, walk: true },
    relief: { shadow: '#1d5a22', light: '#e8ffb8', strength: 0.3 },
    label: { halo: 2, bold: true },
    sky: { day: { 'sky-color': '#5ab2f2', 'horizon-color': '#dff1ff', 'fog-color': '#f2f8ff' }, night: { 'sky-color': '#0a1030', 'horizon-color': '#2a3a78', 'fog-color': '#141c48' } },
  }),
};

// Block and Normal keep their own colour tables (palettes.js) and share every
// other feature with the game worlds through the same fields.
const plainWorld = (look, def) => {
  const { walls, houses } = build(def.build), base = PALETTES[look];
  const day = { ...base.day, ...def.day, houses: { ...houses } };
  const night = { ...base.night, ...def.night, houses: Object.fromEntries(Object.entries(houses).map(([k, v]) => [k, lit(shade(v, def.tint || '#10131c', 0.3, def.dark))])) };
  return { ...def, walls, palette: { day, night } };
};
export const PLAIN = {
  block: plainWorld('block', {
    day: { building: '#8f8f8f', shore: '#dccf98', foam: '#6f9af0', asphalt: '#707376', asphaltMinor: '#8b8376', asphaltService: '#9a8f7c', walk: '#a6a6a6', mark: '#e6e6e6', markb: '#f0c93a' },
    night: { shore: '#4a4532', foam: '#24407c', asphalt: '#38393c', asphaltMinor: '#45413a', asphaltService: '#4d473d', walk: '#4c4c50', mark: '#8c8c90', markb: '#a08a30' }, dark: 0.36,
    build: Object.fromEntries([...Object.entries({ oak: '#b08d56', spruce: '#735432', birch: '#d6c994', brick: '#9c4a3a', sand: '#dccf98', terra: '#a45a36', stone: '#8c8c8c', quartz: '#ece7dc', glass: '#6f9fd8', hall: '#a7a49c', door: '#b08d56', doorb: '#8c8c8c', shop: '#e6e1d6' }).map(([k, c]) => [k, ['vox' + k, c]]),
      ['tile', ['rooftile', '#8a3f2e']], ['slate', ['roofslate', '#56606e']], ['edge', ['roofedge', '#6b5232']], ['box', ['roofbox', '#b9b6ae']], ['slab', ['roofslab', '#9d9d9d']]]),
    ground: { bg: 'bg', residential: 'residential', industrial: 'industrial', commercial: 'commercial', hospital: 'hospital', school: 'school', cemetery: 'cemetery', pitch: 'pitch', aeroway: 'aeroway', park: 'park', wood: 'wood', grass: 'grass', sand: 'sand', water: 'water' },
    roads: { surface: 'voxel', centre: 'dash', edge: false, walk: true, square: true },
    relief: { shadow: '#1f3a12', light: '#e6ffb0', strength: 0.35 }, label: { halo: 2, bold: true },
  }),
  normal: plainWorld('normal', {
    day: { building: '#e0d9cf', shore: '#dfeaf0', foam: '#c6e4f7', asphalt: '#c9d1da', asphaltMinor: '#d8dee5', asphaltService: '#e3e7eb', walk: '#f3f1ec', mark: '#ffffff', markb: '#ffffff' },
    night: { shore: '#24323d', foam: '#1c3f5c', asphalt: '#3a404b', asphaltMinor: '#353a45', asphaltService: '#31353f', walk: '#2a2e36', mark: '#7b8494', markb: '#7b8494' }, dark: 0.3,
    build: { house: ['norm', '#efe6d8'], mid: ['norm', '#e9dfd0'], midb: ['norm', '#e6d6c6'], midc: ['norm', '#dfe0dc'], tower: ['norm', '#dcd9d2'], glass: ['normglass', '#c4d6e4'], hall: ['norm', '#dcdedf'], shop: ['normbase', '#e2dbd0'], slab: ['roofslab', '#d4d0c8'] },
    ground: { bg: null, residential: null, industrial: null, commercial: null, hospital: null, school: null, cemetery: null, pitch: null, aeroway: null, park: null, wood: null, grass: null, sand: null, water: null },
    roads: { surface: null, centre: 'dash', edge: false, walk: true },
    relief: { shadow: '#6a7a8a', light: '#ffffff', strength: 0.3 }, label: { halo: 1.4, bold: false },
  }),
};

// Everything the style builder needs to know about a look.
export const worldFor = (look) => THEMES[look] || PLAIN[look] || PLAIN.normal;

// Order and grouping in the style menu: each look once, Block under Game worlds, Classic last.
export const LOOK_GROUPS = [
  { title: 'Game worlds', looks: ['block', 'la', 'souls', 'cyber', 'west', 'kart', 'lego', 'stellar'] },
  { title: 'Classic', looks: ['normal', 'satellite'] },
];

export const LOOKS = {
  block: { name: 'Block', short: 'Block', icon: '▦', blurb: 'Blocky pixel world' },
  normal: { name: 'Normal', short: 'Normal', icon: '🗺', blurb: 'A familiar maps look' },
  satellite: { name: 'Satellite', short: 'Satellite', icon: '🛰', blurb: 'Aerial imagery' },
  ...Object.fromEntries(Object.values(THEMES).map((t) => [t.id, { name: t.name, short: t.short, icon: t.icon, blurb: t.blurb }])),
};

export const isLook = (id) => Object.prototype.hasOwnProperty.call(LOOKS, id);
