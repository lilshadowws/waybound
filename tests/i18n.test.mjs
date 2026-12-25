// Every text of the app has a German version, with the same placeholders, and the languages stay separate.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DE } from '../js/lang/de.js';
import { tr, setUiLang, uiLang } from '../js/i18n.js';
import { fmtDistance, fmtAgo } from '../js/geo.js';
import { CATEGORIES, matchCategory } from '../js/poicats.js';
import { LOOKS, LOOK_GROUPS } from '../js/themes.js';
import { VOICES } from '../js/neural/catalog.js';
import { MODES, stepText } from '../js/routing.js';
import { noteShort } from '../js/rally/phrases.js';

globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
const { QUICK, EVENTS, STATUS } = await import('../js/party/ui.js');
const { TEXT } = await import('../js/social.js');

const root = new URL('../', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8');
const need = new Map(); // text -> where
const add = (s, where) => { if (s && /[A-Za-z]{2}/.test(s)) need.set(s, where); };
const STR = `'(?:[^'\\\\\\n]|\\\\.)*'|"(?:[^"\\\\\\n]|\\\\.)*"`;
for (const f of fs.readdirSync(new URL('js', root), { recursive: true })) {
  if (!f.endsWith('.js') || f.startsWith('lang') || f === 'i18n.js') continue;
  const src = read('js/' + f);
  for (const m of src.matchAll(new RegExp(`\\btr\\(\\s*(${STR})`, 'g'))) add((0, eval)(m[1]), f);
  // tr(condition ? 'a' : 'b')
  for (const m of src.matchAll(new RegExp(`\\btr\\([^'"\`;]*(?:=== '\\w+' )?\\? (${STR}) : (?:[\\w.]+ === '\\w+' \\? (${STR}) : )?(${STR})`, 'g'))) for (const x of m.slice(1)) if (x) add((0, eval)(x), f);
}
assert.ok(need.size > 250, 'found the texts: ' + need.size);
for (const m of read('js/app.js').matchAll(/\{ id: '\w+', icon: '[^']+', title: '([^']+)'/g)) add(m[1], 'settings page');
const html = read('index.html').replace(/<script[\s\S]*?<\/script>|<head>[\s\S]*?<\/head>|<!--[\s\S]*?-->/g, '');
for (const m of html.matchAll(/>([^<>]+)</g)) add(m[1].trim(), 'index.html');
for (const m of html.matchAll(/(?:title|aria-label|placeholder|data-tr)="([^"]+)"/g)) add(m[1], 'index.html');
for (const c of CATEGORIES) add(c.label, 'poicats');
for (const m of read('js/hazards.js').matchAll(/label: '([^']+)'/g)) add(m[1], 'hazards');
for (const x of Object.values(MODES)) add(x.label, 'routing');
for (const g of LOOK_GROUPS) { add(g.title, 'themes'); for (const id of g.looks) add(LOOKS[id].blurb, 'themes'); }
for (const v of VOICES) add(v.note, 'voices');
for (const x of Object.values(QUICK)) add(x[1], 'quick messages');
for (const x of [...Object.values(EVENTS), ...Object.values(STATUS), ...Object.values(TEXT)]) add(x, 'party');
// tr({ a: 'x', b: 'y' }[key]) and the sign-in errors
for (const f of ['js/party/ui.js', 'js/social.js']) {
  for (const m of read(f).matchAll(/\btr\(\{([^}]*)\}\[/g)) for (const x of m[1].matchAll(/: '([^']+)'/g)) add(x[1], f);
  for (const m of read(f).matchAll(/\btr\([^()'"]*(?:\([^()]*\)[^()'"]*)*\? (?:\([^?]*\? )?'([^']+)' : '([^']+)'/g)) { add(m[1], f); add(m[2], f); }
}
for (const m of (/const map = \{([\s\S]*?)\n  \};/.exec(read('js/social.js'))[1]).matchAll(/: '([^']+)'/g)) add(m[1], 'social.js');
const missing = [...need].filter(([s]) => !Object.hasOwn(DE, s));
assert.deepEqual(missing, [], 'texts without a German version');
const holes = (s) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
for (const [en, de] of Object.entries(DE)) assert.equal(holes(de), holes(en), 'placeholders of: ' + en);

// English is the default and untouched
assert.equal(uiLang(), 'en');
assert.equal(tr('Settings|button'), 'Settings');
assert.equal(tr('{d} ahead', { d: '300 m' }), '300 m ahead');
assert.equal(fmtDistance(1234), '1.2 km');
const step = { name: 'Hauptstraße', maneuver: { type: 'turn', modifier: 'left' } };
assert.equal(stepText(step), 'Turn left onto Hauptstraße');
const note = { kind: 'corner', dir: 'L', grade: 4, mods: { tightens: 2 } };
assert.equal(noteShort(note), 'L4 tightens 2');

assert.equal(setUiLang('de'), 'de');
assert.equal(tr('{d} ahead', { d: '300 m' }), 'in 300 m');
assert.equal(fmtDistance(1234), '1,2 km');
assert.equal(fmtAgo(5 * 60e3), 'vor 5 min');
assert.match(stepText(step), /^Links abbiegen .*Hauptstraße/);
assert.equal(noteShort(note, 'de'), 'L4 macht zu 2');
// the one-tap searches put the German word in the search box: it has to find the same kind
for (const c of CATEGORIES) assert.equal(matchCategory(tr(c.label))?.id, c.id, `${c.label} -> ${tr(c.label)}`);
assert.equal(setUiLang('auto', 'de-AT'), 'de');
assert.equal(setUiLang('auto', 'fr-FR'), 'en');
assert.equal(setUiLang('xx'), 'en');
console.log(`i18n: all passed (${need.size} texts)`);
