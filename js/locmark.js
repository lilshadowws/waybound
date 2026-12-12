// The "you are here" marker as a small 3D object standing on the map, one
// design per look (the Ashen Kingdom's is a golden arrowhead with a stone
// inlay, Brick Town's a studded brick, and so on). Every piece is a flat shape
// with a base and a top height, drawn as a fill-extrusion layer, so it turns
// with your heading and tilts with the map. All shapes are original art.
//
// Shapes are written in a unit space: +y is the way you face, the whole object
// spans about -1 to 1. It is scaled to a fixed size on screen.

const SRC = 'wb-me', LAYER = 'wb-me-3d';
const SCREEN_HALF = 36; // CSS px from the middle to the tip

// ---- shape helpers -------------------------------------------------------------

const circle = (cx, cy, r, n = 24) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});
const rect = (cx, cy, w, h) => [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
const scaleAbout = (pts, k, cx = 0, cy = 0) => pts.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
// A piece: outer ring, optional holes, heights and colour.
const P = (ring, z0, z1, col, holes) => ({ ring, z0, z1, col, holes });
const ringOf = (cx, cy, rOut, rIn, z0, z1, col, n = 24) => P(circle(cx, cy, rOut, n), z0, z1, col, [circle(cx, cy, rIn, n).reverse()]);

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

function arrowhead() { // Ashen Kingdom: cracked gold frame round a dark stone inlay
  const GOLD = '#d9a93b', DARK = '#2a2620', GOLD_HI = '#f0c860';
  const outer = [[0, 1], [-0.74, -0.98], [-0.52, -0.78], [-0.3, -0.66], [-0.1, -0.6], [0, -0.86], [0.1, -0.6], [0.3, -0.66], [0.52, -0.78], [0.74, -0.98]];
  const inlay = scaleAbout(outer, 0.68, 0, -0.1);
  return [
    P(outer, 0, 0.34, GOLD, [inlay.slice().reverse()]),
    P(inlay, 0.01, 0.16, DARK),
    P(rect(0, 0.4, 0.07, 1.0), 0.16, 0.3, GOLD_HI), // spine
    P(rect(0, -0.2, 0.82, 0.07), 0.16, 0.28, GOLD_HI), // crossbar
    P(rect(0, -0.46, 0.07, 0.5), 0.16, 0.28, GOLD_HI), // stem
    ringOf(0, -0.2, 0.2, 0.13, 0.16, 0.4, GOLD),
    P(circle(0, -0.2, 0.13), 0.01, 0.2, DARK),
  ];
}

function chevron(col, edge, accent) { // classic navigation arrowhead
  const a = [[0, 1], [-0.74, -0.92], [0, -0.5], [0.74, -0.92]];
  return [
    P(scaleAbout(a, 1.2, 0, 0.05), 0, 0.12, edge),
    P(a, 0.12, 0.4, col),
    ...(accent ? [P([[0, 0.55], [-0.2, -0.1], [0, -0.02], [0.2, -0.1]], 0.4, 0.48, accent)] : []),
  ];
}

function blockArrow() { // Block look: an arrow built of cubes
  const C = 0.3, rows = { 3: [0], 2: [-1, 0, 1], 1: [-2, -1, 0, 1, 2], 0: [-1, 0, 1], '-1': [0], '-2': [0] };
  const out = [];
  for (const [r, cols] of Object.entries(rows)) {
    for (const c of cols) {
      const y = (Number(r) - 0.8) * C, x = c * C;
      out.push(P(rect(x, y, C * 0.96, C * 0.96), 0, C, '#000000'));
      out.push(P(rect(x, y, C * 0.78, C * 0.78), C * 0.001, C * 1.02, c === 0 ? '#9ec3ff' : '#3f76e4'));
    }
  }
  return out;
}

function chevronLosSantos() { // Los Santos: a small green arrow
  return chevron('#2fd35f', '#06220f');
}

function neonCursor() { // Neon City: just a thin neon chevron outline, nothing else
  const a = [[0, 1], [-0.7, -0.88], [0, -0.46], [0.7, -0.88]];
  const inner = [[0, 0.7], [-0.46, -0.6], [0, -0.28], [0.46, -0.6]];
  return [P(a, 0, 0.14, '#00f0ff', [inner.slice().reverse()])];
}

function sheriffStar() { // Wild West: a sheriff's badge with ball tips, longest point forward
  const BRASS = '#d9a53c', DARK = '#5a3a1a', RED = '#9b2f1a';
  const s = star(5, 0.95, 0.42, 1.12), out = [P(scaleAbout(s, 1.14), 0, 0.1, DARK), P(s, 0.1, 0.3, BRASS)];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, r = (i === 0 ? 0.95 * 1.12 : 0.95) * 0.98;
    out.push(P(circle(Math.sin(a) * r, Math.cos(a) * r, 0.13, 10), 0.1, 0.38, '#f0c860'));
  }
  out.push(ringOf(0, 0, 0.24, 0.16, 0.3, 0.44, '#f0c860'));
  out.push(P(circle(0, 0, 0.16, 12), 0.3, 0.34, RED));
  return out;
}

function kart() { // Kart Circuit: a little racing kart seen from above
  const RED = '#ff3d4a', W = '#1b1b1f';
  const body = [[0, 1.02], [-0.2, 0.7], [-0.36, 0.55], [-0.36, -0.55], [-0.28, -0.75], [0.28, -0.75], [0.36, -0.55], [0.36, 0.55], [0.2, 0.7]];
  return [
    P(rect(-0.5, 0.52, 0.24, 0.4), 0, 0.3, W), P(rect(0.5, 0.52, 0.24, 0.4), 0, 0.3, W),
    P(rect(-0.52, -0.5, 0.28, 0.46), 0, 0.34, W), P(rect(0.52, -0.5, 0.28, 0.46), 0, 0.34, W),
    P(body, 0.08, 0.34, RED),
    P(rect(0, -0.86, 0.92, 0.12), 0.34, 0.5, '#ffffff'), // rear wing
    P(rect(-0.36, -0.72, 0.06, 0.2), 0.3, 0.5, '#ffffff'), P(rect(0.36, -0.72, 0.06, 0.2), 0.3, 0.5, '#ffffff'),
    P(circle(0, -0.1, 0.24, 10), 0.34, 0.66, '#2f6bff'), // helmet
    P(rect(0, 0.1, 0.3, 0.14), 0.34, 0.5, '#ffd400'), // visor
  ];
}

function brick() { // Brick Town: a red 2 x 3 brick with studs and a yellow arrow plate
  const out = [
    P([[0, 1.06], [-0.5, 0.58], [0.5, 0.58]], 0, 0.34, '#f2cd37'),
    P(rect(0, -0.1, 1.0, 1.36), 0, 0.5, '#c91a09'),
  ];
  for (const x of [-0.25, 0.25]) for (const y of [-0.5, -0.1, 0.3]) out.push(P(circle(x, y, 0.15, 10), 0.5, 0.64, '#e8402a'));
  return out;
}

const DESIGNS = {
  normal: () => chevron('#2563eb', '#ffffff'),
  satellite: () => chevron('#2f7bff', '#ffffff'),
  block: blockArrow,
  la: chevronLosSantos,
  souls: arrowhead,
  cyber: neonCursor,
  west: sheriffStar,
  kart,
  lego: brick,
};

// ---- drawing it ----------------------------------------------------------------

// Some designs are drawn smaller than the standard size.
const SIZE = { la: 0.68, cyber: 0.9 };

function toFeatures(look, lngLat, courseDeg, metresPerUnit) {
  metresPerUnit *= SIZE[look] ?? 1;
  const [lng, lat] = lngLat;
  const th = (courseDeg * Math.PI) / 180, sin = Math.sin(th), cos = Math.cos(th);
  const mLng = 111320 * Math.cos((lat * Math.PI) / 180), mLat = 110574;
  const conv = ([x, y]) => {
    const e = (x * cos + y * sin) * metresPerUnit, n = (-x * sin + y * cos) * metresPerUnit; // turn clockwise by the course
    return [lng + e / mLng, lat + n / mLat];
  };
  const closeRing = (pts) => { const r = pts.map(conv); r.push(r[0]); return r; };
  return (DESIGNS[look] || DESIGNS.normal)().map((p) => ({
    type: 'Feature',
    properties: { c: p.col, b: p.z0 * metresPerUnit, t: p.z1 * metresPerUnit },
    geometry: { type: 'Polygon', coordinates: [closeRing(p.ring), ...(p.holes || []).map(closeRing)] },
  }));
}

export function createLocationMarker(map, getLook) {
  let pos = null, course = 0, frame = 0;

  const ensure = () => {
    if (!map.getSource(SRC)) map.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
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
    const mpp = (40075016.686 * Math.cos((pos[1] * Math.PI) / 180)) / (512 * 2 ** map.getZoom()); // metres per CSS px
    map.getSource(SRC).setData({ type: 'FeatureCollection', features: toFeatures(getLook(), pos, course, SCREEN_HALF * mpp) });
  };
  const soon = () => { if (!frame) frame = requestAnimationFrame(draw); };

  map.on('style.load', () => { soon(); });
  map.on('zoom', soon);
  return {
    set(lngLat, courseDeg) { pos = lngLat; if (Number.isFinite(courseDeg)) course = courseDeg; soon(); },
    redraw: soon,
  };
}
