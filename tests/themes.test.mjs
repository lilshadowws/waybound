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
console.log('themes: all passed');
