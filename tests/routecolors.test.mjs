import assert from 'node:assert/strict';
import { ROUTE } from '../js/routecolors.js';
import { palette } from '../js/style.js';

const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const ROADS = ['motorway', 'trunk', 'primary', 'secondary', 'minor', 'service', 'asphalt', 'asphaltMinor', 'asphaltService'];
const report = [], fails = [];
for (const look of Object.keys(ROUTE)) {
  for (const theme of ['day', 'night']) {
    const r = ROUTE[look][theme];
    const p = palette(look === 'satellite' ? 'normal' : look, theme);
    // The line must stand apart from every road fill, or at least from the ground (bg)
    // with the casing marking its edge against anything of a similar colour.
    for (const road of ROADS) {
      const line = contrast(r.line, p[road]), cas = contrast(r.casing, p[road]);
      report.push(`${look} ${theme} ${road}: line ${line.toFixed(1)} casing ${cas.toFixed(1)}`);
      if (look !== 'satellite' && !(line >= 2 || cas >= 3.5)) fails.push(`${look} ${theme} route line vs ${road} (${line.toFixed(2)}, casing ${cas.toFixed(2)})`);
    }
    if (look !== 'satellite' && !(contrast(r.line, p.bg) >= 2 || contrast(r.casing, p.bg) >= 3)) fails.push(`${look} ${theme} route vs ground`);
  }
}
assert.deepEqual(fails, [], 'route colours too close to the roads:\n' + fails.join('\n'));
if (process.env.VERBOSE) console.log(report.join('\n'));
console.log('route colour tests passed');
