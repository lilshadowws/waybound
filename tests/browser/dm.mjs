// The list of chats and private messages between friends, on three phones in real browsers:
//   tests/supabase/up.sh && node tests/browser/dm.mjs          (needs Docker and Playwright, about 20 seconds)
// The variables are the same as for party.mjs.
import assert from 'node:assert/strict';
import { at, phone, check, finish } from './phones.mjs';

const [anna, ben, cleo] = await Promise.all([phone('anna'), phone('ben'), phone('cleo', { locale: 'de-AT' })]);
const idOf = (x) => x.state('(s) => s.user.id');
const row = (x, y) => x.page.locator(`.chat-row[data-p="dm:${y.id}"]`);
const bubble = (x, text) => x.page.locator('.chat .bubble', { hasText: text });
const write = async (x, text) => { await x.page.locator('.composer textarea').fill(text); await x.page.keyboard.press('Enter'); };
const back = (x) => x.page.locator('.chat-head [data-p=chats]').click();
const rows = (x) => x.page.locator('.chat-row').evaluateAll((l) => l.map((r) => r.querySelector('b').textContent.replace(/_.*/, '')));

await check('friends show up in the list of chats, with a way there from everywhere', async () => {
  await Promise.all([anna, ben, cleo].map(async (x) => { await x.go(); await x.signUp(); await x.drive(at(x === ben ? 400 : 0)); x.id = await idOf(x); }));
  // Nobody there yet: it says what to do
  await anna.page.locator('.chat-row[data-p=chats]').click(); await anna.see('No active party'); await anna.see('Add friends by their username'); await anna.shot('dm-1-empty');
  await anna.act('home');
  for (const x of [ben, cleo]) { await x.page.locator('form[data-form=friend] input').fill(anna.name); await x.page.locator('form[data-form=friend] button').click(); }
  for (const x of [ben, cleo]) { await anna.page.locator(`[data-p="accept:${x.id}"]`).click(); await x.until('friends', '(s) => s.friends.length === 1'); }
  await anna.page.locator(`.people [data-p="dm:${ben.id}"]`).waitFor(); await anna.shot('dm-2-home');
  await anna.page.locator(`.people [data-p="person:${ben.id}"]`).click(); await anna.page.locator(`.row [data-p="dm:${ben.id}"]`).click();
  await anna.page.locator('.chat .hello').waitFor(); await anna.see('Private chat', 1).catch(() => anna.see('online'));
});
await check('writing: a toast, the badge, unread in bold, "New", seen, typing', async () => {
  await ben.close(); await write(anna, 'Pass or tunnel?'); await write(anna, 'I vote for the pass');
  await ben.toast('(private): I vote for the pass'); await ben.page.locator('#friends-badge', { hasText: '2' }).waitFor();
  await ben.page.locator('#btn-friends').click(); await ben.page.locator('.chat-row.unread .badge', { hasText: '2' }).waitFor(); assert.deepEqual(await rows(ben), ['No active party', 'anna'], 'a badge for messages leads to the chats');
  await ben.shot('dm-3-list'); await row(ben, anna).click();
  await ben.page.locator('.chat .new + .msg', { hasText: 'Pass or tunnel?' }).waitFor(); assert.equal(await ben.page.locator('.chat .from').count(), 0, 'no names between two');
  await anna.page.locator('.chat .state', { hasText: 'Seen' }).waitFor(); assert.ok(!(await ben.page.locator('#friends-badge').isVisible()));
  await ben.page.locator('.composer textarea').pressSequentially('The p'); await anna.page.locator('.chat .typing').waitFor(); await anna.page.locator('.chat-title .busy').waitFor();
  await anna.page.locator('.chat-head [data-p=chats]').click(); await row(anna, ben).locator('.busy').waitFor(); await anna.shot('dm-4-typing');
  await ben.page.locator('.quick-msgs .chip', { hasText: 'On my way' }).click(); await row(anna, ben).locator('small', { hasText: '🏁 On my way' }).waitFor(); await row(anna, ben).locator('.badge', { hasText: '1' }).waitFor();
  assert.equal(await ben.page.locator('.composer textarea').inputValue(), 'The p', 'a quick message leaves what is being written');
  assert.deepEqual(await rows(anna), ['No active party', 'ben', 'cleo'], 'who wrote last is on top');
});
await check('hearts, answers and deleting for both', async () => {
  await row(anna, ben).click(); await bubble(ben, 'I vote for the pass').click(); await ben.page.locator('.state.open').waitFor(); assert.equal(await ben.page.locator('.state.open [data-p^=unsend]').count(), 0, 'only your own');
  await ben.page.locator('.state.open [data-p^=answer]').click(); await ben.page.locator('.composer textarea').fill('Then the pass it is'); await ben.page.keyboard.press('Enter');
  await bubble(anna, 'Then the pass it is').locator('.quote', { hasText: 'I vote for the pass' }).waitFor();
  const b = await bubble(ben, 'Pass or tunnel?').boundingBox(); for (let i = 0; i < 2; i++) await ben.page.touchscreen.tap(b.x + 20, b.y + 12);
  await bubble(anna, 'Pass or tunnel?').locator('.hearts').waitFor();
  await bubble(anna, 'I vote for the pass').last().waitFor(); await anna.page.locator('.chat .mine .bubble', { hasText: 'I vote for the pass' }).click(); await anna.page.waitForTimeout(350); await anna.shot('dm-5-chat');
  await anna.page.locator('.state.open [data-p^=unsend]').click(); await anna.toast('Tap again to delete'); assert.equal(await ben.page.locator('.msg.gone').count(), 0);
  await anna.page.locator('.state.open [data-p^=unsend]').click(); await ben.page.locator('.msg.gone', { hasText: 'Message deleted' }).waitFor(); await bubble(ben, 'Then the pass it is').locator('.quote', { hasText: 'Message deleted' }).waitFor();
  assert.equal(await ben.page.locator('#sheet-body').getByText('I vote for the pass').count(), 0); await ben.shot('dm-6-deleted');
});
await check('party and private chats side by side do not mix', async () => {
  await back(anna); await anna.act('create'); await anna.page.locator('.chat-row[data-p=chat]').waitFor();
  const code = await anna.state('(s) => s.party.code'); await cleo.state('(s, S, c) => S.joinParty(c).then(() => 1)', code); await anna.until('cleo is in', '(s) => s.members.length === 2');
  await cleo.close(); await cleo.chats('chat'); await write(cleo, 'Hallo Party'); await anna.page.locator('.chat-row[data-p=chat]', { hasText: 'Hallo Party' }).locator('.badge', { hasText: '1' }).waitFor(); await anna.shot('dm-7-both');
  assert.ok(!(await anna.page.evaluate(() => window.toasts.some((t) => t.includes('Hallo Party')))), 'the list shows it, no toast on top');
  await write(ben, 'Only for you'); await row(anna, ben).locator('.badge', { hasText: '1' }).waitFor(); await anna.page.locator('.party-bar [data-p=chats] .badge', { hasText: '2' }).waitFor();
  assert.equal(await cleo.page.locator('body').getByText('Only for you').count(), 0);
  // Drafts belong to their chat
  await row(anna, cleo).click(); await anna.page.locator('.composer textarea').fill('A surprise for'); await back(anna); await anna.page.locator('.chat-row[data-p=chat]').click();
  assert.equal(await anna.page.locator('.composer textarea').inputValue(), ''); await write(anna, 'Hello all'); await cleo.page.locator('.chat .msg:not(.mine)', { hasText: 'Hello all' }).waitFor();
  await back(anna); await row(anna, cleo).click(); assert.equal(await anna.page.locator('.composer textarea').inputValue(), 'A surprise for'); await write(anna, 'A surprise for Ben');
  await cleo.toast('(privat): A surprise for Ben'); assert.equal(await cleo.page.locator('.chat', { hasText: 'A surprise' }).count(), 0, 'not in the party chat');
  await back(cleo); await cleo.shot('dm-8-german'); await row(cleo, anna).click(); await cleo.page.locator('.chat .msg', { hasText: 'A surprise for Ben' }).waitFor();
  // The party ends while a private chat is open: the chat stays
  await anna.state('(s, S) => S.endParty()'); await cleo.toast('nicht mehr'); await cleo.page.waitForTimeout(200); assert.ok(await cleo.page.locator('.chat .msg', { hasText: 'A surprise for Ben' }).isVisible());
});
await check('earlier messages come in above without a jump', async () => {
  await ben.state('(s, S, id) => { for (let i = 0; i < 2; i++) S.dmSend(id, "text", "warm " + i); }', anna.id);
  const { sql } = await import('../players.mjs'), [a, b] = [anna.id, ben.id].sort();
  const th = sql(`select id from public.dm_threads where a = '${a}' and b = '${b}'`);
  await anna.until('there', '(s, S, id) => s.dms.get(id).messages.some((m) => m.body === "warm 1")', 8000, ben.id);
  sql(`insert into public.dm_messages (thread_id, user_id, kind, body, client_id) select ${th}, '${ben.id}', 'text', 'line ' || i, gen_random_uuid() from generate_series(1, 120) i; update public.dm_threads set last_id = (select max(id) from public.dm_messages where thread_id = ${th}) where id = ${th}`);
  await back(anna); await anna.state('(s, S) => S.rpc("my_state").then(() => 1)'); await anna.ctx.setOffline(true); await anna.page.waitForTimeout(300); await anna.ctx.setOffline(false); // coming back fetches what is new
  await row(anna, ben).locator('small', { hasText: 'line 120' }).waitFor(); await row(anna, ben).locator('.badge', { hasText: '99+' }).waitFor(); await row(anna, ben).click(); await bubble(anna, 'line 119').waitFor();
  assert.equal(await anna.page.locator('.chat .msg').count(), 50);
  await anna.page.evaluate(() => { const c = document.querySelector('.chat'); c.scrollTop = 150; window.y0 = [...c.querySelectorAll('.bubble')].find((x) => x.textContent === 'line 78').getBoundingClientRect().top; });
  await anna.page.waitForFunction(() => document.querySelectorAll('.chat .msg').length === 100);
  assert.ok(await anna.page.evaluate(() => Math.abs([...document.querySelectorAll('.chat .bubble')].find((x) => x.textContent === 'line 78').getBoundingClientRect().top - window.y0) < 3), 'stays where it was');
  await anna.page.evaluate(() => { document.querySelector('.chat').scrollTop = 0; }); await bubble(anna, 'Pass or tunnel?').waitFor(); assert.equal(await anna.page.locator('[data-p=older]').count(), 0);
  await anna.page.locator('.to-end').click();
});
await check('without a connection: the chats are there after a restart, what was written goes out later', async () => {
  // The page itself has to come from somewhere: only the server of the friends is cut off
  await anna.page.waitForTimeout(500); await anna.ctx.route(/127\.0\.0\.1:54321/, (r) => r.abort()); await anna.ctx.routeWebSocket(/127\.0\.0\.1:54321/, (ws) => ws.close());
  await anna.page.reload(); await anna.page.locator('#btn-friends').click(); if (!(await anna.page.locator('.chat-row').count() > 1)) await anna.page.locator('.chat-row[data-p=chats]').click();
  await row(anna, ben).locator('small', { hasText: 'line 120' }).waitFor(); await row(anna, ben).click(); await write(anna, 'From the tunnel'); await anna.see('Waiting for the connection'); await anna.shot('dm-9-offline');
  await anna.ctx.unrouteAll({ behavior: 'ignoreErrors' }); await anna.page.waitForTimeout(100);
  await anna.page.reload(); await ben.page.locator('.chat .msg', { hasText: 'From the tunnel' }).waitFor({ timeout: 15000 }); assert.equal(await ben.page.locator('.chat .msg', { hasText: 'From the tunnel' }).count(), 1);
});
await check('end of the friendship: the chat closes for both; signing out leaves nothing on the phone', async () => {
  await ben.page.locator('.chat-title').click(); await ben.act('unfriend:' + anna.id); await ben.toast('Your private chat is hidden for both of you'); await ben.page.waitForTimeout(100); await ben.act('unfriend:' + anna.id);
  await anna.until('gone', '(s, S, id) => !s.dms.has(id)', 8000, ben.id); assert.equal(await ben.state('(s) => s.dms.size'), 0);
  await cleo.page.waitForTimeout(500); assert.ok(await cleo.page.evaluate(() => !!localStorage.getItem('wb.dms')));
  await cleo.state('(s, S) => S.signOut().then(() => 1)'); await cleo.page.waitForTimeout(700); assert.equal(await cleo.page.evaluate(() => localStorage.getItem('wb.dms')), null);
});
await finish('dm');
