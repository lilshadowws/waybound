// Builds the MapLibre style for every combination of look (normal / block) and
// theme (day / night). Data: OpenMapTiles schema served by OpenFreeMap.
import { CONFIG } from './config.js';
import { THEMES, worldFor } from './themes.js';
import { PALETTE } from './brickgrid.js';
import { fontStacks } from './mapfonts.js';
import { roadMetres, widthExpr, metresToPx } from './roads.js';
import { roadSurface, surfaceExpr } from './roadart.js';
import { worldOf } from './worldmats.js';
import { makeTexture, iconImage, ICON_FOR_CLASS, iconKeyExpr, TEXTURE_LEVELS } from './blockart.js';

export function palette(look, theme) {
  return worldFor(look).palette[theme];
}

// ---------- Textures ----------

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
  if (id.startsWith('rt-')) return roadSurface(id, Math.max(1, Math.min(2, Math.round(window.devicePixelRatio || 1))));
  return null;
}

// Every image id a style needs (textures and icons), for adding up front.
export function imageIds(style) {
  const out = new Set();
  const walk = (v) => {
    if (typeof v === 'string') { if (/^(tex|mc|rt)-/.test(v)) out.add(v); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  style.layers.forEach((l) => { walk(l.paint); walk(l.layout); });
  return [...out];
}

const rgba = (h, a) => `rgba(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',')},${a})`;
const NAME = ['coalesce', ['get', 'name:latin'], ['get', 'name']];

// Copy of an expression with every texture id switched to its zoom-level version.
function levelled(expr, level) {
  if (typeof expr === 'string') return expr.startsWith('tex-') ? `${expr}-z${level}` : expr;
  return Array.isArray(expr) ? expr.map((e) => levelled(e, level)) : expr;
}

export function buildStyle({ look = 'normal', theme = 'day', buildings3d = true } = {}) {
  if (look === 'satellite') return satelliteStyle(theme);
  const T = THEMES[look] || null; // game-inspired look, if any
  const V = worldFor(look); // what every look has: facades, ground, roads, relief
  const p = palette(look, theme);
  const block = look === 'block';
  const lab = V.label;
  // Game looks letter the map in their own typeface, drawn on the phone (mapfonts.js).
  const own = fontStacks(look);
  const fontR = own ? own.text : ['Noto Sans Regular'];
  const fontB = own ? own.title : ['Noto Sans Bold'];
  const fontL = own ? own.text : lab.bold ? fontB : fontR;
  const halo = lab.halo;
  const haloBlur = T ? 0.3 : block ? 0 : 0.5;
  const upper = T ? !!lab.upperPlaces : !block;
  // Pattern texture for a ground layer, or null for a flat colour.
  const groundTex = (key) => V.ground[key] || null;
  const capJoin = V.roads.square ? { 'line-cap': 'butt', 'line-join': 'miter' } : { 'line-cap': 'round', 'line-join': 'round' };

  // Fill helper: plain colour in normal look, pixel texture in block look.
  const fill = (id, sourceLayer, filter, key, extra = {}) => {
    const tn = groundTex(key), paved = /^g(cobble|pave|panel|conc|clay|stripe)$/.test(tn || '');
    return {
      id, type: 'fill', source: 'omt', 'source-layer': sourceLayer, filter,
      paint: tn
        ? { 'fill-pattern': paved ? ['step', ['zoom'], textureId('gplain', p[key]), 15, textureId(tn, p[key])] : textureId(tn, p[key]), ...extra }
        : { 'fill-color': p[key], 'fill-antialias': true, ...extra },
    };
  };

  // Roads. From afar they are the lines of an atlas; from zoom 15 on they turn
  // into the street itself, at its real width, with a surface, lane markings
  // and pavements. One layer draws all classes, so crossings stay clean.
  const R = V.roads;
  const CLASSES = ['service', 'minor', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
  const cls = (of, other) => ['match', ['get', 'class'], ...CLASSES.flatMap((c) => [c, of(c)]), other ?? of('minor')];
  const atlas = (c) => p[c === 'tertiary' ? 'secondary' : c], atlasCase = (c) => (c === 'service' ? p.minorCase : p[(c === 'tertiary' ? 'secondary' : c) + 'Case']);
  const close = (c) => (c === 'service' ? p.asphaltService : c === 'minor' ? p.asphaltMinor : p.asphalt);
  const AT = { service: [0, 0.2, 0.8], minor: [0.1, 0.4, 1.5], tertiary: [0.16, 0.55, 2], secondary: [0.2, 0.8, 2.4], primary: [0.4, 1.3, 2.9], trunk: [0.8, 1.6, 3.1], motorway: [0.9, 1.9, 3.4] };
  // Width: atlas lines up to zoom 14, true metres from 16.5 on; extra = metres added on both sides together.
  const width = (extra = 0, add = 0) => ['interpolate', ['exponential', 2], ['zoom'],
    5, cls((c) => AT[c][0] + add * 0.3), 10, cls((c) => AT[c][1] + add * 0.6), 14, cls((c) => AT[c][2] + add),
    16.5, cls((c) => metresToPx(roadMetres(c) + extra, 16.5) + add * 0.4), 22, cls((c) => metresToPx(roadMetres(c) + extra, 22))];
  const FROM = { service: 14, minor: 12, tertiary: 10, secondary: 9, primary: 7, trunk: 5, motorway: 4 };
  const isRoad = ['in', ['get', 'class'], ['literal', CLASSES]];
  const shown = ['>=', ['zoom'], ['match', ['get', 'class'], ...CLASSES.flatMap((c) => [c, FROM[c]]), 12]];
  const onLand = ['!', ['in', ['coalesce', ['get', 'brunnel'], ''], ['literal', ['tunnel', 'bridge']]]];
  const onBridge = ['==', ['get', 'brunnel'], 'bridge'];
  const line = (id, minzoom, filter, paint, layout = capJoin) => ({ id, type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom, filter: ['all', ...filter], layout: { ...layout, 'line-sort-key': cls((c) => CLASSES.indexOf(c), 0) }, paint });
  const mix = (a, b, z0 = 15, z1 = 16.2) => ['interpolate', ['linear'], ['zoom'], z0, a, z1, b];
  const streets = ['in', ['get', 'class'], ['literal', ['minor', 'tertiary', 'secondary', 'primary']]];
  const lanes = (...k) => ['in', ['get', 'class'], ['literal', k]];
  const twoWay = ['all', ['!=', ['get', 'oneway'], 1], ['!=', ['get', 'oneway'], -1]];
  const flat = { 'line-cap': 'butt', 'line-join': 'round' };
  const roadSet = (id, where) => {
    const out = [line(`road-${id}case`, 4, [isRoad, where, shown], { 'line-color': mix(cls(atlasCase), R.curb ? p.mark : p.walk, 15.2, 16.4), 'line-width': width(R.curb ? 0.9 : 0.5, 1.6) })];
    if (R.curb) out.push(line(`road-${id}curb`, 15, [isRoad, where, ['!=', ['get', 'class'], 'service']], { 'line-color': p.motorwayCase, 'line-width': width(0.9, 1.2), 'line-dasharray': [0.16, 0.16], 'line-opacity': mix(0, 1, 15, 15.6) }, flat));
    out.push(line(`road-${id}fill`, 4, [isRoad, where, shown], { 'line-color': mix(cls(atlas), cls(close)), 'line-width': width() }));
    if (R.surface) out.push(line(`road-${id}surface`, 16.6, [isRoad, where], { 'line-pattern': surfaceExpr(R.surface, CLASSES, roadMetres), 'line-width': width(), 'line-opacity': mix(0, 1, 16.6, 17.2) }));
    return out;
  };
  // Lane markings, in metres: dash lengths are multiples of the line's width.
  const paintW = (m) => ['interpolate', ['exponential', 2], ['zoom'], 16, 0.7, 17.5, Math.max(0.9, metresToPx(m, 17.5)), 22, metresToPx(m, 22)];
  const gap = (inset) => ['interpolate', ['exponential', 2], ['zoom'], 16, cls((c) => metresToPx(roadMetres(c) - inset, 16)), 22, cls((c) => metresToPx(roadMetres(c) - inset, 22))];
  const markFade = mix(0, theme === 'night' ? 0.8 : 0.9, 16, 16.6);
  const marks = [];
  if (R.edge) marks.push(line('road-mark-edge', 16, [lanes('primary', 'trunk', 'motorway', 'secondary'), ['!=', ['get', 'brunnel'], 'tunnel']], { 'line-color': p.mark, 'line-width': paintW(0.14), 'line-gap-width': gap(0.9), 'line-opacity': markFade }, flat));
  if (R.centre === 'double') marks.push(line('road-mark-centre', 16, [lanes('tertiary', 'primary', 'secondary'), twoWay, ['!=', ['get', 'brunnel'], 'tunnel']], { 'line-color': p.markb, 'line-width': paintW(0.12), 'line-gap-width': ['interpolate', ['exponential', 2], ['zoom'], 16, 0.7, 22, metresToPx(0.2, 22)], 'line-opacity': markFade }, flat));
  if (R.centre) marks.push(line('road-mark-lane', 16, [R.centre === 'double' ? ['any', lanes('trunk', 'motorway'), ['all', lanes('primary', 'secondary'), ['!', twoWay]]] : lanes('tertiary', 'secondary', 'primary', 'trunk', 'motorway', ...(look === 'lego' || look === 'kart' ? ['minor'] : [])), ['!=', ['get', 'brunnel'], 'tunnel']], { 'line-color': p.mark, 'line-width': paintW(0.16), 'line-dasharray': [18, 24], 'line-opacity': markFade }, flat));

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

    // Hills, lit in the look's own light; gone by the time streets are read.
    { id: 'relief', type: 'hillshade', source: 'relief', maxzoom: 15, paint: { 'hillshade-shadow-color': rgba(V.relief.shadow, theme === 'night' ? 0.75 : 0.6), 'hillshade-highlight-color': rgba(V.relief.light, theme === 'night' ? 0.12 : 0.4), 'hillshade-accent-color': rgba(V.relief.shadow, 0.25), 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 6, V.relief.strength * 0.6, 12, V.relief.strength, 14, V.relief.strength * 0.7, 15, 0] } },
    {
      id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'], layout: capJoin,
      paint: { 'line-color': p.waterLine, 'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 8, 0.5, 14, 2, 20, 12] },
    },
    { // the bank: sand, quay or ink line just outside the water
      id: 'water-shore', type: 'line', source: 'omt', 'source-layer': 'water', minzoom: 11, filter: ['!=', ['get', 'brunnel'], 'tunnel'], layout: { 'line-join': 'round' },
      paint: { 'line-color': p.shore, 'line-width': widthExpr(look === 'west' ? 3 : 7, { z10: 1, z14: look === 'west' ? 2 : 3 }) },
    },
    fill('water', 'water', ['!=', ['get', 'brunnel'], 'tunnel'], 'water'),
    { // shallows along the edge
      id: 'water-foam', type: 'line', source: 'omt', 'source-layer': 'water', minzoom: 12, filter: ['!=', ['get', 'brunnel'], 'tunnel'], layout: { 'line-join': 'round' },
      paint: { 'line-color': p.foam, 'line-width': widthExpr(2.4, { z14: 1.6 }), 'line-blur': widthExpr(1, { z14: 0.6 }), 'line-opacity': 0.7 },
    },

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
      paint: { 'line-color': p.minor, 'line-opacity': 0.4, 'line-width': width(), 'line-dasharray': [1, 0.5] },
    },

    {
      id: 'path', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 14,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['path', 'track']]], ['!=', ['get', 'brunnel'], 'tunnel']],
      layout: capJoin,
      paint: { 'line-color': p.path, 'line-width': widthExpr(1.5, { z14: 0.9 }), 'line-dasharray': block ? [2, 1] : [2, 1.2] },
    },
    // Pavements lie under every road, so they never cut across one.
    ...(R.walk ? [line('road-walk', 15.4, [streets, onLand], { 'line-color': p.walk, 'line-width': width(4.6), 'line-opacity': mix(0, 1, 15.4, 16.2) })] : []),
    // Light spilling from neon roads.
    ...(R.glow ? [line('road-glow', 11, [lanes('motorway', 'trunk', 'primary', 'secondary'), onLand], { 'line-color': cls(atlas), 'line-width': width(9, 7), 'line-blur': ['interpolate', ['exponential', 2], ['zoom'], 11, 5, 16, 14, 20, 120], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.3, 16, 0.34, 18, 0.2] })] : []),
    ...roadSet('', onLand),
    {
      id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 10,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['rail', 'transit']]], ['!=', ['get', 'brunnel'], 'tunnel']],
      paint: { 'line-color': p.rail, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 15, 1.4, 17, 1] , 'line-gap-width': ['interpolate', ['exponential', 2], ['zoom'], 15.5, 0, 16.5, metresToPx(1.4, 16.5), 22, metresToPx(1.4, 22)] },
    },
    {
      id: 'rail-ties', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 13,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['rail', 'transit']]], ['!=', ['get', 'brunnel'], 'tunnel']],
      paint: { 'line-color': p.rail, 'line-width': widthExpr(2.4, { z14: 3 }), 'line-dasharray': [0.12, 0.36] },
    },
    ...roadSet('bridge-', onBridge),
    ...marks,

    {
      id: 'boundary', type: 'line', source: 'omt', 'source-layer': 'boundary',
      filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': p.boundary, 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.6, 10, 2], 'line-dasharray': [3, 2] },
    },

    // Flat building footprints (also visible when 3D is off).
    {
      id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13,
      paint: { 'fill-color': p.building, 'fill-outline-color': p.buildingOutline, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 1] },
    },
  ];

  if (buildings3d) {
    // 3D buildings come from the 'wb-blocks' source, which js/blocks.js fills
    // from the tile buildings: each building gets walls picked by its height
    // and footprint size, painted by facades.js, voxelart.js or smoothart.js.
    // Sloped roofs, trees, lamps, shadows and night light are js/scenery.js.
    const tex = (k) => textureId(V.walls[k], p.houses[k]);
    const looks = ['match', ['get', 't']];
    for (const k of Object.keys(V.walls)) if (k !== 'slab') looks.push(k, tex(k));
    looks.push(tex('slab'));
    // One fixed-size image per kind: the patched map library keeps its ground size
    // the same at every zoom (see blockart.js), so nothing depends on the zoom.
    const pattern = levelled(looks, TEXTURE_LEVELS[0]);
    layers.push({
      id: 'building-3d', type: 'fill-extrusion', source: 'wb-blocks', minzoom: 14,
      ...(T && T.studs ? { filter: ['!', ['in', ['get', 't'], ['literal', ['stud', 'rbrick']]]] } : {}),
      paint: {
        'fill-extrusion-pattern': pattern,
        'fill-extrusion-height': ['get', 'top'],
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 1],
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
        'symbol-placement': 'line', 'text-field': NAME, 'text-font': fontL,
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 18, 14], 'text-max-angle': 30,
      },
      paint: { 'text-color': p.roadLabel, 'text-halo-color': p.labelHalo, 'text-halo-width': halo, 'text-halo-blur': haloBlur },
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

  const W = worldOf(look, theme); // the sun, the same one the scenery is lit by
  return {
    version: 8,
    name: `waybound-${look}-${theme}`,
    ...(own ? {} : { glyphs: CONFIG.glyphs }), // without a glyph address the map library draws the letters itself
    sprite: CONFIG.sprite,
    sources: {
      omt: {
        type: 'vector', url: CONFIG.tiles,
        attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
      },
      // Terrain Tiles on AWS Open Data, the same free source as the rally notes (js/rally/elevation.js).
      relief: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 12, attribution: '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank">Terrain Tiles</a>' },
      ...(buildings3d ? { 'wb-blocks': { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0.2 } } : {}),
    },
    sky: {
      ...(theme === 'night'
        ? { 'sky-color': '#0b1020', 'horizon-color': '#1b2440', 'fog-color': '#0b1020', 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.8 }
        : { 'sky-color': block ? '#7fb2ff' : '#a7cdf2', 'horizon-color': '#e6f0fa', 'fog-color': '#ffffff', 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.9 }),
      ...(T ? T.sky[theme] : {}),
    },
    light: { anchor: 'map', position: [1.4, W ? W.azimuth : 225, W ? 90 - W.altitude : 45], color: theme === 'night' ? '#b4c2e6' : '#fff6e6', intensity: theme === 'night' ? 0.28 : 0.42 },
    layers,
  };
}

// Satellite look: aerial imagery with the normal look's roads (see-through),
// labels and place badges on top. No 3D buildings: the imagery shows them.
function satelliteStyle(theme) {
  const base = buildStyle({ look: 'normal', theme: 'day', buildings3d: false });
  const keep = (l) => l.type === 'symbol' || /^(road-(bridge-)?(case|fill)$|rail|path|tunnel|boundary)/.test(l.id);
  const layers = base.layers.filter(keep).map((l) => {
    const c = JSON.parse(JSON.stringify(l));
    if (c.type === 'line') {
      c.paint['line-opacity'] = /case$/.test(c.id) ? 0.35 : 0.55;
      if (/^road-/.test(c.id)) c.filter = ['all', c.filter, ['any', ['>=', ['zoom'], 15], ['!', ['in', ['get', 'class'], ['literal', ['minor', 'service']]]]]];
      if (c.id === 'path') c.minzoom = Math.max(c.minzoom || 0, 15);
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
      omt: base.sources.omt,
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
