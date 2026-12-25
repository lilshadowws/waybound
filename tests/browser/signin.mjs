// The way back from Google, with Google played by this test: the button, the return with ?code=, the exchange, an
// invite link opened before signing in, a refusal and a reload. tests/supabase/up.sh first, for the accounts.
//   node tests/browser/signin.mjs          (needs Docker and Playwright, about 20 seconds)
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const root = path.resolve(import.meta.dirname, '../..'), API = 'http://127.0.0.1:54321';
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/json' };
const server = http.createServer((q, s) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { s.writeHead(404); s.end(); return; }
  s.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
}).listen(0);
const HOME = `http://localhost:${server.address().port}/`, key = await (await fetch(API + '/anon')).text(), run = Date.now().toString(36).slice(-5);
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const call = async (p, body, token = key) => (await fetch(API + p, { method: 'POST', headers: { apikey: key, authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const account = (n) => call('/auth/v1/signup', { email: `${n}-${run}@example.com`, password: 'secret-' + run });

const browser = await pw.chromium.launch();
async function phone(google) {
  const ctx = await browser.newContext({ ...pw.devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block' });
  ctx.setDefaultTimeout(8000);
  const page = await ctx.newPage(), seen = { errors: [], tokens: [], asked: null };
  page.on('pageerror', (e) => seen.errors.push(e.message));
  await page.route(/^https:/, (r) => r.abort());
  await page.route(/\/auth\/v1\/settings/, (r) => r.fulfill({ json: { external: { google: google !== 'off' } }, headers: cors }));
  await page.route(/\/auth\/v1\/authorize/, (r) => {
    const u = new URL(r.request().url()); seen.asked = Object.fromEntries(u.searchParams);
    const back = new URL(u.searchParams.get('redirect_to'));
    if (google === 'refused') { back.searchParams.set('error', 'access_denied'); back.searchParams.set('error_description', 'You did not allow it'); } else back.searchParams.set('code', 'c0de-' + run);
    return r.fulfill({ status: 302, headers: { location: String(back) } });
  });
  await page.route(/\/auth\/v1\/token\?grant_type=pkce/, (r) => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); seen.tokens.push(r.request().postDataJSON()); return r.fulfill({ json: google.session, headers: cors }); });
  await page.addInitScript((s) => { localStorage.setItem('wb.supabase', JSON.stringify(s)); localStorage.setItem('wb.lookHintSeen', 'true'); }, { url: API, key });
  const state = (f) => page.evaluate(`import('/js/social.js').then((s) => (${f})(s.state))`);
  const until = async (what, f) => { for (let i = 0; i < 80; i++) { if (await state(f).catch(() => false)) return; await page.waitForTimeout(100); } throw new Error(what + ' did not happen'); };
  return { page, seen, state, until, google: async () => { await page.locator('#btn-friends').click(); await page.locator('[data-p=google]').click(); } };
}
let failed = 0;
async function check(name, fn) { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.stack.split('\n').slice(0, 8).join('\n     ')}`); } }

const host = await account('host');
await call('/rest/v1/rpc/set_profile', { p_username: 'host_' + run }, host.access_token);
const party = await call('/rest/v1/rpc/party_create', { p_name: 'Invited', p_dest: null }, host.access_token);

await Promise.all([
  check('Google, first time, through an invite link: back, name, in the party', async () => {
    const p = await phone({ session: await account('new') });
    await p.page.goto(`${HOME}?party=${party.code}`); await p.google();
    await p.until('signed in', '(s) => !!s.user');
    assert.equal(p.seen.asked.provider, 'google'); assert.equal(p.seen.asked.redirect_to, HOME); assert.equal(p.seen.asked.code_challenge_method, 's256');
    assert.equal(p.seen.tokens.length, 1); assert.equal(p.seen.tokens[0].auth_code, 'c0de-' + run); assert.ok(p.seen.tokens[0].code_verifier?.length > 40, 'the secret half of the exchange');
    assert.equal(p.page.url(), HOME, 'no code left in the address');
    await p.page.locator('#sheet').isVisible().then((v) => v || p.page.locator('#btn-friends').click());
    await p.page.locator('form[data-form=username] input').fill('new_' + run); await p.page.locator('form[data-form=username] button').click();
    await p.until('in the party', '(s) => s.party?.name === "Invited"');
    await p.page.reload(); await p.until('still in after a reload', '(s) => s.party?.name === "Invited" && s.link === "on"');
    assert.deepEqual(p.seen.errors, []);
  }),
  check('Google refuses: the reason is shown, the app works on', async () => {
    const p = await phone('refused'); await p.page.goto(HOME); await p.google();
    await p.page.locator('#sheet .error', { hasText: 'You did not allow it' }).waitFor();
    assert.equal(p.page.url(), HOME); await p.until('ready', '(s) => s.ready && !s.user'); await p.page.locator('[data-p=google]').waitFor(); assert.deepEqual(p.seen.errors, []);
  }),
  check('Google not set up yet: said, not a bare error page', async () => {
    const p = await phone('off'); await p.page.goto(HOME); await p.google(); await p.page.getByText('not switched on yet').waitFor(); assert.equal(p.seen.asked, null); assert.deepEqual(p.seen.errors, []);
  }),
]);
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : 'signin: all passed');
process.exit(failed ? 1 : 0);
