// The colours of the cursor (js/cursorcolors.js): every look offers some, and each stands out from the
// roads, the ground and the route line it lies on, by day and night.
import assert from 'node:assert/strict';
import { CURSOR_COLOURS, cursorColour, cursorGlow } from '../js/cursorcolors.js';
import { LOOK_GROUPS } from '../js/themes.js';
import { palette } from '../js/style.js';
import { ROUTE } from '../js/routecolors.js';
import { DE } from '../js/lang/de.js';
import { cursorPictures } from '../js/locmark.js';

// How far apart two colours look: their distance in OKLab, 0 the same, about 0.02 just visible, 1 black to white.
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lab = (c) => {
  const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
};
const apart = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
// What the light of the map (js/style.js, js/model.js) makes of a colour seen from above.
const lit = (hex, look, theme) => {
  const c = rgb(hex), night = theme === 'night';
  if (look === 'kart' || look === 'block') return c.map((v, i) => v * (night ? [0.78, 0.82, 0.95][i] : 1));
  const I = night ? 0.28 : 0.42, L = rgb(night ? '#b4c2e6' : '#fff6e6'), k = (1 - I) * 0.1 + Math.max(1 + I - (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]), 1) * 0.9;
  return c.map((v, i) => Math.min(1, Math.max((1 - L[i]) * 0.3, (v + 0.03) * k * L[i])));
};
// What runs round the outside: the plate under it, the bright iron and black wheels of the mine cart, the kart's white bumpers and black tyres.
const EDGE = { souls: (c) => (c.rim ? [c.rim] : []), lego: (c) => (c.plate ? [c.plate] : []), block: () => ['#d5dae0', '#17181b'], cyber: (c) => [c.rim || '#0b0f14'], stellar: (c) => [c.armour || '#2b333c'], kart: (c) => [c.trim || '#ffffff', '#1c1d21'] };
const UNDER = ['bg', 'residential', 'commercial', 'motorway', 'trunk', 'primary', 'secondary', 'minor', 'service', 'asphalt', 'asphaltMinor', 'asphaltService'];

const looks = LOOK_GROUPS.flatMap((g) => g.looks);
assert.deepEqual(Object.keys(CURSOR_COLOURS).sort(), [...looks].sort(), 'every look has colours of its own');
const weak = [];
for (const look of looks) {
  const list = CURSOR_COLOURS[look], [own] = list;
  assert.equal(list.length, 8, look);
  assert.equal(new Set(list.map((c) => c.id)).size, 8, look + ': a name twice');
  assert.equal(new Set(list.map((c) => c.main)).size, 8, look + ': a colour twice');
  assert.equal(cursorColour(look), own); assert.equal(cursorColour(look, 'no such colour'), own); assert.equal(cursorColour(look, list[3].id), list[3]);
  assert.equal(cursorGlow(look), ''); assert.equal(cursorGlow(look, own.id), '', 'its own glow is in css/app.css');
  for (const c of list) {
    for (const v of Object.values(c).flat()) assert.match(String(v), /^(#[0-9a-f]{6}|[A-Za-z ]+)$/, `${look} ${c.name}`);
    assert.ok(Object.hasOwn(DE, c.name), 'no German name: ' + c.name);
    if (c === own) continue; // the design as it always was
    assert.match(cursorGlow(look, c.id), /^\d+, \d+, \d+$/);
    for (const theme of ['day', 'night']) {
      const p = palette(look === 'satellite' ? 'normal' : look, theme), main = lit(c.main, look, theme), edge = (EDGE[look]?.(c) || [c.second]).map((h) => lit(h, look, theme));
      if (Math.max(...[...edge, lit(c.second, look, theme)].map((r) => apart(main, r))) < 0.25) weak.push(`${look} ${c.name} ${theme}: the two colours are too alike`);
      for (const [where, hex] of [...UNDER.map((k) => [k, p[k]]), ['route', ROUTE[look][theme].line]]) {
        const m = apart(main, rgb(hex)), r = Math.max(0, ...edge.map((x) => apart(x, rgb(hex))));
        if (m < 0.15 && r < 0.25) weak.push(`${look} ${c.name} ${theme} on ${where}: ${m.toFixed(2)}, edge ${r.toFixed(2)}`);
      }
    }
  }
  // No two look alike: a fifth of the picture, or more, is of another colour
  const paint = cursorPictures(look, 32), pics = list.map((c) => { const q = paint(c); return Array.from({ length: q.length / 4 }, (_, i) => (q[i * 4 + 3] === 255 ? [...q.slice(i * 4, i * 4 + 3)].map((v) => v / 255) : null)); });
  pics.forEach((a, i) => pics.slice(0, i).forEach((b, j) => {
    const both = a.map((p, k) => [p, b[k]]).filter(([p, q]) => p && q), other = both.filter(([p, q]) => apart(p, q) >= 0.1).length / both.length;
    if (process.env.SHOW) console.log(look, list[i].name, list[j].name, other.toFixed(3));
    if (other < 0.2) weak.push(`${look}: ${list[i].name} and ${list[j].name} look alike (${Math.round(other * 100)}% of the picture differs)`);
  }));
}
assert.deepEqual(weak, [], 'too little contrast:\n' + weak.join('\n'));
assert.equal(cursorColour('no such look').id, CURSOR_COLOURS.normal[0].id);
console.log('cursor colours: all passed');
