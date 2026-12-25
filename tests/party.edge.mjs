// The rough side of a party, against the real Supabase services on this machine (tests/supabase/up.sh first):
// a bad mobile connection, everything at the same moment, a host whose phone dies, somebody who sends nonsense.
//   node tests/party.edge.mjs [part of a name]        (about a minute)
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createClient } from '../vendor/supabase/supabase.js';
import { createCore } from '../js/party/core.js';

const API = 'http://127.0.0.1:54321', ANON = await (await fetch(API + '/anon')).text(), only = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn, ms = 20000) => { const t = Date.now(); for (;;) { if (await fn()) return Date.now() - t; if (Date.now() - t > ms) throw new Error('timed out waiting: ' + what); await sleep(50); } };
const sql = (q) => execFileSync('docker', ['exec', 'wb-db', 'psql', '-U', 'postgres', '-h', '127.0.0.1', '-Atc', q]).toString().trim();
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const settle = (list) => Promise.allSettled(list);

// net: { down, lag, jitter, loss }. Lag and jitter in ms on every request and message; loss: share of requests that
// fail after a while and of live messages that never arrive.
async function player(run, name, { net = {}, storage = memory(), session = null } = {}) {
  net = Object.assign({ down: false, lag: 0, jitter: 0, loss: 0 }, net);
  const wait = () => sleep(net.lag + Math.random() * net.jitter), sockets = new Set();
  class Socket extends WebSocket {
    constructor(...a) { super(...a); sockets.add(this); this.tail = Promise.resolve(); if (net.down) this.close(); }
    send(d) { this.tail = this.tail.then(wait).then(() => { if (!net.down && this.readyState === 1) super.send(d); }); } // TCP keeps the order
    set onmessage(f) { let tail = Promise.resolve(); super.onmessage = (e) => { tail = tail.then(wait).then(() => { if (!net.down && !(/broadcast/.test(String(e.data).slice(0, 200)) && Math.random() < net.loss)) f(e); }); }; }
  }
  const sb = createClient(API, ANON, {
    auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: Socket },
    global: { fetch: async (...a) => {
      if (net.down) throw new TypeError('fetch failed');
      await wait();
      const lost = Math.random() < net.loss;
      if (lost && Math.random() < 0.5) throw new TypeError('fetch failed'); // never got there
      const r = await fetch(...a); await wait();
      if (lost) throw new TypeError('fetch failed'); // done, but the answer was lost
      return r;
    } },
  });
  const keep = { ...net }; Object.assign(net, { loss: 0, lag: 0, jitter: 0 }); // signing in is not what is tested
  if (session) await sb.auth.setSession(session); else assert.ifError((await sb.auth.signUp({ email: `${name}-${run}@example.com`, password: 'secret-' + run })).error);
  const { data } = await sb.auth.getSession();
  const core = createCore({ sb, storage, tickMs: 300, beatMoving: 1000, beatStill: 1500, retryMs: 300 });
  const events = []; core.onEvent((e) => events.push(e));
  core.start(data.session.user);
  await until(name + ' ready', () => core.state.ready);
  if (!session) await core.setProfile({ username: `${name}_${run}` });
  Object.assign(net, keep);
  const p = { name, sb, core, st: core.state, net, events, storage, session: data.session, id: data.session.user.id,
    cut() { net.down = true; for (const s of sockets) s.close(); sockets.clear(); }, back() { net.down = false; core.wake(); },
    pos: (lat, lon, s = 10) => core.position({ lat, lon, s, h: 90, a: 5, t: core.now() }) };
  return p;
}
const texts = (p) => p.st.messages.filter((m) => m.kind === 'text' && m.id).map((m) => m.body);

const tests = {
  async 'poor internet: slow, a tenth of everything lost, yet everybody ends up the same'(run) {
    const bad = { lag: 150, jitter: 500, loss: 0.1 };
    const all = await Promise.all([player(run, 'ann'), player(run, 'bob', { net: bad }), player(run, 'cat', { net: bad })]);
    const [ann, bob, cat] = all;
    await ann.core.createParty('Bad line', { name: 'Graz', lat: 47, lon: 15.4 });
    const stubborn = async (fn) => { for (let i = 0; ; i++) try { return await fn(); } catch (e) { if (i > 8 || !['network', 'server'].includes(e.code)) throw e; await sleep(200); } };
    await Promise.all([bob, cat].map((p) => stubborn(() => p.core.joinParty(ann.st.party.code))));
    for (let i = 0; i < 8; i++) { all.forEach((p, k) => { p.core.send('text', `${p.name} ${i}`); p.pos(47 + k / 10 + i / 1000, 15); }); await sleep(900); if (i === 3) { bob.cut(); setTimeout(() => bob.back(), 2500); } }
    await stubborn(() => bob.core.plan('meet', { name: 'Here', lat: 47.2, lon: 15.2 }));
    const ms = await until('24 messages and the plan for all', () => all.every((p) => texts(p).length === 24 && p.st.party?.plan.meet?.name === 'Here'), 40000);
    for (const p of all) { assert.equal(new Set(texts(p)).size, 24, 'none twice'); assert.deepEqual(texts(p), texts(ann), 'same order'); }
    for (const p of all) assert.deepEqual(texts(ann).filter((x) => x.startsWith(p.name)), Array.from({ length: 8 }, (_, i) => `${p.name} ${i}`), 'in the order written');
    await until('positions', () => all.every((p) => all.every((q) => p.st.locations.has(q.id) || p === q)));
    return [all, `in step ${ms} ms after the last change`];
  },
  async 'a connection that keeps breaking: back every time, nothing doubled'(run) {
    const all = await Promise.all([player(run, 'ann'), player(run, 'bob')]), [ann, bob] = all;
    await ann.core.createParty('Flap'); await bob.core.joinParty(ann.st.party.code); const times = [];
    await until('up', () => bob.st.link === 'on');
    for (let i = 0; i < 8; i++) {
      bob.cut(); bob.core.send('text', 'off ' + i); ann.core.send('text', 'on ' + i); await sleep(100 + Math.random() * 700); bob.back();
      times.push(await until('back ' + i, () => bob.st.link === 'on' && texts(bob).includes('on ' + i) && texts(ann).includes('off ' + i)));
    }
    assert.equal(texts(ann).length, 16); assert.deepEqual(texts(ann), texts(bob));
    assert.ok(bob.sb.getChannels().length <= 4, `${bob.sb.getChannels().length} channels open`);
    return [all, `back in ${times.sort((a, b) => a - b)[4]} ms (median), ${times.at(-1)} ms at worst`];
  },
  async 'the host\'s phone dies: two people take over at once, one gets it'(run) {
    const all = await Promise.all(['ann', 'bob', 'cat'].map((n) => player(run, n))), [ann, bob, cat] = all;
    await ann.core.createParty('Lost host', { name: 'Linz', lat: 48.3, lon: 14.3 });
    await Promise.all([bob, cat].map((p) => p.core.joinParty(ann.st.party.code))); const code = ann.st.party.code;
    ann.cut(); ann.core.stop();
    await assert.rejects(bob.core.claimHost(), (e) => e.code === 'host_is_here');
    sql(`update public.party_members set seen_at = now() - interval '3 minutes' where user_id = '${ann.id}'`);
    const r = await settle([bob, cat].map((p) => p.core.claimHost()));
    await until('one host for both', () => { const h = [bob, cat].map((p) => p.st.members.filter((m) => m.role === 'host').map((m) => m.id).join()); return h[0] === h[1] && [bob.id, cat.id].includes(h[0]); });
    assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
    const again = await player(run, 'ann', { storage: ann.storage, session: ann.session }); // the phone is charged again
    await until('back as a member', () => again.st.link === 'on' && again.st.party.role === 'member' && again.st.party.plan.dest.name === 'Linz');
    assert.equal(again.st.party.code, code);
    return [[...all, again]];
  },
  async 'removed or ended while offline: told on return, nothing left over'(run) {
    const all = await Promise.all(['ann', 'bob', 'cat'].map((n) => player(run, n))), [ann, bob, cat] = all;
    await ann.core.createParty('Away'); await Promise.all([bob, cat].map((p) => p.core.joinParty(ann.st.party.code)));
    await until('all up', () => all.every((p) => p.st.link === 'on' && p.st.members.length === 3)); ann.pos(48, 14); await until('seen', () => bob.st.locations.size === 1);
    bob.cut(); bob.core.send('text', 'late'); await ann.core.member(bob.id, 'kick'); bob.back();
    await until('bob is out', () => !bob.st.party && !bob.st.locations.size && bob.events.some((e) => e.type === 'gone'));
    cat.cut(); await ann.core.endParty(); cat.back(); await until('over for cat', () => !cat.st.party);
    for (const p of [bob, cat]) { assert.equal(p.storage.getItem('wb.party'), null); assert.ok(p.sb.getChannels().every((c) => /user:/.test(c.topic))); }
    await ann.core.createParty('Next'); await bob.core.joinParty(ann.st.party.code); // a new party is a new start
    await until('in the next one', () => bob.st.link === 'on'); assert.ok(!texts(ann).includes('late') && !texts(bob).includes('late'));
    return [all];
  },
  async 'everything at once: twenty joins, leaves and changes, the state stays sound'(run) {
    const all = await Promise.all(Array.from({ length: 10 }, (_, i) => player(run, 'm' + i))), host = all[0];
    await host.core.createParty('Rush'); const code = host.st.party.code;
    await settle(all.slice(1).map((p) => p.core.joinParty(code)));
    await until('ten', () => all.every((p) => p.st.members.length === 10));
    const other = await all[9].core.createParty('Other');
    const r = await settle([host.core.leaveParty(), all[1].core.leaveParty(), all[1].core.joinParty(code), all[2].core.leaveParty(), all[3].core.joinParty(other.code), all[4].core.plan('dest', { name: 'A', lat: 48, lon: 16 }), all[5].core.plan('dest', { name: 'B', lat: 48, lon: 16 }),
      all[6].core.joinParty(other.code), all[9].core.joinParty(code), all[7].core.plan('stop_add', { name: 'S', lat: 48, lon: 16 }), all[8].core.setProfile({ username: `m8x_${run}` })]);
    const odd = r.filter((x) => x.status === 'rejected').map((x) => x.reason.code + ' ' + (x.reason.cause?.message || '')); assert.ok(odd.every((x) => /^(wrong_code|no_party|full)/.test(x)), odd.join('; '));
    await until('everybody sees what the server says', async () => { for (const p of all) { const t = await p.core.rpc('my_party'); if ((t?.rev ?? 0) !== (p.st.party?.rev ?? 0) || (t?.members.length ?? 0) !== p.st.members.length || (t && p.st.link !== 'on')) return false; } return true; });
    const bad = sql(`select count(*) from public.parties p where (select count(*) from public.party_members m where m.party_id = p.id and m.role = 'host' and m.user_id = p.owner) <> 1`);
    assert.equal(bad, '0', 'each party has one host, its owner');
    return [all, odd.length ? odd.join('; ') : ''];
  },
  async 'nonsense from a member harms nobody'(run) {
    const all = await Promise.all([player(run, 'ann'), player(run, 'bob')]), [ann, bob] = all;
    await ann.core.createParty('Odd', { name: '<img src=x onerror=alert(1)>', lat: 48, lon: 16 }); await bob.core.joinParty(ann.st.party.code);
    await until('up', () => all.every((p) => p.st.link === 'on')); bob.pos(48.5, 16.5); await until('seen', () => ann.st.locations.get(bob.id)?.lat === 48.5);
    const odd = [], num = (x) => x == null || Number.isFinite(x);
    ann.core.onChange((s) => { // looked at after every message, as the map does
      for (const l of s.locations.values()) if (!(Math.abs(l.lat) <= 90 && Math.abs(l.lon) <= 180 && num(l.speed) && num(l.heading) && num(l.accuracy) && Number.isFinite(l.t))) odd.push(l);
      for (const m of s.members) if (m.trip && !(typeof m.trip === 'object' && num(m.trip.eta) && num(m.trip.left))) odd.push(m.trip);
    });
    const room = bob.sb.getChannels().find((c) => /room:/.test(c.topic)), t = Date.now() + 9e6;
    for (const p of [{ p: [500, 16], t }, { p: [48, 1e9], t }, { p: ['48', 16], t }, { p: null, t }, { e: '<b>', t }, { e: { st: 'nav', eta: '<b>', left: '<b>' }, t }, { p: [48.6, 16.6], h: 'x', s: 'fast', a: {}, t: 'soon' }]) await room.send({ type: 'broadcast', event: 'loc', payload: { u: bob.id, ...p } });
    for (const ev of ['hi', 'bye', 'alert', 'rtc']) for (const p of [{}, { u: 7 }, { u: bob.id, type: {}, lat: 'x' }]) await room.send({ type: 'broadcast', event: ev, payload: p });
    await sleep(700); assert.deepEqual(odd, []);
    await sleep(1100); bob.pos(48.7, 16.7); await until('still works afterwards', () => ann.st.locations.get(bob.id)?.lat === 48.7, 8000);
    return [all];
  },
};

let failed = 0;
await Promise.all(Object.entries(tests).filter(([n]) => !only || n.includes(only)).map(async ([name, fn]) => {
  const t = Date.now(), run = crypto.randomBytes(3).toString('hex');
  try { const [players, note] = await fn(run); for (const p of players) p.core.stop(); console.log(`ok   ${name}${note ? ' — ' + note : ''} (${Math.round((Date.now() - t) / 1000)} s)`); }
  catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.stack.split('\n').slice(0, 9).join('\n     ')}`); }
}));
console.log(failed ? `${failed} failed` : 'party.edge: all passed');
process.exit(failed ? 1 : 0);
