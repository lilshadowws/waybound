// The colours of the cursor: every look has its own (Settings, Map and display), kept on this phone.
// The first is the look's own. Each line: name, main colour, second colour, and now and then a tone the
// design would otherwise work out itself (js/locmark.js, js/kart.js).
const LOOKS = {
  normal: [['Blue', '#2563eb', '#ffffff'], ['Red', '#e02424', '#ffffff'], ['Pink', '#ec1f8e', '#ffffff'], ['Purple', '#8a2be2', '#ffffff'], ['Green', '#0a9f5b', '#ffffff'], ['Yellow', '#ffc400', '#1a1d24'], ['Orange', '#ff6a00', '#1a1d24'], ['Black', '#15181e', '#ffffff']],
  satellite: [['Blue', '#2f7bff', '#ffffff'], ['Red', '#ff2b2b', '#ffffff'], ['Pink', '#ff2fa0', '#ffffff'], ['Purple', '#9a35ff', '#ffffff'], ['Lime', '#a6f000', '#10130a'], ['Yellow', '#ffd60a', '#14120a'], ['Orange', '#ff7a00', '#160d04'], ['White', '#ffffff', '#12151b']],
  block: [['Blue', '#3f76e4', '#9ec3ff'], ['Red', '#d8281e', '#ffd84a'], ['Orange', '#ff7a1a', '#ffe9a8'], ['Yellow', '#ffcf1f', '#ffffff'], ['Pink', '#ff4fa8', '#ffffff'], ['Purple', '#8e3fe0', '#f0c4ff'], ['White', '#f4f4f4', '#e0362c'], ['Black', '#26222e', '#c86bff']],
  la: [['Green', '#2fd35f', '#06220f'], ['Blue', '#1f6bff', '#04102a'], ['Cyan', '#00c8f0', '#042028'], ['Purple', '#8a3cff', '#160530'], ['Yellow', '#ffd60a', '#1c1602'], ['Orange', '#ff6414', '#200b00'], ['White', '#ffffff', '#15161c'], ['Black', '#16171d', '#ffffff']],
  souls: [['Gold', '#d9a93b', '#2a2620', { hi: '#f0c860' }], ['Silver', '#e6ebf0', '#1c2740'], ['Red', '#cf1a1a', '#1c0d0b'], ['Orange', '#ff6a13', '#2a1208'], ['Green', '#0fa35c', '#0a2116'], ['Blue', '#2b5bff', '#0c1430'], ['Purple', '#8b46ff', '#1a0c33'], ['Black', '#1a191d', '#e8bb4a', { hi: '#3a3840' }]],
  cyber: [['Yellow', '#ffd21a', '#4af4ff', { hi: '#ffe55c' }], ['Orange', '#ff7a00', '#4af4ff'], ['Red', '#ff2436', '#ffffff'], ['Lime', '#a4ff00', '#ff3df0'], ['Green', '#00d98b', '#fcee09'], ['Blue', '#2962ff', '#fcee09'], ['Purple', '#9a3dff', '#b6ff00'], ['White', '#ffffff', '#ff2bd6']],
  west: [['Cream', '#efe3c8', '#1c130c', { shade: '#cdbb94', stains: ['#b9a679', '#a38d5c', '#8a7345'], fold: '#8f7b52' }], ['Red', '#d3202a', '#1c0a08'], ['Pink', '#e0307f', '#240a16'], ['Purple', '#7b3fe0', '#150a2c'], ['Blue', '#1f5fd0', '#08132a'], ['Turquoise', '#00a7a0', '#042422'], ['Green', '#1f9d50', '#08200f'], ['Black', '#211a14', '#f6ebd2']],
  kart: [['Red', '#e5202c', '#ffd21f'], ['Orange', '#ff7a00', '#1d4fff'], ['Green', '#12a84a', '#ffe14a'], ['Blue', '#1457ff', '#ffd21f'], ['Purple', '#7a2bf0', '#b6ff2e'], ['Pink', '#ff3fa4', '#5fe3ff'], ['White', '#ffffff', '#1d4fff', { trim: '#e5202c' }], ['Black', '#1b1c22', '#ff7a00', { trim: '#ffc21a' }]],
  lego: [['Yellow', '#f6c90e', '#ffd92e'], ['Red', '#d01012', '#f4f4f0'], ['Orange', '#ff7a14', '#ffffff'], ['Blue', '#0a55d0', '#f6c90e'], ['Purple', '#8a35c8', '#ffffff'], ['Pink', '#ff5fa8', '#ffffff'], ['White', '#f6f6f2', '#d01012'], ['Black', '#1b1d22', '#f6c90e']],
  stellar: [['White', '#f3f5f7', '#2f9cff', { shade: '#c9d1d8', hi: '#6fd0ff' }], ['Red', '#ff2e3d', '#ffe14a'], ['Pink', '#ff2fb0', '#8ff4ff'], ['Purple', '#a83cff', '#8ff4ff'], ['Lime', '#a8f000', '#ff2fb0'], ['Yellow', '#ffe11a', '#ff3b30'], ['Orange', '#ff7a1a', '#fff3b0'], ['Black', '#12151d', '#ff9a2e']],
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
