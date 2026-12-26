// Three phones in one party, in real browsers against the real Supabase services on this machine:
//   tests/supabase/up.sh && node tests/browser/party.mjs          (needs Docker and Playwright, about a minute)
//   WB_URL, WB_KEY, WB_RUN and WB_PASS run it against the shared project, see tests/party.live.mjs (anna, ben, cleo)
//   SKIP='smoothly|voice' leaves out steps nothing later needs; SHOTS=folder also saves pictures of the screens, LOOK=block THEME=day picks the map style for them
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const root = path.resolve(import.meta.dirname, '../..'), REMOTE = !!process.env.WB_URL, API = process.env.WB_URL || 'http://127.0.0.1:54321';
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/json', wasm: 'application/wasm' };
const server = http.createServer((q, s) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { s.writeHead(404); s.end(); return; }
  s.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
}).listen(0);
const HOME = `http://localhost:${server.address().port}/`;
const key = process.env.WB_KEY || await (await fetch(API + '/anon')).text();
const O = [16.35, 48.2], KX = 111320 * Math.cos(O[1] * Math.PI / 180);
const at = (e, n = 0) => [O[0] + e / KX, O[1] + n / 110540];
const metres = (a, b) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * 110540);
const run = process.env.WB_RUN || Date.now().toString(36).slice(-5);

const browser = await pw.chromium.launch({ ...(REMOTE && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}), args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
const phones = [];
async function phone(name, opts = {}) {
  const ctx = await browser.newContext({ ...pw.devices['Pixel 7'], deviceScaleFactor: process.env.SHOTS ? Number(process.env.SCALE || 2) : 1, serviceWorkers: 'block', locale: opts.locale || 'en-GB', permissions: ['microphone', 'clipboard-read', 'clipboard-write'] });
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
  // Safari's way of playing voices (an audio element), which Chromium can run too
  if (opts.apple) await page.addInitScript(() => Object.defineProperty(navigator, 'vendor', { value: 'Apple Computer, Inc.' }));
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
    window.voiceBytes = async () => Promise.all([...(window.waybound?.party.voice.peers.values() || [])].filter((p) => p.up).map(async (p) => { let n = 0; (await p.pc.getStats()).forEach((x) => { if (x.type === 'inbound-rtp') n = x.bytesReceived; }); return n; }));
    const f = Element.prototype.requestFullscreen; if (f) Element.prototype.requestFullscreen = () => Promise.resolve();
  }, { supabase: { url: API, key }, KX, look: process.env.LOOK, theme: process.env.THEME });
  const P = {
    name: `${name}_${run}`, page, ctx, errors, mail: `${name}-${run}@example.com`,
    go: async (q = '') => { await page.goto(`${HOME}?debug${q}`); await page.waitForFunction(() => window.gpsReady()); },
    act: (a) => page.locator(`[data-p="${a}"]`).first().click(),
    panel: async (v) => { if (!(await page.locator('#sheet-body [data-p]').count()) || !(await page.locator('#sheet').isVisible())) await page.locator('#btn-friends').click(); if (v === 'home') { const b = page.locator('#sheet-body [data-p="home"]'); if (await b.count()) await b.click(); } },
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
async function check(name, fn) {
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
const [anna, ben, cleo] = await Promise.all([phone('anna'), phone('ben'), phone('cleo', { locale: 'de-AT', apple: true })]);
let code;
await check('sign up with a username', async () => {
  await Promise.all([anna.go(), ben.go()]);
  await anna.panel(); await anna.shot('01-sign-in');
  await Promise.all([anna.signUp(), ben.signUp()]);
  await Promise.all([anna.drive(at(0)), ben.drive(at(500, 300), 14, 45)]);
});
await check('start a party and join by code', async () => {
  await anna.act('create'); await anna.until('party', '(s) => !!s.party');
  code = await anna.state('(s) => s.party.code');
  await ben.page.locator('form[data-form=join] input').fill(code.toLowerCase());
  await ben.page.locator('form[data-form=join] button').click();
  await ben.until('joined', '(s) => s.members.length === 2');
  await anna.until('sees the new player', '(s) => s.members.length === 2');
});
await check('join through an invite link while signed out, in German', async () => {
  await cleo.go('&party=' + code);
  await cleo.drive(at(-900, -400), 10, 60);
  await cleo.panel(); await cleo.see('Melde dich an, um der Party beizutreten.');
  await cleo.signUp();
  await cleo.until('joined', '(s) => s.members.length === 3');
  await cleo.see('Party verlassen');
  assert.ok(!cleo.page.url().includes('party='), 'code gone from the address');
});
await check('set the destination from the map; everybody gets it with a list of arrival times', async () => {
  const p = anna.page;
  await p.locator('#btn-friends').click();
  await p.evaluate((d) => window.wbMap.jumpTo({ center: d, zoom: 14 }), at(4000, 3000));
  const box = await p.locator('#map').boundingBox();
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await p.getByRole('button', { name: /party/i }).filter({ hasText: /Share with the party/ }).click();
  await ben.toast('Party destination');
  for (const x of [anna, ben, cleo]) await x.until('all arrival times', '(s) => s.members.length === 3 && s.members.every((m) => m.trip?.eta)', 15000);
  await cleo.page.locator('#sheet-body h3', { hasText: 'Ankunft' }).waitFor();
  const times = await ben.page.locator('.pb-one b').allTextContents();
  assert.equal(times.length, 3); assert.ok(times.every((t) => /\d:\d\d/.test(t)), times.join());
  await anna.shot('02-party'); await cleo.shot('03-party-german');
  return times.join(' ');
});
await check('markers follow the others smoothly', async () => {
  await anna.close();
  await anna.page.evaluate((c) => window.wbMap.jumpTo({ center: c, zoom: 14 }), at(500, 300));
  await anna.page.waitForTimeout(300);
  const seen = async () => anna.page.evaluate((n) => { const e = [...document.querySelectorAll('.friend-marker')].find((x) => x.getAttribute('aria-label') === n), r = e.querySelector('.avatar').getBoundingClientRect(), m = document.querySelector('#map').getBoundingClientRect(); const p = window.wbMap.unproject([r.x + r.width / 2 - m.x, r.y + r.height / 2 - m.y]); return [p.lng, p.lat]; }, ben.name);
  const gaps = [], steps = []; let last = null;
  for (let i = 0; i < 25; i++) {
    const [s, r] = await Promise.all([seen(), ben.page.evaluate(() => window.where().p)]);
    gaps.push(metres(s, r)); if (last) steps.push(metres(s, last)); last = s;
    await anna.page.waitForTimeout(150);
  }
  await anna.shot('04-map');
  gaps.sort((a, b) => a - b); steps.sort((a, b) => a - b);
  assert.ok(gaps[12] < 6, `median distance to the true place ${gaps[12].toFixed(0)} m`);
  assert.ok(steps.at(-1) < 20, `largest jump ${steps.at(-1).toFixed(0)} m`);
  return `${gaps[12].toFixed(1)} m off at 50 km/h, largest step ${steps.at(-1).toFixed(1)} m`;
});
await check('chat and quick messages, each in the reader\'s language', async () => {
  await ben.page.locator('.party-bar [data-p=chat]').click();
  await ben.page.locator('form[data-form=chat] input').fill('Stop for ice cream? <b>yes</b>');
  await ben.page.locator('form[data-form=chat] button').click();
  await anna.toast('Stop for ice cream? <b>yes</b>');
  await ben.act('quick:fuel');
  await cleo.toast('Ich muss tanken');
  await cleo.page.locator('.party-bar [data-p=chat]').click();
  await cleo.page.locator('.chat li', { hasText: 'Ich muss tanken' }).waitFor();
  assert.equal(await cleo.page.locator('.chat b', { hasText: 'yes' }).count(), 0, 'no markup from others');
  await cleo.page.waitForTimeout(300); await cleo.shot('05-chat-german');
});
await check('voice chat: everybody hears everybody, mute works', async () => {
  await Promise.all([anna, ben, cleo].map(async (x) => { await x.close(); await x.page.locator('.party-bar [data-p=voice]').click(); }));
  const hears = '(s, S, n) => window.voiceBytes().then((l) => l.filter((b) => b > 500).length >= n)';
  for (const x of [anna, ben, cleo]) await x.until('voice from both others', hears, 20000, 2);
  // It also comes out of the speaker: through Web Audio, and on "Safari" through audio elements that really play
  for (const [x, way] of [[anna, 'webaudio'], [ben, 'webaudio'], [cleo, 'element']]) {
    await x.until('sound', '(s, S, way) => { const o = [...window.waybound.party.voice.peers.values()].map((p) => p.out); return o.length === 2 && o.every((v) => v?.playing() && v.direct === (way === "element")); }', 8000, way);
    await x.until('somebody speaking', '() => window.waybound.party.voice.state.speaking.size > 0', 15000);
  }
  await anna.panel('home'); await anna.see('In a call with'); await anna.close();
  await anna.page.waitForTimeout(500); await anna.shot('06-voice');
  await anna.page.locator('.party-bar [data-p=mute]').click();
  await anna.page.locator('.party-bar .muted').waitFor();
  assert.equal(await anna.page.evaluate(() => [...window.waybound.party.voice.peers.values()].every((p) => p.pc.getSenders().every((x) => !x.track || !x.track.enabled))), true);
  await anna.page.locator('.party-bar [data-p=mute]').click();
});
await check('connection lost for a while: messages wait, everything comes back by itself', async () => {
  await ben.panel('home'); await ben.act('chat');
  await ben.ctx.setOffline(true);
  await ben.page.locator('form[data-form=chat] input').fill('Written in the tunnel');
  await ben.page.locator('form[data-form=chat] button').click();
  await ben.page.waitForTimeout(400); await ben.see('waiting to be sent');
  await anna.panel('home');
  await anna.page.locator('#sheet-body [data-p=regroup]').click();
  await ben.page.waitForTimeout(4000);
  await ben.ctx.setOffline(false);
  const t = await ben.until('meeting point after the tunnel', '(s) => !!s.party?.plan.meet && s.link === "on"', 20000);
  await anna.until('the waiting message', '(s) => s.messages.some((m) => m.body === "Written in the tunnel")', 20000);
  assert.equal(await anna.state('(s) => s.messages.filter((m) => m.body === "Written in the tunnel").length'), 1, 'sent once');
  await ben.until('voice again', '(s, S, n) => [...window.waybound.party.voice.peers.values()].filter((p) => p.up).length >= n', 25000, 2);
  await anna.shot('07-meeting-point');
  return `back after ${t} ms`;
});
await check('a reload brings you back into the party', async () => {
  await cleo.page.reload();
  const t = await cleo.until('party', '(s) => s.members.length === 3 && s.messages.length > 2 && s.link === "on"', 10000);
  await cleo.page.locator('.party-bar').waitFor();
  return `${t} ms`;
});
await check('navigation to the party place shows the live arrival time to the others', async () => {
  await anna.panel('home'); if (await anna.state('(s) => !!s.party.plan.meet')) await anna.act('meetdone');
  await anna.until('meeting point gone', '(s) => !s.party.plan.meet');
  await anna.act('route'); await anna.page.locator('#rt-start').click();
  await anna.page.waitForFunction(() => document.body.classList.contains('navigating'));
  await ben.until('anna navigates', '(s) => s.members.find((m) => m.role === "host").trip?.st === "nav"', 15000);
  await anna.page.locator('#toast', { hasText: 'Share your route' }).waitFor(); await anna.page.locator('#toast button', { hasText: 'Share' }).click();
  await ben.until('route', '(s) => !!s.party.plan.route', 8000);
  await anna.page.waitForTimeout(800); await anna.shot('08-navigation');
  const over = await anna.page.evaluate(() => { const a = document.querySelector('.party-bar').getBoundingClientRect(), b = document.documentElement; return [a.right > b.clientWidth, a.height]; });
  assert.equal(over[0], false, 'fits the screen'); assert.ok(over[1] <= 56, `bar is ${over[1]} px high`);
});
await check('a reload during the trip brings back the trip and the party; a report and a meeting point reach the driver', async () => {
  const p = anna.page;
  await p.reload();
  await p.waitForFunction(() => document.body.classList.contains('navigating'), null, { timeout: 15000 });
  await anna.until('party', '(s) => s.members.length === 3 && s.link === "on"', 10000);
  await ben.until('anna still navigates', '(s) => s.members.find((m) => m.role === "host").trip?.st === "nav"', 10000);
  const spot = at(320, 240); // ahead of Anna, who drives from at(0) to at(4000, 3000)
  await anna.drive(at(0), 14, Math.atan2(4000, 3000) * 180 / Math.PI);
  await ben.state('(s, S, a) => S.sendAlert({ type: "mobile", lat: a[1], lon: a[0] })', spot);
  await p.waitForFunction(() => !document.getElementById('hz-banner').classList.contains('hidden'), null, { timeout: 12000 });
  await ben.panel('home'); await ben.act('regroup');
  await anna.toast('Meeting point'); await anna.shot('12-meeting-point-on-the-way');
  assert.ok(await p.evaluate(() => document.body.classList.contains('navigating')), 'the trip goes on until the driver decides');
  await p.locator('#toast button', { hasText: 'Route' }).click({ timeout: 3000 });
  await p.locator('#rt-start').waitFor();
  await anna.close();
  await anna.state('(s, S) => S.plan("meet_clear")');
});
await check('everything stays on the screen: small phone and sideways, on a trip, in German', async () => {
  const p = cleo.page, out = [];
  await cleo.panel('home'); await cleo.act('route'); await p.locator('#rt-start').click();
  await p.waitForFunction(() => document.body.classList.contains('navigating'));
  await p.evaluate(() => { document.getElementById('toast').innerHTML = '<span>Es gibt eine natürliche Stimme (einmal 63 MB laden).</span><button>Laden</button>'; document.getElementById('toast').className = 'toast'; });
  for (const [w, h] of [[320, 568], [844, 390], [568, 320], [1280, 800]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(700); await cleo.shot(`13-${w}x${h}`);
    out.push(...await p.evaluate(([w, h]) => [...document.querySelectorAll('button, .party-bar, #nav-banner, #nav-footer, #speed, #limit')].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.closest('.maplibregl-marker, #sheet')) return false; let q = e.parentElement; while (q && !/auto|scroll/.test(getComputedStyle(q).overflowX + getComputedStyle(q).overflowY)) q = q.parentElement; return (!q || q === document.body) && (r.left < -1 || r.right > w + 1 || r.top < -1 || r.bottom > h + 1); }).map((e) => `${w}x${h}: ${e.id || e.className || e.dataset.p}`), [w, h]));
    const over = await p.evaluate(() => { const v = [...document.querySelectorAll('.party-bar, #nav-banner, #nav-footer, #btn-friends, #btn-locate, #btn-report, #speed, #toast')].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.getBoundingClientRect().width).map((e) => [e.id || 'party-bar', e.getBoundingClientRect()]); const r = []; v.forEach(([a, x], i) => v.slice(i + 1).forEach(([b, y]) => { if (x.left < y.right - 2 && y.left < x.right - 2 && x.top < y.bottom - 2 && y.top < x.bottom - 2 && !document.querySelector('#' + a + ' #' + b)) r.push(a + ' over ' + b); })); return r; });
    out.push(...over.map((x) => `${w}x${h}: ${x}`));
  }
  await p.setViewportSize(pw.devices['Pixel 7'].viewport);
  assert.deepEqual(out, []);
});
await check('host settings, map style for all, kick', async () => {
  await anna.panel('home'); await anna.act('host');
  await anna.page.locator('[data-p="set:plan"]').click();
  await ben.until('only host plans', '(s) => s.party.settings.plan === "host"');
  await anna.page.locator('[data-p="set:look"]').click();
  await ben.until('look', '(s) => !!s.party.settings.look');
  await anna.page.waitForTimeout(300); await anna.shot('09-host');
  await anna.panel('home');
  const id = await ben.state('(s) => s.user.id');
  await anna.page.locator(`#sheet-body [data-p="person:${id}"]`).first().click(); await anna.shot('10-player');
  await anna.act('kick:' + id); await anna.page.waitForTimeout(300); await anna.act('kick:' + id);
  await ben.until('out', '(s) => !s.party'); await ben.toast('removed you');
  await anna.until('two left', '(s) => s.members.length === 2');
  assert.equal(await ben.page.locator('.party-bar').count(), 0); assert.equal(await ben.page.locator('.friend-marker').count(), 0, 'no markers left');
});
await check('the host leaves: somebody else takes over; the profile can be changed', async () => {
  await anna.panel('home'); await anna.act('leave'); await anna.page.waitForTimeout(300); await anna.act('leave');
  await cleo.until('cleo is host', '(s) => s.party?.role === "host"');
  await anna.until('out', '(s) => !s.party');
  await anna.panel(); await anna.act('profile'); await anna.act('icon:fox');
  await anna.until('fox', '(s) => s.profile.icon === "fox"'); await anna.page.waitForTimeout(300); await anna.shot('11-profile');
});
await check('no script errors', async () => { for (const p of phones) assert.deepEqual(p.errors, [], p.name); });
if (REMOTE) for (const p of phones) await p.state('(s, S) => S.deleteAccount()').catch(() => {});
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : 'party: all browser tests passed');
process.exit(failed ? 1 : 0);
