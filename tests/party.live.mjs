// A whole party of clients against the real Supabase services. Start them first: tests/supabase/up.sh
// Not part of the quick tests (no .test in the name), because it needs Docker.
// Against the shared project instead: WB_URL, WB_KEY, WB_RUN and WB_PASS, with the accounts <name>-<run>@example.com
// (ana, ben, cem, dia, p0 to p11) made and confirmed beforehand. They are deleted at the end.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createClient } from '../vendor/supabase/supabase.js';
import { createCore } from '../js/party/core.js';

const REMOTE = !!process.env.WB_URL, URL_ = process.env.WB_URL || 'http://127.0.0.1:54321';
const ANON = process.env.WB_KEY || await (await fetch(URL_ + '/anon')).text();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) { if (process.env.SLOW && Date.now() - t > 1000) console.log('     slow:', what, Date.now() - t); return v; } if (Date.now() - t > ms) throw new Error('timed out waiting: ' + what); await sleep(50); } };
const fails = async (codeWanted, p) => { try { await p; } catch (e) { assert.equal(e.code, codeWanted, `${e.code} ${e.cause?.message || ''}`); return; } assert.fail('should have failed: ' + codeWanted); };
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const run = process.env.WB_RUN || crypto.randomBytes(3).toString('hex'), PASS = process.env.WB_PASS || 'secret-' + run;

const everybody = [];
const cleanUp = async () => { if (REMOTE) for (const sb of everybody) await sb.rpc('delete_account').then(() => {}, () => {}); };
let cut = new Set(); // names whose network is down
class Socket extends WebSocket { constructor(name, ...a) { super(...a); Socket.all.push([name, this]); } send(d) { if (!cut.has(this.owner)) super.send(d); } }
Socket.all = [];
async function player(name, { storage = memory(), session = null } = {}) {
  const Transport = class extends Socket { constructor(...a) { super(name, ...a); this.owner = name; if (cut.has(name)) this.close(); } };
  const sb = createClient(URL_, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (...a) => (cut.has(name) ? Promise.reject(new TypeError('fetch failed')) : fetch(...a)) },
    realtime: { transport: Transport },
  });
  if (session) await sb.auth.setSession(session);
  else { const { error } = await sb.auth[REMOTE ? 'signInWithPassword' : 'signUp']({ email: `${name}-${run}@example.com`, password: PASS }); assert.ifError(error); everybody.push(sb); }
  const { data } = await sb.auth.getSession();
  const core = createCore({ sb, storage, tickMs: 300, beatMoving: 1000, beatStill: 1500, retryMs: 300 });
  const events = []; core.onEvent((e) => events.push(e));
  core.start(data.session.user);
  await until(name + ' ready', () => core.state.ready);
  if (!session) await core.setProfile({ username: `${name}_${run}`, color: '#3b82f6' });
  return { name, sb, core, st: core.state, events, storage, session: data.session, id: data.session.user.id };
}
const drop = (p) => { cut.add(p.name); for (const [n, s] of Socket.all) if (n === p.name) s.close(); };
const restore = (p) => { cut.delete(p.name); p.core.wake(); };
const pos = (p, lat, lon, s = 10, h = 90) => p.core.position({ lat, lon, s, h, a: 5, t: p.core.now() });
const test = async (name, fn) => { const t = Date.now(); try { await fn(); } catch (e) { console.log('FAIL ' + name); cut.clear(); await cleanUp(); throw e; } console.log(`ok   ${name} (${Date.now() - t} ms)`); };

const [ana, ben, cem, dia] = await Promise.all(['ana', 'ben', 'cem', 'dia'].map((n) => player(n)));

await test('tables are closed, functions need a sign-in', async () => {
  for (const t of ['profiles', 'locations', 'parties', 'party_members', 'party_messages', 'friends', 'reports']) {
    const { data, error } = await ana.sb.from(t).select('*');
    assert.ok(error && !data, t + ' must not be readable');
    assert.ok((await ana.sb.from(t).insert({})).error, t + ' must not be writable');
  }
  const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
  assert.ok((await anon.rpc('my_state')).error);
  assert.equal((await anon.rpc('ping')).data, 'ok');
  for (const f of ['tidy', 'drop_member', 'tell']) assert.ok((await ana.sb.rpc(f)).error);
  await fails('username_taken', dia.core.setProfile({ username: `ANA_${run}` }));
  await fails('bad_username', dia.core.setProfile({ username: 'a b' }));
});

await test('friends: ask, accept, see each other live, unfriend', async () => {
  assert.equal(await ana.core.addFriend(`BEN_${run}`), 'requested');
  await until('ben sees the request', () => ben.st.incoming.length === 1);
  await ben.core.respond(ana.id, true);
  await until('ana has ben', () => ana.st.friends.length === 1);
  pos(ben, 48.1, 16.1);
  await until('ana sees ben', () => ana.st.locations.get(ben.id)?.lat === 48.1);
  assert.equal(dia.st.locations.size, 0);
  const key = (await ana.core.rpc('my_state')).friends[0].key;
  // a stranger can't listen to that channel even knowing its name
  const status = await new Promise((r) => dia.sb.channel('loc:' + key, { config: { private: true } }).subscribe((s) => r(s)));
  assert.notEqual(status, 'SUBSCRIBED');
  const spy = []; await new Promise((r) => ana.sb.channel('loc:' + key + '', { config: { private: true } }) && r());
  await ben.core.setSharing({ friends: false });
  await until('ben is hidden', () => !ana.st.locations.has(ben.id));
  await ben.core.setSharing({ friends: true });
  await until('ben is back', () => ana.st.locations.has(ben.id));
  await ana.core.removeFriend(ben.id);
  await until('both forgot', () => !ana.st.friends.length && !ben.st.friends.length && !ana.st.locations.size);
  assert.deepEqual(spy, []);
});

let codeA;
await test('party: create, join by code, everyone sees everyone', async () => {
  const p = await ana.core.createParty('Night ride', { name: 'Wien', lat: 48.2, lon: 16.37 });
  codeA = p.code;
  assert.match(codeA, /^[A-Z2-9]{6}$/);
  assert.equal(p.plan.dest.name, 'Wien');
  await fails('wrong_code', ben.core.joinParty('ZZZZZZ'));
  await Promise.all([ben.core.joinParty(codeA.toLowerCase()), cem.core.joinParty(codeA)]); // at the same moment
  await until('all three', () => [ana, ben, cem].every((x) => x.st.members.length === 3 && x.st.link === 'on'));
  assert.equal(new Set(ana.st.members.map((m) => m.color)).size, 3, 'different colours');
  pos(ana, 48.0, 16.0); pos(ben, 48.01, 16.01); pos(cem, 48.02, 16.02);
  await until('positions', () => [ana, ben, cem].every((x) => [ana, ben, cem].every((y) => x === y || x.st.locations.has(y.id))));
  assert.equal(dia.st.locations.size, 0);
});

await test('live positions are quick', async () => {
  const times = [];
  for (let i = 0; i < 5; i++) {
    await sleep(1100);
    const t = Date.now(), lat = +(48.1 + i / 100).toFixed(2);
    pos(ana, lat, 16);
    await until('ben got it', () => ben.st.locations.get(ana.id)?.lat === lat, 3000).then(() => times.push(Date.now() - t));
  }
  console.log('     delay ms:', times.join(' '));
  assert.ok(times.sort((a, b) => a - b)[2] < 300, 'half of them');
});

await test('ETAs reach everyone', async () => {
  const to = ana.st.party.plan.dest.id;
  ben.core.setTrip({ st: 'nav', eta: ben.core.now() + 600e3, left: 9000, to });
  await until('ana sees ben\'s ETA', () => ana.st.members.find((m) => m.id === ben.id).trip?.left === 9000);
});

await test('chat: order, no duplicates, history for late joiners', async () => {
  ana.core.send('text', 'hello'); ben.core.send('quick', 'fuel');
  await until('two messages', () => [ana, ben, cem].every((x) => x.st.messages.filter((m) => m.kind !== 'event' && m.id).length === 2));
  assert.equal(cem.st.unread, 2);
  cem.core.markRead(); assert.equal(cem.st.unread, 0);
  await dia.core.joinParty(codeA);
  await until('dia has history, plan, positions', () => dia.st.messages.filter((m) => m.kind !== 'event').length === 2 && dia.st.party.plan.dest && dia.st.locations.size === 3);
  await until('dia has ben\'s ETA', () => dia.st.members.find((m) => m.id === ben.id).trip?.left === 9000);
  assert.ok(ana.st.messages.some((m) => m.kind === 'event' && m.body === 'joined' && m.u === dia.id));
});

await test('hearts and answers: everybody sees them, late ones too, and only in your own party', async () => {
  const get = (x, body) => x.st.messages.find((m) => m.body === body && m.id), hello = get(ana, 'hello'), all = [ana, ben, cem, dia];
  // All at once: none gets lost
  for (const x of [ben, cem, dia]) x.core.heart(hello.id, true);
  assert.deepEqual(get(ben, 'hello').hearts, [ben.id], 'shown at once');
  await until('three hearts everywhere', () => all.every((x) => get(x, 'hello').hearts.length === 3));
  assert.equal(ana.events.filter((e) => e.type === 'heart' && e.mine).length, 3); assert.ok(!cem.events.some((e) => e.type === 'heart' && e.mine));
  cem.core.heart(hello.id, false); cem.core.heart(hello.id, true); cem.core.heart(hello.id, false); // changing your mind quickly
  await until('two left', () => all.every((x) => get(x, 'hello').hearts.length === 2 && !get(x, 'hello').hearts.includes(cem.id)));
  await sleep(300); assert.equal(get(cem, 'hello').hearts.length, 2);
  // Answers carry what they answer; a quick message can be one, too
  ben.core.send('text', 'hello back', hello); await until('the answer', () => all.every((x) => get(x, 'hello back')?.re?.body === 'hello' && get(x, 'hello back').re.u === ana.id));
  cem.core.send('quick', 'ok', get(cem, 'hello back')); await until('a quick answer', () => all.every((x) => get(x, 'ok')?.re?.id === get(ben, 'hello back').id));
  // Without a connection: heart and answer wait, and what the others liked meanwhile arrives
  drop(dia); await until('offline', () => dia.st.link !== 'on');
  dia.core.heart(get(dia, 'hello back').id, true); dia.core.send('text', 'from the tunnel', hello); ana.core.heart(get(ana, 'ok').id, true); ana.core.heart(hello.id, true);
  await sleep(700); assert.deepEqual(get(dia, 'hello back').hearts, [dia.id]); assert.equal(get(ben, 'hello back').hearts.length, 0);
  restore(dia);
  await until('all there', () => all.every((x) => get(x, 'hello back').hearts[0] === dia.id && get(x, 'from the tunnel')?.re?.id === hello.id && get(x, 'ok').hearts[0] === ana.id && get(x, 'hello').hearts.length === 3));
  // Nothing outside your own party, nothing on "joined", nothing without a sign-in; app versions from before still send
  const event = ana.st.messages.find((m) => m.kind === 'event');
  assert.deepEqual(await ana.core.rpc('party_heart', { p_id: event.id, p_on: true }), []); assert.equal(await ana.core.rpc('party_heart', { p_id: 999999999, p_on: true }), null);
  assert.equal((await ana.core.rpc('party_send', { p_kind: 'text', p_body: 'to nobody', p_cid: crypto.randomUUID(), p_re: event.id })).re, null);
  const old = await ana.core.rpc('party_send', { p_kind: 'text', p_body: 'old version', p_cid: crypto.randomUUID() }); assert.equal(old.re, null); assert.deepEqual(old.hearts, []);
  const eve = await player('p0'); await eve.core.createParty({ name: 'Elsewhere' }); await until('eve is in', () => eve.st.link === 'on');
  assert.equal(await eve.core.rpc('party_heart', { p_id: hello.id, p_on: true }), null, 'another party\'s message');
  assert.equal((await eve.core.rpc('party_send', { p_kind: 'text', p_body: 'peek', p_cid: crypto.randomUUID(), p_re: hello.id })).re, null, 'no peeking through an answer');
  await eve.core.deleteAccount(); everybody.splice(everybody.indexOf(eve.sb), 1);
  const anon = createClient(URL_, ANON, { auth: { persistSession: false } }); assert.ok((await anon.rpc('party_heart', { p_id: hello.id, p_on: true })).error);
  await sleep(200); assert.equal(get(ben, 'hello').hearts.length, 3);
});

await test('plan: simultaneous edits all count, permissions hold', async () => {
  await Promise.all([ana, ben, cem, dia].map((x, i) => x.core.plan('stop_add', { name: 'Stop ' + x.name, lat: 48 + i / 10, lon: 16 })));
  await until('4 stops everywhere', () => [ana, ben, cem, dia].every((x) => x.st.party.plan.stops?.length === 4));
  const s = ana.st.party.plan.stops;
  await ben.core.plan('stops_order', { ids: s.map((x) => x.id).reverse() });
  await until('order', () => cem.st.party.plan.stops[0].id === s[3].id);
  await cem.core.plan('stop_remove', { id: s[0].id });
  await cem.core.plan('meet', { name: 'Regroup', lat: 48.05, lon: 16.05 });
  await until('meet', () => ana.st.party.plan.meet && ana.st.party.plan.stops.length === 3);
  await fails('not_allowed', ben.core.settings({ settings: { plan: 'host' } }));
  await ana.core.settings({ settings: { plan: 'host', invite: 'host', look: 'cyber' } });
  await until('settings', () => ben.st.party.settings.plan === 'host' && ben.st.party.code === null);
  await fails('not_allowed', ben.core.plan('meet_clear'));
  await ana.core.member(ben.id, 'role', 'mod');
  await ben.core.plan('meet_clear');
  await fails('bad_place', ana.core.plan('dest', { name: 'x', lat: 200, lon: 0 }));
  await fails('bad_request', ana.core.settings({ settings: { evil: 1 } }));
});

await test('alerts, typing and read marks reach the others', async () => {
  const got = [];
  ben.core.onAlert((a, m) => got.push([a.type, m.id]));
  ana.core.sendAlert({ type: 'police', lat: 48, lon: 16 });
  await until('alert', () => got.length);
  assert.deepEqual(got, [['police', ana.id]]);
  ana.core.typing(true); await until('typing', () => ben.st.typing.has(ana.id) && cem.st.typing.has(ana.id));
  ana.core.typing(false); await until('stopped', () => !ben.st.typing.has(ana.id));
  ana.core.typing(true); await until('typing again', () => ben.st.typing.has(ana.id));
  ana.core.send('text', 'seen?'); const last = () => ana.st.messages.findLast((m) => m.body === 'seen?');
  await until('message, no longer typing', () => ben.st.messages.some((m) => m.body === 'seen?') && !ben.st.typing.has(ana.id));
  assert.ok(!(ana.st.members.find((m) => m.id === ben.id).read >= last().id), 'not read yet');
  ben.core.markRead(); await until('read mark', () => ana.st.members.find((m) => m.id === ben.id).read >= last().id);
});

await test('connection loss: others notice, messages wait, state catches up', async () => {
  drop(cem);
  await until('cem knows', () => cem.st.link === 'reconnecting');
  cem.core.send('text', 'written offline');
  ana.core.send('text', 'while you were gone');
  await ana.core.plan('stop_add', { name: 'New', lat: 48.3, lon: 16.3 });
  await sleep(1500);
  assert.ok(!cem.st.messages.some((m) => m.body === 'while you were gone'));
  assert.ok(cem.st.messages.some((m) => m.pending));
  restore(cem);
  await until('cem is back with everything', () => cem.st.link === 'on' && cem.st.messages.some((m) => m.body === 'while you were gone') && cem.st.party.plan.stops.some((s) => s.name === 'New'), 12000).catch((e) => { console.log(cem.st.link, cem.st.party, cem.st.messages.slice(-4), cem.sb.realtime.connectionState(), cem.sb.getChannels().map((c) => c.topic + c.state)); throw e; });
  await until('ana has the offline message once', () => ana.st.messages.filter((m) => m.body === 'written offline').length === 1);
  assert.ok(!cem.st.messages.some((m) => m.pending));
  await sleep(1100); pos(ana, 48.5, 16.5);
  await until('live again', () => cem.st.locations.get(ana.id)?.lat === 48.5);
});

await test('a refresh or crash: the party is there at once, then live', async () => {
  dia.core.stop();
  const again = await player('dia', { storage: dia.storage, session: dia.session });
  assert.equal(again.st.party.name, 'Night ride');
  await until('dia live', () => again.st.link === 'on' && again.st.members.length === 4);
  Object.assign(dia, again);
});

await test('kick: out at once, cannot listen on or come back', async () => {
  const spy = []; const oldKey = ana.st.party.key;
  cem.sb.channel('room:' + oldKey).on('broadcast', { event: 'loc' }, () => {}); // stays subscribed as a cheater would
  const cheat = createClient(URL_, ANON, { auth: { persistSession: false } });
  await cheat.auth.setSession(cem.session);
  const st = await new Promise((r) => cheat.channel('room:' + oldKey, { config: { private: true } }).on('broadcast', { event: 'loc' }, (m) => spy.push(m)).subscribe((s) => r(s)));
  assert.equal(st, 'SUBSCRIBED');
  await fails('not_allowed', dia.core.member(cem.id, 'kick'));
  await ben.core.member(cem.id, 'kick'); // a co-host may
  await until('cem is out', () => !cem.st.party && cem.events.some((e) => e.type === 'kicked'));
  await until('new channel for the rest', () => [ana, ben, dia].every((x) => x.st.party.key !== oldKey && x.st.link === 'on' && x.st.members.length === 3));
  const out = ana.core.now();
  for (let i = 0; i < 3; i++) { await sleep(1100); pos(ana, 49 + i, 16); }
  await until('ben sees ana', () => ben.st.locations.get(ana.id)?.lat === 51);
  assert.deepEqual(spy.map((m) => m.payload).filter((m) => m.t > out), [], 'the removed player hears nothing any more'); // what was sent before can still arrive late
  const s2 = await new Promise((r) => cheat.channel('room:' + ana.st.party.key, { config: { private: true } }).subscribe((s) => r(s)));
  assert.notEqual(s2, 'SUBSCRIBED');
  await fails('removed', cem.core.joinParty(codeA));
  await cheat.removeAllChannels();
});

await test('members cannot forge party changes or chat', async () => {
  const feed = 'feed:' + ana.st.party.key, before = ana.st.messages.length;
  const ch = dia.sb.getChannels().find((c) => c.topic === 'realtime:' + feed);
  await ch.send({ type: 'broadcast', event: 'chat', payload: { id: 999999, cid: 'x', u: ana.id, name: 'ana', kind: 'text', body: 'forged', t: 1 } });
  await sleep(700);
  assert.equal(ana.st.messages.length, before); assert.equal(ben.st.messages.filter((m) => m.body === 'forged').length, 0);
});

await test('host leaves: the party lives on; lock and limit work', async () => {
  await ana.core.leaveParty();
  await until('ben (co-host) is host', () => ben.st.party.role === 'host' && dia.st.party.owner === ben.id && dia.st.members.length === 2);
  await ben.core.settings({ settings: { locked: true }, code: true });
  assert.notEqual(ben.st.party.code, codeA);
  await fails('locked', ana.core.joinParty(ben.st.party.code));
  await ben.core.settings({ settings: { locked: false, max: 2 } });
  await fails('full', ana.core.joinParty(ben.st.party.code));
  await fails('host_is_here', dia.core.claimHost());
});

await test('friends can join without a code', async () => {
  await ana.core.addFriend(`dia_${run}`); await until('asked', () => dia.st.incoming.length); await dia.core.respond(ana.id, true);
  await ben.core.settings({ settings: { max: 12 } });
  await until('ana sees the party', async () => { await ana.core.refresh(); return ana.st.friendParties.length === 1; });
  await ana.core.joinFriendParty(ana.st.friendParties[0].id);
  await until('in', () => ana.st.link === 'on' && ben.st.members.length === 3);
});

await test('twelve at once: exactly the free places are filled', async () => {
  const more = await Promise.all(Array.from({ length: 12 }, (_, i) => player('p' + i)));
  const c = ben.st.party.code;
  const res = await Promise.allSettled(more.map((p) => p.core.joinParty(c)));
  assert.equal(res.filter((r) => r.status === 'fulfilled').length, 9);
  assert.ok(res.filter((r) => r.status === 'rejected').every((r) => r.reason.code === 'full'));
  await until('everybody agrees', () => ben.st.members.length === 12 && more.filter((p) => p.st.party).every((p) => p.st.members.length === 12 && p.st.link === 'on'), 25000);
  assert.equal(new Set(ben.st.members.map((m) => m.color)).size, 12);
  for (const p of more) p.core.stop();
});

await test('end: over for everyone', async () => {
  await ben.core.endParty();
  await until('nobody is in it', () => !ana.st.party && !dia.st.party);
});

await test('speed trap reports: live, merged, voted, removed', async () => {
  const got = []; cem.core.open('reports:u2ed', { report: (r) => got.push(r), gone: (r) => got.push(['gone', r.id]) });
  await until('listening', () => cem.core.isUp('reports:u2ed'));
  const r = await ana.core.rpc('report_add', { p_cell: 'u2ed', p_type: 'police', p_lat: 48.2, p_lon: 16.3, p_dir: 90 });
  await until('live', () => got.length === 1);
  assert.equal('by_id' in got[0] || 'by' in got[0], false, 'nobody learns who reported');
  const same = await ben.core.rpc('report_add', { p_cell: 'u2ed', p_type: 'police', p_lat: 48.2003, p_lon: 16.3003 });
  assert.equal(same.id, r.id); assert.equal(same.yes, 1);
  await cem.core.rpc('report_vote', { p_id: r.id, p_yes: false });
  const list = await ana.core.rpc('reports_in', { p_cells: ['u2ed'] });
  const mine = list.find((x) => x.id === r.id);
  assert.equal(mine.no, 1); assert.equal(mine.mine, true);
  await ben.core.rpc('report_remove', { p_id: r.id });
  assert.ok((await ana.core.rpc('reports_in', { p_cells: ['u2ed'] })).some((x) => x.id === r.id), 'only your own');
  await ana.core.rpc('report_remove', { p_id: r.id });
  await until('gone', () => got.some((x) => x[0] === 'gone'));
});

await test('guessing codes is stopped', async () => {
  let last; for (let i = 0; i < 12; i++) { try { await cem.core.joinParty('ZZZZZ' + 'ABCDEFGHJKLM'[i]); } catch (e) { last = e.code; } }
  assert.equal(last, 'too_many_tries');
});

await test('deleting the account removes everything', async () => {
  if (!ana.st.party) await ana.core.createParty('Last one');
  await until('ana in a party', () => ana.st.link === 'on');
  await ana.core.deleteAccount();
  await ana.core.refresh();
  assert.ok(ana.st.needsUsername && !ana.st.party && !ana.st.friends.length && ana.st.link === 'off', 'nothing is left open');
  await sleep(700); // the phone goes on for a moment without an account
  await until('dia lost ana', () => !dia.st.friends.length);
  assert.equal((await ana.sb.rpc('my_state')).data?.profile ?? null, null);
});

for (const p of [ana, ben, cem, dia]) p.core.stop();
await cleanUp();
console.log('party.live: all passed');
process.exit(0);
