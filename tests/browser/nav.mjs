// Drives the real app in Chromium on a phone-sized screen with a made-up GPS and router:
//   node tests/browser/nav.mjs            (needs Playwright)
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const root = path.resolve(import.meta.dirname, '../..');
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/json', wasm: 'application/wasm' };
const server = http.createServer((q, s) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { s.writeHead(404); s.end(); return; }
  s.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
}).listen(0);
const URL0 = `http://localhost:${server.address().port}/`;
const O = [16.35, 48.2], KX = 111320 * Math.cos(O[1] * Math.PI / 180);
const at = (e, n = 0) => [O[0] + e / KX, O[1] + n / 110540];

// East 3 km, then north 2 km.
const line = []; for (let e = 0; e <= 3000; e += 50) line.push(at(e)); for (let n = 50; n <= 2000; n += 50) line.push(at(3000, n));
const step = (type, modifier, distance, name, location) => ({ distance, duration: distance / 20, name, maneuver: { type, modifier, location, bearing_after: 0, bearing_before: 0 }, intersections: [{ lanes: [{ valid: true, indications: ['left'] }, { valid: false, indications: ['straight'] }] }] });
const osrm = (geometry, steps) => ({ code: 'Ok', waypoints: [], routes: [{ duration: 250, distance: 5000, geometry: { coordinates: geometry }, legs: [{ summary: 'Test Road', steps }] }] });
const main = osrm(line, [step('depart', 'straight', 1500, 'First Road', at(0)), step('new name', 'straight', 1500, 'Second Road', at(1500)), step('turn', 'left', 2000, 'North Road', at(3000)), step('arrive', undefined, 0, '', at(3000, 2000))]);
const detour = osrm([at(1000, -300), at(3000, -300), at(3000, 2000)], [step('depart', 'straight', 2000, 'Detour', at(1000, -300)), step('turn', 'left', 2300, 'North Road', at(3000, -300)), step('arrive', undefined, 0, '', at(3000, 2000))]);

const browser = await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const failures = [];
async function scene(name, fn, setup = {}) {
  const ctx = await browser.newContext({ ...pw.devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block', ...setup.context });
  const page = await ctx.newPage(); const errors = [], calls = [];
  const net = { up: true };
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/^https:/, (r) => {
    const u = r.request().url();
    if (/routed-car/.test(u)) { calls.push(u); if (!net.up) return r.abort(); return r.fulfill({ json: calls.length > 1 && /bearings/.test(u) ? detour : main, headers: { 'access-control-allow-origin': '*' } }); }
    return r.abort();
  });
  await page.addInitScript((storage) => {
    if (!sessionStorage.seeded) { sessionStorage.seeded = 1; for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v); }
    const w = new Map(); let id = 0;
    window.gpsWatches = () => w.size; window.gpsHigh = () => [...w.values()].map((x) => x.o.enableHighAccuracy);
    Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: (f, e, o) => { w.set(++id, { f, e, o }); return id; }, clearWatch: (i) => w.delete(i), getCurrentPosition() {} } });
    window.gps = (lon, lat, speed, heading, accuracy = 6) => w.forEach((x) => x.f({ timestamp: Date.now(), coords: { longitude: lon, latitude: lat, speed, heading, accuracy, altitude: null, altitudeAccuracy: null } }));
    let vis = 'visible';
    Object.defineProperty(document, 'visibilityState', { get: () => vis }); Object.defineProperty(document, 'hidden', { get: () => vis === 'hidden' });
    window.setVis = (v) => { vis = v; document.dispatchEvent(new Event('visibilitychange')); };
  }, setup.storage || {});
  await page.clock.install({ time: new Date('2026-06-01T10:00:00') });
  const t = {
    page, calls, net, errors,
    open: async () => { await page.goto(URL0 + '?debug'); await page.waitForFunction(() => window.gpsWatches() > 0); },
    // fastForward draws one picture per call instead of sixty: software rendering is slow
    // one fix, then the second that follows it
    drive: async (p, speed = 20, heading = 90, acc) => { await page.evaluate(([a, s, h, c]) => window.gps(a[0], a[1], s, h, c), [p, speed, heading, acc]); await page.clock.fastForward(1000); },
    quiet: async (s) => { for (let i = 0; i < s; i++) await page.clock.fastForward(1000); },
    text: (id) => page.locator('#' + id).textContent(),
    navigating: () => page.evaluate(() => document.body.classList.contains('navigating')),
    spoken: () => page.evaluate(() => window.wbSpeech.filter((e) => e.type === 'queue').map((e) => e.text)),
    start: async () => {
      await t.drive(at(0), 0, null);
      // a dropped pin is a destination without any search service
      await page.evaluate((d) => { const m = window.wbMap; m.jumpTo({ center: d, zoom: 15 }); }, at(3000, 2000));
      const box = await page.locator('#map').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
      await page.clock.fastForward(1500);
      await page.locator('#sheet button', { hasText: /directions|route/i }).first().click();
      for (let i = 0; i < 20 && !(await page.locator('#rt-start').count()); i++) await page.clock.fastForward(200);
      await page.clock.fastForward(500);
      await page.locator('#rt-start').click(); await page.clock.fastForward(500);
      assert.ok(await t.navigating(), 'started');
    },
  };
  try { await fn(t); assert.deepEqual(errors, [], 'no script errors'); console.log(`ok   ${name} (${Math.round(performance.now() / 1000)} s)`); } catch (e) {
    failures.push(name); console.log(`FAIL ${name}\n     ${e.stack.split('\n').slice(0, 6).join('\n     ')}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/g, '-')}.png` }).catch(() => {});
  }
  await ctx.close();
}

const base = { 'wb.voiceLang': '"en-US"', 'wb.autoDrive': 'false', 'wb.lookHintSeen': 'true' };
const scenes = [
  ['drive, announcements, arrival', async (t) => {
    await t.open(); await t.start();
    for (let e = 20; e <= 3000; e += 20) await t.drive(at(e));
    assert.equal(await t.text('gps-chip'), '');
    for (let n = 20; n <= 1990 && await t.navigating(); n += 20) await t.drive(at(3000, n), 20, 0);
    assert.equal(await t.navigating(), false, 'arrived');
    assert.equal(await t.page.evaluate(() => localStorage.getItem('wb.trip')), null, 'nothing left to restore');
    const s = await t.spoken();
    assert.equal(s.filter((x) => /turn left onto North Road/i.test(x)).length, 3, s.join(' | '));
    assert.ok(!s.some((x) => /Second Road/.test(x)), 'a name change is no announcement');
    assert.ok(/arrived/.test(s.at(-1)));
  }],
  ['tunnel: carries on without signal, corrects afterwards', async (t) => {
    await t.open(); await t.start();
    for (let e = 20; e <= 1000; e += 20) await t.drive(at(e));
    const before = parseInt(await t.text('nav-dist').then((x) => x.replace('.', '')), 10);
    await t.quiet(20);
    assert.match(await t.text('gps-chip'), /estimated/); const d = await t.text('nav-dist');
    assert.match(d, /^1\.6 km$/, `after 20 s in the tunnel: ${d} (before ${before})`);
    for (let i = 0; i < 3; i++) await t.drive(at(1200 + i * 10), 10); // slower than guessed
    assert.equal(await t.text('gps-chip'), ''); assert.equal(await t.text('nav-dist'), '1.8 km');
    await t.quiet(10); // 36 km/h is still driving speed; standing is not
    for (let i = 0; i < 6; i++) await t.drive(at(1250), 0, null);
    await t.quiet(20); assert.equal(await t.text('gps-chip'), ''); assert.match(await t.text('nav-dist'), /^1\.[78] km$/);
  }],
  ['wrong turn without a connection, then with one', async (t) => {
    await t.open(); await t.start(); const n0 = t.calls.length;
    for (let e = 20; e <= 1000; e += 20) await t.drive(at(e));
    assert.equal(t.calls.length, n0); t.net.up = false;
    for (let n = 20; n <= 300; n += 20) await t.drive(at(1000, -n), 20, 180);
    assert.match(await t.text('nav-instr'), /No connection/);
    const tries = t.calls.length - n0; assert.ok(tries >= 1 && tries <= 4, `tries ${tries}`);
    assert.match(t.calls[n0], /bearings=180,60;/);
    t.net.up = true; await t.page.evaluate(() => window.dispatchEvent(new Event('online')));
    for (let e = 20; e <= 200; e += 20) await t.drive(at(1000 + e, -300), 20, 90);
    assert.match(await t.text('nav-instr'), /North Road/); assert.equal(await t.text('nav-dist'), '1.8 km');
    assert.ok((await t.spoken()).some((x) => /Route updated/.test(x)));
  }],
  ['refresh restores the trip', async (t) => {
    await t.open(); await t.start();
    for (let e = 20; e <= 1500; e += 20) await t.drive(at(e));
    await t.page.reload(); await t.page.waitForFunction(() => window.gpsWatches() > 0); await t.page.clock.fastForward(1000);
    assert.ok(await t.navigating()); assert.match(await t.text('toast'), /restored/);
    await t.drive(at(1520)); await t.drive(at(1540));
    assert.match(await t.text('nav-dist'), /^1\.5 km$/); assert.match(await t.text('nav-instr'), /North Road/);
    assert.equal(t.calls.length, 1, 'no new route was needed');
    await t.page.locator('#nav-end').click(); await t.page.reload(); await t.page.waitForFunction(() => window.gpsWatches() > 0); await t.page.clock.fastForward(500);
    assert.equal(await t.navigating(), false, 'an ended trip stays ended');
  }],
  ['an older trip asks first', async (t) => {
    await t.open(); await t.start(); await t.drive(at(20)); await t.quiet(6);
    await t.page.evaluate(() => { const x = JSON.parse(localStorage['wb.trip.at']); x.t -= 3600e3; window.addEventListener('pagehide', () => { localStorage['wb.trip.at'] = JSON.stringify(x); }); });
    await t.page.reload(); await t.page.waitForFunction(() => window.gpsWatches() > 0); await t.page.clock.fastForward(500);
    assert.equal(await t.navigating(), false); await t.page.locator('.resume [data-go]').click(); assert.ok(await t.navigating());
  }],
  ['back from the background, further along', async (t) => {
    await t.open(); await t.start();
    for (let e = 20; e <= 400; e += 20) await t.drive(at(e));
    await t.page.evaluate(() => window.setVis('hidden')); await t.quiet(90);
    await t.page.evaluate(() => window.setVis('visible'));
    await t.drive(at(2200)); assert.equal(await t.text('nav-dist'), '800 m', 'right with the first fix');
    assert.equal(await t.page.evaluate(() => window.gpsWatches()), 1, 'one watch, not two');
  }],
  ['weak and wild GPS does not reroute', async (t) => {
    await t.open(); await t.start(); const n0 = t.calls.length;
    for (let e = 20, i = 0; e <= 1500; e += 20, i++) await t.drive(i % 9 === 5 ? at(e + 3000, 4000) : at(e, i % 2 ? 45 : -45), 20, 90, i % 9 === 5 ? 20 : 70);
    assert.equal(t.calls.length, n0); assert.match(await t.text('gps-chip'), /Weak/); assert.match(await t.text('nav-dist'), /^1\.5 km$/);
  }],
  ['sound modes and settings pages', async (t) => {
    await t.open(); await t.start(); const b = t.page.locator('#nav-voice'); const m = () => t.page.evaluate(() => localStorage['wb.sound']);
    await b.click(); assert.equal(await m(), '"alerts"'); const k = (await t.spoken()).length;
    for (let e = 2000; e <= 2980; e += 20) await t.drive(at(e)); assert.equal((await t.spoken()).length, k, 'alerts only: no directions');
    await b.click(); assert.equal(await m(), '"mute"'); await b.click(); assert.equal(await m(), '"all"');
    await t.page.locator('#nav-more').click(); await t.page.clock.fastForward(300); assert.equal(await t.page.locator('#nav-steps a[href*="destination=48.2"]').count(), 1);
    await t.page.locator('#nav-end').click();
    for (const [id, attr, v] of [['alerts', 'overspeed', 'voice'], ['alerts', 'lead', 'early'], ['alerts', 'alerttype', 'police:0'], ['voice', 'brief', '1'], ['battery', 'saver', 'on']]) {
      await t.page.locator('#btn-settings').click(); await t.page.clock.fastForward(400);
      await t.page.locator(`[data-page="${id}"]`).click(); await t.page.locator(`#sheet [data-${attr}="${v}"]`).click(); await t.page.clock.fastForward(200);
      await t.page.locator('#sheet-close').click(); await t.page.clock.fastForward(400);
    }
    assert.deepEqual(await t.page.evaluate(() => ['overSpeed', 'alertLead', 'alertTypes', 'brief', 'saver'].map((x) => JSON.parse(localStorage['wb.' + x]))), ['voice', 'early', { police: false, mobile: true, camera: true }, true, 'on']);
    assert.equal(await t.page.evaluate(() => window.wbMap.getPixelRatio()), 1);
  }],
  ['GPS goes frugal at rest and back when moving', async (t) => {
    await t.open(); await t.drive(at(0), 0, null); assert.deepEqual(await t.page.evaluate(() => window.gpsHigh()), [true]);
    await t.quiet(200);
    assert.deepEqual(await t.page.evaluate(() => window.gpsHigh()), [false]);
    await t.drive(at(400), null, null, 50); await t.quiet(2); assert.deepEqual(await t.page.evaluate(() => window.gpsHigh()), [true]);
  }],
  ['iPhone-like: no wake lock, no battery, no notifications', async (t) => {
    await t.page.addInitScript(() => { delete Navigator.prototype.wakeLock; delete Navigator.prototype.getBattery; delete window.Notification; delete Navigator.prototype.permissions; });
    await t.open(); await t.start(); for (let e = 20; e <= 280; e += 20) await t.drive(at(e)); assert.match(await t.text('toast'), /Auto-Lock/);
  }, { context: pw.devices['iPhone 14'] }],
  ['a trap from the party: one alert, by your own settings', async (t) => {
    await t.open(); await t.start();
    const got = await t.page.evaluate(async ([a, b]) => { const h = await import('/js/hazards.js'); return [h.receive({ type: 'police', lon: a[0], lat: a[1], dir: 90 }, 'kim'), h.receive({ type: 'police', lon: a[0], lat: a[1], dir: 90 }, 'lee'), h.receive({ type: 'mobile', lon: b[0], lat: b[1], dir: 270 }, 'kim')]; }, [at(1000), at(1800)]);
    assert.deepEqual(got, [true, false, true]);
    for (let e = 20; e <= 1900; e += 20) await t.drive(at(e));
    const s = (await t.spoken()).filter((x) => /police|camera/i.test(x)); assert.deepEqual(s, ['Police ahead.'], 'the camera checks the other direction');
    await t.page.evaluate(async (a) => { localStorage['wb.alertTypes'] = '{"police":false}'; }, 0); await t.page.reload(); await t.page.waitForFunction(() => window.gpsWatches() > 0);
    await t.page.evaluate(async (a) => { const h = await import('/js/hazards.js'); h.receive({ type: 'police', lon: a[0], lat: a[1], dir: 90 }, 'kim'); }, at(2500));
    for (let e = 1920; e <= 2600; e += 20) await t.drive(at(e)); assert.ok(!(await t.spoken()).some((x) => /police/i.test(x)), 'switched off here');
  }],
  ['voice chat gets quieter while the app speaks', async (t) => {
    await t.open(); await t.page.mouse.click(5, 400);
    const r = await t.page.evaluate(async () => {
      // a friend's voice: a steady tone
      const C = window.AudioContext; let ctx;
      class Ctx extends C { constructor(o) { super(o); ctx = this; } }
      const { createMixer } = await import('/js/audiomix.js');
      const types = []; const session = { get type() { return types.at(-1); }, set type(x) { types.push(x); } };
      const m = createMixer({ win: { AudioContext: Ctx, Audio: window.Audio, navigator: { audioSession: session } }, restMs: 1 });
      await m.unlock(); m.setVoiceChat(true);
      const osc = new OscillatorNode(ctx, { frequency: 300 }), out = new MediaStreamAudioDestinationNode(ctx); osc.connect(out); osc.start();
      const bus = m.voiceBus(1); const level = () => bus.gain;
      const voice = bus.add(out.stream);
      const real = () => new Promise((ok) => { const c = new MessageChannel(); const end = ctx.currentTime + 0.5; c.port1.onmessage = () => (ctx.currentTime >= end ? ok() : c.port2.postMessage(0)); c.port2.postMessage(0); });
      await real(); const before = level(), heard = voice.level();
      const sound = m.play(new Float32Array(44100 * 5), 44100); await real(); const during = level(); const mid = types.at(-1);
      sound.stop(); await real(); await real(); await real(); const after = level(); m.setVoiceChat(false);
      return { before, heard, during, after, mid };
    });
    assert.ok(r.heard > 0.1, 'the voice arrives'); assert.ok(r.before > 0.95 && r.during < 0.25 && r.after > 0.9, JSON.stringify(r)); assert.equal(r.mid, 'play-and-record');
  }],
  ['storage full', async (t) => {
    await t.page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    await t.open(); await t.start(); for (let e = 20; e <= 200; e += 20) await t.drive(at(e)); assert.ok(await t.navigating());
  }],
];
const only = process.argv[2];
const todo = scenes.filter(([n]) => !only || n.includes(only));
await Promise.all(Array.from({ length: 4 }, async () => { while (todo.length) { const [n, f, o = {}] = todo.shift(); const { defaultBrowserType, ...context } = o.context || {}; await scene(n, f, { ...o, context, storage: { ...base, ...(o.storage || {}) } }); } }));
await browser.close(); server.close();
if (failures.length) { console.log(`${failures.length} failed`); process.exit(1); }
console.log('browser: all passed');
