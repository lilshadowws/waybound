// Builds the MapLibre style for every combination of look (normal / block) and
// theme (day / night). Data: OpenMapTiles schema served by OpenFreeMap.
import { CONFIG } from './config.js';
import { makeTexture, iconImage, ICON_FOR_CLASS, iconKeyExpr, TEXTURE_LEVELS } from './blockart.js';

const PALETTES = {
  normal: {
    day: {
      bg: '#f3f0ea', water: '#a9d3f0', waterLine: '#8cc0e6', park: '#cde8c0', wood: '#b6d9a4',
      grass: '#d8ecc9', sand: '#f2e8c4', residential: '#ede8e1', industrial: '#e8e0e6', commercial: '#f4e4e1',
      hospital: '#f6dede', school: '#f3edd3', cemetery: '#d6e3cf', pitch: '#bfe3b4', aeroway: '#e4e1ea',
      building: '#dcd5cb', buildingOutline: '#cbc2b6', extrusion: '#e2dbd1',
      motorway: '#f6ad57', motorwayCase: '#d48a33', trunk: '#fbc87b', trunkCase: '#d9a552',
      primary: '#fde5a3', primaryCase: '#d7bd77', secondary: '#ffffff', secondaryCase: '#cfc7bb',
      minor: '#ffffff', minorCase: '#d9d2c7', service: '#ffffff', path: '#b9a58f', rail: '#a3a3a3',
      boundary: '#9e8fb3', label: '#3a3a3a', labelHalo: '#ffffff', roadLabel: '#555555',
      poi: '#5b6b7a', waterLabel: '#3f78a8', placeLabel: '#222222',
      houses: { plank: '#efe3d0', brick: '#e9dccb', hall: '#d5d9dd', stone: '#e2ddd5', quartz: '#bfd3e6', tile: '#c47a5c', slate: '#8893a1', edge: '#cdbfae', slab: '#d4d0c8', box: '#c4c0b8' },
    },
    night: {
      bg: '#1a1d24', water: '#0e2539', waterLine: '#123150', park: '#1b2a21', wood: '#1d3125',
      grass: '#1d2a22', sand: '#2a2820', residential: '#1f222a', industrial: '#232029', commercial: '#26212a',
      hospital: '#2c1f24', school: '#29261d', cemetery: '#1f2a22', pitch: '#1e3024', aeroway: '#23232b',
      building: '#2a2e37', buildingOutline: '#20242c', extrusion: '#323844',
      motorway: '#a8703a', motorwayCase: '#5a3b1d', trunk: '#8a6a3c', trunkCase: '#4a3820',
      primary: '#6b5e45', primaryCase: '#3a3326', secondary: '#4a505c', secondaryCase: '#262a32',
      minor: '#3a3f4a', minorCase: '#22262e', service: '#343944', path: '#5c5446', rail: '#4f5560',
      boundary: '#6c5f80', label: '#d9dde5', labelHalo: '#12151b', roadLabel: '#b4bac5',
      poi: '#9aa6b4', waterLabel: '#6aa1cf', placeLabel: '#eef1f6',
      houses: { plank: '#3d3933', brick: '#3a3632', hall: '#30343a', stone: '#36383d', quartz: '#2f3d4d', tile: '#5e3d32', slate: '#3c434e', edge: '#2c2f36', slab: '#2e3138', box: '#3a3d44' },
    },
  },
  // Block look: colours of the pixel textures, inspired by blocky voxel games.
  block: {
    day: {
      bg: '#6aa84f', water: '#3b6fd8', waterLine: '#2f5bb8', park: '#5e9e3c', wood: '#3d6b25',
      grass: '#73b04f', sand: '#dccf98', residential: '#7aa65a', industrial: '#8b8b8b', commercial: '#9c8b6e',
      hospital: '#c9c3b5', school: '#b5a27a', cemetery: '#5f7f4a', pitch: '#7fbf5a', aeroway: '#8f8f8f',
      building: '#8f8f8f', buildingOutline: '#5e4a2b', extrusion: '#b08a52',
      wallplank: '#b08a52', wallbrick: '#9c4a3a', wallstone: '#8c8c8c', wallquartz: '#e6e1d6',
      rooftile: '#7a3b2e', roofslab: '#9d9d9d', wallhall: '#a7a49c', roofedge: '#5b5b5b', roofbox: '#b9b6ae', roofslate: '#56606e',
      motorway: '#6e6e6e', motorwayCase: '#3e3e3e', trunk: '#787878', trunkCase: '#444444',
      primary: '#8a8a8a', primaryCase: '#4c4c4c', secondary: '#9a9a9a', secondaryCase: '#555555',
      minor: '#a89f91', minorCase: '#6b6357', service: '#b3a994', path: '#9b7348', rail: '#5b4a36',
      boundary: '#7a3fa0', label: '#ffffff', labelHalo: '#2b2b2b', roadLabel: '#ffffff',
      poi: '#fff3a0', waterLabel: '#d8e8ff', placeLabel: '#ffff6b',
    },
    night: {
      bg: '#1f3319', water: '#13224a', waterLine: '#0f1b3d', park: '#1d3214', wood: '#13240c',
      grass: '#22391a', sand: '#4a4532', residential: '#22351c', industrial: '#2f2f33', commercial: '#33302a',
      hospital: '#3c3a37', school: '#3a3426', cemetery: '#1f2c19', pitch: '#253d1c', aeroway: '#2d2d31',
      building: '#3a3a3e', buildingOutline: '#1c160d', extrusion: '#4a3a22',
      wallplank: '#4d3c24', wallbrick: '#45231c', wallstone: '#3d3d40', wallquartz: '#5c5a55',
      rooftile: '#3a1e18', roofslab: '#444448', wallhall: '#424140', roofedge: '#2a2a2c', roofbox: '#4e4d4a', roofslate: '#262b33',
      motorway: '#3a3a3d', motorwayCase: '#1b1b1d', trunk: '#3f3f42', trunkCase: '#1d1d1f',
      primary: '#454548', primaryCase: '#202022', secondary: '#4c4c50', secondaryCase: '#232325',
      minor: '#4a463f', minorCase: '#28251f', service: '#4f4a42', path: '#4a3722', rail: '#2a2219',
      boundary: '#5a2f78', label: '#f0f0f0', labelHalo: '#000000', roadLabel: '#e8e8e8',
      poi: '#ffd24a', waterLabel: '#9fb8ff', placeLabel: '#ffe36b',
    },
  },
};

export function palette(look, theme) {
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
  const p = PALETTES[look][theme];
  const block = look === 'block';
  const fontR = ['Noto Sans Regular'];
  const fontB = ['Noto Sans Bold'];
  const halo = block ? 2 : 1.4;
  const haloBlur = block ? 0 : 0.5;
  const capJoin = block ? { 'line-cap': 'butt', 'line-join': 'miter' } : { 'line-cap': 'round', 'line-join': 'round' };

  // Fill helper: plain colour in normal look, pixel texture in block look.
  const fill = (id, sourceLayer, filter, key, extra = {}) => {
    const layer = {
      id, type: 'fill', source: 'omt', 'source-layer': sourceLayer, filter,
      paint: block
        ? { 'fill-pattern': textureId(key, p[key]), ...extra }
        : { 'fill-color': p[key], 'fill-antialias': true, ...extra },
    };
    return layer;
  };

  const roadW = (base) => ['interpolate', ['exponential', 1.5], ['zoom'], 5, base * 0.15, 10, base * 0.5, 14, base * 1.6, 18, base * 9, 20, base * 22];
  const road = (id, classes, color, caseColor, base, minzoom = 0, extraFilter = null) => {
    const f = ['all', ['in', ['get', 'class'], ['literal', classes]], ['!=', ['get', 'brunnel'], 'tunnel']];
    if (extraFilter) f.push(extraFilter);
    return [
      {
        id: id + '-case', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom, filter: f,
        layout: capJoin,
        paint: { 'line-color': caseColor, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 5, base * 0.3, 10, base * 0.9, 14, base * 2.3, 18, base * 11, 20, base * 26] },
      },
      {
        id, type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom, filter: f,
        layout: capJoin,
        paint: { 'line-color': color, 'line-width': roadW(base) },
      },
    ];
  };

  const layers = [
    block
      ? { id: 'background', type: 'background', paint: { 'background-pattern': textureId('bg', p.bg) } }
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
    // and footprint size, and a roof shaped to its size (stepped roofs on
    // houses and blocks of flats, flat roofs with a rooftop housing on towers
    // and halls). Block look: pixel textures. Normal look: plain colours.
    const KINDS = { plank: 'wallplank', brick: 'wallbrick', stone: 'wallstone', hall: 'wallhall', quartz: 'wallquartz', tile: 'rooftile', slate: 'roofslate', edge: 'roofedge', box: 'roofbox', slab: 'roofslab' };
    const looks = ['match', ['get', 't']];
    for (const [k, tex] of Object.entries(KINDS)) {
      if (k === 'slab') continue;
      looks.push(k, block ? textureId(tex, p[tex]) : p.houses[k]);
    }
    looks.push(block ? textureId('roofslab', p.roofslab) : p.houses.slab);
    // Zoom must be the outermost input, so the per-zoom texture versions wrap
    // the whole match.
    const pattern = ['step', ['zoom'], levelled(looks, TEXTURE_LEVELS[0])];
    for (const z of TEXTURE_LEVELS.slice(1)) pattern.push(z, levelled(looks, z));
    layers.push({
      id: 'building-3d', type: 'fill-extrusion', source: 'wb-blocks', minzoom: 14,
      paint: {
        ...(block ? { 'fill-extrusion-pattern': pattern } : { 'fill-extrusion-color': looks }),
        'fill-extrusion-height': ['get', 'top'],
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, block ? 1 : 0.92],
        'fill-extrusion-vertical-gradient': false,
      },
    });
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
        'symbol-placement': 'line', 'text-field': NAME, 'text-font': block ? fontB : fontR,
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
        'icon-image': block ? ICON_FOR_CLASS : ['concat', iconKeyExpr('nb-'), '|', ['get', 'class'], '|', ['coalesce', ['get', 'subclass'], '']],
        'icon-size': 1,
        'text-field': NAME, 'text-font': fontR, 'text-size': 11,
        'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 8, 'text-optional': true,
      },
      paint: { 'text-color': p.poi, 'text-halo-color': p.labelHalo, 'text-halo-width': halo, 'text-halo-blur': haloBlur },
    },
    {
      id: 'place-minor', type: 'symbol', source: 'omt', 'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['suburb', 'neighbourhood', 'quarter', 'hamlet', 'village']]],
      layout: { 'text-field': NAME, 'text-font': fontR, 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 11, 16, 14], 'text-transform': block ? 'none' : 'uppercase', 'text-letter-spacing': block ? 0 : 0.08, 'text-max-width': 8 },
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
    sky: theme === 'night'
      ? { 'sky-color': '#0b1020', 'horizon-color': '#1b2440', 'fog-color': '#0b1020', 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.8 }
      : { 'sky-color': block ? '#7fb2ff' : '#a7cdf2', 'horizon-color': '#e6f0fa', 'fog-color': '#ffffff', 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.9 },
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
