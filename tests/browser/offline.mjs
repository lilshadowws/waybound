// Starts the app without a connection, and on one that hangs, with the real service worker:
//   node tests/browser/offline.mjs            (needs Playwright, about 20 seconds)
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { serve, listen, playwright } from './server.mjs';
const pw = playwright();
let mode = 'on', asked = 0; const hung = [];
const waitUntil = async (fn) => { for (let i = 0; i < 100 && !fn(); i++) await new Promise((r) => setTimeout(r, 50)); assert.ok(fn(), String(fn)); };
const { server, home: HOME } = await serve({ headers: { 'cache-control': 'no-store' }, first: (q, s, f) => {
  asked++;
  if (mode === 'off') { q.socket.destroy(); return true; }
  if (mode === 'hang') { hung.push(q.url); return true; } // connected, but nothing ever comes
  if (mode === 'stall' && fs.existsSync(f)) { hung.push(q.url); s.writeHead(200, { 'content-type': 'image/webp', 'content-length': 50000 }); s.write('RIFF'); return true; } // starts to answer, then nothing more
  return false;
} });
const browser = await pw.chromium.launch();
const ctx = await browser.newContext({ ...pw.devices['Pixel 7'], deviceScaleFactor: 1 });
await ctx.route(/^https:/, (r) => r.abort());
let page = await ctx.newPage(); const errors = [];
const start = async () => {
  await page.close(); page = await ctx.newPage(); listen(page, errors);
  const t = Date.now(); await page.goto(HOME + '?debug', { waitUntil: 'commit' }); await page.waitForFunction(() => window.wbMap && document.querySelector('#look-thumb')?.src, null, { timeout: 30000 });
  return Date.now() - t;
};
let failed = 0;
const check = async (name, fn) => { try { console.log(`ok   ${name} — ${await fn()}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.stack.split('\n').slice(0, 5).join('\n     ')}`); } };
await page.goto(HOME); await page.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; }); // the app does this by itself on https
await check('a normal start asks the network, so updates arrive', async () => { asked = 0; const t = await start(); assert.ok(asked > 50, `${asked} files`); return `${t} ms`; });
await check('a page is kept without the code in its address, and still opens with one', async () => {
  const kept = () => page.evaluate(async () => { const r = []; for (const k of await caches.keys()) for (const q of await (await caches.open(k)).keys()) r.push(q.url); return r; });
  await page.goto(`${HOME}?party=ABCDEF&code=s3cret`); await page.waitForFunction(() => window.maplibregl); await page.waitForTimeout(300);
  const all = await kept(); assert.ok(all.includes(HOME) && all.length > 50, `${all.length} kept`); assert.deepEqual(all.filter((u) => /[?#]|s3cret|ABCDEF/.test(u)), []);
  mode = 'off'; await page.goto(`${HOME}?party=ABCDEF`, { waitUntil: 'commit' }); await page.waitForFunction(() => window.maplibregl); mode = 'on'; return `${all.length} files kept`;
});
await check('without a connection the app starts from the phone', async () => { mode = 'off'; const t = await start(); assert.ok(t < 8000); await page.locator('#btn-look').click(); await page.locator('#sheet').waitFor(); return `${t} ms`; });
await check('a connection that hangs does not hold up the start', async () => { mode = 'hang'; const t = await start(); assert.ok(t < 10000, `${t} ms`); return `${t} ms`; });
for (const how of ['hang', 'stall']) await check(`pictures that ${how} do not hold up the next start`, async () => { // more of them than the browser opens connections
  mode = how; hung.length = 0; await page.locator('#btn-look').click(); await page.locator('#sheet').waitFor();
  await waitUntil(() => hung.filter((u) => u.startsWith('/stills/')).length >= 5); await page.waitForTimeout(300);
  mode = 'on'; asked = 0; const t = await start(); assert.ok(asked > 50, `${asked} files`); assert.ok(t < 2500, `${t} ms`); return `${t} ms`;
});
await check('back on a good connection it asks the network again', async () => { mode = 'on'; asked = 0; const t = await start(); assert.ok(asked > 50, `${asked} files`); return `${t} ms`; });
await check('no script errors', async () => { assert.deepEqual(errors, []); return 'none'; });
await browser.close(); server.closeAllConnections(); server.close();
console.log(failed ? `${failed} failed` : 'offline: all browser tests passed');
process.exit(failed ? 1 : 0);
