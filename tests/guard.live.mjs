// What people with bad intentions may try, against the real Supabase services on this machine (tests/supabase/up.sh first):
//   node tests/guard.live.mjs [part of a name]        (about half a minute)
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createClient } from '../vendor/supabase/supabase.js';
import { API, ANON, sleep, until, sql, player } from './players.mjs';

globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
const { QUICK } = await import('../js/party/ui.js');

const only = process.argv[2], uuid = () => crypto.randomUUID();
// The answer of the database, or its error in words
const raw = async (x, f, a = {}) => { const r = await x.sb.rpc(f, a); return r.error ? r.error.message : r.data; };
const friends = async (a, b) => { await a.core.addFriend(b.st.profile.username); await b.core.respond(a.id, true); await until('friends', () => [[a, b], [b, a]].every(([x, y]) => x.st.friends.some((f) => f.id === y.id))); };
const times = (n, fn) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
const reloads = (x) => { let n = 0; const rpc = x.sb.rpc.bind(x.sb); x.sb.rpc = (f, a) => { if (f === 'my_state') n++; return rpc(f, a); }; return () => n; };
// Connected, and done with what a phone loads once more as soon as it is: on a slow computer that takes a while
const quiet = async (x) => { await until(x.name + ' connected', () => x.st.live); for (let n = -1, m; n !== (m = x.calls.filter((c) => c === 'my_state').length); n = m) await sleep(700); };
// Joins a channel, past the app, and asks for everything that was said there before
const listen = async (x, topic) => {
  const sb = createClient(API, ANON, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: WebSocket } }); await sb.auth.setSession(x.session);
  const got = [], ch = sb.channel(topic, { config: { private: true, broadcast: { replay: { since: Date.now() - 3600e3, limit: 25 } } } }).on('broadcast', { event: '*' }, (m) => got.push(m));
  try { return await new Promise((done, no) => { ch.subscribe((s) => (s === 'SUBSCRIBED' ? setTimeout(() => done(got), 1500) : no(new Error(s)))); setTimeout(() => no(new Error('no answer')), 8000); }); }
  finally { sb.realtime.disconnect(); }
};

async function test(name, fn) {
  if (only && !name.includes(only)) return;
  const t = Date.now(), run = crypto.randomBytes(3).toString('hex'), all = [];
  const join = async (...names) => { const l = await Promise.all(names.map((n) => player(run, n))); all.push(...l); return l; };
  try { const x = await fn(join, run); console.log(`ok   ${name}${x ? ' — ' + x : ''} (${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { console.log(`FAIL ${name}\n     ${e.stack}`); process.exitCode = 1; }
  for (const p of all) p.core.stop();
}

await Promise.all([
  test('whoever may listen from now on gets nothing from before', async (join) => {
    const [ana, eve] = await join('ana', 'eve');
    const key = sql(`select key from private.loc_keys where user_id = '${ana.id}'`);
    await friends(ana, eve); await eve.core.removeFriend(ana.id); await until('apart', () => !ana.st.friends.length);
    const now = sql(`select key from private.loc_keys where user_id = '${ana.id}'`); assert.notEqual(now, key, 'a new channel');
    sql(`select private.tell('loc:${now}', 'loc', jsonb_build_object('u', '${ana.id}', 'lat', 48.2, 'lon', 16.3)) from generate_series(1, 5)`); // where ana was yesterday
    assert.equal(sql(`select count(*) from realtime.messages where topic = 'loc:${now}' and expires_at <= timezone('utc', now())`), '5');
    await friends(ana, eve);
    const [open, ...shut] = await Promise.allSettled(['loc:' + now, 'loc:' + key, 'user:' + ana.id, 'something else'].map((t) => listen(eve, t)));
    assert.deepEqual(open.value, []); for (const x of shut) assert.equal(x.reason?.message, 'CHANNEL_ERROR');
    // The copies themselves go as well
    sql(`insert into realtime.messages (topic, extension, payload, event, private, inserted_at) values ('loc:${uuid()}', 'broadcast', '{"old":"${ana.id}"}', 'loc', true, timezone('utc', now()) - interval '2 minutes')`);
    await until('swept', () => { sql(`update private.chores set at = '-infinity' where name = 'sweep'; select public.ping()`); return sql(`select count(*) from realtime.messages where payload ->> 'old' = '${ana.id}'`) === '0'; }, 5000);
  }),

  test('positions: numbers that make no sense are left out', async (join) => {
    const [ana] = await join('ana'), row = () => sql(`select concat_ws(' ', lat, lon, coalesce(heading::text, '-'), coalesce(speed::text, '-'), coalesce(accuracy::text, '-')) from public.locations where user_id = '${ana.id}'`);
    const beat = (p) => raw(ana, 'beat', { p: { lat: 48, lon: 16, friends: true, party: true, ...p } });
    await beat({ h: 90, s: 12.5, a: 5 }); assert.equal(row(), '48 16 90 12.5 5');
    for (const bad of [{ h: -1, s: -5, a: -1 }, { h: 1e9, s: 1e9, a: 1e9 }, { h: 'NaN', s: 'NaN', a: 'NaN' }, { h: 'Infinity', s: 'Infinity', a: '-Infinity' }]) { await beat(bad); assert.equal(row(), '48 16 - - -', JSON.stringify(bad)); }
    await beat({ h: 1, s: 2, a: 3 }); for (const bad of [{ lat: 91 }, { lon: 'NaN' }, { lat: 'Infinity' }]) assert.match(await beat(bad), /violates check|out of range/); assert.equal(row(), '48 16 1 2 3');
  }),

  test('reports: only what the app knows, where it belongs, and not too many', async (join) => {
    const [ana, eve] = await join('ana', 'eve'), add = (x, p) => raw(x, 'report_add', { p_cell: 'u2ed', p_type: 'police', p_lat: 48.2, p_lon: 16.37, ...p });
    for (const type of ['constructor', '__proto__', 'accident', '', null]) assert.equal(await add(eve, { p_type: type }), 'bad_request', String(type));
    assert.equal(await add(eve, { p_dir: 999 }), 'bad_request');
    for (const p of [{ p_lat: -33, p_lon: 151 }, { p_lat: null }, { p_lat: 'NaN' }, { p_cell: 'u2e' }, { p_cell: 'u2ed%' }, { p_cell: null }, { p_cell: 'aaaa' }]) assert.equal(await add(eve, p), 'bad_place', JSON.stringify(p));
    for (const type of ['police', 'mobile', 'camera']) assert.equal((await add(ana, { p_type: type })).type, type);
    // Ten in ten minutes, however many at once and whether they are taken back or not
    const r = await times(14, async (i) => { const x = await add(eve, { p_lat: 48.18 + i / 100, p_lon: 16.2 + i / 100 }); if (x.id) await raw(eve, 'report_remove', { p_id: x.id }); return x.id ? 'ok' : x; });
    assert.equal(r.filter((x) => x === 'ok').length, 10); assert.equal(r.filter((x) => x === 'too_fast').length, 4);
    for (const x of [ana, eve]) sql(`delete from public.reports where by_id = '${x.id}'`);
  }),

  test('quick messages: only those of the app, so the chat stays off when it is off', async (join) => {
    const [ana, eve] = await join('ana', 'eve'); await friends(ana, eve);
    await ana.core.createParty('Quiet'); await eve.core.joinParty(ana.st.party.code); await ana.core.settings({ settings: { chat: false } });
    const say = (kind, body) => raw(eve, 'party_send', { p_kind: kind, p_body: body, p_cid: uuid(), p_re: null }), dm = (kind, body) => raw(eve, 'dm_send', { p_to: ana.id, p_kind: kind, p_body: body, p_cid: uuid() });
    assert.equal(await say('text', 'hello'), 'chat_off'); for (const x of ['hello', 'constructor', '__proto__', 'OK']) { assert.equal(await say('quick', x), 'bad_request', x); assert.equal(await dm('quick', x), 'bad_request', x); }
    assert.equal(await say('event', 'joined'), 'bad_request'); assert.equal(await say(null, 'x'), 'bad_request');
    for (const k of Object.keys(QUICK)) assert.equal(sql(`select private.is_quick('${k}')`), 't', `${k}: the list in the app and the one in the database are the same`);
    assert.equal((await say('quick', 'help')).body, 'help'); assert.equal((await dm('quick', 'help')).body, 'help');
  }),

  test('strangers can not disturb: no reloads, no endless requests', async (join) => {
    const [ana, eve] = await join('ana', 'eve'); await quiet(ana); const n = reloads(ana), name = ana.st.profile.username;
    await times(8, () => raw(eve, 'friend_remove', { p_id: ana.id })); await sleep(700); assert.equal(n(), 0);
    assert.equal(await raw(eve, 'friend_request', { p_username: name }), 'requested'); await until('ana sees it', () => ana.st.incoming.length === 1); const once = n();
    for (let i = 0; i < 5; i++) assert.equal(await raw(eve, 'friend_request', { p_username: name }), 'requested'); await sleep(700); assert.equal(n(), once, 'asked once, told once');
    const r = []; for (let i = 0; i < 7; i++) { await raw(eve, 'friend_remove', { p_id: ana.id }); r.push(await raw(eve, 'friend_request', { p_username: name })); }
    assert.deepEqual(r, ['requested', 'requested', 'requested', 'requested', 'too_fast', 'too_fast', 'too_fast']); // five a day in all
    await ana.core.addFriend(eve.st.profile.username); await until('the other way round still works', () => ana.st.outgoing.length === 1 || ana.st.friends.length === 1);
  }),

  test('party codes: an invitation says where it leads, and guessing ends after ten', async (join) => {
    const [ana, eve, bob] = await join('ana', 'eve', 'bob'); await ana.core.createParty('Sunday trip'); const code = ana.st.party.code;
    assert.deepEqual(await raw(bob, 'party_peek', { p_code: ` ${code.toLowerCase()} ` }), { id: ana.st.party.id, name: 'Sunday trip', people: 1, host: { id: ana.id, username: ana.st.profile.username, color: ana.st.profile.color, icon: 'arrow' } });
    assert.equal(sql(`select count(*) from public.party_members where user_id = '${bob.id}'`), '0', 'only looked');
    const guess = await times(40, (i) => raw(eve, i % 2 ? 'party_peek' : 'party_join', { p_code: 'ZZZZ' + 'ABCDEFGHJK'[i % 10] + '23456789'[i % 8] }));
    assert.equal(guess.filter((x) => x.error === 'wrong_code').length, 10); assert.equal(guess.filter((x) => x.error === 'too_many_tries').length, 30);
    for (const f of ['party_peek', 'party_join']) assert.equal((await raw(eve, f, { p_code: code })).error, 'too_many_tries', 'also with the right one');
    await bob.core.joinParty(code); await until('bob is in', () => ana.st.members.length === 2);
  }),

  test('one person can not flood everybody, and goes on after a minute', async (join) => {
    const [ana, eve] = await join('ana', 'eve'); await friends(ana, eve); const typing = () => raw(eve, 'dm_typing', { p_to: ana.id, p_on: true });
    let ok = 0, no = 0; for (let i = 0; i < 6; i++) for (const x of await times(50, typing)) if (x === null) ok++; else { assert.equal(x, 'too_fast'); no++; }
    assert.ok(ok <= 240 && ok > 200 && no >= 60, `${ok} let through, ${no} refused`);
    assert.equal(await raw(ana, 'dm_typing', { p_to: eve.id, p_on: true }), null, 'only the one who overdoes it');
    eve.core.dmSend(ana.id, 'text', 'later'); await sleep(500); // waits in the app, is not lost
    sql(`update private.rate set since = now() - interval '61 seconds' where user_id = '${eve.id}'`);
    await until('sent by itself', () => ana.st.dms.get(eve.id)?.messages.some((m) => m.body === 'later'));
    return `${ok} calls`;
  }),

  test('names: nobody passes for Waybound, and they do not change all the time', async (join, run) => {
    const [ana] = await join('ana'), name = (n) => raw(ana, 'set_profile', { p_username: n });
    for (const n of ['Waybound', 'waybound_support', 'Admin', 'ADMIN_1', 'the_admin', 'support', 'Moderator', 'official', 'system']) assert.equal(await name(n), 'username_taken', n);
    for (const n of ['a', 'a b', '<b>x</b>', 'x'.repeat(21), 'ana\n', null]) assert.equal(await name(n), 'bad_username', String(n));
    for (let i = 0; i < 10; i++) assert.equal((await name(`n${i}_${run}`)).username, `n${i}_${run}`); assert.equal(await name('last_' + run), 'too_fast');
    assert.equal((await raw(ana, 'set_profile', { p_username: 'n9_' + run, p_color: '#22c55e' })).color, '#22c55e', 'the color still can');
    assert.match(await raw(ana, 'set_profile', { p_username: 'n9_' + run, p_color: 'red;}' }), /violates check/);
  }),

  test('a deleted account leaves nothing behind, and its friends move to a new channel', async (join) => {
    const [ana, ben, cem] = await join('ana', 'ben', 'cem'); await friends(ana, ben); await friends(ben, cem);
    await raw(ana, 'party_join', { p_code: 'ZZZZZZ' }); const key = () => sql(`select key from private.loc_keys where user_id = '${ben.id}'`), was = key();
    const hears = (x, k) => x.sb.getChannels().some((c) => c.topic === 'realtime:loc:' + k); await until('both listen to ben', () => hears(ana, was) && hears(cem, was));
    await ana.core.deleteAccount(); assert.notEqual(key(), was); await until('cem listens on the new one', () => hears(cem, key()) && !hears(cem, was));
    const left = sql(`select coalesce(string_agg(q, ','), '') from (select table_schema || '.' || table_name as t, column_name as c from information_schema.columns where table_schema in ('public', 'private') and udt_name = 'uuid') x,
      lateral (select t as q from query_to_xml(format('select 1 from %s where %I = %L limit 1', t, c, '${ana.id}'), false, false, '') z where z::text like '%<row>%') y`);
    assert.equal(left, '');
  }),

  test('without signing in there is only the daily ping, and it does not clean up again and again', async () => {
    const open = sql(`select string_agg(p.proname, ',' order by 1) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')`); assert.equal(open, 'ping');
    const post = (f) => fetch(`${API}/rest/v1/rpc/${f}`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: '{}' }); assert.equal(await (await post('ping')).text(), '"ok"');
    const at = () => sql(`select at from private.chores where name = 'tidy'`), was = at(); await times(30, () => post('ping').then((r) => assert.equal(r.status, 200)));
    assert.ok(at() === was || Date.now() - Date.parse(was.replace(' ', 'T') + ':00') > 6e5, 'once in ten minutes');
  }),

  test('everything is closed unless it was opened on purpose', async () => {
    const list = (q) => sql(`select coalesce(string_agg(x, ', ' order by x), '') from (${q}) z(x)`), mine = `n.nspname in ('public', 'private')`;
    assert.equal(list(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where ${mine} and c.relkind = 'r' and not c.relrowsecurity`), '', 'tables without row level security');
    assert.equal(list(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace, unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete', 'truncate']) p where ${mine} and c.relkind in ('r', 'v', 'm', 'p') and has_table_privilege(r, c.oid, p)`), '', 'tables that can be used directly');
    assert.equal(list(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where ${mine} and p.prosecdef and coalesce(array_to_string(p.proconfig, ','), '') not like '%search_path=""%'`), '', 'functions that could be tricked into using something else');
    assert.equal(list(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')`), 'can_listen, can_send');
    assert.equal(list(`select polname from pg_policy where polrelid <> 'realtime.messages'::regclass and polrelid in (select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where ${mine})`), '', 'policies');
    // Also what somebody adds without thinking of it. Nothing of this stays.
    assert.equal(sql(`begin; create function public.later() returns int language sql as 'select 1'; create table public.later_too (id int generated always as identity); select concat_ws(' ', has_function_privilege('anon', 'public.later()', 'execute'), has_function_privilege('authenticated', 'public.later()', 'execute'), has_table_privilege('anon', 'public.later_too', 'select'), has_table_privilege('authenticated', 'public.later_too', 'insert')); rollback`).split('\n').find((l) => /^[tf] /.test(l)), 'f f f f');
  }),
]);
console.log(process.exitCode ? 'guard.live: FAILED' : 'guard.live: all passed');
process.exit();
