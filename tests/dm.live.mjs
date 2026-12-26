// Direct messages between friends, against the real Supabase services on this machine (tests/supabase/up.sh first):
//   node tests/dm.live.mjs [part of a name]        (about half a minute)
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createClient } from '../vendor/supabase/supabase.js';
import { API, ANON, sleep, until, sql, player } from './players.mjs';

const only = process.argv[2];
const friends = async (a, b) => { await a.core.addFriend(b.st.profile.username); await b.core.respond(a.id, true); await until('friends', () => [[a, b], [b, a]].every(([x, y]) => x.st.friends.some((f) => f.id === y.id))); };
const dm = (x, y) => x.st.dms.get(y.id) || { messages: [], unread: 0 };
const texts = (x, y) => dm(x, y).messages.map((m) => m.body);
const find = (x, y, body) => dm(x, y).messages.find((m) => m.body === body);
const refused = async (c, p) => { try { await p; } catch (e) { assert.equal(e.code, c, String(e.cause?.message)); return; } assert.fail('should have failed: ' + c); };
const call = (x, f, a) => x.core.rpc(f, a);

async function test(name, fn) {
  if (only && !name.includes(only)) return;
  const t = Date.now(), run = crypto.randomBytes(3).toString('hex'), all = [];
  const join = async (...names) => { const l = await Promise.all(names.map((n) => (typeof n === 'string' ? player(run, n) : n))); all.push(...l); return l; };
  try { const x = await fn(join, run); console.log(`ok   ${name}${x ? ' — ' + x : ''} (${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { console.log(`FAIL ${name}\n     ${e.stack}`); process.exitCode = 1; }
  for (const p of all) { p.net.down = false; p.net.loss = 0; p.core.stop(); }
}

await Promise.all([
  test('a conversation: order, unread, typing, seen, hearts, answers, taking back', async (join) => {
    const [ana, ben] = await join('ana', 'ben');
    assert.equal(ana.st.canDm, true); await friends(ana, ben); await until('own channels', () => ana.st.live && ben.st.live);
    ana.core.dmTyping(ben.id, true); await until('ben sees ana typing', () => dm(ben, ana).typing > 0);
    ana.core.dmSend(ben.id, 'text', 'one'); assert.equal(dm(ana, ben).messages[0].pending, true, 'shown at once');
    ana.core.dmSend(ben.id, 'text', 'two'); ana.core.dmSend(ben.id, 'quick', 'coming');
    const took = await until('all three', () => texts(ben, ana).length === 3);
    assert.deepEqual(texts(ben, ana), ['one', 'two', 'coming']); assert.equal(dm(ben, ana).unread, 3); assert.equal(dm(ben, ana).typing, 0, 'typing ends with the message');
    assert.equal(ben.events.filter((e) => e.type === 'dm' && !e.mine && e.with === ana.id).length, 3); assert.ok(!ben.st.messages.length, 'not in the party chat');
    assert.equal(dm(ana, ben).unread, 0); await until('sent', () => dm(ana, ben).messages.every((m) => m.id && !m.pending));
    ben.core.dmOpen(ana.id); await until('loaded', () => dm(ben, ana).loaded); assert.equal(dm(ben, ana).more, false);
    ben.core.dmRead(ana.id); assert.equal(dm(ben, ana).unread, 0); await until('seen', () => dm(ana, ben).seen === find(ana, ben, 'coming').id);
    ben.core.dmSend(ana.id, 'text', 'Yes!', find(ben, ana, 'two')); await until('the answer', () => find(ana, ben, 'Yes!')?.re?.body === 'two');
    ben.core.dmHeart(ana.id, find(ben, ana, 'one').id, true); assert.deepEqual(find(ben, ana, 'one').hearts, [ben.id], 'at once');
    await until('the heart', () => find(ana, ben, 'one').hearts.includes(ben.id)); assert.equal(ana.events.filter((e) => e.type === 'heart' && e.with === ben.id).length, 1);
    ben.core.dmHeart(ana.id, find(ben, ana, 'one').id, false); await until('no heart', () => !find(ana, ben, 'one').hearts.length);
    // Taking back: gone for both, also inside the answer
    const two = find(ana, ben, 'two').id;
    await ana.core.dmUnsend(ben.id, two); await until('gone for ben', () => dm(ben, ana).messages.find((m) => m.id === two).kind === 'gone' && find(ben, ana, 'Yes!').re.kind === 'gone');
    assert.ok(!JSON.stringify([...ben.st.dms, ...ana.st.dms]).includes('two')); assert.equal(sql(`select count(*) from public.dm_messages where id = ${two} and body = 'two'`), '0');
    ana.core.dmSend(ben.id, 'text', 'oops'); await until('unread', () => dm(ben, ana).unread === 1); await ana.core.dmUnsend(ben.id, find(ana, ben, 'oops').id); await until('not unread any more', () => dm(ben, ana).unread === 0);
    await refused('bad_request', call(ana, 'dm_send', { p_to: ben.id, p_kind: 'text', p_body: '   ', p_cid: crypto.randomUUID() })); await refused('bad_request', call(ana, 'dm_send', { p_to: ben.id, p_kind: 'gone', p_body: 'x', p_cid: crypto.randomUUID() }));
    return `${took} ms`;
  }),

  test('strangers, friends of friends and people without an account get nothing', async (join) => {
    const [ana, ben, eve] = await join('ana', 'ben', 'eve');
    await friends(ana, ben); await friends(ben, eve); // eve knows ben, not ana
    await ana.core.createParty('Together'); await eve.core.joinParty(ana.st.party.code); await until('same party', () => eve.st.members.length === 2);
    ana.core.dmSend(ben.id, 'text', 'secret'); await until('there', () => find(ben, ana, 'secret'));
    const id = find(ben, ana, 'secret').id, cid = find(ben, ana, 'secret').cid, uuid = () => crypto.randomUUID();
    await refused('not_friends', call(eve, 'dm_send', { p_to: ana.id, p_kind: 'text', p_body: 'hi', p_cid: uuid() })); await refused('not_friends', call(eve, 'dm_send', { p_to: eve.id, p_kind: 'text', p_body: 'hi', p_cid: uuid() }));
    assert.deepEqual((await call(eve, 'dm_history', { p_with: ana.id })).list, []); assert.deepEqual((await call(eve, 'dm_history', { p_with: ben.id })).list, []);
    assert.equal(await call(eve, 'dm_heart', { p_id: id, p_on: true }), null); await call(eve, 'dm_unsend', { p_id: id }); await call(ben, 'dm_unsend', { p_id: id }); // not theirs
    assert.equal((await call(eve, 'dm_send', { p_to: ben.id, p_kind: 'text', p_body: 'peek', p_cid: uuid(), p_re: id })).re, null, 'no peeking through an answer');
    const copied = await call(eve, 'dm_send', { p_to: ben.id, p_kind: 'text', p_body: 'same number', p_cid: cid }); assert.equal(copied.body, 'same number');
    await refused('bad_request', call(ben, 'dm_send', { p_to: ana.id, p_kind: 'text', p_body: 'x', p_cid: cid }));
    await call(eve, 'dm_read', { p_with: ana.id, p_id: 9e9 }); await call(eve, 'dm_typing', { p_to: ana.id, p_on: true }); await sleep(300);
    assert.equal(find(ben, ana, 'secret').body, 'secret'); assert.ok(!ana.st.dms.has(eve.id)); assert.ok(!JSON.stringify([...eve.st.dms]).includes('secret'));
    for (const t of ['dm_threads', 'dm_messages']) { const r = await eve.sb.from(t).select('*'); assert.ok(r.error && !r.data); assert.ok((await eve.sb.from(t).insert({})).error); }
    for (const f of ['dms_json', 'dm_json', 'dm_tell']) assert.ok((await eve.sb.rpc(f)).error);
    const anon = createClient(API, ANON, { auth: { persistSession: false } });
    for (const [f, a] of [['dm_history', { p_with: ana.id }], ['dm_send', { p_to: ana.id, p_kind: 'text', p_body: 'x', p_cid: uuid() }], ['dm_typing', { p_to: ana.id, p_on: true }]]) assert.ok((await anon.rpc(f, a)).error, f);
    // Listening on somebody else's channel, or sending on it, is not possible either
    const state = await new Promise((r) => eve.sb.channel('user:' + ben.id, { config: { private: true } }).on('broadcast', { event: 'dm' }, () => assert.fail('heard it')).subscribe((s) => r(s))); assert.notEqual(state, 'SUBSCRIBED');
    await ben.sb.getChannels().find((c) => c.topic === 'realtime:user:' + ben.id).send({ type: 'broadcast', event: 'dm', payload: { with: ana.id, what: 'new', by: ana.id, m: { id: 9e8, cid: 'x', u: ana.id, kind: 'text', body: 'forged', t: 1 } } });
    await sleep(500); assert.ok(!find(ben, ana, 'forged')); assert.equal(sql(`select count(*) from realtime.messages where payload::text like '%forged%'`), '0');
  }),

  test('a long history comes in parts; after a year it is gone', async (join) => {
    const [ana, ben] = await join('ana', 'ben'); await friends(ana, ben);
    ana.core.dmSend(ben.id, 'text', 'n0'); await until('first', () => find(ben, ana, 'n0'));
    const th = sql(`select thread_id from public.dm_messages where id = ${find(ben, ana, 'n0').id}`);
    sql(`insert into public.dm_messages (thread_id, user_id, kind, body, client_id, t) select ${th}, '${ana.id}', 'text', 'n' || i, gen_random_uuid(), now() - interval '1 hour' + i * interval '1 second' from generate_series(1, 129) i; update public.dm_threads set last_id = (select max(id) from public.dm_messages where thread_id = ${th}) where id = ${th}`);
    await until('the beat notices', () => dm(ben, ana).unread === 100); // more are not counted
    ben.core.dmOpen(ana.id); await until('newest 50', () => dm(ben, ana).loaded); assert.equal(texts(ben, ana).length, 50); assert.equal(texts(ben, ana)[0], 'n80'); assert.equal(dm(ben, ana).more, true);
    ben.core.dmOlder(ana.id); ben.core.dmOlder(ana.id); await until('100', () => texts(ben, ana).length === 100); await ben.core.dmOlder(ana.id);
    assert.deepEqual(texts(ben, ana), Array.from({ length: 130 }, (_, i) => 'n' + i)); assert.equal(dm(ben, ana).more, false);
    ben.core.dmRead(ana.id); assert.equal(dm(ben, ana).unread, 0); await ben.core.refresh(); assert.equal(dm(ben, ana).unread, 0); await until('told', () => dm(ana, ben).seen === dm(ben, ana).last.id);
    sql(`update public.dm_messages set t = now() - interval '13 months' where thread_id = ${th} and body <> 'n129'; update private.chores set at = '-infinity'; select public.ping()`); assert.equal(sql(`select count(*) from public.dm_messages where thread_id = ${th}`), '1');
  }),

  test('without a connection: everything waits, survives a restart, arrives once and in order', async (join, run) => {
    let [ana, ben] = await join('ana', 'ben'); await friends(ana, ben);
    ana.core.dmSend(ben.id, 'text', 'before'); await until('before', () => find(ben, ana, 'before')); ben.core.dmOpen(ana.id); await until('open', () => dm(ben, ana).loaded);
    ben.cut(); await until('noticed', () => !ben.st.live);
    ben.core.dmSend(ana.id, 'text', 'tunnel 1'); ben.core.dmSend(ana.id, 'text', 'tunnel 2', find(ben, ana, 'before')); ben.core.dmHeart(ana.id, find(ben, ana, 'before').id, true); ben.core.dmRead(ana.id);
    ana.core.dmSend(ben.id, 'text', 'meanwhile 1'); ana.core.dmSend(ben.id, 'text', 'meanwhile 2'); await sleep(900);
    assert.deepEqual(texts(ben, ana), ['before', 'tunnel 1', 'tunnel 2']); assert.equal(texts(ana, ben).length, 3);
    ben.core.stop(); // the app is closed in the tunnel and opened again there
    const again = player(run, 'ben', { storage: ben.storage, session: ben.session, net: { down: true } });
    await sleep(300); const two = await again; ben = two; await join(ben);
    assert.deepEqual(texts(ben, ana), ['before', 'tunnel 1', 'tunnel 2'], 'there at once'); assert.equal(ben.st.friends[0].username, ana.st.profile.username); assert.equal(dm(ben, ana).messages[2].re.body, 'before');
    ben.core.dmOpen(ana.id); ben.back();
    const want = ['before', 'meanwhile 1', 'meanwhile 2', 'tunnel 1', 'tunnel 2'];
    const took = await until('the same for both', () => [texts(ana, ben), texts(ben, ana)].every((l) => l.join() === want.join()) && dm(ben, ana).messages.every((m) => m.id));
    await until('unread right', () => dm(ben, ana).unread === 2 && dm(ana, ben).unread === 2, 3000); assert.equal(find(ana, ben, 'tunnel 2').re.body, 'before');
    ben.core.forget(); assert.equal(ben.storage.getItem('wb.dms'), null); assert.equal(ben.storage.getItem('wb.dmout'), null);
    return `${took} ms after the tunnel`;
  }),

  test('two devices of one person agree on what is read', async (join, run) => {
    const [ana, ben] = await join('ana', 'ben'); await friends(ana, ben);
    const [lap] = await join(await player(run, 'ben', { session: ben.session })); await until('friends there, too', () => lap.st.friends.length && lap.st.live);
    ana.core.dmSend(ben.id, 'text', 'hello'); await until('on both', () => dm(ben, ana).unread === 1 && dm(lap, ana).unread === 1);
    lap.core.dmSend(ana.id, 'text', 'from the laptop'); await until('on the phone, too', () => find(ben, ana, 'from the laptop')); assert.equal(dm(ben, ana).unread, 1);
    ben.core.dmRead(ana.id); await until('read on the laptop, too', () => dm(lap, ana).unread === 0);
  }),

  test('poor internet and many at once: both end up with the same', async (join, run) => {
    const [ana, ben] = await join(await player(run, 'ana', { net: { lag: 60, jitter: 120, loss: 0.12 } }), await player(run, 'ben', { net: { lag: 60, jitter: 120, loss: 0.12 } })); 
    const calm = [ana, ben].map((p) => ({ ...p.net })); for (const p of [ana, ben]) Object.assign(p.net, { loss: 0 }); await friends(ana, ben); [ana, ben].forEach((p, i) => Object.assign(p.net, calm[i]));
    ana.core.dmOpen(ben.id); ben.core.dmOpen(ana.id);
    for (let i = 0; i < 14; i++) { ana.core.dmSend(ben.id, 'text', 'a' + i); if (i % 2) ben.core.dmSend(ana.id, 'text', 'b' + i); await sleep(60); } // more than ten in ten seconds: the rest waits
    const took = await until('21 each, the same order', () => { const [x, y] = [texts(ana, ben), texts(ben, ana)]; return x.length === 21 && x.join() === y.join() && [ana, ben].every((p, i) => dm(p, [ben, ana][i]).messages.every((m) => m.id)); }, 45000);
    assert.deepEqual(texts(ana, ben).filter((x) => x[0] === 'a'), Array.from({ length: 14 }, (_, i) => 'a' + i));
    return `${Math.round(took / 1000)} s`;
  }),

  test('ending the friendship hides it for both, friends again brings it back, deleting the account removes it', async (join) => {
    const [ana, ben, cem] = await join('ana', 'ben', 'cem'); await friends(ana, ben); await friends(ana, cem);
    ana.core.dmSend(ben.id, 'text', 'keep me'); ana.core.dmSend(cem.id, 'text', 'other'); await until('there', () => find(ben, ana, 'keep me') && find(cem, ana, 'other'));
    await ben.core.removeFriend(ana.id); await until('hidden', () => !ana.st.dms.has(ben.id) && !ben.st.dms.has(ana.id)); assert.ok(find(ana, cem, 'other'));
    ana.core.dmSend(ben.id, 'text', 'still there?'); await refused('not_friends', call(ana, 'dm_send', { p_to: ben.id, p_kind: 'text', p_body: 'still there?', p_cid: crypto.randomUUID() }));
    assert.deepEqual((await call(ana, 'dm_history', { p_with: ben.id })).list, []); await sleep(200); assert.ok(!ben.st.dms.size);
    await friends(ana, ben); await until('back', () => find(ben, ana, 'keep me') && find(ana, ben, 'keep me'));
    await ana.core.deleteAccount(); await until('gone', () => !ben.st.dms.size && !cem.st.dms.size);
    assert.equal(sql(`select count(*) from public.dm_threads where '${ana.id}' in (a, b)`), '0'); assert.equal(sql(`select count(*) from public.dm_messages where user_id = '${ana.id}'`), '0');
  }),
]);
console.log(process.exitCode ? 'dm.live: FAILED' : 'dm.live: all passed');
process.exit();
