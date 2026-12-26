// The way back from Google, with Google played by this test: the button, the return with ?code=, the exchange, an
// invite link opened before signing in, a refusal, a made-up address and a reload. tests/supabase/up.sh first, for the accounts.
//   node tests/browser/signin.mjs          (needs Docker and Playwright, about 20 seconds)
import assert from 'node:assert/strict';
import { serve, listen, playwright, LOCAL as API } from './server.mjs';
const pw = playwright(), { server, home: HOME } = await serve(), key = await (await fetch(API + '/anon')).text(), run = Date.now().toString(36).slice(-5);
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const call = async (p, body, token = key) => (await fetch(API + p, { method: 'POST', headers: { apikey: key, authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const account = (n) => call('/auth/v1/signup', { email: `${n}-${run}@example.com`, password: 'secret-' + run });

const browser = await pw.chromium.launch();
async function phone(google) {
  const ctx = await browser.newContext({ ...pw.devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block' });
  ctx.setDefaultTimeout(8000);
  const page = await ctx.newPage(), seen = { errors: [], tokens: [], asked: null };
  listen(page, seen.errors);
  await page.route(/^https:/, (r) => r.abort());
  await page.route(/\/auth\/v1\/settings/, (r) => r.fulfill({ json: { external: { google: google !== 'off' } }, headers: cors }));
  await page.route(/\/auth\/v1\/authorize/, (r) => {
    const u = new URL(r.request().url()); seen.asked = Object.fromEntries(u.searchParams);
    const back = new URL(u.searchParams.get('redirect_to'));
    if (google === 'refused') { back.searchParams.set('error', 'access_denied'); back.searchParams.set('error_description', 'Call 0800 123 to unlock your account'); } else back.searchParams.set('code', 'c0de-' + run);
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
const guest = await account('guest'); await call('/rest/v1/rpc/set_profile', { p_username: 'guest_' + run }, guest.access_token);

await Promise.all([
  check('Google, first time, through an invite link: back, name, asked, in the party', async () => {
    const p = await phone({ session: await account('new') });
    await p.page.goto(`${HOME}?party=${party.code}`); await p.google();
    await p.until('signed in', '(s) => !!s.user');
    assert.equal(p.seen.asked.provider, 'google'); assert.equal(p.seen.asked.redirect_to, HOME); assert.equal(p.seen.asked.code_challenge_method, 's256');
    assert.equal(p.seen.tokens.length, 1); assert.equal(p.seen.tokens[0].auth_code, 'c0de-' + run); assert.ok(p.seen.tokens[0].code_verifier?.length > 40, 'the secret half of the exchange');
    assert.equal(p.page.url(), HOME, 'no code left in the address');
    await p.page.locator('#sheet').isVisible().then((v) => v || p.page.locator('#btn-friends').click());
    await p.page.locator('form[data-form=username] input').fill('new_' + run); await p.page.locator('form[data-form=username] button').click();
    await p.page.locator('#sheet', { hasText: 'Join Invited?' }).locator('[data-p=joininvite]').click();
    await p.until('in the party', '(s) => s.party?.name === "Invited"');
    await p.page.reload(); await p.until('still in after a reload', '(s) => s.party?.name === "Invited" && s.link === "on"');
    assert.deepEqual(p.seen.errors, []);
  }),
  check('Google refuses: the reason is shown in our own words, the app works on', async () => {
    const p = await phone('refused'); await p.page.goto(HOME); await p.google();
    await p.page.locator('#sheet .error', { hasText: 'You did not allow the sign-in' }).waitFor(); assert.equal(await p.page.getByText('0800').count(), 0, 'nothing from the address');
    assert.equal(p.page.url(), HOME); await p.until('ready', '(s) => s.ready && !s.user'); await p.page.locator('[data-p=google]').waitFor(); assert.deepEqual(p.seen.errors, []);
  }),
  check('an invitation while the database can not say yet whose it is: asked all the same, "Not now" forgets it', async () => {
    const p = await phone({ session: guest }); await p.page.route(/rpc\/party_peek/, (r) => r.fulfill({ status: 404, json: { code: 'PGRST202', message: 'Could not find the function public.party_peek(p_code) in the schema cache' }, headers: cors }));
    await p.page.goto(`${HOME}?party=${party.code}`); await p.google();
    const ask = p.page.locator('#sheet', { hasText: 'Join this party?' }); await ask.locator('[data-p=notnow]').click(); await p.page.locator('#sheet').waitFor({ state: 'hidden' });
    await p.page.reload(); await p.until('ready', '(s) => !!s.profile && s.ready'); await p.page.waitForTimeout(800); assert.equal(await p.page.locator('[data-p=joininvite]').count(), 0); assert.ok(await p.state('(s) => !s.party'));
    await p.page.goto(`${HOME}?party=${party.code}`); await ask.getByText(party.code).waitFor(); await ask.locator('[data-p=joininvite]').click(); await p.until('in the party', '(s) => s.party?.name === "Invited"');
    assert.deepEqual(p.seen.errors, []);
  }),
  check('an address with a made-up error or code: our own words, nobody signed in', async () => {
    const p = await phone('off');
    for (const [q, says] of [['?error=x&error_description=Call+0800+123', 'Signing in did not work'], ['#error_code=otp_expired&error_description=Call+0800+123', 'too old or was used already'], ['?code=made-up', '']]) {
      await p.page.goto('about:blank'); await p.page.goto(HOME + q); await p.until('ready', '(s) => s.ready && !s.user');
      if (says) await p.page.getByText(says).first().waitFor();
      assert.equal(await p.page.getByText('0800').count(), 0); assert.equal(p.page.url(), HOME, 'gone from the address');
    }
  }),
  check('a new account by email: the server says how long the password has to be, in our own words, then it works', async () => {
    const p = await phone('off'), f = p.page.locator('form[data-form=email]'); await p.page.goto(HOME); await p.page.locator('#btn-friends').click(); await p.page.locator('[data-p=email]').click();
    const fill = async (pass) => { await f.locator('[name=email]').fill(`mail-${run}@example.com`); await f.locator('[name=pass]').fill(pass); await f.locator('[data-p=signup]').click(); };
    await fill('elevenchars'); await p.page.locator('#sheet .error', { hasText: 'Use at least 12 characters for the password.' }).waitFor(); assert.ok(await p.state('(s) => !s.user'));
    await fill('twelve chars'); await p.until('signed in', '(s) => !!s.user'); await p.page.locator('form[data-form=username]').waitFor(); assert.deepEqual(p.seen.errors, []);
  }),
  check('Google not set up yet: said, not a bare error page', async () => {
    const p = await phone('off'); await p.page.goto(HOME); await p.google(); await p.page.getByText('not switched on yet').waitFor(); assert.equal(p.seen.asked, null); assert.deepEqual(p.seen.errors, []);
  }),
]);
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : 'signin: all passed');
process.exit(failed ? 1 : 0);
