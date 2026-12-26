// A live channel that drops and comes back by itself, before the app has opened a new one: it is kept, and nothing breaks.
//   node tests/reconnect.test.mjs          (the server is played here)
import assert from 'node:assert/strict';
import { createCore } from '../js/party/core.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), store = {}, sent = [], channels = [], me = { id: 'me', username: 'anna', color: null, icon: null };
const party = { id: 'p', key: 'k', rev: 3, code: 'ABCDEF', name: 'Trip', role: 'host', plan: {}, settings: {}, members: [{ ...me, role: 'host', seen: Date.now() }, { id: 'b', username: 'ben', role: 'member', seen: Date.now() }] };
const answers = { my_state: { profile: me, friends: [], incoming: [], outgoing: [], friendParties: [], dms: [], party }, my_party: party, beat: { party: 'p', rev: 3 }, party_history: [] };
const sb = {
  rpc: async (f) => { await sleep(30); return { data: structuredClone(answers[f] ?? {}) }; },
  realtime: { isConnected: () => true, isConnecting: () => false },
  channel(topic) { const ch = { topic, on: () => ch, subscribe(f) { ch.say = f; queueMicrotask(() => f('SUBSCRIBED')); }, send: (m) => sent.push([ch, m.event]) }; channels.push(ch); return ch; },
  removeChannel(ch) { ch.gone = true; },
};
const core = createCore({ sb, storage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } }, tickMs: 20, retryMs: 100 });
core.start(me); await sleep(150); assert.equal(core.state.link, 'on');
const room = channels.find((c) => c.topic === 'room:k'), opened = channels.length;

room.say('CHANNEL_ERROR'); assert.equal(core.state.link, 'reconnecting');
room.say('SUBSCRIBED'); assert.equal(core.state.link, 'on');
for (let i = 0; i < 12; i++) { core.position({ lat: 48 + i / 100, lon: 16, s: 10, h: 90, a: 5, t: core.now() }); core.wake(); await sleep(20); } // past the time at which a new one would have been opened
assert.ok(!room.gone, 'a channel that works again is kept'); assert.equal(channels.length, opened);
assert.ok(sent.filter(([ch, ev]) => ch === room && ev === 'loc').length > 5, 'and used');

// One that does not come back is replaced
room.say('CHANNEL_ERROR'); await sleep(250); assert.ok(room.gone); assert.equal(core.state.link, 'on'); assert.equal(channels.length, opened + 1); core.wake();
core.stop();
console.log('reconnect: all passed');
process.exit(0);
