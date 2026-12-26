// The app's own icons: one line-drawn set (24 px box, 2 px round strokes, original drawings) that takes the text
// colour, so it fits every look, day and night. Plus the turn arrows and lane arrows of the navigation banner.

const P = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  up: '<path d="M5 15l7-7 7 7"/>',
  reply: '<path d="M9.500 5.500 4 11l5.500 5.500M4.500 11H14a6 6 0 0 1 6 6v1.500"/>',
  heart: '<path d="M12 20s-7.500-4.600-7.500-10.200A4.200 4.200 0 0 1 12 7.200a4.200 4.200 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20z"/>',
  trash: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7M10.300 10.500v5.500M13.700 10.500v5.500"/>',
  down: '<path d="M5 9l7 7 7-7"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
  layers: '<path d="M12 3.5 21 8.5l-9 5-9-5z"/><path d="m4 13 8 4.5 8-4.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M18.7 5.3l-1.5 1.5M6.8 17.2l-1.5 1.5"/>',
  moon: '<path d="M20 14.2A8.2 8.2 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2z"/>',
  auto: '<circle cx="12" cy="12" r="8.2"/><path d="M12 3.8a8.2 8.2 0 0 1 0 16.4z" fill="currentColor"/>',
  friends: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.8 19.5c.5-3.6 3-5.6 6.2-5.6s5.700 2 6.200 5.600"/><path d="M15.500 5.300a3.400 3.400 0 0 1 0 6.400M17.800 14.500c1.900.8 3.100 2.500 3.400 5"/>',
  report: '<path d="M12 4 2.900 19.500h18.200z"/><path d="M12 10v4.300M12 17v.1"/>',
  locate: '<path d="M20.500 3.500 3.500 10.700l7.200 2.600 2.600 7.200z"/>',
  car: '<path d="M4 16v-3.600l2-5.200A2 2 0 0 1 7.900 6h8.200A2 2 0 0 1 18 7.200l2 5.200V16a1.200 1.200 0 0 1-1.200 1.200H5.200A1.200 1.200 0 0 1 4 16z"/><path d="M4.500 12h15M7.200 14.600h.6M16.200 14.600h.6M6.500 17.200V19M17.500 17.200V19"/>',
  transit: '<rect x="5.500" y="3.500" width="13" height="13.500" rx="3"/><path d="M5.500 11h13M9 14h.1M15 14h.1M8.500 17l-2 3.500M15.500 17l2 3.500"/>',
  bus: '<rect x="4.500" y="4" width="15" height="13" rx="2.500"/><path d="M4.500 11.500h15M8 14.300h.1M16 14.300h.1M7.500 17v2.500M16.500 17v2.500"/>',
  ferry: '<path d="M4 13.500h16l-2.500 4.500h-11zM7 13.500V8.500h10v5M12 8.500V4.500"/><path d="M3 21c1.500 0 1.500-1 3-1s1.500 1 3 1 1.500-1 3-1 1.500 1 3 1 1.500-1 3-1 1.500 1 3 1"/>',
  plane: '<path d="M10.500 13.500 3.500 11l1-1.500 7 .5L16 5.200c1-1 2.600-1.200 3.100-.6s.4 2.100-.6 3.100L13.700 12l.6 7-1.500 1-2.300-6.500z"/>',
  bike: '<circle cx="6" cy="16" r="3.700"/><circle cx="18" cy="16" r="3.700"/><path d="M6 16l3.500-7h5.500l3 7M9.500 9 12 16l3-7M8 6.500h2.500M14 6h2"/>',
  walk: '<circle cx="13" cy="4.700" r="1.700"/><path d="m9 21 2.500-6-2-2.500 1.300-5 3.200 1 1.500 2.500 2.500 1M7 11.500l1-3 2.800-1M11.500 15l3 2 1 4"/>',
  fuel: '<path d="M5 20.500V5.500A1.500 1.500 0 0 1 6.500 4h6A1.500 1.500 0 0 1 14 5.500v15M3.500 20.500h12M5 10.500h9"/><path d="M14 12.500h1.500A1.500 1.500 0 0 1 17 14v2.500a1.500 1.500 0 0 0 3 0V9.500l-3-3"/>',
  charging: '<path d="M13 2.800 5 13.500h6l-1 7.700 8-10.700h-6z"/>',
  parking: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M10 16.500v-9h3a2.700 2.700 0 0 1 0 5.400h-3"/>',
  supermarket: '<path d="M3 4.500h2.300l2.200 10.800h10l2-7.800H6"/><circle cx="9" cy="19" r="1.300"/><circle cx="16.500" cy="19" r="1.300"/>',
  restaurant: '<path d="M7 3.500v17M4.500 3.500V8a2.500 2.500 0 0 0 5 0V3.500M17 20.500v-6.500M17 14c-2 0-3-1.500-3-4.500 0-3.500 1.500-6 3-6z"/>',
  cafe: '<path d="M5 9h12v5.500a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM17 10.500h1.200a2.300 2.300 0 0 1 0 4.600H17M8.500 3.500v2.500M13 3.500v2.500"/>',
  pharmacy: '<path d="M9.500 4h5v5.500H20v5h-5.500V20h-5v-5.500H4v-5h5.500z"/>',
  atm: '<rect x="3" y="5.500" width="18" height="13" rx="2.500"/><path d="M3 10h18M6.500 14.500h4"/>',
  toilets: '<circle cx="7.500" cy="5" r="1.700"/><circle cx="16.500" cy="5" r="1.700"/><path d="M5.500 9h4v5.500h-1V20h-2v-5.500h-1zM16.500 9l-3 6.500h2V20h2v-4.500h2z"/>',
  hotel: '<path d="M3 19V6M3 16h18v3M21 16v-2.500a3 3 0 0 0-3-3h-7V16"/><circle cx="7" cy="11.700" r="1.800"/>',
  rest_area: '<path d="M8 20v-4M8 16c-3 0-4.500-1.700-4.500-4S5.500 4 8 4s4.500 5.700 4.500 8S11 16 8 16zM13.500 15h7.500M14.500 15v5M20 15v5M12.500 18h9"/>',
  home: '<path d="M4 11 12 4l8 7M6 9.500V20h12V9.500M10 20v-5.500h4V20"/>',
  work: '<rect x="3.500" y="7.500" width="17" height="12" rx="2.500"/><path d="M9 7.500V5.700A1.700 1.700 0 0 1 10.700 4h2.600A1.700 1.700 0 0 1 15 5.700v1.800M3.500 12.500h17"/>',
  star: '<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1.100 5.900L12 16.800l-5.300 2.900 1.100-5.900-4.300-4.100 5.900-.8z"/>',
  starred: '<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1.100 5.900L12 16.800l-5.300 2.900 1.100-5.900-4.300-4.100 5.900-.8z" fill="currentColor"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5.300l3.300 2"/>',
  phone: '<path d="M6 3.500h3l1.500 4-2 1.600a12 12 0 0 0 6.400 6.400l1.600-2 4 1.500v3a2.500 2.500 0 0 1-2.700 2.500A16 16 0 0 1 3.500 6.200 2.500 2.500 0 0 1 6 3.500z"/>',
  globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17"/>',
  share: '<path d="M12 15V3.500M8 7l4-3.500L16 7M6 11H5v9.500h14V11h-1"/>',
  directions: '<path d="M12 2.800 21.200 12 12 21.200 2.800 12z"/><path d="M9.200 14.500v-3h5M12.300 9l2.500 2.500-2.500 2.500"/>',
  volume: '<path d="M4 9.500v5h3.500l4.500 4v-13l-4.500 4zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/>',
  bell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4"/>',
  battery: '<rect x="3" y="8" width="15.500" height="9" rx="2"/><path d="M21 11v3M6.500 11v3M9.500 11v3"/>',
  mute: '<path d="M4 9.500v5h3.500l4.500 4v-13l-4.500 4zM16 9.500l5 5M21 9.500l-5 5"/>',
  flag: '<path d="M6 21V4M6 4.500c4-2 7 2 12 0v9c-5 2-8-2-12 0"/>',
  rally: '<path d="M5 21V4h14v9H5"/><path d="M5 4h4.700v4.500H5zM14.300 4H19v4.500h-4.700zM9.700 8.500h4.600V13H9.700z" fill="currentColor" stroke="none"/>',
  pin: '<path d="M12 21s-6.800-6.700-6.800-11.500a6.800 6.800 0 0 1 13.600 0C18.800 14.300 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.300"/>',
  map: '<path d="M3.500 6.500 9 4l6 2.500L20.500 4v13.500L15 20l-6-2.500L3.500 20zM9 4v13.500M15 6.500V20"/>',
  download: '<path d="M12 4v11M7.500 11l4.500 4.500 4.500-4.500M4.500 19.500h15"/>',
  device: '<rect x="6.500" y="3" width="11" height="18" rx="2.700"/><path d="M11 18h2"/>',
  info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11.200v5M12 7.900v.1"/>',
  'route-overview': '<circle cx="6" cy="18.500" r="2.300"/><circle cx="18" cy="5.500" r="2.300"/><path d="M8.300 18.500H15a3.300 3.300 0 0 0 0-6.600H9a3.200 3.200 0 0 1 0-6.400h6.700"/>',
  meet: '<circle cx="12" cy="12" r="2.6"/><path d="M12 2.500v4.300M10 5l2 1.800L14 5M12 21.500v-4.300M10 19l2-1.800 2 1.800M2.500 12h4.300M5 10l1.800 2L5 14M21.500 12h-4.300M19 10l-1.800 2 1.800 2"/>',
  send: '<path d="M20.500 3.500 3.500 10.200l7 3.300 3.300 7zM10.500 13.500l4-4"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c.7-4 3.500-6 7.500-6s6.800 2 7.500 6"/>',
  chat: '<path d="M5 4.500h14A1.500 1.500 0 0 1 20.500 6v9a1.500 1.500 0 0 1-1.500 1.500h-7L7 20.500v-4H5A1.500 1.500 0 0 1 3.500 15V6A1.500 1.500 0 0 1 5 4.500z"/>',
  crown: '<path d="M4 18.500 3 7.500l5 4 4-6.500 4 6.500 5-4-1 11z"/>',
  end: '<path d="M6 6l12 12M18 6 6 18"/>',
};

export const hasIcon = (name) => Object.hasOwn(P, name);
export const icon = (name, size = 24, cls = '') =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.pin}</svg>`;

// A kind of place (js/poicats.js): our own icon when there is one, else the emoji the catalogue has.
export const kindIcon = (id, emoji, size = 20) => (hasIcon(id) ? icon(id, size) : `<span class="emo">${emoji || ''}</span>`);

const MODE_ICON = { car: 'car', transit: 'transit', bike: 'bike', foot: 'walk' };
export const modeIcon = (mode, size = 24) => icon(MODE_ICON[mode] || 'pin', size);
export function vehicleIcon(mode, size = 24) {
  const m = String(mode || '').toUpperCase();
  return icon(m === 'WALK' ? 'walk' : m === 'BUS' || m === 'COACH' ? 'bus' : m === 'FERRY' ? 'ferry' : m === 'AIRPLANE' ? 'plane' : 'transit', size);
}

// ---------- Turn arrows ----------
// Drawn in a 48 px box, coming from the bottom. Left turns are the right ones mirrored.
const HEAD = (x, y, deg) => `<path d="M-7.500 6.500 0-2l7.500 8.500" transform="translate(${x} ${y}) rotate(${deg})"/>`;
const TURN = {
  straight: `<path d="M24 43V8"/>${HEAD(24, 8, 0)}`,
  slight: `<path d="M18 43V28c0-3 1-5 3-7L33 9"/>${HEAD(34, 8, 45)}`,
  turn: `<path d="M15 43V25a7 7 0 0 1 7-7h16"/>${HEAD(39, 18, 90)}`,
  sharp: `<path d="M15 43V17a5 5 0 0 1 8.500-3.500L36 27"/>${HEAD(37, 28, 135)}`,
  uturn: `<path d="M35 43V19a10.500 10.500 0 0 0-21 0v14"/>${HEAD(14, 34, 180)}`,
  fork: `<path d="M24 43V31M24 31c0-7 10-8 10-21"/><path d="M24 31c0-7-10-8-10-19" opacity=".35"/>${HEAD(34, 9, 0)}`,
  merge: `<path d="M24 43V8"/><path d="M36 41c0-9-12-8-12-18" opacity=".45"/>${HEAD(24, 8, 0)}`,
  arrive: '<path d="M24 44S11 31 11 20a13 13 0 0 1 26 0c0 11-13 24-13 24z"/><circle cx="24" cy="20" r="4.500"/>',
};
const turnSvg = (body, size, mirror = false) =>
  `<svg class="turn" viewBox="0 0 48 48" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g${mirror ? ' transform="translate(48 0) scale(-1 1)"' : ''}>${body}</g></svg>`;

const ROUND = new Set(['roundabout', 'rotary', 'roundabout turn', 'exit roundabout', 'exit rotary']);
const norm = (d) => ((d % 360) + 360) % 360;

// The roundabout as you will drive it: the way round to your exit is solid, the rest faint, the exit's number inside.
function roundabout(step, after, size) {
  const m = step.maneuver, leftSide = step.driving_side === 'left';
  // Where the exit points, seen from the way you come in: 0 is straight on, 90 right.
  let out = null;
  if (after && ROUND.has(after.maneuver.type) && Number.isFinite(after.maneuver.bearing_after) && Number.isFinite(m.bearing_before)) out = norm(after.maneuver.bearing_after - m.bearing_before);
  if (out === null) out = { right: 90, 'slight right': 45, 'sharp right': 135, left: 270, 'slight left': 315, 'sharp left': 225, uturn: 180 }[m.modifier] ?? 0;
  const R = 10, cx = 24, cy = 22, rad = (d) => ((d - 90) * Math.PI) / 180;
  const at = (d, r) => [(cx + r * Math.cos(rad(d))).toFixed(1), (cy + r * Math.sin(rad(d))).toFixed(1)];
  const [ex, ey] = at(out, R), [tx, ty] = at(out, 20);
  // Entry is at the bottom (180). Right-hand traffic goes round counter-clockwise.
  const sweep = leftSide ? norm(out - 180) : norm(180 - out);
  const arc = sweep < 1 ? '' : `<path d="M24 32A${R} ${R} 0 ${sweep > 180 ? 1 : 0} ${leftSide ? 1 : 0} ${ex} ${ey}"/>`;
  const num = m.exit ? `<text x="24" y="26" text-anchor="middle" font-size="11" font-weight="800" fill="currentColor" stroke="none">${Number(m.exit)}</text>` : '';
  return turnSvg(`<circle cx="24" cy="22" r="${R}" opacity=".3"/><path d="M24 45V32"/>${arc}<path d="M${ex} ${ey}L${tx} ${ty}"/><g transform="translate(${tx} ${ty}) rotate(${out.toFixed(0)}) scale(.75)"><path d="M-7.500 6.500 0-2l7.500 8.500"/></g>${num}`, size);
}

// The arrow of an OSRM step; `after` is the step after it (a roundabout's exit).
export function turnIcon(step, after = null, size = 48) {
  const m = (step && step.maneuver) || {}, mod = m.modifier || 'straight';
  if (m.type === 'arrive') return turnSvg(TURN.arrive, size);
  if (m.type === 'depart') return turnSvg(TURN.straight, size);
  if (ROUND.has(m.type)) return roundabout(step, after, size);
  const left = mod.includes('left');
  if (mod === 'uturn') return turnSvg(TURN.uturn, size, step.driving_side === 'left');
  if (m.type === 'fork') return turnSvg(TURN.fork, size, left);
  if (m.type === 'merge') return turnSvg(TURN.merge, size, mod.includes('right'));
  const kind = mod.startsWith('slight') ? 'slight' : mod.startsWith('sharp') ? 'sharp' : mod === 'straight' ? 'straight' : 'turn';
  return turnSvg(TURN[kind], size, left);
}

// ---------- Lanes ----------
// The lanes at the turn ahead, left to right: the ones to be in are bright. Null when OpenStreetMap has none there
// or when every lane works (then there is nothing to choose).
export function lanesOf(step) {
  const l = step && step.intersections && step.intersections[0] && step.intersections[0].lanes;
  if (!Array.isArray(l) || l.length < 2 || l.length > 8 || l.every((x) => x.valid) || !l.some((x) => x.valid)) return null;
  return l;
}
const LANE = { none: 'straight', straight: 'straight', left: 'turn', right: 'turn', 'slight left': 'slight', 'slight right': 'slight', 'sharp left': 'sharp', 'sharp right': 'sharp', uturn: 'uturn' };
export function lanesHtml(step) {
  const lanes = lanesOf(step);
  if (!lanes) return '';
  const want = (step.maneuver.modifier || 'straight');
  return lanes.map((l) => {
    // A lane may allow several ways: draw the one you take, or its first.
    const ind = l.indications || [];
    const show = (l.valid && ind.find((x) => x === want)) || ind[0] || 'straight';
    return `<span class="lane${l.valid ? ' ok' : ''}">${turnSvg(TURN[LANE[show] || 'straight'], 26, show.includes('left'))}</span>`;
  }).join('');
}
