// Friends and parties on the shared Supabase project: state, live channels, reconnecting, chat outbox.
// No screen code and no globals, so tests can run a whole party of these against a real server
// (tests/party.live.mjs). js/social.js makes the one instance the app uses.
//
// How a party stays in step
//   The database holds the truth: my_state() and my_party() return everything, for a late joiner just as for
//   somebody coming back. Live messages are short cuts: every party change carries a revision number, and each
//   beat() answers with the current one, so a client that missed a message notices and fetches the state again.
//   When someone leaves or is removed, the party's channels get a new random name (key), see the migration.
import { shouldSend, statusOf } from './live.js';
import { createDms } from './dm.js';

const code = (err) => (err && /^[a-z_]{3,30}$/.test(err.message || '') ? err.message : null); // our own errors, see the migration
export class PartyError extends Error { constructor(c, cause) { super(c); this.code = c; this.cause = cause; } }

export function createCore({ sb, storage, uuid = () => crypto.randomUUID(), beatMoving = 15000, beatStill = 60000, tickMs = 5000, retryMs = 1000 }) {
  const listeners = new Set(), eventFns = new Set(), alertFns = new Set();
  const save = (k, v) => { try { if (v == null) storage.removeItem('wb.' + k); else storage.setItem('wb.' + k, JSON.stringify(v)); } catch { /* full */ } };
  const load = (k) => { try { return JSON.parse(storage.getItem('wb.' + k)); } catch { return null; } };

  const state = {
    ready: false, user: null, needsUsername: false, profile: null,
    friends: [], incoming: [], outgoing: [], friendParties: [],
    locations: new Map(),   // id -> { user_id, lat, lon, heading, speed, accuracy, t }
    party: null,            // { id, key, code, name, owner, role, settings, plan, rev, created }
    members: [],            // { id, username, color, icon, role, muted, trip, joined, status, heard, me }
    messages: [],           // { id, u, name, kind, body, cid, t, re, hearts, pending, failed }; re: the message it answers, in short
    unread: 0,
    typing: new Map(),      // id -> until when somebody counts as typing
    dms: new Map(),         // friend id -> conversation, see dm.js
    canDm: false,           // the database knows direct messages
    live: false,            // your own channel is open: friends' requests and messages come at once
    link: 'off',            // 'off' (no party), 'connecting', 'on', 'reconnecting'
    shareFriends: storage.getItem('wb.share') !== 'off',
    shareParty: storage.getItem('wb.shareParty') !== 'off',
  };
  Object.defineProperty(state, 'sharing', { get: () => state.shareFriends || state.shareParty });

  let clock = 0, clockRtt = Infinity;     // shared clock minus this phone's
  const now = () => Date.now() + clock;
  const heard = new Map(), flags = new Map(); // member id -> last message, 'away' or 'bye'
  const TYPING = 6000;
  let typed = 0, readTimer = null;
  let running = false, outbox = [], readUpTo = 0, synced = 0;
  let pos = null, sent = null, trip = null, tripSent = '', tripAt = 0, lastBeat = 0, posOn = false, away = false;
  let tickTimer = null, gen = 0; // gen: goes up on every sign-in or sign-out, so late answers are dropped

  let queued = false;
  function emit() { if (queued) return; queued = true; queueMicrotask(() => { queued = false; refreshStatus(); for (const f of listeners) f(state); }); }
  const event = (type, data = {}) => { for (const f of eventFns) f({ type, ...data }); };

  async function rpc(name, args) {
    const t0 = Date.now();
    const { data, error } = await sb.rpc(name, args);
    if (error) throw new PartyError(code(error) || (/fetch|network|load failed|timeout/i.test(error.message || '') || error.code === '' || !error.code ? 'network' : 'server'), error);
    if (data && data.now) { // the quickest answer so far tells the time best
      const rtt = Date.now() - t0;
      if (rtt <= clockRtt + 20) { clockRtt = rtt; clock = Math.round(data.now + rtt / 2 - Date.now()); }
    }
    if (data && data.error) throw new PartyError(data.error);
    return data;
  }

  // ---------- Live channels ----------
  // Each is private: the server checks who may listen when it opens. A channel that fails or drops is thrown away
  // and opened again, slower each time; before that the state is fetched, because its name may have changed.
  const chans = new Map(); // topic -> { ch, on, tries, timer }
  function open(topic, handlers, onUp = () => {}, onDown = () => {}) {
    if (chans.has(topic)) return;
    const c = { on: false, tries: 0, timer: null, ch: null, again: null };
    chans.set(topic, c);
    const start = () => {
      if (chans.get(topic) !== c) return;
      c.timer = null;
      const ch = c.ch = sb.channel(topic, { config: { private: true, broadcast: { self: false, ack: false } } });
      for (const [ev, fn] of Object.entries(handlers)) ch.on('broadcast', { event: ev }, (m) => { if (c.ch === ch && chans.get(topic) === c) fn(m.payload || {}); });
      ch.subscribe((status) => {
        if (c.ch !== ch || chans.get(topic) !== c) return;
        if (status === 'SUBSCRIBED') { clearTimeout(c.timer); c.timer = c.again = null; c.on = true; c.tries = 0; onUp(); } // also when the library got it back by itself, before the timer below
        else if (!c.timer) {
          c.on = false; onDown();
          c.timer = setTimeout(c.again = () => {
            clearTimeout(c.timer); c.again = null;
            const old = c.ch; c.ch = null; sb.removeChannel(old);
            Promise.all([recheck(), revive()]).finally(start);
          }, Math.min(15000, retryMs * 2 ** c.tries++) * (0.75 + Math.random() / 2));
        }
      });
    };
    start();
  }
  function close(topic) {
    const c = chans.get(topic);
    if (!c) return;
    chans.delete(topic); clearTimeout(c.timer);
    if (c.ch) sb.removeChannel(c.ch);
  }
  const closeAll = (prefix = '') => { for (const t of [...chans.keys()]) if (t.startsWith(prefix)) close(t); };
  const isUp = (topic) => !!chans.get(topic)?.on;
  // A connection that broke while the phone slept can hang half closed for ever, and the library waits for it. Replace it.
  let reviving = null;
  const live = () => sb.realtime.isConnected() || sb.realtime.isConnecting();
  function revive() {
    if (live()) return Promise.resolve();
    return (reviving ||= (async () => {
      for (let i = 0; i < 6 && running && !live(); i++) {
        const raw = sb.realtime.socketAdapter?.getSocket?.(); // disconnect() does nothing while it is half closed; this drops it after 1.5 s
        await Promise.race([sb.realtime.isDisconnecting() && raw ? new Promise((r) => raw.teardown(r)) : sb.realtime.disconnect(), new Promise((r) => setTimeout(r, 3000))]);
        if (running) sb.realtime.connect();
        if (!live()) await new Promise((r) => setTimeout(r, 400));
      }
    })().catch(() => {}).finally(() => { reviving = null; }));
  }
  let rechecking = null;
  const recheck = () => (rechecking ||= refresh().catch(() => {}).finally(() => { rechecking = null; }));

  // ---------- State from the server ----------
  let refreshing = null, again = false;
  function refresh() { // one at a time; asked for during one, it runs once more
    if (refreshing) { again = true; return refreshing; }
    const g = gen;
    refreshing = rpc('my_state').then((s) => { if (g === gen && running) applyState(s); })
      .finally(() => { refreshing = null; if (again) { again = false; if (running) soon(); } });
    return refreshing;
  }
  let soonTimer = null;
  function soon(ms = 150) { if (!soonTimer) soonTimer = setTimeout(() => { soonTimer = null; if (running) refresh().catch(() => {}); }, ms); }

  function applyState(s) {
    state.ready = true;
    state.profile = s.profile;
    state.needsUsername = !s.profile;
    if (!s.profile) { // new here, or the account was deleted, perhaps on another device: nothing may go on without it
      closeAll(); wishes.clear();
      Object.assign(state, { live: false, friends: [], incoming: [], outgoing: [], friendParties: [], party: null });
      state.locations.clear(); dms.take(null); applyParty(null);
      emit(); return;
    }
    save('me', s.profile);
    state.incoming = s.incoming; state.outgoing = s.outgoing; state.friendParties = s.friendParties;
    state.friends = s.friends.map(({ key, loc, ...f }) => f).sort((a, b) => a.username.localeCompare(b.username));
    dms.take(s.dms);
    applyParty(s.party);
    const want = new Set(['user:' + s.profile.id]);
    open('user:' + s.profile.id, { changed: ({ what }) => { if (what === 'kicked') event('kicked', { party: state.party?.name }); soon(what === 'kicked' ? 0 : 150); }, ...dms.handlers },
      () => { state.live = true; dms.reload(); soon(); emit(); }, // what came between the last answer and now
      () => { if (state.live) { state.live = false; emit(); } });
    const inParty = new Set(state.members.map((m) => m.id));
    for (const f of s.friends) {
      if (f.loc) setLoc(f.loc); else if (!inParty.has(f.id)) state.locations.delete(f.id);
      const topic = 'loc:' + f.key;
      want.add(topic);
      open(topic, { loc: (l) => { if (l.u !== f.id || state.members.some((m) => m.id === f.id && isUp(roomTopic()))) return; if (l.off) state.locations.delete(f.id); else setLoc(l); emit(); } },
        () => { if (state.live && !state.locations.has(f.id)) soon(); }); // a first position that came while this channel was still opening
    }
    for (const t of [...chans.keys()]) if (/^(user|loc):/.test(t) && !want.has(t)) close(t);
    const known = new Set([...inParty, ...s.friends.map((f) => f.id)]);
    for (const id of state.locations.keys()) if (!known.has(id)) state.locations.delete(id);
    flush(); dms.tick();
    emit();
  }

  // Live messages come straight from the others' phones, unchecked: one that sends nonsense must not break the map here.
  const num = (x, max, min = 0) => (Number.isFinite(x) && x >= min && x <= max ? x : null);
  const cleanTrip = (e) => (e && typeof e === 'object' ? { st: ['nav', 'arrived'].includes(e.st) ? e.st : 'idle', to: String(e.to).slice(0, 64), eta: num(e.eta, 4e12), left: num(e.left, 1e8), t: num(Math.min(e.t, now()), 4e12) } : null);
  function setLoc(l) {
    const old = state.locations.get(l.u);
    if (!(Math.abs(l.lat) <= 90 && Math.abs(l.lon) <= 180) || ![l.lat, l.lon, l.t].every(Number.isFinite) || (old && old.t >= l.t)) return;
    state.locations.set(l.u, { user_id: l.u, lat: l.lat, lon: l.lon, heading: num(l.h, 360), speed: num(l.s, 300), accuracy: num(l.a, 1e6), t: Math.min(l.t, now()) });
  }

  const roomTopic = () => 'room:' + state.party?.key;
  const feedTopic = () => 'feed:' + state.party?.key;

  function applyParty(p) {
    const old = state.party;
    if (old && p && old.id === p.id && p.rev < old.rev) return; // an older answer that came late
    if (!p) {
      if (old) { closeAll('room:'); closeAll('feed:'); event('gone', { party: old.name }); }
      Object.assign(state, { party: null, members: [], messages: [], unread: 0, typing: new Map(), link: 'off' });
      heard.clear(); flags.clear(); outbox = []; sent = null; trip = null;
      save('party', null); save('outbox', null);
      return;
    }
    const me = state.profile.id;
    if (!old || old.id !== p.id) { state.typing.clear(); wishes.clear(); state.messages = []; synced = 0; state.unread = 0; heard.clear(); flags.clear(); outbox = outbox.filter((m) => m.party === p.id); readUpTo = load('read')?.[p.id] || 0; }
    const { members, ...party } = p;
    state.party = party;
    const before = new Map(state.members.map((m) => [m.id, m]));
    state.members = members.map((m) => {
      heard.set(m.id, Math.max(heard.get(m.id) || 0, m.seen));
      const was = before.get(m.id);
      // The live channel may already know a newer trip than the database does.
      const t = was && (was.trip?.t || 0) > (m.trip?.t || 0) ? was.trip : cleanTrip(m.trip);
      if (m.loc) setLoc(m.loc); else if (m.id !== me && !(was && isUp(roomTopic()))) state.locations.delete(m.id);
      return { ...m, loc: undefined, trip: m.id === me ? trip : t, me: m.id === me, read: was?.read || 0 };
    });
    if (old?.id === p.id && old.rev !== p.rev) event('party', { before: old, party });
    else if (!old || old.id !== p.id) event('entered', { party });
    if (!old || old.key !== p.key) {
      closeAll('room:'); closeAll('feed:');
      state.link = old?.id === p.id && state.link === 'on' ? 'on' : 'connecting';
      const up = () => { if (isUp(roomTopic()) && isUp(feedTopic())) linkUp(); };
      const down = () => { if (state.party && state.link !== 'reconnecting') { state.link = 'reconnecting'; emit(); } };
      open(roomTopic(), { loc: onLoc, hi: onHi, bye: onBye, alert: onAlertMsg, typing: onTyping, read: onRead }, up, down);
      open(feedTopic(), {
        changed: ({ rev }) => { if (!state.party || rev > state.party.rev) partySoon(); },
        chat: (m) => { if (state.link === 'on' && !behind) synced = Math.max(synced, m.id); addMessage(m); },
        heart: (h) => setHearts(h.id, h.hearts, h.u), ended: () => partySoon(),
      }, up, down);
    }
    snapshot();
  }

  let partyTimer = null;
  function partySoon() {
    if (partyTimer) return;
    partyTimer = setTimeout(async () => { partyTimer = null; try { await fetchParty(); } catch { /* the next beat notices */ } }, 100 + Math.random() * 200);
  }
  async function fetchParty() { const g = gen; const p = await rpc('my_party'); if (g === gen && running) { applyParty(p); emit(); } }

  // Fetches the party and the messages that never came. Tried again with every tick until it worked; after that once in a
  // while, because a live message can get lost, too.
  let behind = 0, links = 0, catching = false, checked = 0; // behind: number of the reconnection still to catch up with
  async function catchUp() {
    if (catching || !running || !state.party) return;
    catching = true;
    const g = gen, id = state.party.id, was = behind;
    try {
      if (behind) await fetchParty();
      // From a little before the last one that came in live: an own message sent just now can have a higher number than one missed.
      const seen = state.messages.filter((m) => m.id && m.id <= synced), list = await rpc('party_history', { p_after: behind ? 0 : seen[seen.length - 20]?.id || 0 }); // after a break all of them: hearts on older ones count, too
      if (g !== gen || state.party?.id !== id) return;
      let more = false;
      for (const m of list) { if (!state.messages.some((x) => x.cid === m.cid && x.id)) { addMessage(m, true); more = true; } else if (setHearts(m.id, m.hearts)) more = true; synced = Math.max(synced, m.id); }
      if (behind === was) behind = 0; // not when it broke again meanwhile
      checked = Date.now();
      if (more) emit();
    } catch { /* the next tick */ } finally { catching = false; }
  }

  // Both channels are open: catch up on what was missed, say hello, send what waited.
  async function linkUp() {
    state.link = 'on';
    emit();
    broadcast('hi', {});
    sent = null; pump();
    behind = ++links;
    await catchUp();
    flush();
  }

  let snapTimer = null;
  function snapshot() { // what is shown at once after a refresh or crash, before the server answers
    clearTimeout(snapTimer);
    snapTimer = setTimeout(() => { if (state.party) save('party', { synced, party: state.party, members: state.members, messages: state.messages.filter((m) => m.id).slice(-50), at: Date.now() }); }, 300);
  }

  // ---------- Live messages in the party ----------
  const member = (id) => state.members.find((m) => m.id === id && !m.me);
  function hear(u, flag) { heard.set(u, now()); if (flag) flags.set(u, flag); else flags.delete(u); }

  function broadcast(ev, payload) {
    if (!state.party || !isUp(roomTopic())) return false;
    chans.get(roomTopic()).ch.send({ type: 'broadcast', event: ev, payload: { u: state.profile.id, ...payload } });
    return true;
  }
  function onLoc(l) {
    const m = member(l.u);
    if (!m) return;
    hear(l.u, l.w ? 'away' : null);
    if ('e' in l && (m.trip?.t || 0) <= (l.e?.t || Infinity)) m.trip = cleanTrip(l.e);
    sawUpTo(m, l.r);
    if (l.off) state.locations.delete(l.u); else if (l.p) setLoc({ u: l.u, lat: l.p[0], lon: l.p[1], h: l.h, s: l.s, a: l.a, t: l.t });
    emit();
  }
  let hiTimer = null, asked = 0;
  function onHi(m) { // somebody new or back: let them see us soon, not all in the same instant, and once however often they say it
    if (member(m.u)) { hear(m.u); emit(); } else if (Date.now() - asked > 5000) { asked = Date.now(); partySoon(); }
    hiTimer ||= setTimeout(() => { hiTimer = null; sent = null; tripSent = ''; pump(); }, Math.random() * 1500);
  }
  function onBye(m) { if (member(m.u)) { hear(m.u, 'bye'); emit(); } }
  // How far somebody has read. Comes at once when they read, and with their positions, in case that got lost.
  const sawUpTo = (m, id) => { if (Number.isSafeInteger(id) && id > (m.read || 0)) { m.read = id; return true; } return false; };
  function onRead(x) { const m = member(x.u); if (m && sawUpTo(m, x.r)) emit(); }
  function onTyping(x) {
    if (!member(x.u)) return;
    if (x.off) state.typing.delete(x.u); else { state.typing.set(x.u, Date.now() + TYPING); typingTimer ||= setTimeout(doneTyping, TYPING + 50); }
    emit();
  }
  let typingTimer = null;
  function doneTyping() {
    let n = 0;
    for (const [id, t] of state.typing) if (t <= Date.now()) { state.typing.delete(id); n++; }
    typingTimer = state.typing.size ? setTimeout(doneTyping, Math.max(50, Math.min(...state.typing.values()) - Date.now() + 50)) : null;
    if (n) emit();
  }
  const alertAt = new Map();
  function onAlertMsg(a) {
    const m = member(a.u);
    if (!m || Date.now() - (alertAt.get(a.u) || 0) < 2000 || !Number.isFinite(a.lat) || !Number.isFinite(a.lon) || typeof a.type !== 'string') return;
    alertAt.set(a.u, Date.now());
    for (const f of alertFns) f({ type: a.type, lat: a.lat, lon: a.lon, dir: Number.isFinite(a.dir) ? a.dir : null, t: a.t }, m);
  }

  // Sends the position if it is time to.
  function pump() {
    if (!running || !state.party) return;
    const t = now(), others = state.members.filter((m) => !m.me && m.status !== 'offline').length;
    const show = pos && state.shareParty;
    if (show ? !shouldSend(sent, pos, t, others + 1) && !(tripKey() !== tripSent && Date.now() - tripAt > 3000) : sent && t - sent.t < 20000 && tripKey() === tripSent) return;
    const msg = show ? { p: [+pos.lat.toFixed(6), +pos.lon.toFixed(6)], h: pos.h == null ? null : Math.round(pos.h), s: Math.round(pos.s * 10) / 10, a: Math.round(pos.a || 0), t: pos.s > 1 ? pos.t : t } : { off: true, t };
    if (away) msg.w = 1;
    if (tripKey() !== tripSent || Date.now() - tripAt > 15000) msg.e = state.shareParty ? trip : null;
    if (readUpTo) msg.r = readUpTo;
    if (!broadcast('loc', msg)) return;
    if ('e' in msg) { tripSent = tripKey(); tripAt = Date.now(); }
    sent = show ? { ...pos, t } : { t };
  }
  const tripKey = () => (trip ? `${trip.st}|${trip.to}|${Math.round((trip.eta || 0) / 60000)}` : ''); // a new minute is worth sending

  async function beat(force) {
    if (!running || !state.profile || (!state.party && !state.friends.length && !posOn)) return;
    const every = pos && pos.s > 1 && state.sharing ? beatMoving : beatStill;
    if (!force && Date.now() - lastBeat < every) return;
    lastBeat = Date.now();
    const show = pos && state.sharing;
    const p = show ? { lat: +pos.lat.toFixed(6), lon: +pos.lon.toFixed(6), h: pos.h, s: pos.s, a: pos.a, friends: state.shareFriends, party: state.shareParty } : {};
    if (state.party) p.trip = state.shareParty ? trip : null;
    posOn = !!show;
    const g = gen;
    try {
      const r = await rpc('beat', { p });
      if (g !== gen || !running) return;
      dms.check(r.dm);
      if ((r.party || null) !== (state.party?.id || null)) refresh().catch(() => {});
      else if (state.party && r.rev !== state.party.rev && r.rev > state.party.rev) partySoon();
    } catch { lastBeat = Date.now() - every + 5000; }
  }

  let lastStatus = '';
  function refreshStatus() {
    const t = now();
    for (const m of state.members) m.status = m.me ? (state.link === 'on' ? 'online' : 'reconnecting') : statusOf(heard.get(m.id), t, flags.get(m.id));
    const s = state.members.map((m) => m.id + m.status).join();
    const changed = s !== lastStatus; lastStatus = s;
    return changed;
  }
  function tick() { pump(); beat(); flush(); dms.tick(); if (wishes.size) sendHearts(); if (state.link === 'on' && (behind || Date.now() - checked > beatStill)) catchUp(); if (refreshStatus()) emit(); }

  // ---------- Chat ----------
  function addMessage(m, quiet) {
    if (!state.party) return;
    const same = state.messages.findIndex((x) => x.cid === m.cid);
    const mine = m.u === state.profile.id;
    if (same >= 0) { if (state.messages[same].id) return; state.messages.splice(same, 1); }
    state.typing.delete(m.u);
    state.messages.push(m);
    state.messages.sort((a, b) => (a.id || Infinity) - (b.id || Infinity) || a.t - b.t);
    if (state.messages.length > 200) state.messages.splice(0, state.messages.length - 200);
    if (m.id && !mine && m.kind !== 'event' && m.id > readUpTo) state.unread = state.messages.filter((x) => x.id > readUpTo && x.u !== state.profile.id && x.kind !== 'event').length;
    snapshot();
    if (!quiet) { event('message', { message: m, mine }); emit(); }
  }
  // Who likes a message. Yours shows at once and is sent when that is possible (wishes); the server's list settles the rest.
  const wishes = new Map(); // message id -> what you want
  function setHearts(id, list, by) {
    const x = state.messages.find((m) => m.id === id);
    if (!x || !Array.isArray(list)) return false;
    const me = state.profile.id, was = x.hearts || [], next = wishes.has(id) ? [...list.filter((u) => u !== me), ...(wishes.get(id) ? [me] : [])] : list;
    if (was.length === next.length && next.every((u) => was.includes(u))) return false;
    x.hearts = next;
    snapshot();
    if (by) { if (by !== me && next.includes(by) && !was.includes(by)) event('heart', { message: x, by, mine: x.u === me }); emit(); }
    return true;
  }
  let liking = false;
  async function sendHearts() {
    if (liking || !running || !wishes.size) return;
    liking = true;
    try {
      for (const [id, on] of [...wishes]) {
        const g = gen;
        let list = null;
        try { list = await rpc('party_heart', { p_id: id, p_on: on }); } catch (e) { if (['network', 'server', 'too_fast'].includes(e.code)) break; } // the next tick
        if (g !== gen) return;
        if (wishes.get(id) !== on) continue; // changed again meanwhile
        wishes.delete(id);
        const me = state.profile.id;
        setHearts(id, list || [...(state.messages.find((m) => m.id === id)?.hearts || []).filter((u) => u !== me), ...(on ? [] : [me])]); // turned away: as it was
      }
    } finally { liking = false; emit(); }
  }
  let flushing = false;
  async function flush() {
    if (flushing || !running || !state.party || !outbox.length) return;
    flushing = true;
    try {
      while (outbox.length && running && state.party) {
        const m = outbox[0];
        if (m.party !== state.party.id) { outbox.shift(); continue; }
        try {
          const done = await rpc('party_send', { p_kind: m.kind, p_body: m.body, p_cid: m.cid, ...(m.re && { p_re: m.re.id }) });
          outbox.shift(); addMessage(done, true);
        } catch (e) {
          if (e.code === 'network' || e.code === 'server' || e.code === 'too_fast') break; // stays in the outbox, tried again
          outbox.shift();
          const x = state.messages.find((y) => y.cid === m.cid); if (x) { x.failed = true; x.pending = false; }
        }
      }
    } finally { flushing = false; save('outbox', outbox.length ? outbox : null); emit(); }
  }

  const dms = createDms({ state, rpc, now, uuid, emit, event, save, load, alive: () => (running ? gen : 0), refresh: () => soon() });

  // ---------- Start and stop ----------
  function start(user) {
    if (running && state.user?.id === user.id) { state.user = user; return; }
    stop();
    gen++; running = true;
    state.user = user;
    // After a refresh or crash: show the party as it was, then check with the server.
    const me = load('me'), snap = load('party');
    if (me?.id === user.id) {
      state.profile = me; state.ready = true;
      dms.restore(user.id, me.username);
      if (snap?.party && Date.now() - snap.at < 24 * 3600e3) {
        const { key, ...party } = snap.party; // without the key: channels open once the server has confirmed it
        Object.assign(state, { party: { ...party, rev: 0 }, members: snap.members, messages: snap.messages || [], link: 'reconnecting' });
        synced = snap.synced || 0;
        readUpTo = load('read')?.[party.id] || 0;
        outbox = (load('outbox') || []).filter((m) => m.party === party.id);
        for (const m of outbox) if (!state.messages.some((x) => x.cid === m.cid)) state.messages.push({ ...m, u: user.id, name: me.username, pending: true });
      }
    } else { save('me', null); save('party', null); save('outbox', null); dms.forget(); }
    emit();
    const first = (n) => refresh().catch((e) => { if (running && gen === g) setTimeout(() => { if (running && gen === g) first(n + 1); }, Math.min(15000, retryMs * 2 ** n)); if (n === 0) console.warn('Friends:', e.message); });
    const g = gen;
    first(0);
    tickTimer = setInterval(tick, tickMs);
  }
  function stop() {
    if (running) gen++;
    running = false;
    clearInterval(tickTimer); clearTimeout(soonTimer); clearTimeout(partyTimer); clearTimeout(snapTimer); clearTimeout(readTimer); clearTimeout(hiTimer); clearTimeout(typingTimer); wishes.clear();
    soonTimer = partyTimer = hiTimer = typingTimer = null; again = false; asked = 0;
    closeAll(); dms.stop();
    Object.assign(state, { live: false, user: null, profile: null, needsUsername: false, friends: [], incoming: [], outgoing: [], friendParties: [], party: null, members: [], messages: [], unread: 0, typing: new Map(), link: 'off' });
    state.locations.clear(); heard.clear(); flags.clear(); outbox = []; sent = null; trip = null; pos = null; posOn = false; lastBeat = 0;
  }

  // The phone is back online, or the app is in front again: don't wait for the timers.
  function wake() {
    if (!running) return;
    away = false;
    for (const c of chans.values()) { c.tries = 0; c.again?.(); }
    revive();
    sent = null; pump(); beat(true); recheck().then(flush);
  }

  // A party change: do it, take over the answer.
  async function change(fn, args) {
    if (!state.party) throw new PartyError('no_party');
    const p = await rpc(fn, args);
    if (p && p.id) { applyParty(p); emit(); }
    return state.party;
  }
  async function enter(fn, args) {
    const go = () => rpc(fn, args);
    // Two people swapping parties at the same moment can block each other; the database then turns one away.
    const p = await go().catch((e) => (e.cause?.code === '40P01' ? go() : Promise.reject(e)));
    applyParty(p); beat(true); emit();
    return state.party;
  }

  // What is kept on this phone about you, your party and your chats does not stay when you sign out.
  function forget() { clearTimeout(snapTimer); for (const k of ['me', 'party', 'outbox', 'read']) save(k, null); dms.forget(); }

  return {
    state, now, start, stop, wake, refresh, rpc, open, close, isUp, forget,
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    onEvent(f) { eventFns.add(f); return () => eventFns.delete(f); },
    onAlert(f) { alertFns.add(f); return () => alertFns.delete(f); },
    sendAlert(a) { return !!state.party && broadcast('alert', { type: a.type, lat: a.lat, lon: a.lon, dir: a.dir ?? null, t: now() }); },

    async setProfile(p) { const r = await rpc('set_profile', { p_username: p.username, p_color: p.color || null, p_icon: p.icon || null }); await refresh(); return r; },
    async addFriend(name) { const r = await rpc('friend_request', { p_username: name }); await refresh(); return r; },
    async respond(id, accept) { await rpc('friend_respond', { p_id: id, p_accept: accept }); await refresh(); },
    async removeFriend(id) { await rpc('friend_remove', { p_id: id }); await refresh(); },
    async deleteAccount() { await rpc('delete_account'); forget(); },
    ...dms.api,

    // cur: { lat, lon, h, s, a, t } with t in shared-clock time
    position(cur) { const first = !pos; pos = cur; pump(); beat(first); },
    setTrip(t) { trip = t ? { ...t, t: now() } : null; const me = state.members.find((m) => m.me); if (me) me.trip = trip; pump(); },
    setAway(on) { if (on === away) return; away = on; sent = null; pump(); },
    bye() { broadcast('bye', {}); },
    async setSharing({ friends = state.shareFriends, party = state.shareParty }) {
      Object.assign(state, { shareFriends: friends, shareParty: party });
      storage.setItem('wb.share', friends ? 'on' : 'off'); storage.setItem('wb.shareParty', party ? 'on' : 'off');
      emit(); sent = null; tripSent = '-'; pump();
      await beat(true);
    },

    createParty: (name, dest) => enter('party_create', { p_name: name, p_dest: dest || null }),
    joinParty: (c) => enter('party_join', { p_code: c }),
    // What a code leads to, before you join: { id, name, host, people }, or null where the database can not say yet
    peekParty: (c) => rpc('party_peek', { p_code: c }).catch((e) => { if (e.cause?.code === 'PGRST202') return null; throw e; }),
    joinFriendParty: (id) => enter('party_join', { p_party: id }),
    async leaveParty() { if (!state.party) return; await rpc('party_leave').catch((e) => { if (e.code !== 'no_party') throw e; }); applyParty(null); emit(); },
    async endParty() { await rpc('party_end'); applyParty(null); emit(); },
    member: (id, op, value = null) => change('party_member', { p_id: id, p_op: op, p_value: value === null ? null : String(value) }),
    claimHost: () => change('party_claim_host'),
    settings: (p) => change('party_settings', { p }),
    plan: (op, data = null) => change('party_plan', { p_op: op, p_data: data }),

    // Shown at once; goes out now or when the connection is back. re: the message it answers
    send(kind, body, re = null) {
      if (!state.party || !body.trim()) return;
      const m = { kind, body: body.trim().slice(0, 500), cid: uuid(), t: now(), party: state.party.id, re: re?.id ? { id: re.id, u: re.u, name: re.name, kind: re.kind, body: re.body.slice(0, 120) } : null };
      outbox.push(m); save('outbox', outbox);
      state.messages.push({ ...m, id: null, u: state.profile.id, name: state.profile.username, pending: true });
      typed = 0;
      emit(); flush();
    },
    retry(cid) { // one that the server turned away
      const x = state.messages.find((m) => m.cid === cid && m.failed);
      if (!x) return;
      Object.assign(x, { failed: false, pending: true, t: now() });
      outbox.push({ kind: x.kind, body: x.body, re: x.re || null, cid, t: x.t, party: state.party.id }); save('outbox', outbox);
      emit(); flush();
    },
    heart(id, on) {
      const x = state.messages.find((m) => m.id === id);
      if (!x) return;
      const me = state.profile.id; wishes.set(id, on); setHearts(id, (x.hearts || []).filter((u) => u !== me));
      emit(); sendHearts();
    },
    typing(on) { // tells the others now and then while you write
      if (on ? Date.now() - typed < TYPING - 2000 : !typed) return;
      typed = on && broadcast('typing', {}) ? Date.now() : 0;
      if (!on) broadcast('typing', { off: 1 });
    },
    markRead() { const last = Math.max(readUpTo, ...state.messages.map((m) => m.id || 0)); if (state.party && last > readUpTo) { readUpTo = last; save('read', { [state.party.id]: last }); clearTimeout(readTimer); readTimer = setTimeout(() => broadcast('read', { r: readUpTo }), 500); } if (state.unread) { state.unread = 0; emit(); } },
  };
}
