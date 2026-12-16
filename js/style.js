// Builds the MapLibre style for every combination of look (normal / block) and
// theme (day / night). Data: OpenMapTiles schema served by OpenFreeMap.
import { CONFIG } from './config.js';
import { PALETTES } from './palettes.js';
import { THEMES } from './themes.js';
import { PALETTE } from './brickgrid.js';
import { makeTexture, iconImage, ICON_FOR_CLASS, iconKeyExpr, TEXTURE_LEVELS } from './blockart.js';

export function palette(look, theme) {
  if (THEMES[look]) return THEMES[look].palette[theme];
  return PALETTES[look === 'block' ? 'block' : 'normal'][theme];
}

// ---------- Pixel textures for the block look ----------

// Image ids look like "tex-<name>-<hex without #>[-z<level>]" so they can be
// rebuilt on demand.
export function textureId(name, hex, level = 0) {
  return `tex-${name}-${hex.slice(1)}${level ? '-z' + level : ''}`;
}

// Returns { image, pixelRatio } for a texture or block icon id, or null.
const imageCache = new Map();
export function imageFromId(id) {
  if (!imageCache.has(id)) imageCache.set(id, makeImage(id));
  return imageCache.get(id);
}
function makeImage(id) {
  const m = /^tex-([a-z]+)-([0-9a-f]{6})(?:-z(\d+))?$/i.exec(id);
  if (m) return makeTexture(m[1], '#' + m[2], m[3] ? Number(m[3]) : 0);
  if (id.startsWith('mc-')) return iconImage(id);
  return null;
}

// Every image id a style needs (textures and icons), for adding up front.
export function imageIds(style) {
  const out = new Set();
  const walk = (v) => {
    if (typeof v === 'string') { if (/^(tex|mc)-/.test(v)) out.add(v); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  style.layers.forEach((l) => { walk(l.paint); walk(l.layout); });
  return [...out];
}

const NAME = ['coalesce', ['get', 'name:latin'], ['get', 'name']];

// Copy of an expression with every texture id switched to its zoom-level version.
function levelled(expr, level) {
  if (typeof expr === 'string') return expr.startsWith('tex-') ? `${expr}-z${level}` : expr;
  return Array.isArray(expr) ? expr.map((e) => levelled(e, level)) : expr;
}

export function buildStyle({ look = 'normal', theme = 'day', buildings3d = true } = {}) {
  if (look === 'satellite') return satelliteStyle(theme);
  const T = THEMES[look] || null; // game-inspired look, if any
  const p = palette(look, theme);
  const block = look === 'block';
  const lab = (T && T.label) || {};
  const fontR = ['Noto Sans Regular'];
  const fontB = ['Noto Sans Bold'];
  const fontL = lab.bold ? fontB : fontR;
  const halo = T ? (lab.halo ?? 1.6) : block ? 2 : 1.4;
  const haloBlur = T ? 0.3 : block ? 0 : 0.5;
  const upper = T ? !!lab.upperPlaces : !block;
  // Pattern texture for a ground layer, or null for a flat colour.
  const groundTex = (key) => (block ? key : (T && T.ground && T.ground[key]) || null);
  const capJoin = block ? { 'line-cap': 'butt', 'line-join': 'miter' } : { 'line-cap': 'round', 'line-join': 'round' };

  // Fill helper: plain colour in normal look, pixel texture in block look.
  const fill = (id, sourceLayer, filter, key, extra = {}) => {
    const tn = groundTex(key);
    return {
      id, type: 'fill', source: 'omt', 'source-layer': sourceLayer, filter,
      paint: tn
        ? { 'fill-pattern': textureId(tn, p[key]), ...extra }
        : { 'fill-color': p[key], 'fill-antialias': true, ...extra },
    };
  };

  const roadW = (base) => ['interpolate', ['exponential', 1.5], ['zoom'], 5, base * 0.15, 10, base * 0.5, 14, base * 1.6, 18, base * 9, 20, base * 22];
  const road = (id, classes, color, caseColor, base, minzoom = 0, extraFilter = null) => {
    const f = ['all', ['in', ['get', 'class'], ['literal', classes]], ['!=', ['get', 'brunnel'], 'tunnel']];
    if (extraFilter) f.push(extraFilter);
    const caseW = ['interpolate', ['exponential', 1.5], ['zoom'], 5, base * 0.3, 10, base * 0.9, 14, base * 2.3, 18, base * 11, 20, base * 26];
    return [
      {
        id: id + '-case', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom, filter: f,
        layout: capJoin,
        paint: { 'line-color': caseColor, 'line-width': caseW },
      },
      // Striped kerb (red and white) along the roads.
      ...(T && T.curb ? [{
        id: id + '-curb', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: Math.max(minzoom, 12), filter: f,
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': caseW, 'line-dasharray': [1, 1] },
      }] : []),
      {
        id, type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom, filter: f,
        layout: capJoin,
        paint: { 'line-color': color, 'line-width': roadW(base) },
      },
    ];
  };

  const layers = [
    groundTex('bg')
      ? { id: 'background', type: 'background', paint: { 'background-pattern': textureId(groundTex('bg'), p.bg) } }
      : { id: 'background', type: 'background', paint: { 'background-color': p.bg } },

    fill('landuse-residential', 'landuse', ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]], 'residential', { 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0.4, 14, 1] }),
    fill('landuse-industrial', 'landuse', ['in', ['get', 'class'], ['literal', ['industrial', 'garages', 'railway', 'quarry']]], 'industrial'),
    fill('landuse-commercial', 'landuse', ['in', ['get', 'class'], ['literal', ['commercial', 'retail']]], 'commercial'),
    fill('landcover-grass', 'landcover', ['in', ['get', 'class'], ['literal', ['grass', 'farmland', 'wetland']]], 'grass'),
    fill('landcover-wood', 'landcover', ['==', ['get', 'class'], 'wood'], 'wood'),
    fill('landcover-sand', 'landcover', ['in', ['get', 'class'], ['literal', ['sand', 'rock', 'ice']]], 'sand'),
    fill('park', 'park', true, 'park'),
    fill('landuse-cemetery', 'landuse', ['==', ['get', 'class'], 'cemetery'], 'cemetery'),
    fill('landuse-hospital', 'landuse', ['==', ['get', 'class'], 'hospital'], 'hospital'),
    fill('landuse-school', 'landuse', ['in', ['get', 'class'], ['literal', ['school', 'university', 'college', 'kindergarten']]], 'school'),
    fill('landuse-pitch', 'landuse', ['in', ['get', 'class'], ['literal', ['pitch', 'stadium', 'playground']]], 'pitch'),
    fill('aeroway', 'aeroway', ['==', ['geometry-type'], 'Polygon'], 'aeroway'),

    {
      id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'], layout: capJoin,
      paint: { 'line-color': p.waterLine, 'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 8, 0.5, 14, 2, 20, 12] },
    },
    fill('water', 'water', ['!=', ['get', 'brunnel'], 'tunnel'], 'water'),

    {
      id: 'aeroway-runway', type: 'line', source: 'omt', 'source-layer': 'aeroway', minzoom: 11,
      filter: ['in', ['get', 'class'], ['literal', ['runway', 'taxiway']]],
      paint: { 'line-color': p.aeroway, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2, 17, 40] },
    },

    // Tunnels: faded.
    {
      id: 'tunnel', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 12,
      filter: ['all', ['==', ['get', 'brunnel'], 'tunnel'], ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']]]],
      layout: capJoin,
      paint: { 'line-color': p.minor, 'line-opacity': 0.5, 'line-width': roadW(1), 'line-dasharray': [1, 0.5] },
    },

    {
      id: 'path', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 14,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['path', 'track']]], ['!=', ['get', 'brunnel'], 'tunnel']],
      layout: capJoin,
      paint: { 'line-color': p.path, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1, 18, 3, 20, 6], 'line-dasharray': block ? [2, 1] : [2, 1.5] },
    },
    ...road('road-service', ['service'], p.service, p.minorCase, 0.5, 14),
    ...road('road-minor', ['minor'], p.minor, p.minorCase, 0.8, 12),
    ...road('road-secondary', ['secondary', 'tertiary'], p.secondary, p.secondaryCase, 1.1, 9),
    ...road('road-primary', ['primary'], p.primary, p.primaryCase, 1.3, 7),
    ...road('road-trunk', ['trunk'], p.trunk, p.trunkCase, 1.5, 5),
    ...road('road-motorway', ['motorway'], p.motorway, p.motorwayCase, 1.6, 4),
    {
      id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 10,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['rail', 'transit']]], ['!=', ['get', 'brunnel'], 'tunnel']],
      paint: { 'line-color': p.rail, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 2, 20, 4] },
    },
    {
      id: 'rail-ties', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 13,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['rail', 'transit']]], ['!=', ['get', 'brunnel'], 'tunnel']],
      paint: { 'line-color': p.rail, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 3, 18, 8], 'line-dasharray': [0.2, 2] },
    },

    {
      id: 'boundary', type: 'line', source: 'omt', 'source-layer': 'boundary',
      filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': p.boundary, 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.6, 10, 2], 'line-dasharray': [3, 2] },
    },

    // Flat building footprints (also visible when 3D is off).
    {
      id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13,
      paint: block
        ? { 'fill-pattern': textureId('roofslab', p.roofslab) }
        : { 'fill-color': p.building, 'fill-outline-color': p.buildingOutline, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 1] },
    },
  ];

  if (buildings3d) {
    // 3D buildings come from the 'wb-blocks' source, which js/blocks.js fills
    // from the tile buildings: each building gets walls picked by its height
    // and footprint size, and a roof shaped to its size. The block look uses
    // pixel textures; game looks use their own textures or plain colours.
    const BLOCK_TEX = { plank: 'wallplank', brick: 'wallbrick', stone: 'wallstone', hall: 'wallhall', quartz: 'wallquartz', tile: 'rooftile', slate: 'roofslate', edge: 'roofedge', box: 'roofbox', slab: 'roofslab' };
    const texOf = (k) => (block ? BLOCK_TEX[k] : T && T.walls ? T.walls[k] : null);
    const hexOf = (k) => (block ? p[BLOCK_TEX[k]] : p.houses[k]);
    const textured = block || !!(T && T.walls);
    const looks = ['match', ['get', 't']];
    // A look may add kinds of its own (colour variety, chimneys, chequered trim).
    const kinds = !block && T && T.walls ? Object.keys(T.walls) : Object.keys(BLOCK_TEX);
    for (const k of kinds) {
      if (k === 'slab') continue;
      looks.push(k, textured ? textureId(texOf(k), hexOf(k)) : hexOf(k));
    }
    looks.push(textured ? textureId(texOf('slab'), hexOf('slab')) : hexOf('slab'));
    // One fixed-size image per kind: the patched map library keeps its ground size
    // the same at every zoom (see blockart.js), so nothing depends on the zoom.
    const pattern = levelled(looks, TEXTURE_LEVELS[0]);
    layers.push({
      id: 'building-3d', type: 'fill-extrusion', source: 'wb-blocks', minzoom: 14,
      ...(T && T.studs ? { filter: ['!', ['in', ['get', 't'], ['literal', ['stud', 'rbrick']]]] } : {}),
      paint: {
        ...(textured ? { 'fill-extrusion-pattern': pattern } : { 'fill-extrusion-color': looks }),
        'fill-extrusion-height': ['get', 'top'],
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, textured ? 1 : 0.92],
        'fill-extrusion-vertical-gradient': false,
      },
    });
    // Raised studs on the roofs (Brick Town): short cylinders on the same grid
    // as the painted studs. Only drawn when zoomed in; the roof texture paints
    // its own studs below that zoom (see smoothart.js).
    if (T && T.studs) {
      const dim = theme === 'night' ? 0.3 : 1;
      const colours = ['match', ['get', 'k']];
      // k 0-5: brick tops, 6-11: the same colours a little lighter for the stud tops
      const shade = (r, g, b, f) => `rgb(${Math.min(255, Math.round(r * dim * f))},${Math.min(255, Math.round(g * dim * f))},${Math.min(255, Math.round(b * dim * f))})`;
      PALETTE.forEach(([r, g, b], i) => colours.push(i, shade(r, g, b, 0.92), i + 6, shade(r, g, b, 1.2)));
      colours.push('#f2cd37');
      layers.push({
        id: 'building-studs', type: 'fill-extrusion', source: 'wb-blocks', minzoom: 18.6,
        filter: ['in', ['get', 't'], ['literal', ['stud', 'rbrick']]],
        paint: {
          'fill-extrusion-color': colours,
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 18.6, 0, 19, 1],
          'fill-extrusion-vertical-gradient': true,
        },
      });
    }
  }

  layers.push(
    {
      id: 'water-label', type: 'symbol', source: 'omt', 'source-layer': 'water_name',
      filter: ['==', ['geometry-type'], 'Point'],
      layout: { 'text-field': NAME, 'text-font': fontR, 'text-size': 12 },
      paint: { 'text-color': p.waterLabel, 'text-halo-color': p.labelHalo, 'text-halo-width': halo, 'text-halo-blur': haloBlur },
    },
    {
      id: 'water-label-line', type: 'symbol', source: 'omt', 'source-layer': 'water_name',
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: { 'text-field': NAME, 'text-font': fontR, 'text-size': 12, 'symbol-placement': 'line' },
      paint: { 'text-color': p.waterLabel, 'text-halo-color': p.labelHalo, 'text-halo-width': halo, 'text-halo-blur': haloBlur },
    },
    {
      id: 'waterway-label', type: 'symbol', source: 'omt', 'source-layer': 'waterway', minzoom: 13,
      filter: ['has', 'name'],
      layout: { 'text-field': NAME, 'text-font': fontR, 'text-size': 11, 'symbol-placement': 'line' },
      paint: { 'text-color': p.waterLabel, 'text-halo-color': p.labelHalo, 'text-halo-width': halo, 'text-halo-blur': haloBlur },
    },
    {
      id: 'road-label', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
      filter: ['!', ['in', ['get', 'class'], ['literal', ['rail', 'transit', 'ferry']]]],
      layout: {
        'symbol-placement': 'line', 'text-field': NAME, 'text-font': block || lab.bold ? fontB : fontR,
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 18, 14], 'text-max-angle': 30,
      },
      paint: { 'text-color': p.roadLabel, 'text-halo-color': block ? p.labelHalo : p.labelHalo, 'text-halo-width': halo, 'text-halo-blur': haloBlur },
    },
    {
      id: 'housenumber', type: 'symbol', source: 'omt', 'source-layer': 'housenumber', minzoom: 17,
      layout: { 'text-field': ['get', 'housenumber'], 'text-font': fontR, 'text-size': 10 },
      paint: { 'text-color': p.poi, 'text-halo-color': p.labelHalo, 'text-halo-width': 1 },
    },
    {
      id: 'poi', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 14,
      filter: ['all', ['has', 'name'], ['<=', ['get', 'rank'], ['interpolate', ['linear'], ['zoom'], 14, 8, 16, 20, 18, 60]]],
      layout: {
        // Normal look: round badges coloured by kind of place (js/badges.js
        // draws them); block look: pixel-art icons.
        'icon-image': block ? ICON_FOR_CLASS : ['concat', iconKeyExpr(`nb-${look}-`), '|', ['get', 'class'], '|', ['coalesce', ['get', 'subclass'], '']],
        'icon-size': 1,
        ...(look === 'stellar' ? { 'icon-anchor': 'bottom' } : {}), // pins: the tip marks the place
        'text-field': NAME, 'text-font': fontL, 'text-size': 11,
        'text-offset': [0, look === 'stellar' ? 0.4 : 1.2], 'text-anchor': 'top', 'text-max-width': 8, 'text-optional': true,
      },
      paint: { 'text-color': p.poi, 'text-halo-color': p.labelHalo, 'text-halo-width': halo, 'text-halo-blur': haloBlur },
    },
    {
      id: 'place-minor', type: 'symbol', source: 'omt', 'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['suburb', 'neighbourhood', 'quarter', 'hamlet', 'village']]],
      layout: { 'text-field': NAME, 'text-font': fontR, 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 11, 16, 14], 'text-transform': upper ? 'uppercase' : 'none', 'text-letter-spacing': upper ? 0.08 : 0, 'text-max-width': 8 },
      paint: { 'text-color': p.label, 'text-halo-color': p.labelHalo, 'text-halo-width': halo, 'text-halo-blur': haloBlur },
    },
    {
      id: 'place-town', type: 'symbol', source: 'omt', 'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['town', 'city']]],
      layout: { 'text-field': NAME, 'text-font': fontB, 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 10, 16, 14, 20], 'text-max-width': 8 },
      paint: { 'text-color': p.placeLabel, 'text-halo-color': p.labelHalo, 'text-halo-width': halo + 0.4, 'text-halo-blur': haloBlur },
    },
    {
      id: 'place-country', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 8,
      filter: ['in', ['get', 'class'], ['literal', ['country', 'state']]],
      layout: { 'text-field': NAME, 'text-font': fontB, 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 10, 6, 16], 'text-transform': 'uppercase', 'text-max-width': 8 },
      paint: { 'text-color': p.label, 'text-halo-color': p.labelHalo, 'text-halo-width': halo, 'text-halo-blur': haloBlur },
    },
  );

  return {
    version: 8,
    name: `waybound-${look}-${theme}`,
    glyphs: CONFIG.glyphs,
    sprite: CONFIG.sprite,
    sources: {
      omt: {
        type: 'vector', url: CONFIG.tiles,
        attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
      },
      ...(buildings3d ? { 'wb-blocks': { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0.2 } } : {}),
    },
    sky: {
      ...(theme === 'night'
        ? { 'sky-color': '#0b1020', 'horizon-color': '#1b2440', 'fog-color': '#0b1020', 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.8 }
        : { 'sky-color': block ? '#7fb2ff' : '#a7cdf2', 'horizon-color': '#e6f0fa', 'fog-color': '#ffffff', 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.9 }),
      ...(T ? T.sky[theme] : {}),
    },
    light: theme === 'night'
      ? { anchor: 'viewport', color: '#9fb0d0', intensity: 0.3 }
      : { anchor: 'viewport', color: '#ffffff', intensity: 0.4 },
    layers,
  };
}

// Satellite look: aerial imagery with the normal look's roads (see-through),
// labels and place badges on top. No 3D buildings: the imagery shows them.
function satelliteStyle(theme) {
  const base = buildStyle({ look: 'normal', theme: 'day', buildings3d: false });
  const keep = (l) => l.type === 'symbol' || /^(road-|rail|path|tunnel|boundary)/.test(l.id);
  const layers = base.layers.filter(keep).map((l) => {
    const c = JSON.parse(JSON.stringify(l));
    if (c.type === 'line') {
      c.paint['line-opacity'] = /-case$/.test(c.id) ? 0.35 : 0.55;
      if (c.id.startsWith('road-minor') || c.id.startsWith('road-service') || c.id === 'path') c.minzoom = Math.max(c.minzoom || 0, 15);
    }
    if (c.type === 'symbol') {
      c.paint = { ...c.paint, 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.85)', 'text-halo-width': 1.6, 'text-halo-blur': 0.3 };
      if (c.id === 'road-label') c.paint['text-color'] = '#fff6d0';
    }
    return c;
  });
  const sat = CONFIG.satellite;
  const url = sat.tiles + (sat.apiKey ? `?token=${encodeURIComponent(sat.apiKey)}` : '');
  return {
    ...base,
    name: `waybound-satellite-${theme}`,
    sources: {
      ...base.sources,
      sat: { type: 'raster', tiles: [url], tileSize: 256, maxzoom: 19, attribution: sat.attribution },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#0b0f14' } },
      {
        id: 'satellite', type: 'raster', source: 'sat',
        paint: theme === 'night'
          ? { 'raster-brightness-max': 0.55, 'raster-saturation': -0.3, 'raster-fade-duration': 150 }
          : { 'raster-fade-duration': 150 },
      },
      ...layers,
    ],
  };
}
