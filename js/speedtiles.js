// The static speed index's tile format, shared by the builder (tools/speed-index/build.mjs) and
// the app (js/speedindex.js). Pure functions, no browser dependencies.
//
// The index is cut into web-mercator tiles at zoom 12 (about 10 x 7 km in central Europe), one
// JSON file each at <base>/12/<x>/<y>.json:
//
//   { "v": 3, "c": "AT", "s": ["gip"], "w": [ [src, cls, fwd, bwd, x0, y0, dx1, dy1, dx2, dy2, ...], ... ] }
//
// - c: the country most of the tile's roads are in (for legal defaults when offline).
// - s: the official sources in this tile, ids of js/limitsources.js (before version 3 always GIP).
// - src: 0 = OpenStreetMap, 1 = the first source in s, 2 = the second, ...
//
// The files are gzipped (<y>.json.gz) when index.json says "gz": true. GitHub Pages limits a site to
// 1 GB as stored, and this makes them about four times smaller.
//
// - cls: index into CLASSES (the OSM highway class; official lines use 'road').
// - fwd / bwd: limit in km/h along / against the drawn direction; 0 = not tagged, -1 = no limit
//   (maxspeed=none), -2 = tagged with something that is not a number (signals, variable), or an
//   averaged GIP value (see averagedGipLimit).
// - coordinates in 1e-5 degrees (about 1 m): the first point relative to the tile's west/north
//   corner, then the difference to the point before. Each line is clipped to the tile plus a
//   margin, so a position near a tile's edge still finds its road in that one tile.

export const Z = 12;
export const VERSION = 3; // 2: GIP limits are exact, not averaged along a link (see averagedGipLimit); 3: any official source, see s
export const Q = 1e5;
export const MARGIN = 0.0006; // degrees (about 45-65 m) of road kept beyond each tile edge

export const CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential',
  'living_street', 'road', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'];
export const SRC_OSM = 0;

// A GIP limit as recorded in GIP's "Max Speed" layer: 10 to 130 in steps of 5, else 0 (unknown). The
// layer has a few typos (320, 4), and its 5 (walking pace) is a 30 or 50 street in OpenStreetMap
// almost every time, so it is not used either.
export function gipLimit(v) {
  const n = Number(v);
  return n >= 10 && n <= 130 && n % 5 === 0 ? n : 0;
}

// Tiles of version 1 were built from GIP's network layer, which averages the limits along each link: a
// link that is partly 50 and partly 100 can say 59. Compared with the Max Speed layer, its 60, 70 and
// 90 are mostly such averages too. Only values that hold up are kept; an average becomes -2 (tagged,
// but not a limit). Still needed for states saved on a phone before version 2.
const AVERAGED_OK = [10, 20, 30, 40, 50, 80, 100];
export function averagedGipLimit(v) {
  const n = Number(v);
  if (!(n > 5) && n !== -2) return 0;
  return AVERAGED_OK.includes(n) ? n : -2;
}

export const tileX = (lon, z = Z) => Math.floor(((lon + 180) / 360) * 2 ** z);
export const tileY = (lat, z = Z) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};
export const tileLon = (x, z = Z) => (x / 2 ** z) * 360 - 180;
export const tileLat = (y, z = Z) => {
  const n = Math.PI - (2 * Math.PI * y) / 2 ** z;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
};
// [west, south, east, north] of a tile.
export const tileBounds = (x, y, z = Z) => [tileLon(x, z), tileLat(y + 1, z), tileLon(x + 1, z), tileLat(y, z)];

// Encodes one line ([[lon, lat], ...]) for a tile.
export function encodeLine(src, cls, fwd, bwd, pts, x, y) {
  const [w, , , n] = tileBounds(x, y);
  const out = [src, Math.max(0, CLASSES.indexOf(cls)), fwd, bwd];
  let px = 0, py = 0;
  pts.forEach(([lon, lat], i) => {
    const qx = Math.round((lon - w) * Q), qy = Math.round((n - lat) * Q);
    if (i === 0) out.push(qx, qy); else out.push(qx - px, qy - py);
    px = qx; py = qy;
  });
  return out;
}

// Decodes a tile into lines { src, official, cls, fwd, bwd, pts }; official: the source's id, null for OpenStreetMap.
export function decodeTile(json, x, y) {
  const [w, , , n] = tileBounds(x, y);
  const lines = [];
  for (const a of json.w || []) {
    const pts = [];
    let qx = 0, qy = 0;
    for (let i = 4; i + 1 < a.length; i += 2) {
      qx += a[i]; qy += a[i + 1];
      pts.push([w + qx / Q, n - qy / Q]);
    }
    const official = a[0] === SRC_OSM ? null : ((json.s || ['gip'])[a[0] - 1] || 'gip');
    const lim = official && !(json.v >= 2) ? averagedGipLimit : (v) => v;
    if (pts.length > 1) lines.push({ src: a[0], official, cls: CLASSES[a[1]] || 'road', fwd: lim(a[2]), bwd: lim(a[3]), pts });
  }
  return lines;
}

// A decoded line as the OSM-like way the limit matcher works with.
export function toWay(line, id) {
  const tags = { highway: line.cls };
  const v = (k) => (k === -1 ? 'none' : (k === -2 ? 'variable' : String(k)));
  if (line.fwd === line.bwd) { if (line.fwd) tags.maxspeed = v(line.fwd); }
  else {
    if (line.fwd) tags['maxspeed:forward'] = v(line.fwd);
    if (line.bwd) tags['maxspeed:backward'] = v(line.bwd);
  }
  return { id, tags, pts: line.pts, src: line.src, official: line.official || null };
}
