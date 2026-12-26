// The "you are here" marker as a small 3D object standing on the map, one
// design per look (the Ashen Kingdom's is a golden arrowhead with a stone
// inlay, Brick Town's a studded brick, and so on). Every piece is a flat shape
// with a base and a top height, drawn as a fill-extrusion layer, so it turns
// with your heading and tilts with the map. Kart Circuit's kart and Block's mine
// cart are full 3D models with a layer of their own (js/model.js). All shapes
// are original art.
//
// Shapes are written in a unit space: +y is the way you face, the whole object
// spans about -1 to 1. It is scaled to a fixed size on screen. Each design
// takes a colour of js/cursorcolors.js: `main` for most of it, `second` for
// what sets it off, and now and then a tone of its own.
import { cursorColour } from './cursorcolors.js';
import { KART } from './kart.js';
import { MINECART } from './minecart.js';
import { modelLayer, modelPictures } from './model.js';
import { pictures, viewFrom } from './raster.js';
import earcut from '../vendor/earcut.js';

const SRC = 'wb-me', LAYER = 'wb-me-3d', FRONT = 'wb-me-front';
const SCREEN_HALF = 36; // CSS px from the middle to the tip

// ---- shape helpers -------------------------------------------------------------

const circle = (cx, cy, r, n = 24) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});
const rect = (cx, cy, w, h) => [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
// A straight bar of width w between two points.
const bar = ([x0, y0], [x1, y1], w) => {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
  return [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]];
};
const scaleAbout = (pts, k, cx = 0, cy = 0) => pts.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
// A piece: outer ring, optional holes, heights and colour.
const P = (ring, z0, z1, col, holes) => ({ ring, z0, z1, col, holes });
const ringOf = (cx, cy, rOut, rIn, z0, z1, col, n = 24) => P(circle(cx, cy, rOut, n), z0, z1, col, [circle(cx, cy, rIn, n).reverse()]);

// ---- rounding and wear ---------------------------------------------------------

// A small repeatable random source, so a worn cursor looks the same every time.
const rng = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const inPoly = ([x, y], poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
// Cut every corner back by `cut` (never more than 40% of an edge): a chamfer.
function chamfer(pts, cut) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
    const toward = (q) => { const dx = q[0] - b[0], dy = q[1] - b[1], l = Math.hypot(dx, dy) || 1, k = Math.min(cut, l * 0.4) / l; return [b[0] + dx * k, b[1] + dy * k]; };
    out.push(toward(a), toward(c));
  }
  return out;
}
// A chamfer smoothed once: round corners.
function round(pts, cut) {
  let r = chamfer(pts, cut);
  for (let k = 0; k < 1; k++) {
    const n = r.length, o = [];
    for (let i = 0; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    r = o;
  }
  return r;
}
// Chipped, uneven edge: more points along every edge, each nudged a little.
function rough(pts, amp, seed, seg = 0.1) {
  const r = rng(seed), out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(l / seg));
    for (let j = 0; j < k; j++) { const t = j / k; out.push([a[0] + (b[0] - a[0]) * t + (r() - 0.5) * amp, a[1] + (b[1] - a[1]) * t + (r() - 0.5) * amp]); }
  }
  return out;
}
// The part of a polygon with x >= 0 (the right half), for two-tone shading.
function rightHalf(poly) {
  const out = [], n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], ain = a[0] >= 0, bin = b[0] >= 0;
    if (ain) out.push(a);
    if (ain !== bin) { const t = a[0] / (a[0] - b[0]); out.push([0, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
// Stains and scuffs: small ragged blobs strewn inside a shape (never across its edge).
function scuffs(poly, n, seed, rMin, rMax, z0, z1, cols) {
  const r = rng(seed), xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), out = [];
  for (let tries = 0; out.length < n && tries < n * 40; tries++) {
    const cx = x0 + r() * (x1 - x0), cy = y0 + r() * (y1 - y0), rad = rMin + r() * (rMax - rMin), k = 5 + Math.floor(r() * 3), a0 = r() * 6.28;
    const blob = Array.from({ length: k }, (_, i) => { const a = a0 + (i / k) * 6.28, rr = rad * (0.55 + r() * 0.9); return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * (0.6 + r() * 0.6)]; });
    if (blob.every((q) => inPoly(q, poly))) out.push(P(blob, z0, z1 + r() * 0.012, cols[Math.floor(r() * cols.length)]));
  }
  return out;
}
// Scratches: thin bars laid at an angle, ends kept inside the shape.
function scratches(poly, n, seed, len, w, z0, z1, col) {
  const r = rng(seed), xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), out = [];
  for (let tries = 0; out.length < n && tries < n * 60; tries++) {
    const a = [x0 + r() * (x1 - x0), y0 + r() * (y1 - y0)], ang = -0.5 + r() * 1.0 + (r() < 0.5 ? 0 : Math.PI / 2), l = len * (0.5 + r()), b = [a[0] + Math.cos(ang) * l, a[1] + Math.sin(ang) * l];
    if (inPoly(a, poly) && inPoly(b, poly) && inPoly([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], poly)) out.push(P(bar(a, b, w * (0.7 + r() * 0.6)), z0, z1, col));
  }
  return out;
}
// A bar with rounded ends.
function capsule(a, b, w, seg = 5) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), pts = [];
  for (let i = 0; i <= seg; i++) { const t = ang + Math.PI / 2 + (i / seg) * Math.PI; pts.push([b[0] + Math.cos(t) * w / 2, b[1] + Math.sin(t) * w / 2]); }
  for (let i = 0; i <= seg; i++) { const t = ang - Math.PI / 2 + (i / seg) * Math.PI; pts.push([a[0] + Math.cos(t) * w / 2, a[1] + Math.sin(t) * w / 2]); }
  return pts;
}

// A five or six pointed star whose forward point is the longest.
function star(points, rOut, rIn, long = 1) {
  const out = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2;
    const r = i % 2 ? rIn : rOut * (i === 0 ? long : 1);
    out.push([Math.sin(a) * r, Math.cos(a) * r]);
  }
  return out;
}

// ---- the designs ---------------------------------------------------------------

// A colour moved towards another: k 0 leaves it, 1 replaces it.
const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const lighter = (c, k = 0.35) => mix(c, '#ffffff', k), darker = (c, k = 0.2) => mix(c, '#000000', k);

function arrowhead({ main: GOLD, second: DARK, hi: GOLD_HI = lighter(GOLD), rim }) { // Ashen Kingdom: cracked gold frame round a dark stone inlay, in its other colours with an edge under it
  const outer = [[0, 1], [-0.74, -0.98], [-0.52, -0.78], [-0.3, -0.66], [-0.1, -0.6], [0, -0.86], [0.1, -0.6], [0.3, -0.66], [0.52, -0.78], [0.74, -0.98]];
  const inlay = scaleAbout(outer, 0.68, 0, -0.1);
  return [
    ...(rim ? [P([[0, 1.15], [-0.89, -1.13], [-0.52, -0.9], [-0.3, -0.78], [-0.16, -0.75], [0, -1.02], [0.16, -0.75], [0.3, -0.78], [0.52, -0.9], [0.89, -1.13]], 0, 0.14, rim)] : []),
    P(outer, 0, 0.34, GOLD, [inlay.slice().reverse()]),
    P(inlay, 0.01, 0.16, DARK),
    P(rect(0, 0.4, 0.07, 1.0), 0.16, 0.3, GOLD_HI), // spine
    P(rect(0, -0.2, 0.82, 0.07), 0.16, 0.28, GOLD_HI), // crossbar
    P(rect(0, -0.46, 0.07, 0.5), 0.16, 0.28, GOLD_HI), // stem
    ringOf(0, -0.2, 0.2, 0.13, 0.16, 0.4, GOLD),
    P(circle(0, -0.2, 0.13), 0.01, 0.2, DARK),
  ];
}

function chevron({ main, second }) { // classic navigation arrowhead, also Los Santos' small one
  const a = [[0, 1], [-0.74, -0.92], [0, -0.5], [0.74, -0.92]];
  return [
    P(scaleAbout(a, 1.2, 0, 0.05), 0, 0.12, second),
    P(a, 0.12, 0.4, main),
  ];
}

function mineCart({ main, second }) { // Block, where the model of js/minecart.js can not be drawn
  const IRON = '#646971', EDGE = '#d5dae0', W = '#17181b', out = [];
  for (const x of [-0.66, 0.66]) for (const y of [-0.72, 0.16]) out.push(P(rect(x, y, 0.16, 0.4), 0, 0.4, W));
  out.push(P([[0, 1.2], [-0.64, 0.6], [0.64, 0.6]], 0.08, 0.32, EDGE), P(rect(0, -0.28, 1.28, 1.76), 0.2, 0.8, IRON));
  out.push(P(rect(0, -0.28, 1.28, 1.76), 0.8, 0.88, EDGE, [rect(0, -0.28, 0.98, 1.46).reverse()]));
  const block = (x, y, z) => out.push(P(rect(x, y, 0.47, 0.47), z, z + 0.4, main), P(rect(x - 0.04, y + 0.04, 0.3, 0.3), z + 0.4, z + 0.41, second));
  for (const y of [-0.76, -0.28, 0.2]) for (const x of [-0.24, 0.24]) block(x, y, 0.56);
  block(0, 0.12, 0.97);
  return out;
}

function neonCursor({ main: YEL, second: CYAN, hi: YEL_HI = lighter(YEL), rim: RIM = '#0b0f14' }) { // Neon City: a yellow angular arrowhead with a dark inlay and cyan light bars
  const HULL = '#0b0f14';
  const body = [[0, 1], [-0.78, -0.94], [0, -0.42], [0.78, -0.94]];
  const rim = [[0, 1.12], [-0.9, -1.04], [0, -0.5], [0.9, -1.04]];
  const inlay = [[0, -0.02], [-0.3, -0.62], [0, -0.74], [0.3, -0.62]];
  return [
    P(rim, 0, 0.12, RIM),
    P(body, 0.12, 0.34, YEL),
    P([[0, 0.86], [-0.22, 0.3], [0, 0.2]], 0.34, 0.4, YEL_HI), // lit left facet of the nose
    P(inlay, 0.34, 0.44, HULL),
    P(bar([-0.3, 0.12], [-0.5, -0.54], 0.075), 0.34, 0.5, CYAN), // the two light bars
    P(bar([0.3, 0.12], [0.5, -0.54], 0.075), 0.34, 0.5, CYAN),
  ];
}

function sheriffStar({ main: LIGHT, second: INK, shade: SHADE = darker(LIGHT), stains = [0.25, 0.4, 0.55].map((k) => mix(LIGHT, '#6b4a22', k)), fold = stains[2], mane, spots }) { // Wild West: a rough, weathered cream arrowhead cut from two tones of paper, with a notch; as a hide it has a mane
  const shape = [[0, 1], [-0.74, -0.92], [0, -0.42], [0.74, -0.92]];
  const body = round(shape, 0.12), rim = rough(round([[0, 1.14], [-0.9, -1.06], [0, -0.52], [0.9, -1.06]], 0.14), 0.03, 7, 0.09);
  return [
    P(rim, 0, 0.16, INK),
    P(body, 0.16, 0.34, LIGHT),
    P(rightHalf(body), 0.16, 0.341, SHADE),
    ...scuffs(body, 8, 4, 0.03, 0.07, 0.34, 0.346, stains),
    ...(spots ? scuffs(body, 34, 5, 0.035, 0.06, 0.34, 0.35, [spots]) : []),
    ...scuffs(body, 3, 9, 0.02, 0.04, 0.34, 0.352, ['#4a3519', '#2b1e0e']), // dirt and burn marks
    ...scratches(body, 3, 6, 0.26, 0.016, 0.34, 0.356, '#5b4524'),
    P(capsule([0, -0.42], [-0.72, -0.9], 0.09), 0.34, 0.4, mane || INK),
    P(capsule([0, -0.42], [0.72, -0.9], 0.09), 0.34, 0.4, mane || INK),
    P(bar([0, mane ? 0.86 : 0.97], [0, -0.4], mane ? 0.085 : 0.025), 0.34, mane ? 0.4 : 0.37, mane || fold),
  ];
}

function stellarBlade({ main: WHITE, second: BLUE, shade: SHADE = darker(WHITE, 0.16), hi: CYAN = lighter(BLUE), armour: ARMOUR = '#2b333c' }) { // Stellar Ruins: a slim white ceramic blade-arrow, dark armour edges, glowing blue spine and cross
  const INK = '#0b1118', CORE = '#eaf8ff';
  const mx = (pts) => pts.map(([x, y]) => [-x, y]).reverse();
  const grow = (pts, k) => pts.map(([x, y]) => [x * k, y * k - (k > 1 ? 0.01 : 0)]);
  const half = [[0, 1.0], [-0.95, -0.98], [-0.7, -0.6], [-0.42, -0.36], [-0.2, -0.3], [-0.1, -0.5], [0, -0.78]];
  const hull = [...half, ...mx(half).slice(0, -1)].slice(0, 13);
  const body = [...half, ...mx(half).slice(1, -1)];
  const blade = [[-0.13, -0.03], [-0.3, -0.1], [-0.5, -0.27], [-0.72, -0.54], [-0.95, -0.98], [-0.64, -0.66], [-0.45, -0.48], [-0.3, -0.34], [-0.2, -0.24], [-0.12, -0.2]];
  const fin = [[-0.03, 0.74], [-0.42, 0.0], [-0.24, -0.04], [-0.09, 0.05], [-0.07, 0.24]];
  const light = (y) => [[-0.37, y + 0.09], [-0.32, y + 0.09], [-0.27, y - 0.07], [-0.33, y - 0.07]];
  const spine = [[0, 1.0], [-0.03, 0.7], [-0.07, 0.25], [-0.085, 0.05], [-0.05, -0.3], [-0.02, -0.7], [0, -0.78], [0.02, -0.7], [0.05, -0.3], [0.085, 0.05], [0.07, 0.25], [0.03, 0.7]];
  return [ P(grow(body, 1.03), 0, 0.14, INK), P(body, 0.14, 0.26, ARMOUR),
    P(blade, 0.26, 0.38, WHITE), P(mx(blade), 0.26, 0.38, SHADE), P(fin, 0.26, 0.4, WHITE), P(mx(fin), 0.26, 0.4, SHADE),
    P(spine, 0.26, 0.44, BLUE), P(light(0.16), 0.4, 0.46, CYAN), P(mx(light(0.16)), 0.4, 0.46, CYAN), P(light(-0.28), 0.38, 0.44, CYAN), P(mx(light(-0.28)), 0.38, 0.44, CYAN),
    P(bar([0, 0.9], [0, -0.7], 0.035), 0.44, 0.5, CYAN), P(bar([-0.22, 0.05], [0.22, 0.05], 0.04), 0.5, 0.56, CORE), P(circle(0, 0.05, 0.06, 10), 0.56, 0.6, CORE) ];
}

function kart({ main, second, trim = '#ffffff' }) { // Kart Circuit, where the model of js/kart.js can not be drawn
  const W = '#1b1b1f';
  const body = [[0, 1.02], [-0.2, 0.7], [-0.36, 0.55], [-0.36, -0.55], [-0.28, -0.75], [0.28, -0.75], [0.36, -0.55], [0.36, 0.55], [0.2, 0.7]];
  return [
    P(rect(-0.5, 0.52, 0.24, 0.4), 0, 0.3, W), P(rect(0.5, 0.52, 0.24, 0.4), 0, 0.3, W),
    P(rect(-0.52, -0.5, 0.28, 0.46), 0, 0.34, W), P(rect(0.52, -0.5, 0.28, 0.46), 0, 0.34, W),
    P(body, 0.08, 0.34, main),
    P(rect(0, 0.6, 0.12, 0.7), 0.34, 0.36, trim), // stripe
    P(rect(0, -0.86, 0.92, 0.12), 0.34, 0.5, trim), // rear bumper
    P(circle(0, -0.2, 0.24, 10), 0.34, 0.6, W), // seat
    P(rect(0, -0.6, 0.3, 0.2), 0.34, 0.5, second), // engine
  ];
}

function brick({ main: YEL, second: STUD, plate }) { // Brick Town: a chunky, low-poly yellow arrowhead brick with a few plain studs, and in some colours a flat plate under it
  const body = chamfer([[0, 1], [-0.8, -0.94], [-0.4, -0.94], [0, -0.28], [0.4, -0.94], [0.8, -0.94]], 0.2);
  const out = [P(body, 0, 0.5, YEL)];
  if (plate) out.unshift(P(chamfer([[0, 1.14], [-0.93, -1.04], [-0.35, -1.04], [0, -0.44], [0.35, -1.04], [0.93, -1.04]], 0.2), 0, 0.14, plate));
  for (const [x, y] of [[0, 0.56], [-0.22, 0.12], [0.22, 0.12], [-0.4, -0.34], [0.4, -0.34], [-0.6, -0.74], [0.6, -0.74]]) {
    out.push(P(circle(x, y, 0.16, 8), 0.5, 0.64, STUD));
  }
  return out;
}

const DESIGNS = {
  normal: chevron,
  satellite: chevron,
  block: mineCart,
  la: chevron,
  souls: arrowhead,
  cyber: neonCursor,
  west: sheriffStar,
  kart,
  lego: brick,
  stellar: stellarBlade,
};

// ---- drawing it ----------------------------------------------------------------

// Some designs are drawn smaller than the standard size.
const SIZE = { la: 0.68 };
// These are full 3D models; what DESIGNS has for them is for a phone that can not draw those.
const MODELS = { kart: KART, block: MINECART };

function toFeatures(look, colour, lngLat, courseDeg, metresPerUnit) {
  metresPerUnit *= SIZE[look] ?? 1;
  const [lng, lat] = lngLat;
  const th = (courseDeg * Math.PI) / 180, sin = Math.sin(th), cos = Math.cos(th);
  const mLng = 111320 * Math.cos((lat * Math.PI) / 180), mLat = 110574;
  const conv = ([x, y]) => {
    const e = (x * cos + y * sin) * metresPerUnit, n = (-x * sin + y * cos) * metresPerUnit; // turn clockwise by the course
    return [lng + e / mLng, lat + n / mLat];
  };
  const closeRing = (pts) => { const r = pts.map(conv); r.push(r[0]); return r; };
  return (DESIGNS[look] || DESIGNS.normal)(colour).map((p) => ({
    type: 'Feature',
    properties: { c: p.col, b: p.z0 * metresPerUnit, t: p.z1 * metresPerUnit },
    geometry: { type: 'Polygon', coordinates: [closeRing(p.ring), ...(p.holes || []).map(closeRing)] },
  }));
}

// getColour gives the chosen colour of the look (js/cursorcolors.js), isNight whether the map is dark.
export function createLocationMarker(map, getLook, getColour = () => cursorColour(getLook()), isNight = () => false) {
  let pos = null, course = 0, frame = 0, drawn = null;
  let paint = null, flat = false; // the model and what it wears (until the next look is there); a phone that can not draw models gets the design above
  const layer = modelLayer(map, LAYER, () => ({ pos, course, size: SCREEN_HALF, ...paint }), () => { flat = true; soon(); });
  const asModel = () => !flat && !!MODELS[getLook()];

  const ensure = () => {
    if (asModel()) { if (!map.getLayer(LAYER)) map.addLayer(layer); return; } // lies on top of everything by itself
    if (flat && map.getLayer(LAYER)?.type === 'custom') map.removeLayer(LAYER);
    if (!map.getSource(SRC)) map.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    // Buildings must never cover you: this layer draws nothing, it only makes the map forget what
    // stands in front, so the marker right after it is always whole (its own parts still overlap correctly).
    if (!map.getLayer(FRONT)) map.addLayer({
      id: FRONT, type: 'custom', renderingMode: '3d',
      render(gl) { gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); },
    }, map.getLayer(LAYER) ? LAYER : undefined);
    if (!map.getLayer(LAYER)) {
      map.addLayer({
        id: LAYER, type: 'fill-extrusion', source: SRC,
        paint: {
          'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-height': ['get', 't'], 'fill-extrusion-base': ['get', 'b'],
          'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true,
        },
      });
    }
  };
  const draw = () => {
    frame = 0;
    if (!pos) return;
    try { ensure(); } catch { return; } // the style is still loading: style.load calls us again
    drawn = { pos: [pos[0], pos[1]], course };
    if (asModel()) { paint = { model: MODELS[getLook()], colour: getColour(), night: isNight() }; map.triggerRepaint(); return; } // the layer asks for the rest itself
    const mpp = (40075016.686 * Math.cos((pos[1] * Math.PI) / 180)) / (512 * 2 ** map.getZoom()); // metres per CSS px
    map.getSource(SRC).setData({ type: 'FeatureCollection', features: toFeatures(getLook(), getColour(), pos, course, SCREEN_HALF * mpp) });
  };
  const soon = () => { if (!frame) frame = requestAnimationFrame(draw); };

  map.on('style.load', () => { drawn = null; soon(); });
  map.on('zoom', soon);
  return {
    // Called on every frame. Standing still must cost nothing: new data makes the map draw everything
    // again, so only a visible change (a tenth of a pixel, a third of a degree) counts.
    set(lngLat, courseDeg) {
      pos = lngLat; if (Number.isFinite(courseDeg)) course = courseDeg;
      if (drawn) {
        const px = (512 * 2 ** map.getZoom()) / 360, turn = Math.abs(((course - drawn.course + 540) % 360) - 180);
        if (turn < 0.33 && Math.abs(pos[0] - drawn.pos[0]) * px < 0.1 && Math.abs(pos[1] - drawn.pos[1]) * px < 0.07) return;
      }
      soon();
    },
    redraw: soon,
  };
}

// ---- as a picture, for the settings -----------------------------------------------
// px by px, seen a little from the side. Returns a function that paints a look's cursor in a colour of
// js/cursorcolors.js, as the bytes of an ImageData.
export function cursorPictures(look, px) {
  const view = viewFrom(-22, 42);
  if (MODELS[look]) return modelPictures(MODELS[look], px, view);
  return (colour) => {
    const v = [], of = [], pieces = (DESIGNS[look] || DESIGNS.normal)(colour); // corners; per triangle its colour and how much light it gets
    for (const { ring, z0, z1, col, holes = [] } of pieces) {
      const c = [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16) / 255), tri = (light, ...corners) => { for (const q of corners) v.push(...q); of.push(c.map((x) => x * light)); };
      const rings = [ring, ...holes], flat = rings.flat(), starts = []; let k = 0; for (const h of rings.slice(0, -1)) starts.push((k += h.length));
      const top = earcut(flat.flat(), starts); for (let i = 0; i < top.length; i += 3) tri(1, ...[0, 1, 2].map((q) => [...flat[top[i + q]], z1]));
      for (const r of rings) r.forEach(([x, y], i) => {
        const [X, Y] = r[(i + 1) % r.length], l = Math.hypot(X - x, Y - y) || 1, light = 0.66 + 0.16 * Math.abs((Y - y) * view.right[0] - (x - X) * view.right[1]) / l; // walls to the side get a little more than those facing you
        tri(light, [x, y, z0], [X, Y, z0], [X, Y, z1]); tri(light, [x, y, z0], [X, Y, z1], [x, y, z1]);
      });
    }
    return pictures(v, 3, px, view)((t) => of[t]);
  };
}
