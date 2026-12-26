// The app in Chromium while every service it asks sends markup and nonsense, inside a strange page, and against its own rules:
//   node tests/browser/hostile.mjs            (needs Playwright, about 15 seconds)
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve, listen, playwright } from './server.mjs';
import { toGpx } from '../../js/rally/routes.js';
const pw = playwright(), { server, home: HOME } = await serve();
const browser = await pw.chromium.launch();
const O = [16.35, 48.2], KX = 111320 * Math.cos(O[1] * Math.PI / 180), at = (e, n = 0) => [O[0] + e / KX, O[1] + n / 110540];

const BAD = `<img class=evil src=x onerror=pwned=1>"'><b class=evil onclick=pwned=1>`, bad = (s = '') => s + BAD;
const step = (type, modifier, distance, name, location) => ({ distance, duration: distance / 20, name, ref: bad(), destinations: bad(), exits: bad(), maneuver: { type, modifier, location, bearing_after: 0, bearing_before: 0, exit: BAD }, intersections: [{ lanes: [{ valid: true, indications: [BAD, 'left'] }] }] });
const line = [at(0), at(1500), at(1500, 1500)];
const osrm = { code: 'Ok', waypoints: [], routes: [{ duration: 250, distance: 3000, geometry: { coordinates: line }, legs: [{ summary: bad('Way'), steps: [step('depart', 'straight', 1500, bad('First'), at(0)), step('turn', 'left', 1500, bad('Second'), at(1500)), step('arrive', BAD, 0, bad(), at(1500, 1500))] }] }] };
const stop = (name, [lon, lat]) => ({ name: bad(name), lon, lat, track: bad('1') });
const T = Date.now(), leg = (mode, a, b, from, to, x = {}) => ({ mode, from: stop(a, from), to: stop(b, to), startTime: T + 6e5, endTime: T + 12e5, duration: 600, distance: 900, headsign: bad('to'), agencyName: bad('Agency'), routeLongName: bad('Long'), displayName: bad('U1'), routeColor: `red;background:url(//evil.example/${BAD}`, routeTextColor: BAD, intermediateStops: [stop('between', at(700))], ...x });
const transit = { itineraries: [{ startTime: T + 6e5, endTime: T + 18e5, duration: 1200, transfers: BAD, legs: [leg('WALK', 'Here', 'Stop', at(0), at(300)), leg(BAD, 'Stop', 'End', at(300), at(1500, 1500)), leg('SUBWAY', 'Stop', 'End', at(300), at(1500, 1500))] }] };
const place = (name, coordinates) => ({ type: 'Feature', properties: { name: bad(name), street: bad('Street'), housenumber: BAD, city: bad('City'), country: BAD, countrycode: BAD, osm_key: BAD, osm_value: BAD, osm_type: BAD, osm_id: BAD, type: BAD, extent: [BAD, 1, 2, 3] }, geometry: { type: 'Point', coordinates } });
const photon = { features: [place('Tower', at(1500, 1500)), { type: 'Feature', properties: { name: 'nowhere' }, geometry: null }, place('Text', ['16', BAD])] };
const node = (id, e, n, tags) => ({ type: 'node', id, lat: at(e, n)[1], lon: at(e, n)[0], tags });
const overpass = { elements: [
  node(1, 400, 0, { highway: 'speed_camera', maxspeed: bad('50'), direction: BAD, name: BAD }), node(BAD, 600, 0, { highway: 'speed_camera' }),
  node(3, 200, 100, { amenity: 'fuel', name: bad('Pump'), brand: bad('Brand'), operator: BAD, opening_hours: bad('24/7'), phone: bad('+43 1'), website: 'javascript:pwned=1//' + BAD, 'addr:street': bad('Road'), 'addr:city': BAD, cuisine: BAD }),
  { type: 'relation', id: 4, tags: { type: 'enforcement', enforcement: 'maxspeed', maxspeed: BAD }, members: [{ type: 'node', ref: 1, role: 'device', lat: at(400)[1], lon: at(400)[0] }, { type: 'node', ref: 5, role: BAD, lat: BAD, lon: BAD }] },
  { type: 'way', id: 6, tags: { highway: 'primary', maxspeed: BAD, 'maxspeed:conditional': BAD, name: BAD, source: BAD }, geometry: [{ lat: at(-500)[1], lon: at(-500)[0] }, { lat: at(2000)[1], lon: at(2000)[0] }] },
] };

let failed = 0;
const check = async (name, fn) => { try { const x = await fn(); console.log(`ok   ${name}${x ? ' — ' + x : ''}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.stack.split('\n').slice(0, 12).join('\n     ')}`); } };
const errors = [], asked = new Set(), cors = { 'access-control-allow-origin': '*' };
const ctx = await browser.newContext({ ...pw.devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block' }); ctx.setDefaultTimeout(8000);
const page = await ctx.newPage(); listen(page, errors);
await page.route(/^https:/, (r) => {
  const u = r.request().url(), is = /photon/.test(u) ? 'photon' : /transitous/.test(u) ? 'transit' : /routed-/.test(u) ? 'osrm' : /overpass/.test(u) ? 'overpass' : '';
  if (!is) return r.abort();
  asked.add(is); return r.fulfill({ json: { photon, transit, osrm, overpass }[is], headers: cors });
});
await page.addInitScript(([lon, lat]) => {
  let f; Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: (g) => { f = g; return 1; }, clearWatch() {}, getCurrentPosition() {} } });
  window.gps = (x = lon, y = lat, speed = 0, heading = null) => f?.({ timestamp: Date.now(), coords: { longitude: x, latitude: y, speed, heading, accuracy: 5, altitude: null, altitudeAccuracy: null } }) ?? !!f;
}, O);
// Nothing of it became part of the page, and no link leads anywhere but to the web or the phone
const clean = async (shows) => {
  if (shows) await page.locator('body :visible', { hasText: shows + '<img' }).first().waitFor(); // it is there, as text
  const found = await page.evaluate(() => { const r = []; for (const e of document.querySelectorAll('*')) { if (e.classList.contains('evil')) r.push(e.outerHTML.slice(0, 120)); for (const a of e.attributes) if (/^on/i.test(a.name) || /evil\.example/.test(a.value)) r.push(`${e.tagName} ${a.name}=${a.value.slice(0, 80)}`); if (e.localName === 'a' && e.getAttribute('href') && !/^(https?|tel):/.test(e.href)) r.push(e.href); } if (window.pwned) r.push('it ran'); return r; });
  assert.deepEqual(found, []); assert.deepEqual(errors, []);
};

await check('search results and a place', async () => {
  await page.goto(HOME + '?debug'); await page.waitForFunction(() => window.wbMap && window.gps()); await page.evaluate(() => window.gps());
  await page.locator('#q').click(); await page.locator('#q').fill('Tower'); await page.locator('#results li', { hasText: 'Tower' }).waitFor(); await clean('Tower');
  assert.equal(await page.locator('#results li', { hasText: 'nowhere' }).count(), 0);
  await page.locator('#results li', { hasText: 'Tower' }).click(); await page.locator('#pl-go').waitFor(); await clean('Tower');
});
await check('directions: car, bus and train, on foot, by bike', async () => {
  await page.locator('#pl-go').click(); await page.locator('#rt-start').waitFor();
  for (const m of ['transit', 'foot', 'bike', 'car']) { await page.locator(`.tab[data-tab=${m}]`).click(); await page.locator(`.route[data-mode=${m}]`).first().waitFor(); await page.waitForTimeout(150); await clean(m === 'transit' ? 'U1' : null); }
});
await check('on the trip: the signs, the list of turns', async () => {
  await page.locator('#rt-start').click(); await page.waitForFunction(() => document.body.classList.contains('navigating'));
  for (const e of [20, 60, 100]) { await page.evaluate((p) => window.gps(p[0], p[1], 14, 90), at(e)); await page.waitForTimeout(300); }
  await page.locator('#nav-more').click(); await page.locator('#nav-steps').waitFor(); await clean('Second');
  await page.locator('#nav-end').click(); await page.waitForFunction(() => !document.body.classList.contains('navigating')); await clean();
});
await check('places of a kind, with hours, phone and website', async () => {
  await page.evaluate(() => document.getElementById('sheet-close')?.click()); await page.evaluate(() => window.gps());
  await page.locator('#q').click(); await page.locator('#q').fill('fuel'); await page.locator('#results li', { hasText: 'Pump' }).first().click(); await page.locator('.place-info').waitFor(); await clean('24/7');
  assert.match(await page.locator('.place-info a').last().getAttribute('href'), /^https:\/\//, 'a script address is only a strange web address');
});
await check('a camera from the map data', async () => {
  await page.evaluate(() => document.getElementById('sheet-close')?.click());
  await page.evaluate(async (p) => { const hz = await import('/js/hazards.js'); await hz.loadOsm(p, { force: true }); window.seen = hz.count(); }, O); assert.ok(await page.evaluate(() => window.seen) >= 1);
  await page.evaluate((p) => window.wbMap.jumpTo({ center: p, zoom: 16 }), at(400)); await page.waitForTimeout(400);
  const box = await page.locator('#map').boundingBox(); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(300); await clean();
  return [...asked].sort().join(', ') + ' answered with markup';
});
await check('a route from a strange GPX file: opened, kept, driven', async () => {
  const name = bad('Loop'), gpx = toGpx(name, [at(0), at(700), at(1500), at(1500, 1500)]), list = async () => { await page.evaluate(() => document.getElementById('sheet-close')?.click()); await page.locator('#btn-settings').click(); await page.locator('[data-page=rally]').click(); };
  for (const file of [gpx, gpx.replace(/<name>.*<\/name>/g, () => `<name><![CDATA[${name}]]></name>`)]) {
    await list(); const choose = page.waitForEvent('filechooser'); await page.locator('#cr-import').click(); await (await choose).setFiles({ name: 'x.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(file) });
    await page.locator('#cr-name').waitFor(); assert.equal(await page.locator('#cr-name').inputValue(), name); await page.locator('#cr-info', { hasText: /km/ }).waitFor(); await clean();
    await page.locator('#cr-save').click(); await list(); await clean('Loop');
  }
  assert.equal(await page.locator('.cr-row').count(), 2); await page.locator('[data-crdrive]').first().click(); await page.waitForFunction(() => document.body.classList.contains('navigating')); await clean();
  await page.locator('#nav-more').click(); await page.locator('#nav-end').click(); await page.waitForFunction(() => !document.body.classList.contains('navigating')); await clean();
});
await check('a natural voice that is not the file it should be: refused, and nothing of it is kept', async () => {
  const from = []; let fixed = 404;
  await page.route(/huggingface\.co/, (r) => { const main = /resolve\/main\//.test(r.request().url()); from.push(main ? 'the current state' : 'the fixed state'); return r.fulfill({ status: main ? 200 : fixed, json: { audio: {} }, headers: cors }); });
  const get = () => page.evaluate(async () => {
    const { VOICES, urlsOf } = await import('/js/neural/catalog.js'), v = VOICES[0], w = new Worker('/js/neural/worker.js');
    const said = await new Promise((ok) => { w.onmessage = (e) => { if (['error', 'downloaded'].includes(e.data.ev)) ok(e.data.message || e.data.ev); }; w.postMessage({ op: 'download', voice: { id: v.id, size: v.size, ...urlsOf(v) } }); }); w.terminate();
    return [said, (await (await caches.open('wb-voices-v1')).keys()).length];
  });
  for (const [answer, asked] of [[404, ['the fixed state', 'the current state']], [200, ['the fixed state']]]) { // the other one only when the first is gone, and with the same check
    fixed = answer; from.length = 0; assert.deepEqual(await get(), ['voice: not the file it should be', 0]); assert.deepEqual(from, asked);
  }
});
await check('the rules of the page hold: no strange scripts, frames, addresses or forms', async () => {
  const before = errors.length;
  const r = await page.evaluate(async () => {
    const refused = []; addEventListener('securitypolicyviolation', (e) => refused.push(e.effectiveDirective));
    const div = document.createElement('div'); document.body.append(div);
    div.innerHTML = '<img src="x" onerror="window.pwned=1"><img src="https://evil.example/?secret"><iframe src="https://evil.example/"></iframe><style>body{display:none}</style><form action="https://evil.example/"><button>x</button></form>';
    const s = document.createElement('script'); s.textContent = 'window.pwned=2'; div.append(s);
    const far = document.createElement('script'); far.src = 'https://evil.example/x.js'; div.append(far);
    const base = document.createElement('base'); base.href = 'https://evil.example/'; document.head.append(base);
    const tried = await Promise.all([() => fetch('https://evil.example/?secret'), () => new Promise((ok, no) => { const w = new WebSocket('wss://evil.example/'); w.onerror = no; w.onopen = ok; }), () => import('https://evil.example/x.js')].map((f) => { try { return f().then(() => 'done', () => 'refused'); } catch { return 'refused'; } }));
    setTimeout('window.pwned=3'); div.querySelector('form button').click(); await new Promise((ok) => setTimeout(ok, 500));
    const out = { pwned: window.pwned, tried, refused: [...new Set(refused)].sort(), base: document.baseURI === location.href, shown: getComputedStyle(document.body).display !== 'none' }; div.remove(); base.remove(); return out;
  });
  assert.deepEqual({ ...r, refused: undefined }, { pwned: undefined, tried: ['refused', 'refused', 'refused'], refused: undefined, base: true, shown: true });
  for (const d of ['base-uri', 'connect-src', 'form-action', 'frame-src', 'img-src', 'script-src', 'script-src-attr', 'script-src-elem', 'style-src-elem']) assert.ok(r.refused.includes(d), `${d}: ${r.refused}`);
  errors.length = before; // expected here
});
await check('inside another site there is only a link', async () => {
  const strange = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(`<iframe src="${HOME}?party=ABCDEF" style="width:400px;height:700px"></iframe>`); }).listen(0); await new Promise((ok) => strange.once('listening', ok));
  const other = await ctx.newPage(), loaded = []; other.on('request', (r) => loaded.push(r.url()));
  await other.goto(`http://127.0.0.1:${strange.address().port}/`); const f = other.frameLocator('iframe'); await f.locator('a', { hasText: 'Open Waybound' }).waitFor(); await other.waitForTimeout(500);
  assert.equal(await f.locator('a').getAttribute('href'), HOME); assert.equal(await f.locator('#map, button, input').count(), 0); assert.ok(!loaded.some((u) => /app\.js|social\.js/.test(u)), 'the app does not start');
  await other.close(); strange.close();
  // in a page of our own it runs
  const own = await ctx.newPage(); await own.route('**/own.html', (r) => r.fulfill({ contentType: 'text/html', body: '<iframe src="/" style="width:400px;height:700px"></iframe>' })); await own.route(/^https:/, (r) => r.abort());
  await own.goto(HOME + 'own.html'); await own.frameLocator('iframe').locator('#map canvas').waitFor(); await own.close();
});
await browser.close(); server.closeAllConnections(); server.close();
console.log(failed ? `${failed} failed` : 'hostile: all browser tests passed');
process.exit(failed ? 1 : 0);
