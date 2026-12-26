// Phones in real browsers for the party and chat tests, against the real Supabase services on this machine:
// tests/supabase/up.sh first. What the variables SHOTS, SKIP, LOOK and so on do stands in party.mjs.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
export let pw; try { pw = require('playwright'); } catch { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const root = path.resolve(import.meta.dirname, '../..'); export const REMOTE = !!process.env.WB_URL, API = process.env.WB_URL || 'http://127.0.0.1:54321';
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/json', wasm: 'application/wasm' };
const server = http.createServer((q, s) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { s.writeHead(404); s.end(); return; }
  s.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
}).listen(0);
export const HOME = `http://localhost:${server.address().port}/`;
const key = process.env.WB_KEY || await (await fetch(API + '/anon')).text();
export const O = [16.35, 48.2], KX = 111320 * Math.cos(O[1] * Math.PI / 180);
export const at = (e, n = 0) => [O[0] + e / KX, O[1] + n / 110540];
export const metres = (a, b) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * 110540);
export const run = process.env.WB_RUN || Date.now().toString(36).slice(-5);

const browser = await pw.chromium.launch({ ...(REMOTE && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}), args: ['--autoplay-policy=no-user-gesture-required'] });
export const phones = [];
export async function phone(name, opts = {}) {
  const ctx = await browser.newContext({ ...pw.devices['Pixel 7'], deviceScaleFactor: process.env.SHOTS ? Number(process.env.SCALE || 2) : 1, serviceWorkers: 'block', locale: opts.locale || 'en-GB', permissions: ['clipboard-read', 'clipboard-write'] });
  ctx.setDefaultTimeout(8000);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (process.env.DEBUG) console.log(name, m.text()); });
  await page.route(/^https:/, (r) => {
    if (r.request().url().startsWith(API)) return r.continue();
    const m = /routed-\w+\/route\/v1\/driving\/([^?]+)/.exec(r.request().url());
    if (!m) return r.abort();
    const pts = decodeURIComponent(m[1]).split(';').map((c) => c.split(',').map(Number)), line = [], legs = [];
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], d = metres(a, b), n = Math.max(2, Math.ceil(d / 50));
      for (let k = 0; k <= n; k++) line.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
      legs.push({ summary: 'Test Road', distance: d, duration: d / 20, steps: [{ distance: d, duration: d / 20, name: 'Test Road', maneuver: { type: 'depart', modifier: 'straight', location: a, bearing_after: 0, bearing_before: 0 }, intersections: [] }, { distance: 0, duration: 0, name: '', maneuver: { type: 'arrive', location: b, bearing_after: 0, bearing_before: 0 }, intersections: [] }] });
    }
    const sum = (k) => legs.reduce((x, l) => x + l[k], 0);
    return r.fulfill({ json: { code: 'Ok', waypoints: [], routes: [{ duration: sum('duration'), distance: sum('distance'), geometry: { coordinates: line }, legs }] }, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.addInitScript(({ supabase, KX, look, theme }) => {
    localStorage.setItem('wb.supabase', JSON.stringify(supabase));
    localStorage.setItem('wb.uiLang', '"auto"');
    if (look && !localStorage.getItem('wb.look')) { localStorage.setItem('wb.look', JSON.stringify(look)); localStorage.setItem('wb.themeMode', JSON.stringify(theme || 'auto')); }
    window.toasts = [];
    addEventListener('DOMContentLoaded', () => new MutationObserver(() => window.toasts.push(document.getElementById('toast').textContent)).observe(document.getElementById('toast'), { childList: true, subtree: true, characterData: true }));
    const w = new Map(); let id = 0;
    Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: (f) => { w.set(++id, f); return id; }, clearWatch: (i) => w.delete(i), getCurrentPosition() {} } });
    window.gpsReady = () => w.size > 0;
    // A drive that goes on by itself, one position a second, also after a reload.
    window.drive = (d) => { sessionStorage.drive = JSON.stringify({ ...d, t: Date.now() }); };
    window.where = () => { const d = JSON.parse(sessionStorage.drive || 'null'); if (!d) return null; const m = d.speed * (Date.now() - d.t) / 1000, h = d.heading * Math.PI / 180; return { p: [d.p[0] + Math.sin(h) * m / KX, d.p[1] + Math.cos(h) * m / 110540], d }; };
    setInterval(() => { const x = window.where(); if (x) w.forEach((f) => f({ timestamp: Date.now(), coords: { longitude: x.p[0], latitude: x.p[1], speed: x.d.speed, heading: x.d.speed ? x.d.heading : null, accuracy: 5, altitude: null, altitudeAccuracy: null } })); }, 1000);
    const f = Element.prototype.requestFullscreen; if (f) Element.prototype.requestFullscreen = () => Promise.resolve();
  }, { supabase: { url: API, key }, KX, look: process.env.LOOK, theme: process.env.THEME });
  const P = {
    name: `${name}_${run}`, page, ctx, errors, mail: `${name}-${run}@example.com`,
    go: async (q = '') => { await page.goto(`${HOME}?debug${q}`); await page.waitForFunction(() => window.gpsReady()); },
    act: (a) => page.locator(`[data-p="${a}"]`).first().click(),
    panel: async (v) => { if (!(await page.locator('#sheet-body [data-p]').count()) || !(await page.locator('#sheet').isVisible())) await page.locator('#btn-friends').click(); if (v === 'home') { const b = page.locator('#sheet-body [data-p="home"]').first(); if (await b.count()) await b.click(); } },
    chats: async (row) => { await page.locator('.party-bar [data-p=chats]').click(); if (row) await page.locator(`.chat-row[data-p="${row}"]`).click(); }, // from the map, in a party
    see: (text, ms = 8000) => page.getByText(text).first().waitFor({ timeout: ms }),
    close: async () => { if (await page.locator('#sheet').isVisible()) await page.locator('#sheet-close').click(); },
    toast: (text, ms = 8000) => page.waitForFunction((t) => window.toasts.some((x) => x.includes(t)), text, { timeout: ms }),
    state: (f, ...a) => page.evaluate(`(async () => { const s = (await import('/js/social.js')); return (${f})(s.state, s, ...${JSON.stringify(a)}); })()`),
    until: async (what, f, ms = 10000, ...a) => { const t = Date.now(); for (;;) { if (await P.state(f, ...a)) return Date.now() - t; if (Date.now() - t > ms) throw new Error(`${name}: ${what} did not happen in ${ms} ms`); await page.waitForTimeout(100); } },
    drive: (p, speed = 0, heading = 90) => page.evaluate((d) => window.drive(d), { p, speed, heading }),
    shot: async (n) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); },
    signUp: async () => {
      await P.panel(); await P.act('email');
      await page.locator('[name=email]').fill(P.mail); await page.locator('[name=pass]').fill(process.env.WB_PASS || 'correct horse 1');
      if (REMOTE) await page.locator('form[data-form=email] button[type=submit]').click(); else await P.act('signup');
      await page.locator('form[data-form=username] input').fill(P.name);
      await page.locator('form[data-form=username] button').click();
      await P.until('profile', '(s) => !!s.profile');
    },
  };
  phones.push(P);
  return P;
}

let failed = 0;
const T0 = Date.now();
export async function check(name, fn) {
  if (failed && !process.env.ALL) return; // later steps build on the earlier ones
  if (process.env.SKIP && new RegExp(process.env.SKIP).test(name)) return;
  try { const x = await fn(); console.log(`ok   ${name}${x ? ' — ' + x : ''} (${Math.round((Date.now() - T0) / 1000)} s)`); }
  catch (e) {
    failed++; console.log(`FAIL ${name}\n     ${e.stack.split('\n').slice(0, 22).join('\n     ')}`);
    if (process.env.SHOTS) for (const p of phones) await p.page.screenshot({ path: `${process.env.SHOTS}/fail-${failed}-${p.name.split('_')[0]}.png` }).catch(() => {});
  }
}

if (process.env.TIMES) for (const k of ['click', 'fill', 'waitFor']) { // what takes long
  const pr = Object.getPrototypeOf((await (await browser.newContext()).newPage()).locator('x')), f = pr[k];
  pr[k] = async function (...a) { const t = Date.now(); try { return await f.apply(this, a); } finally { if (Date.now() - t > 700) console.log(`       ${k} ${this} ${Date.now() - t} ms`); } };
}
// The last step of every test
export async function finish(name) {
  await check('no script errors', async () => { for (const p of phones) assert.deepEqual(p.errors, [], p.name); });
  if (REMOTE) for (const p of phones) await p.state('(s, S) => S.deleteAccount()').catch(() => {});
  await browser.close(); server.close();
  console.log(failed ? `${failed} failed` : `${name}: all browser tests passed`);
  process.exit(failed ? 1 : 0);
}
