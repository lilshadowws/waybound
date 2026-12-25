// The parts of the interface that work without a page: icons, turn and lane arrows, saved places, the pictures' places.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { icon, hasIcon, turnIcon, lanesOf, lanesHtml, modeIcon } from '../js/icons.js';
import { createSaved } from '../js/saved.js';
import { PLACES, placeFor, stillUrl, DEFAULT_PLACE } from '../js/stills.js';
import { LOOKS } from '../js/themes.js';
import { DE } from '../js/lang/de.js';

const root = new URL('../', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8');

// Every icon named in the page and in the app exists.
const names = [...read('index.html').matchAll(/data-icon="([\w-]+)"/g), ...read('js/app.js').matchAll(/\bicon\('([\w-]+)'/g), ...read('js/app.js').matchAll(/\{ id: '\w+', icon: '([^']+)', title/g)].map((m) => m[1]);
assert.ok(names.length > 25);
for (const n of names) assert.ok(hasIcon(n), 'icon ' + n);
assert.match(icon('search', 20), /width="20"/);
assert.notEqual(modeIcon('car'), modeIcon('foot'));

// Turn arrows
const step = (type, modifier, more = {}) => ({ driving_side: 'right', maneuver: { type, modifier, ...more } });
const mirrored = (s) => s.includes('scale(-1 1)');
assert.ok(mirrored(turnIcon(step('turn', 'left'))) && !mirrored(turnIcon(step('turn', 'right'))));
assert.ok(mirrored(turnIcon(step('fork', 'slight left'))) && !mirrored(turnIcon(step('fork', 'slight right'))));
assert.notEqual(turnIcon(step('turn', 'right')), turnIcon(step('turn', 'slight right')));
assert.ok(!mirrored(turnIcon(step('continue', 'uturn'))) && mirrored(turnIcon({ ...step('continue', 'uturn'), driving_side: 'left' })), 'a U-turn goes left where you drive on the right');
// A roundabout: the exit points where you really leave it, with its number inside
const rb = step('roundabout', 'right', { exit: 3, bearing_before: 90, bearing_after: 120 });
const out = { maneuver: { type: 'exit roundabout', bearing_after: 0 } }; // leaving north when coming in eastwards: to the left, 270
assert.match(turnIcon(rb, out), /rotate\(270\)/);
assert.match(turnIcon(rb, out), />3</);
assert.match(turnIcon(rb), /rotate\(90\)/, 'without the exit step the modifier decides');
assert.doesNotThrow(() => { turnIcon(null); turnIcon({}); turnIcon({ maneuver: {} }); });

// Lanes: shown only when there is something to choose
const lane = (valid, ...indications) => ({ valid, indications });
const withLanes = (...lanes) => ({ ...step('turn', 'left'), intersections: [{ lanes }] });
assert.equal(lanesOf(step('turn', 'left')), null);
assert.equal(lanesOf(withLanes(lane(true, 'left'), lane(true, 'left'))), null);
assert.equal(lanesOf(withLanes(lane(false, 'left'), lane(false, 'straight'))), null);
const html = lanesHtml(withLanes(lane(true, 'straight', 'left'), lane(false, 'straight'), lane(false, 'right')));
assert.equal((html.match(/class="lane/g) || []).length, 3);
assert.equal((html.match(/class="lane ok"/g) || []).length, 1);
assert.ok(mirrored(html.split('</span>')[0]), 'a lane for straight and left shows the way you take');

// Saved places
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const st = mem(), sv = createSaved(st);
const P = (title, lon, lat, kind = '') => ({ title, subtitle: '', kind, coord: [lon, lat] });
sv.set('home', P('Home street 1', 16.37, 48.2));
assert.equal(sv.roleOf(P('x', 16.3701, 48.2001)), 'home');
assert.equal(sv.toggleStar(P('Cafe', 16.4, 48.21)), true);
assert.equal(createSaved(st).stars()[0].title, 'Cafe', 'kept');
assert.equal(sv.toggleStar(P('Cafe', 16.4, 48.21)), false);
for (let i = 0; i < 20; i++) sv.visit(P('p' + i, 10 + i, 48));
sv.visit(P('p5', 15, 48));
assert.equal(sv.recent().length, 12);
assert.equal(sv.recent()[0].title, 'p5');
sv.visit(P('Anna', 1, 1, 'friend'));
assert.notEqual(sv.recent()[0].title, 'Anna', 'where friends were is not kept');
sv.set('home', null);
assert.equal(createSaved(st).home, null);
const broken = mem(); broken.setItem('wb.places', '{"home":{"title":"x"},"stars":[null,{"coord":[1]}]}');
assert.deepEqual([createSaved(broken).home, createSaved(broken).stars()], [null, []]);

// Which place's pictures you see
assert.equal(placeFor({ country: 'AT', pos: [16.4, 48.2] }).id, 'vienna');
assert.equal(placeFor({ country: 'AT', pos: [13.0, 47.8] }).id, 'salzburg');
assert.equal(placeFor({ country: 'DE', pos: [13.0, 47.9] }).cc[0], 'DE', 'your own country before a nearer place abroad');
assert.equal(placeFor({ country: 'ZA', pos: [18.4, -33.9] }).id, placeFor({ pos: [18.4, -33.9] }).id);
assert.equal(placeFor({ language: 'fr-FR' }).id, 'paris');
assert.equal(placeFor({ language: 'xx' }).id, DEFAULT_PLACE);
assert.equal(placeFor().id, DEFAULT_PLACE);
assert.equal(new Set(PLACES.map((p) => p.id)).size, PLACES.length);
for (const p of PLACES) assert.ok(Object.hasOwn(DE, p.name), 'German name of ' + p.name);
assert.equal(stillUrl(PLACES[0], 'cyber', 'night'), 'stills/vienna/cyber-night.webp');
// Once pictures are in, they are all in: every look, day and night, at every place.
const dir = new URL('stills/', root);
if (fs.existsSync(dir)) for (const p of PLACES) for (const l of Object.keys(LOOKS)) for (const t of ['day', 'night']) assert.ok(fs.existsSync(new URL(stillUrl(p, l, t), root)), stillUrl(p, l, t));

// Everything the service worker keeps for offline exists, and every module the app loads is in it.
const shell = [...read('sw.js').match(/SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
for (const f of shell) if (f !== './') assert.ok(fs.existsSync(new URL(f, root)), 'sw.js lists ' + f);
for (const f of fs.readdirSync(new URL('js', root), { recursive: true })) if (f.endsWith('.js')) assert.ok(shell.includes('js/' + f.replaceAll('\\', '/')), 'sw.js misses js/' + f);

// Text on the main surfaces is readable in every look (WCAG: 4.5 to 1).
const css = read('css/app.css').replace(/\/\*[\s\S]*?\*\//g, '');
const varsOf = (sel) => { const m = css.match(new RegExp('(?:^|\\n)' + sel.replace(/[.]/g, '\\.') + ' \\{([^}]*)\\}')); return m ? Object.fromEntries([...m[1].matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map((x) => [x[1], x[2]])) : {}; };
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
for (const look of ['', ...Object.keys(LOOKS)]) for (const night of [false, true]) {
  const sel = look === 'block' ? 'body.block' : 'body.t-' + look;
  const v = { ...varsOf(':root'), ...(night ? varsOf('body.night') : {}), ...(look ? varsOf(sel) : {}), ...(look && night ? varsOf(sel + '.night') : {}) };
  for (const [a, b] of [['--fg', '--bg'], ['--fg', '--bg-2'], ['--muted', '--bg'], ['--muted', '--bg-2'], ['--accent-fg', '--accent'], ['--banner-fg', '--banner'], ['--banner-hi', '--banner']]) {
    const r = ratio(v[a], v[b]);
    assert.ok(r >= 4.5, `${look || 'plain'} ${night ? 'night' : 'day'}: ${a} on ${b} is ${r.toFixed(2)}`);
  }
  const link = ratio(v['--accent'], v['--bg']);
  assert.ok(link >= 4.5, `${look || 'plain'} ${night ? 'night' : 'day'}: accent on the panel is ${link.toFixed(2)}`);
}
