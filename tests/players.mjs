// Simulated phones for the tests against the real Supabase services on this machine (tests/supabase/up.sh first):
// the app's core without a screen, on a connection that can be slow, lose things or break.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createClient } from '../vendor/supabase/supabase.js';
import { createCore } from '../js/party/core.js';

export const API = 'http://127.0.0.1:54321', ANON = await (await fetch(API + '/anon')).text();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const until = async (what, fn, ms = 20000) => { const t = Date.now(); for (;;) { if (await fn()) return Date.now() - t; if (Date.now() - t > ms) throw new Error('timed out waiting: ' + what); await sleep(50); } };
export const sql = (q) => execFileSync('docker', ['exec', 'wb-db', 'psql', '-U', 'postgres', '-h', '127.0.0.1', '-Atc', q]).toString().trim();
export const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

// net: { down, lag, jitter, loss }. Lag and jitter in ms on every request and message; loss: share of requests that
// fail after a while and of live messages that never arrive.
export async function player(run, name, { net = {}, storage = memory(), session = null, still = 1500 } = {}) { // still: how often a parked phone says where it is
  net = Object.assign({ down: false, lag: 0, jitter: 0, loss: 0 }, net);
  const wait = () => sleep(net.lag + Math.random() * net.jitter), sockets = new Set(), calls = []; // calls: the functions asked for
  class Socket extends WebSocket {
    constructor(...a) { super(...a); sockets.add(this); this.tail = Promise.resolve(); if (net.down) this.close(); }
    send(d) { this.tail = this.tail.then(wait).then(() => { if (!net.down && this.readyState === 1) super.send(d); }); } // TCP keeps the order
    set onmessage(f) { let tail = Promise.resolve(); super.onmessage = (e) => { tail = tail.then(wait).then(() => { if (!net.down && !(/broadcast/.test(String(e.data).slice(0, 200)) && Math.random() < net.loss)) f(e); }); }; }
  }
  const sb = createClient(API, ANON, {
    auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: Socket },
    global: { fetch: async (...a) => {
      if (net.down) throw new TypeError('fetch failed');
      calls.push(String(a[0].url || a[0]).split('/').pop());
      await wait();
      const lost = Math.random() < net.loss;
      if (lost && Math.random() < 0.5) throw new TypeError('fetch failed'); // never got there
      const r = await fetch(...a); await wait();
      if (lost) throw new TypeError('fetch failed'); // done, but the answer was lost
      return r;
    } },
  });
  const keep = { ...net }; Object.assign(net, { down: false, loss: 0, lag: 0, jitter: 0 }); // signing in is not what is tested
  if (session) await sb.auth.setSession(session); else assert.ifError((await sb.auth.signUp({ email: `${name}-${run}@example.com`, password: 'secret-' + run })).error);
  const { data } = await sb.auth.getSession();
  const core = createCore({ sb, storage, tickMs: 300, beatMoving: 1000, beatStill: still, retryMs: 300 });
  const events = []; core.onEvent((e) => events.push(e));
  net.down = keep.down;
  core.start(data.session.user);
  await until(name + ' ready', () => core.state.ready);
  if (!session) await core.setProfile({ username: `${name}_${run}` });
  Object.assign(net, keep);
  const p = { name, sb, core, st: core.state, net, calls, events, storage, session: data.session, id: data.session.user.id,
    cut() { net.down = true; for (const s of sockets) s.close(); sockets.clear(); }, back() { net.down = false; core.wake(); },
    pos: (lat, lon, s = 10) => core.position({ lat, lon, s, h: 90, a: 5, t: core.now() }) };
  return p;
}
