// Destination marker for each look: not just a pin, but something from that
// world. All original drawings. The tip or base of each sits at the bottom
// centre of its box, which is where the marker is anchored on the map.

const svg = (body, w = 48, h = 56, cls = '') =>
  `<svg class="dest ${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${body}</svg>`;

// A pixel picture from rows of characters; `map` gives a colour for each.
function pixels(rows, map, px = 5) {
  let out = '';
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (map[ch]) out += `<rect x="${x * px}" y="${y * px}" width="${px}" height="${px}" fill="${map[ch]}"/>`; }));
  return svg(out, rows[0].length * px, rows.length * px);
}

const pin = (fill, edge, dot = '#fff') => svg(
  `<path d="M24 54C24 54 6 32 6 20a18 18 0 0 1 36 0c0 12-18 34-18 34z" fill="${fill}" stroke="${edge}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="24" cy="20" r="7" fill="${dot}"/>`);

const DEST = {
  normal: () => pin('#e53935', '#7f1d1d'),
  satellite: () => pin('#ff3d3d', '#ffffff'),

  block: () => pixels([
    '..XXXX..', '.XXXXXX.', 'XXXWWXXX', 'XXXWWXXX', '.XXXXXX.', '.XXXXXX.', '..XXXX..', '...DD...', '...DD...', '...DD...',
  ], { X: '#d93a2b', W: '#ffffff', D: '#6b2018' }, 5),

  la: () => svg( // a magenta waypoint: a beam of light over a diamond
    `<defs><linearGradient id="lab" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff2d95" stop-opacity="0.9"/><stop offset="1" stop-color="#ff2d95" stop-opacity="0"/></linearGradient></defs>
     <rect x="19" y="0" width="10" height="46" fill="url(#lab)"/>
     <ellipse cx="24" cy="51" rx="14" ry="4" fill="none" stroke="#ff2d95" stroke-width="2.5"/>
     <path d="M24 20 36 34 24 48 12 34z" fill="#ff2d95" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"/>
     <path d="M24 28 30 34 24 40 18 34z" fill="#ffffff"/>`, 48, 56, 'dest-pulse'),

  souls: () => svg( // a bonfire: a sword in the ashes, flames round it
    `<ellipse cx="24" cy="52" rx="17" ry="5" fill="#2a2520"/>
     <ellipse cx="24" cy="51" rx="12" ry="3" fill="#4a3f33"/>
     <circle cx="24" cy="34" r="20" fill="#ff8a2a" opacity="0.18"/>
     <g class="flame"><path d="M24 8C30 18 38 24 36 36c-1 8-7 12-12 12s-11-4-12-12c-1-8 6-12 8-20 2 3 3 5 4 4 0-3 0-6 0-12z" fill="#ff7a1c"/>
     <path d="M24 20c4 6 9 10 8 18-1 6-4 8-8 8s-7-2-8-8c-1-7 4-10 6-15 1 2 2 3 2 2z" fill="#ffc23a"/>
     <path d="M24 32c2 3 4 5 4 9 0 3-2 5-4 5s-4-2-4-5c0-4 3-5 4-9z" fill="#fff1b0"/></g>
     <rect x="22.8" y="14" width="2.4" height="36" fill="#cfc7b4" stroke="#3a342b" stroke-width="0.8"/>
     <rect x="17" y="30" width="14" height="2.6" fill="#cfc7b4" stroke="#3a342b" stroke-width="0.8"/>`, 48, 56, 'dest-flame'),

  cyber: () => svg( // a neon hexagon hologram over the spot
    `<path d="M24 4 41 14v20L24 44 7 34V14z" fill="rgba(0,240,255,0.14)" stroke="#00f0ff" stroke-width="3" stroke-linejoin="round"/>
     <path d="M24 14 33 19v10l-9 5-9-5V19z" fill="none" stroke="#ff2bd6" stroke-width="2.5"/>
     <circle cx="24" cy="24" r="3.5" fill="#fcee09"/>
     <path d="M24 44v10" stroke="#00f0ff" stroke-width="3"/><ellipse cx="24" cy="54" rx="9" ry="2.5" fill="none" stroke="#00f0ff" stroke-width="2"/>`, 48, 58, 'dest-neon'),

  west: () => svg( // X marks the spot
    `<circle cx="28" cy="28" r="22" fill="#e9d5a3" stroke="#7a5a2b" stroke-width="2.5" stroke-dasharray="5 3"/>
     <path d="M16 16 40 40M40 16 16 40" stroke="#a32419" stroke-width="7" stroke-linecap="round"/>
     <path d="M16 16 40 40M40 16 16 40" stroke="#d6483a" stroke-width="3" stroke-linecap="round"/>`, 56, 56),

  kart: () => { // a chequered finish flag on a pole
    let cells = '';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) cells += `<rect x="${12 + x * 7}" y="${4 + y * 6}" width="7" height="6" fill="${(x + y) % 2 ? '#ffffff' : '#1b1b1f'}"/>`;
    return svg(`<rect x="8" y="2" width="4" height="52" rx="2" fill="#8d8d9c"/><circle cx="10" cy="3" r="3.5" fill="#ffd400"/>
      <g class="wave">${cells}<rect x="12" y="4" width="35" height="24" fill="none" stroke="#1b1b1f" stroke-width="1.5"/></g>`, 52, 56, 'dest-flag');
  },

  stellar: () => svg( // a beacon: amber light column over a cut-corner ring, with a teal core
    `<defs><linearGradient id="stb" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#f0a32a" stop-opacity="0.95"/><stop offset="1" stop-color="#f0a32a" stop-opacity="0"/></linearGradient></defs>
     <rect x="21" y="0" width="6" height="46" fill="url(#stb)"/>
     <path d="M24 52 10 48 10 44 24 48 38 44 38 48z" fill="#26323c"/>
     <path d="M16 20 32 20 40 28 40 36 32 44 16 44 8 36 8 28z" fill="#eef0ec" stroke="#26323c" stroke-width="2.5" stroke-linejoin="round"/>
     <path d="M17 25 31 25 35 29 35 35 31 39 17 39 13 35 13 29z" fill="none" stroke="#f0a32a" stroke-width="2.5" stroke-linejoin="round"/>
     <circle cx="24" cy="32" r="3.6" fill="#37d9cf"/>`, 48, 56, 'dest-pulse'),

  lego: () => svg( // a red brick with a yellow flag
    `<rect x="23" y="2" width="3" height="30" fill="#e8e8e0" stroke="#161616" stroke-width="1"/>
     <path d="M26 3h18l-5 6 5 6H26z" fill="#f2cd37" stroke="#161616" stroke-width="1.5" stroke-linejoin="round"/>
     <path d="M6 36 6 50 42 50 42 36z" fill="#c91a09" stroke="#161616" stroke-width="2" stroke-linejoin="round"/>
     <rect x="6" y="46" width="36" height="4" fill="#8f1206" opacity="0.6"/>
     <g fill="#e8402a" stroke="#161616" stroke-width="1.5"><rect x="10" y="31" width="12" height="7" rx="3"/><rect x="26" y="31" width="12" height="7" rx="3"/></g>`, 48, 54),
};

export function destinationHtml(look) {
  return (DEST[look] || DEST.normal)();
}
