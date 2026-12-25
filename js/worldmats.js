// Materials and light of the 3D scenery, per look: roofs, bark, leaves, lamps,
// signs. One colour and one surface pattern per material name (js/mesh.js,
// MAT_KEYS); night colours are derived, lights keep shining.
import { MAT_KEYS } from './mesh.js';

// Surface patterns, drawn by the shader in js/scenery.js.
export const SURF = { plain: 0, tiles: 1, shingle: 2, slate: 3, seam: 4, light: 5, leaf: 6, gravel: 7, check: 8, block: 9, sign: 10, spots: 11, holo: 12, bricks: 13, stud: 14 };

const BASE = {
  roof: ['#b5573c', 'tiles'], roofb: ['#6b7480', 'slate'], roofc: ['#8a5a48', 'tiles'], roofd: ['#6f7f78', 'seam'],
  flat: ['#b9b5ab', 'gravel'], flatb: ['#8f9296', 'seam'], trim: ['#e6e0d3'], trimb: ['#cbbfa9'], wall: ['#d9cfbd'], wallb: ['#b98d72', 'bricks'],
  stone: ['#a8a294', 'block'], metal: ['#8c9298'], dark: ['#34363b'], glass: ['#8fb4cc'], solar: ['#22355c', 'holo'],
  leaf: ['#5d8f42', 'leaf'], leafb: ['#74a552', 'leaf'], leafc: ['#8fb35e', 'leaf'], trunk: ['#75583c', 'shingle'], bloom: ['#e2607f'], bloomb: ['#f3d25a'],
  lamp: ['#ffe2a6', 'light'], glow: ['#ffb84a', 'light'], glowb: ['#ff8a3a', 'light'], glowc: ['#ffd98a', 'light'],
  red: ['#c8392e'], blue: ['#2d62b8'], yellow: ['#f0c02e'], green: ['#3a9a4a'], white: ['#f2f0ea'], sign: ['#f2f0ea', 'sign'], rock: ['#8d877b'],
};

// Sun: where the light comes from (degrees clockwise from north, degrees above
// the horizon). shadow: strength; tint of shaded sides; night: glow strength of
// lamps and of the light falling out of the houses.
const LOOK = {
  block: {
    mats: { leaf: ['#4f8f2f', 'block'], leafb: ['#5fa03a', 'block'], leafc: ['#6cae46', 'block'], trunk: ['#6d5334', 'shingle'], bloom: ['#e08a1e'], lamp: ['#ffdf8a', 'light'], dark: ['#3a3a3a'], stone: ['#8c8c8c', 'block'] },
    sun: [235, 48], shadow: 0.34, night: { lamp: 1, house: 0.35, houseCol: ['#ffb45a'] },
  },
  normal: {
    mats: { roof: ['#dcb09c', 'tiles'], roofb: ['#bcc3ca', 'slate'], flat: ['#dad6ce'], flatb: ['#cfd2d4'], trim: ['#e9e4da'], wall: ['#e8decf'], wallb: ['#c79a80'], leaf: ['#9cc98a', 'leaf'], leafb: ['#aed69a', 'leaf'], leafc: ['#bfe0a8', 'leaf'], metal: ['#aab0b6'] },
    sun: [225, 50], shadow: 0.16, night: { lamp: 0.6, house: 0.16, houseCol: ['#ffcf8a'] },
  },
  la: {
    mats: { roof: ['#c1603c', 'tiles'], roofb: ['#9c8f82', 'shingle'], flat: ['#c0b7a4', 'gravel'], flatb: ['#aeb0ae', 'seam'], trim: ['#e9dfca'], trimb: ['#c98f6c'], wall: ['#ead9bd'], wallb: ['#c9ae88', 'gravel'], leaf: ['#5f8a3e', 'leaf'], leafb: ['#79a34a', 'leaf'], leafc: ['#93a850', 'leaf'], trunk: ['#8f7355', 'shingle'], metal: ['#a7acae'], lamp: ['#ffd18a', 'light'], glow: ['#ff5a8a', 'light'], glowc: ['#4ae0ff', 'light'], bloom: ['#e0457f'], sign: ['#f5efe2', 'sign'] },
    sun: [232, 42], shadow: 0.3, night: { lamp: 1.1, house: 0.3, houseCol: ['#ffb066', '#ff6a9a', '#ffcf8a', '#58d6ff'] },
  },
  souls: {
    mats: { roof: ['#7b828a', 'slate'], roofb: ['#8a7a64', 'slate'], roofc: ['#94664a', 'tiles'], roofd: ['#8b8a7c', 'seam'], flat: ['#9b927c', 'block'], flatb: ['#6b665b', 'block'], trim: ['#b0a78f', 'block'], trimb: ['#958c77', 'block'], wall: ['#a1987f', 'block'], wallb: ['#8a816c', 'block'], stone: ['#aaa189', 'block'], metal: ['#c9a24a'], dark: ['#2e2a24'], leaf: ['#5f6a42', 'leaf'], leafb: ['#74703f', 'leaf'], leafc: ['#e0b548', 'leaf'], trunk: ['#5a4a39', 'shingle'], lamp: ['#ff9a34', 'light'], glow: ['#ffb84d', 'light'], glowb: ['#ffd46a', 'light'], glowc: ['#ffe39a', 'light'], rock: ['#827b6b'], sign: ['#6e1f1c', 'plain'] },
    sun: [248, 34], shadow: 0.36, night: { lamp: 1.3, house: 0.34, houseCol: ['#ff9a3c', '#ffb85a'] },
  },
  cyber: {
    mats: { roof: ['#3a3f58', 'seam'], roofb: ['#4a4468', 'seam'], roofc: ['#5a3f55', 'seam'], roofd: ['#30415c', 'seam'], flat: ['#474a63', 'gravel'], flatb: ['#3c4058', 'seam'], trim: ['#5d6180'], trimb: ['#6c5a7c'], wall: ['#565a78', 'block'], wallb: ['#454966', 'block'], stone: ['#5a5e78', 'block'], metal: ['#6f748c'], dark: ['#171926'], leaf: ['#2fe0b8', 'holo'], leafb: ['#ff4fb0', 'holo'], leafc: ['#3f8f7a', 'leaf'], trunk: ['#4a4658'], lamp: ['#8ff0ff', 'light'], glow: ['#ff2fa0', 'light'], glowb: ['#00e5ff', 'light'], glowc: ['#ffe14a', 'light'], sign: ['#ff2fa0', 'sign'], solar: ['#1f3f7a', 'holo'], white: ['#c8cce0'], red: ['#ff3a4a', 'light'] },
    sun: [240, 40], shadow: 0.4, night: { lamp: 1.5, house: 1, houseCol: ['#ff2fa0', '#00d8ff', '#ffc24a', '#8a5bff'] }, dusk: 0.42,
  },
  west: {
    mats: { roof: ['#7c5f45', 'shingle'], roofb: ['#66625a', 'shingle'], roofc: ['#9a9488', 'seam'], roofd: ['#7a5a44', 'shingle'], flat: ['#8d7657', 'shingle'], flatb: ['#857a66', 'seam'], trim: ['#e6dabd'], trimb: ['#b5835f', 'bricks'], wall: ['#b8a07a', 'shingle'], wallb: ['#8d7a62', 'shingle'], stone: ['#a59c88', 'block'], metal: ['#7d776c'], dark: ['#3a2d22'], leaf: ['#5f7443', 'leaf'], leafb: ['#7f8a55', 'leaf'], leafc: ['#6f8a4e', 'seam'], trunk: ['#7a5b3c', 'shingle'], glass: ['#93a6a4'], white: ['#eadfc6'], lamp: ['#ffb95a', 'light'], rock: ['#a58e6e'] },
    sun: [252, 32], shadow: 0.32, night: { lamp: 1.1, house: 0.38, houseCol: ['#ffb052', '#ffc878'] },
  },
  kart: {
    mats: { roof: ['#ec3b2c', 'plain'], roofb: ['#2f78f0', 'plain'], roofc: ['#2fb84a', 'plain'], roofd: ['#ffb21e', 'plain'], flat: ['#efd9a6', 'gravel'], flatb: ['#ffcf5a'], trim: ['#ffffff'], trimb: ['#ffd23a'], wall: ['#f7ecd0', 'block'], wallb: ['#f2b88a', 'bricks'], stone: ['#d9cfe6', 'block'], metal: ['#b8bdd0'], dark: ['#2a2a38'], glass: ['#ffd84a', 'plain'], leaf: ['#34b233', 'spots'], leafb: ['#63cf45', 'plain'], leafc: ['#8fdc4a'], trunk: ['#a56a3a', 'shingle'], bloom: ['#ff5a9a'], bloomb: ['#ffe14a'], glow: ['#ffffff', 'light'], glowc: ['#7fe9ff', 'light'], glowb: ['#ff9ad0', 'light'], lamp: ['#fff2b0', 'light'], sign: ['#ffffff', 'check'], red: ['#ec3b2c'], blue: ['#2f78f0'], yellow: ['#ffd23a'], green: ['#23b04a'] },
    sun: [225, 55], shadow: 0.26, night: { lamp: 1.2, house: 0.5, houseCol: ['#ffd24a', '#ff7ab0', '#6fdcff'] },
  },
  lego: { // roofs: studded plates in the classic colours
    mats: { roof: ['#c91a09', 'stud'], roofb: ['#0a63c4', 'stud'], roofc: ['#2b8a4a', 'stud'], roofd: ['#f2cd37', 'stud'], flat: ['#a0a5a9', 'stud'], flatb: ['#f4f4ee', 'stud'], wall: ['#d9bb7b', 'stud'], leaf: ['#237841', 'plain'], leafb: ['#2f9a50', 'plain'], trunk: ['#7a4a2a', 'plain'], dark: ['#3b3f45'], lamp: ['#fff0a8', 'light'], red: ['#c91a09'], blue: ['#0055bf'], yellow: ['#f2cd37'], green: ['#237841'], white: ['#f4f4f0'], stone: ['#9ba19d', 'plain'], metal: ['#a0a5a9'] },
    sun: [228, 50], shadow: 0.3, night: { lamp: 1, house: 0.4, houseCol: ['#ffd27a'] },
  },
  stellar: {
    mats: { roof: ['#1c2a4a', 'plain'], roofb: ['#1e2d50', 'plain'], roofc: ['#203054', 'plain'], roofd: ['#1a2744', 'plain'], flat: ['#1b2847', 'plain'], flatb: ['#1e2d4f', 'plain'], trim: ['#2e4674'], trimb: ['#2a406c'], wall: ['#24375f', 'plain'], wallb: ['#2a4070', 'plain'], stone: ['#33507f', 'block'], metal: ['#4a6a9c'], dark: ['#111a30'], glass: ['#8fc9f2'], leaf: ['#5f86b8', 'leaf'], leafb: ['#6f9ac6', 'leaf'], leafc: ['#7fb0d0', 'leaf'], trunk: ['#33507f'], bloom: ['#8fd0e8'], bloomb: ['#ffa040'], glow: ['#9fd8ff', 'light'], glowb: ['#6fb8ee', 'light'], glowc: ['#ff9a3a', 'light'], lamp: ['#ffb060', 'light'], sign: ['#9fd8ff', 'sign'], solar: ['#1f3560', 'plain'], white: ['#dceeff'], rock: ['#3a5688', 'block'], red: ['#ff7a3a', 'light'] },
    sun: [240, 42], shadow: 0.38, night: { lamp: 1.1, house: 0.6, houseCol: ['#2f8fe8', '#4aa8ee', '#ffb43a'] }, dusk: 0.25,
  },
};

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export function worldOf(look, theme) {
  const L = LOOK[look];
  if (!L) return null;
  const night = theme === 'night', dark = night ? 0.4 : 1, tint = [0.74, 0.8, 1];
  const mats = new Float32Array(MAT_KEYS.length * 4);
  MAT_KEYS.forEach((k, i) => {
    const [hex, surf = 'plain'] = L.mats[k] || BASE[k], c = rgb(hex), s = SURF[surf];
    const lit = s === SURF.light || (s === SURF.sign && night);
    for (let j = 0; j < 3; j++) mats[i * 4 + j] = night && !lit ? c[j] * dark * tint[j] : c[j];
    mats[i * 4 + 3] = s;
  });
  const [az, alt] = L.sun, a = (az * Math.PI) / 180, h = (alt * Math.PI) / 180;
  return {
    mats, night, sun: [Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h)], azimuth: az, altitude: alt,
    shadow: night ? L.shadow * 0.55 : L.shadow, reach: Math.min(0.85, 0.75 / Math.tan(h)),
    glow: night ? 1 : L.dusk || 0, lamp: L.night.lamp, house: L.night.house, houseCol: L.night.houseCol.map(rgb), matKeys: MAT_KEYS,
  };
}
// Two roof colours and the trim, for the little menu pictures.
export const roofHex = (look) => ['roof', 'roofb', 'trim'].map((k) => ((LOOK[look] || LOOK.normal).mats[k] || BASE[k])[0]);
export const WORLD_LOOKS = Object.keys(LOOK);
