// The static speed index's tile format, shared by the builder (tools/speed-index/build.mjs) and
// the app (js/speedindex.js). Pure functions, no browser dependencies.
//
// The index is cut into web-mercator tiles at zoom 12 (about 10 x 7 km in central Europe), one
// JSON file each at <base>/12/<x>/<y>.json:
//
//   { "v": 1, "c": "AT", "w": [ [src, cls, fwd, bwd, x0, y0, dx1, dy1, dx2, dy2, ...], ... ] }
//
// - c: the country most of the tile's roads are in (for legal defaults when offline).
// - src: 0 = OpenStreetMap, 1 = GIP (Austrian authorities' road graph).
// - cls: index into CLASSES (the OSM highway class; GIP links use 'road').
// - fwd / bwd: limit in km/h along / against the drawn direction; 0 = not tagged, -1 = no limit
//   (maxspeed=none), -2 = tagged with something that is not a number (signals, variable), or a GIP
//   value that is not a signposted limit (see gipLimit).
// - coordinates in 1e-5 degrees (about 1 m): the first point relative to the tile's west/north
//   corner, then the difference to the point before. Each line is clipped to the tile plus a
//   margin, so a position near a tile's edge still finds its road in that one tile.

export const Z = 12;
export const VERSION = 1;
export const Q = 1e5;
export const MARGIN = 0.0006; // degrees (about 45-65 m) of road kept beyond each tile edge

export const CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential',
  'living_street', 'road', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'];
export const SRC_OSM = 0, SRC_GIP = 1;

// A GIP value as a limit. GIP's network export averages the limits along each link, so a link that is
// partly 50 and partly 100 can say 59 (the documentation calls only the separate "Max Speed" layer
// "ohne Mittelung auf die Links"). Austrian limits are multiples of 10 up to 130 (5 for walking pace);
// anything else is an average and becomes -2: a road whose limit GIP does not tell.
// 0 = nothing recorded (GIP writes -1 where cars may not drive, 3 as a placeholder).
// An average that happens to land on a multiple of 10 cannot be told apart here.
export function gipLimit(v) {
  const n = Number(v);
  if (n === -2) return -2;
  if (!Number.isFinite(n) || n < 5) return 0;
  return n === 5 || (n % 10 === 0 && n <= 130) ? n : -2;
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

// Decodes a tile into lines { src, cls, fwd, bwd, pts }.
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
    // Checked here too: tiles built or saved on a phone before the builder did it hold averages.
    const lim = a[0] === SRC_GIP ? gipLimit : (v) => v;
    if (pts.length > 1) lines.push({ src: a[0], cls: CLASSES[a[1]] || 'road', fwd: lim(a[2]), bwd: lim(a[3]), pts });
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
  return { id, tags, pts: line.pts, src: line.src };
}
