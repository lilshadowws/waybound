// Makes the pictures of the map styles: the app's own map, without buttons, at every place of js/stills.js.
//   python3 -m http.server 8123 &            (in the repository)
//   node tools/stills/render.mjs [--look cyber,west] [--place vienna] [--theme day] [--jobs 4] [--out .] [--missing]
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
    const ctx = await browser.newContext({ viewport: { width: STILL.w * 1.5, height: STILL.h * 1.5 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
    await ctx.addInitScript(([l, t]) => {
      for (const [k, v] of Object.entries({ look: l, themeMode: t, lookHintSeen: true, buildings3d: true, limitsOn: false, alerts: false })) localStorage.setItem('wb.' + k, JSON.stringify(v));
    }, [look, theme]);
    const page = await ctx.newPage();
    try {
      for (const p of places) {
        const t0 = Date.now(), file = path.join(out, stillUrl(p, look, theme));
        if (process.argv.includes('--missing') && fs.existsSync(file)) continue;
        // A fresh page each time: after many jumps the app takes this slow drawing for a slow phone and leaves out roof details.
        await page.goto(base + '?debug');
        await page.addStyleTag({ content: 'body > *:not(#map), .maplibregl-control-container, .maplibregl-marker { display: none !important; }' });
        await page.waitForFunction(() => window.wbMap && window.wbMap.isStyleLoaded(), null, { timeout: 60000 });
        // Names and badges are too small to read in a picture this size: only the world itself.
        await page.evaluate(() => { for (const l of window.wbMap.getStyle().layers) if (l.type === 'symbol') window.wbMap.setLayoutProperty(l.id, 'visibility', 'none'); });
        await page.evaluate((v) => { window.wbMap.jumpTo({ center: v.at, zoom: v.zoom, bearing: v.bearing, pitch: v.pitch }); }, p); // returns nothing: the map object would be copied out of the page
        // Done when the tiles are in, the buildings (cut up after the tiles arrive) stand, and two pictures in a row are the same.
        let png = null, extruded = 0;
        for (let i = 0; i < 40; i++) {
          await page.waitForTimeout(700);
          const st = await page.evaluate(() => { const m = window.wbMap; return m.loaded() && m.areTilesLoaded() ? m.queryRenderedFeatures().filter((f) => f.layer.type === 'fill-extrusion').length : -1; });
          if (st < 0) { png = null; continue; }
          const now = await page.screenshot();
          if (png && now.equals(png) && st === extruded && (st > 0 || look === 'satellite' || i > 12)) break;
          png = now; extruded = st;
        }
        if (!png) throw new Error(`${p.id}: the map never finished loading`);
        // Trees, lamps and roof details come a moment after the rest.
        await page.waitForTimeout(3000);
        // Done when nothing has been added for two seconds; roofs can still start after a first quiet moment.
        for (let i = 0, quiet = 0, was = ''; i < 60 && quiet < 4; i++) {
          const now = await page.evaluate(() => { const s = window.wbScenery?.stats(); return s ? (s.busy ? '' : `${s.near}|${s.tris}|${s.props}`) : 'none'; });
          quiet = now && now === was ? quiet + 1 : 0; was = now;
          await page.waitForTimeout(500);
        }
        png = await page.screenshot();
        const bytes = await page.evaluate(async ([b64, w, h]) => {
          const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob(), { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
          const c = new OffscreenCanvas(w, h);
          c.getContext('2d').drawImage(img, 0, 0);
          const blob = await c.convertToBlob({ type: 'image/webp', quality: 0.8 });
          return [...new Uint8Array(await blob.arrayBuffer())];
        }, [png.toString('base64'), STILL.w, STILL.h]);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, Buffer.from(bytes));
        console.log(file, `${(bytes.length / 1024).toFixed(0)} kB`, `${((Date.now() - t0) / 1000).toFixed(1)} s`, extruded || look === 'satellite' ? '' : 'NO BUILDINGS', await page.evaluate(() => (window.wbScenery?.stats().quality ?? 2) < 2) ? 'FEWER DETAILS' : '');
      }
    } catch (e) { failed++; console.error(`FAILED ${look} ${theme}: ${e.message}`); }
    await ctx.close();
  }
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
await Promise.all(Array.from({ length: Number(arg('jobs', 4)) }, () => worker(browser)));
await browser.close();
process.exit(failed ? 1 : 0);
