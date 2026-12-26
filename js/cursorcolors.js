// The colours of the cursor: every look has its own (Settings, Map and display), kept on this phone.
// The first is the look's own. Each line: name, main colour, second colour, and now and then a tone the
// design would otherwise work out itself, or does without (js/locmark.js, js/kart.js, js/minecart.js).
const LOOKS = {
  normal: [['Blue', '#2563eb', '#ffffff'], ['Red', '#e02424', '#ffffff'], ['Pink', '#ec1f8e', '#ffffff'], ['Purple', '#8a2be2', '#ffffff'], ['Green', '#0a9f5b', '#ffffff'], ['Yellow', '#ffc400', '#1a1d24'], ['Orange', '#ff6a00', '#1a1d24'], ['Black', '#15181e', '#ffffff']],
  satellite: [['Blue', '#2f7bff', '#ffffff'], ['Red', '#ff2b2b', '#ffffff'], ['Pink', '#ff2fa0', '#ffffff'], ['Purple', '#9a35ff', '#ffffff'], ['Lime', '#a6f000', '#10130a'], ['Yellow', '#ffd60a', '#14120a'], ['Orange', '#ff7a00', '#160d04'], ['White', '#ffffff', '#12151b']],
  la: [['Green', '#2fd35f', '#06220f'], ['Blue', '#1f6bff', '#04102a'], ['Cyan', '#00c8f0', '#042028'], ['Purple', '#8a3cff', '#160530'], ['Yellow', '#ffd60a', '#1c1602'], ['Orange', '#ff6414', '#200b00'], ['White', '#ffffff', '#15161c'], ['Black', '#16171d', '#ffffff']],

  // Blocks of minerals: the average colour of the block, its light edge, its darker pixels and its glint.
  block: [
    ['Diamond', '#71eee5', '#a9fbec', { tones: ['#1d9c97', '#35c9c0', '#62ebdd'], hi: '#f4fffe' }],
    ['Emerald', '#39ce63', '#80f2a4', { tones: ['#0a7a2f', '#12a546', '#2fce5c'], hi: '#e2ffec' }],
    ['Gold', '#f7d345', '#fff17e', { tones: ['#a85a0e', '#dd9b1d', '#f9d43e'], hi: '#fffff2' }],
    ['Redstone', '#b61a05', '#f44c2d', { tones: ['#5e0a04', '#8f1206', '#c81f0d'], hi: '#ffb7a2' }],
    ['Lapis', '#1f458d', '#4b7fe6', { tones: ['#0d2263', '#16378f', '#2450b4'], hi: '#bcd4ff' }],
    ['Amethyst', '#8c68c2', '#c39cf2', { tones: ['#4a2d86', '#6d47ad', '#9268cf'], hi: '#f3e2ff' }],
    ['Copper', '#c26d52', '#efa07d', { tones: ['#7f3a25', '#a85536', '#cb7350'], hi: '#ffe2cf' }],
    ['Quartz', '#ece6df', '#fbf8f4', { tones: ['#b3a99d', '#d5ccc1', '#efe9e2'], hi: '#ffffff' }],
  ],
  // Suits of armour: the metal, then the cloth or the glow inside it; hi are the engravings, rim the edge under it.
  souls: [
    ['Gold', '#d9a93b', '#2a2620', { hi: '#f0c860' }],
    ['Elite knight', '#d3dbe4', '#1f4aa8', { hi: '#ffffff', rim: '#1f4aa8' }],
    ['Abyss', '#2a74dc', '#262d39', { hi: '#a9bccf', rim: '#b4c0cc' }],
    ['Black iron', '#1f1d21', '#e02a2a', { hi: '#f0c24e', rim: '#d9a63a' }],
    ['Crimson', '#c4142a', '#230c0d', { hi: '#f0c24e', rim: '#230c0d' }],
    ['Ember', '#ff6a13', '#2a1712', { hi: '#ffc46a', rim: '#2a1712' }],
    ['Moonlight', '#2fc9bb', '#0c2f3f', { hi: '#e6fffb', rim: '#0c2f3f' }],
    ['Hex', '#7d3ff0', '#150c26', { hi: '#cdb0ff', rim: '#150c26' }],
  ],
  // The colours of the gangs and companies of the city.
  cyber: [
    ['Yellow', '#ffd21a', '#4af4ff', { hi: '#ffe55c' }],
    ['Red', '#e0162b', '#ffffff', { hi: '#ff5a66' }],
    ['Blue', '#2456e8', '#ff3040', { hi: '#ffffff' }],
    ['Pink', '#ff2fa6', '#8f4dff', { hi: '#ff9ad6' }],
    ['Teal', '#0fbfae', '#ff2d3a', { hi: '#8ffff0' }],
    ['Gold', '#d08a1c', '#e0162b', { hi: '#ffe39a' }],
    ['Green', '#54f03a', '#0f1413', { hi: '#c9ffb8' }],
    ['Black', '#1e2026', '#ff1f2e', { hi: '#8e96a4', rim: '#a3abb8' }],
  ],
  // The coats of the horses: body, outline, mane and tail.
  west: [
    ['Cream', '#efe3c8', '#1c130c', { shade: '#cdbb94', stains: ['#b9a679', '#a38d5c', '#8a7345'], fold: '#8f7b52' }],
    ['Palomino', '#dda045', '#1c130c', { shade: '#c0822d', stains: ['#e9b867', '#efc67e', '#b0742a'], mane: '#fff1d6' }],
    ['Buckskin', '#cfae72', '#1c130c', { shade: '#b08d50', stains: ['#dcc08c', '#a07e44', '#8f6e3a'], mane: '#1c130c' }],
    ['Chestnut', '#b0441d', '#faeed8', { shade: '#8f3414', stains: ['#c4592c', '#d06f40', '#82300f'], mane: '#e9b06c' }],
    ['Blue roan', '#7f90a8', '#12141a', { shade: '#64748b', stains: ['#a9b7c9', '#c3cedb', '#4a566a'], mane: '#12141a' }],
    ['Silver dapple', '#5a3a26', '#efe6d6', { shade: '#462b1b', stains: ['#7d5538', '#8f6646', '#a37a58'], mane: '#ddd8d0' }],
    ['Raven black', '#1c1713', '#f3ead6', { shade: '#110d0a', stains: ['#2d2620', '#39302a', '#25201b'], mane: '#f3ead6' }],
    ['Appaloosa', '#f3eee3', '#1c130c', { shade: '#d9d1c1', stains: ['#d3c8b4', '#c4b79f', '#b3a58b'], mane: '#3a2417', spots: '#3a2417' }],
  ],
  // The karts of the drivers: body, engine and underside; the bumpers are white.
  kart: [
    ['Red', '#e5202c', '#1c4fe0'], ['Green', '#12a84a', '#1b3a9c'], ['Pink', '#ff6db4', '#ffd21f'], ['Yellow', '#ffd91a', '#7b2cc9'],
    ['Turquoise', '#1fc8bd', '#7cd0ff'], ['Blue', '#1f5dff', '#ffd21f'], ['Purple', '#4b2fc0', '#b06bff'], ['Black', '#1b1c22', '#c99a62'],
  ],
  // Bricks as they come out of the box, studs and all; the black and the white one wear the colours of two old space crews.
  lego: [
    ['Yellow', '#f6c90e', '#ffd92e'], ['Red', '#c91a09', '#dc3a24', { plate: '#05131d' }], ['Blue', '#0055bf', '#1f74dc', { plate: '#05131d' }], ['Orange', '#fe8a18', '#ffa142', { plate: '#05131d' }],
    ['Lime', '#bbe90b', '#cdf53e', { plate: '#05131d' }], ['Azure', '#36aebf', '#5cc6d5', { plate: '#05131d' }], ['White', '#f4f4f4', '#0055bf', { plate: '#05131d' }], ['Black', '#05131d', '#f2cd37', { plate: '#f2cd37' }],
  ],
  // Suits: the panels, then the lights or the stripe down the middle.
  stellar: [
    ['White', '#f3f5f7', '#2f9cff', { shade: '#c9d1d8', hi: '#6fd0ff' }],
    ['Green', '#4bd63a', '#14181d', { hi: '#e4ffd9' }],
    ['Orange', '#ff7a1a', '#14181d', { hi: '#ffe0b8' }],
    ['Red', '#e3202e', '#14181d', { hi: '#ffb3a8' }],
    ['Raven', '#24386b', '#38a8ff', { shade: '#161f3a', hi: '#c4e9ff', armour: '#d2dbe5' }],
    ['Yellow', '#ffe11a', '#14181d', { hi: '#ffffff' }],
    ['Purple', '#9d6cff', '#f4f0ff', { hi: '#e2d2ff' }],
    ['Black', '#1b1e26', '#ff8a1f', { shade: '#111319', hi: '#ffd166', armour: '#c9a24a' }],
  ],
};
export const CURSOR_COLOURS = Object.fromEntries(Object.entries(LOOKS).map(([look, list]) => [look, list.map(([name, main, second, more]) => ({ id: name.toLowerCase(), name, main, second, ...more }))]));

export function cursorColour(look, id) {
  const list = CURSOR_COLOURS[look] || CURSOR_COLOURS.normal;
  return list.find((c) => c.id === id) || list[0];
}

// The glow round the cursor, as 'r, g, b': its main colour, or the second one where that is black or white,
// or a grey that shows by day and night. Nothing for a look's own colour: css/app.css has that one.
export function cursorGlow(look, id) {
  const c = cursorColour(look, id);
  if (c === cursorColour(look)) return '';
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (([c.main, c.second].map(rgb).find((q) => Math.max(...q) - Math.min(...q) > 90)) || [138, 148, 166]).join(', ');
}
