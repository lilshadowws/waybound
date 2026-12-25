// The style menu: every look reachable exactly once, Block under Game worlds, Classic at the very bottom.
import assert from 'node:assert/strict';
import { LOOK_GROUPS, LOOKS, isLook } from '../js/themes.js';

const titles = LOOK_GROUPS.map((g) => g.title);
assert.equal(titles[titles.length - 1], 'Classic', 'Classic is the last group of the menu');
const classic = LOOK_GROUPS.find((g) => g.title === 'Classic');
const games = LOOK_GROUPS.find((g) => g.title === 'Game worlds');
assert.deepEqual(classic.looks, ['normal', 'satellite'], 'the classic looks keep their order');
assert.ok(games.looks.includes('block'), 'Block is a game world');
const all = LOOK_GROUPS.flatMap((g) => g.looks);
assert.equal(new Set(all).size, all.length, 'every look appears once in the menu');
for (const g of LOOK_GROUPS) {
  assert.equal(new Set(g.looks).size, g.looks.length, `no look twice within ${g.title}`);
  for (const id of g.looks) assert.ok(isLook(id), `${g.title}: ${id} is a look`);
}
const listed = new Set(LOOK_GROUPS.flatMap((g) => g.looks));
for (const id of Object.keys(LOOKS)) assert.ok(listed.has(id), `${id} is in the menu`);
// one look, one definition: Block shows twice but is a single entry
assert.equal(Object.keys(LOOKS).filter((id) => id === 'block').length, 1);
// Every look has every feature: facades for each kind of building, all ground
// textures, road surface settings, hill shading, materials, trees and lamps, light.
const { worldFor } = await import('../js/themes.js');
const { FACADE_OF } = await import('../js/blocks.js');
const { WORLD, PROPS } = await import('../js/props.js');
const { MAT_KEYS } = await import('../js/mesh.js');
const { worldOf } = await import('../js/worldmats.js');
const { buildStyle, imageIds } = await import('../js/style.js');
const { ROUTE } = await import('../js/routecolors.js');
const { METERS, meterId } = await import('../js/meters.js');
const { isGround } = await import('../js/groundart.js');
const { hasTexture } = await import('../js/blockart.js');
const GROUND = ['bg', 'residential', 'industrial', 'commercial', 'hospital', 'school', 'cemetery', 'pitch', 'aeroway', 'park', 'wood', 'grass', 'sand', 'water'];
const COLOURS = ['shore', 'foam', 'asphalt', 'asphaltMinor', 'asphaltService', 'walk', 'mark', 'markb', 'building', 'buildingOutline', ...GROUND];
const hex = /^#[0-9a-f]{6}$/i;
for (const look of Object.keys(LOOKS)) {
  assert.ok(ROUTE[look], `${look}: route colours`);
  assert.ok(METERS[meterId(look)], `${look}: speed meter`);
  if (look === 'satellite') continue; // imagery instead of a drawn world
  const V = worldFor(look);
  for (const [size, list] of Object.entries(FACADE_OF[look])) {
    assert.ok(list.length, `${look}: facades for ${size}`);
    for (const k of list.flat()) { assert.ok(V.walls[k], `${look}: texture for ${k}`); assert.ok(hasTexture(V.walls[k]), `${look}: ${V.walls[k]} is painted`); }
  }
  for (const k of GROUND) { assert.ok(k in V.ground, `${look}: ground ${k}`); if (V.ground[k]) assert.ok(isGround(V.ground[k]) || hasTexture(V.ground[k]), `${look}: ground texture ${V.ground[k]}`); }
  assert.ok(V.roads && V.roads.walk && 'surface' in V.roads && V.relief && V.label, `${look}: roads, relief, labels`);
  for (const slot of ['wood', 'park', 'yard', 'street', 'verge', 'open', 'grave']) for (const k of Object.keys(WORLD[look][slot] || { missing: 1 })) assert.ok(PROPS[k], `${look}: ${slot} ${k}`);
  assert.ok(PROPS[WORLD[look].lamp], `${look}: street lamp`);
  for (const theme of ['day', 'night']) {
    for (const k of COLOURS) assert.match(V.palette[theme][k] || '', hex, `${look} ${theme}: colour ${k}`);
    for (const [k, c] of Object.entries(V.palette[theme].houses)) { assert.match(c, hex, `${look} ${theme}: ${k}`); if (theme === 'night') assert.ok(Math.max(...[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))) < 120, `${look}: ${k} counts as night`); }
    const w = worldOf(look, theme);
    assert.equal(w.mats.length, MAT_KEYS.length * 4); assert.ok(w.mats.every(Number.isFinite), `${look} ${theme}: materials`);
    const style = buildStyle({ look, theme });
    assert.ok(!/undefined|NaN/.test(JSON.stringify(style)), `${look} ${theme}: complete style`);
    for (const id of ['road-label', 'building', 'building-3d', 'water-label', 'relief', 'water-shore', 'road-walk', 'road-fill']) assert.ok(style.layers.some((l) => l.id === id), `${look}: layer ${id}`);
    assert.ok(imageIds(style).length > 5, `${look}: textures`);
  }
}
console.log('themes: all passed');
