// Makes the pictures of the map styles: the app's own map, without buttons, at every place of js/stills.js.
//   python3 -m http.server 8123 &            (in the repository)
//   node tools/stills/render.mjs [--look cyber,west] [--place vienna] [--theme day] [--jobs 4] [--out stills]
// Needs Playwright with Chromium; the page writes the WebP files itself.
// Needs the network (tiles.openfreemap.org, server.arcgisonline.com). Run it again after changing a look or a place.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { PLACES, STILL, stillUrl } from '../../js/stills.js';
import { LOOKS } from '../../js/themes.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (name, d) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : d; };
const pick = (name, all) => { const v = arg(name, ''); return v ? all.filter((x) => v.split(',').includes(x.id ?? x)) : all; };
const looks = pick('look', Object.keys(LOOKS)), places = pick('place', PLACES), themes = pick('theme', ['day', 'night']);
const out = arg('out', '.'), base = arg('url', 'http://localhost:8123/');
const queue = looks.flatMap((look) => themes.map((theme) => ({ look, theme })));
let failed = 0;

async function worker(browser) {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const { look, theme } = job;
    // Drawn at twice the size of the file, so lines and windows come out smooth.
    const ctx = await browser.newContext({ viewport: { width: STILL.w * 1.5, height: STILL.h * 1.5 }, deviceScaleFactor: 1.5, serviceWorkers: 'block' });
    await ctx.addInitScript(([l, t]) => {
      for (const [k, v] of Object.entries({ look: l, themeMode: t, lookHintSeen: true, buildings3d: true, limitsOn: false, alerts: false })) localStorage.setItem('wb.' + k, JSON.stringify(v));
    }, [look, theme]);
    const page = await ctx.newPage();
    try {
      await page.goto(base + '?debug');
      await page.addStyleTag({ content: 'body > *:not(#map), .maplibregl-control-container, .maplibregl-marker { display: none !important; }' });
      await page.waitForFunction(() => window.wbMap && window.wbMap.isStyleLoaded(), null, { timeout: 60000 });
      for (const p of places) {
        const t0 = Date.now();
        await page.evaluate((v) => new Promise((done) => {
          const m = window.wbMap;
          m.jumpTo({ center: v.at, zoom: v.zoom, bearing: v.bearing, pitch: v.pitch });
          const end = () => { clearTimeout(limit); setTimeout(done, 700); }; // buildings are cut up just after the tiles arrive
          const limit = setTimeout(end, 40000);
          setTimeout(() => (m.loaded() && m.areTilesLoaded() ? end() : m.once('idle', end)), 400);
        }), p);
        await page.waitForTimeout(300);
        const png = await page.screenshot();
        const bytes = await page.evaluate(async ([b64, w, h]) => {
          const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob(), { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
          const c = new OffscreenCanvas(w, h);
          c.getContext('2d').drawImage(img, 0, 0);
          const blob = await c.convertToBlob({ type: 'image/webp', quality: 0.8 });
          return [...new Uint8Array(await blob.arrayBuffer())];
        }, [png.toString('base64'), STILL.w, STILL.h]);
        const file = path.join(out, stillUrl(p, look, theme));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, Buffer.from(bytes));
        console.log(file, `${(bytes.length / 1024).toFixed(0)} kB`, `${((Date.now() - t0) / 1000).toFixed(1)} s`, bytes.length < 6000 ? 'SUSPICIOUSLY EMPTY' : '');
      }
    } catch (e) { failed++; console.error(`FAILED ${look} ${theme}: ${e.message}`); }
    await ctx.close();
  }
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
await Promise.all(Array.from({ length: Number(arg('jobs', 4)) }, () => worker(browser)));
await browser.close();
process.exit(failed ? 1 : 0);
