// Direct messages with friends: the conversations on this phone, what waits to be sent, and how they stay in step.
// Part of js/party/core.js, which hands in the connection. No screen code.
//
// The database holds the truth. my_state() brings every conversation's newest message, unread count and how far both
// have read; the messages themselves are fetched when a conversation is opened, 50 at a time. Live messages arrive on
// your own channel, where only the database can send. One that got lost is noticed: each names the one before
// it, beat() answers with the number of the newest, and after every reconnection the state is fetched again.
const TYPING = 6000;

export function createDms({ state, rpc, now, uuid, emit, event, save, load, alive, refresh }) {
  const talks = state.dms; // friend id -> { id, messages, last, unread, read, seen, typing, more, loaded, hole }; hole: some in the middle are missing
  let outbox = [], newest = 0, wanted = null, flushing = false, liking = false, typed = 0, typedTo = null, snapTimer = null;
  const wishes = new Map();  // message id -> { with, on }: hearts that still have to be sent
  const unsaid = new Map();  // friend id -> timer or true: "read" that still has to be told
  const loading = new Set();
  const me = () => state.profile?.id;
  const isFriend = (id) => state.friends.some((f) => f.id === id);
  const talk = (id) => { let t = talks.get(id); if (!t) talks.set(id, t = { id, messages: [], last: null, unread: 0, read: 0, seen: 0, typing: 0, more: false, loaded: false, hole: false }); return t; };
  const order = (l) => l.sort((a, b) => (a.id || Infinity) - (b.id || Infinity) || a.t - b.t);

  function count(t) { // from what is here; only right for messages newer than what the server counted
    return t.messages.filter((m) => m.id > t.read && m.u !== me() && m.kind !== 'gone').length;
  }
  function missed(t) { t.loaded = false; if (t.messages.some((m) => m.id)) t.hole = true; else t.more = true; }
  // Puts a message into its conversation, or its new version in place of the old one. True if it was not there.
  function put(t, m) {
    const w = wishes.get(m.id);
    if (w && Array.isArray(m.hearts)) m = { ...m, hearts: [...m.hearts.filter((u) => u !== me()), ...(w.on ? [me()] : [])] };
    if (!t.last || m.id >= t.last.id) t.last = m;
    const i = t.messages.findIndex((x) => x.cid === m.cid), known = i >= 0 && !!t.messages[i].id;
    if (known && t.messages[i].kind === 'gone') return false; // an older version that came late
    if (i >= 0) t.messages[i] = m; else if (t.more && t.messages[0]?.id > m.id) return false; else t.messages.push(m);
    if (m.kind === 'gone') for (const x of t.messages) if (x.re?.id === m.id) x.re = { ...x.re, kind: 'gone', body: '-' };
    order(t.messages);
    return !known;
  }

  // ---------- From the server ----------
  function take(list) { // the part of my_state() about conversations
    state.canDm = Array.isArray(list);
    for (const id of [...talks.keys()]) if (!isFriend(id)) drop(id);
    for (const d of list || []) {
      if (!isFriend(d.with)) continue;
      const t = talk(d.with), ahead = t.read > d.read;
      t.read = Math.max(t.read, d.read); t.seen = Math.max(t.seen, d.seen); newest = Math.max(newest, d.last.id);
      if (t.last && t.last.id > d.last.id) continue; // something newer came in meanwhile
      if (!t.messages.some((m) => m.id === d.last.id)) missed(t);
      put(t, d.last);
      t.unread = t.read >= d.last.id ? 0 : ahead ? Math.min(d.unread, count(t)) : d.unread;
      if (ahead && !unsaid.has(d.with)) tellRead(d.with, true); // read without a connection, and the app was closed since
    }
    snapshot();
    if (wanted && !talks.get(wanted)?.loaded) fetchPage(wanted);
  }
  function drop(id) { talks.delete(id); outbox = outbox.filter((m) => m.to !== id); keepOutbox(); }

  async function fetchPage(id, before = null) {
    if (loading.has(id) || !alive() || !state.canDm) return;
    loading.add(id);
    const g = alive();
    try {
      const h = await rpc('dm_history', before ? { p_with: id, p_before: before } : { p_with: id });
      if (g !== alive() || !isFriend(id)) return;
      const t = talk(id), first = h.list[0]?.id || 0;
      if (before) t.more = false; // so that older ones may go in
      else {
        // What was here from before is only kept if nothing is missing between it and these.
        const joined = !h.more || (!t.hole && t.messages.some((m) => m.id === first));
        if (!joined) t.messages = t.messages.filter((m) => !m.id || m.id > first);
        if (!joined || !t.messages.some((m) => m.id && m.id < first)) t.more = h.more;
        t.loaded = true; t.hole = false; t.read = Math.max(t.read, h.read || 0); t.seen = Math.max(t.seen, h.seen || 0);
      }
      const more = before ? h.more : t.more;
      t.more = false; for (const m of h.list) put(t, m); t.more = more;
      if (!t.more || t.messages.some((m) => m.id && m.id <= t.read)) t.unread = count(t); // everything unread is here
      snapshot();
    } catch { /* tried again with the next tick, or when the button is tapped again */ } finally { loading.delete(id); emit(); }
  }

  const handlers = {
    dm({ with: id, m, what, by, prev }) {
      if (!isFriend(id)) { refresh(); return; } // friends since a moment ago
      const t = talk(id), mine = m.u === me(), was = t.messages.find((x) => x.id === m.id);
      newest = Math.max(newest, m.id);
      if (what !== 'new' && !was) { if (t.last?.id === m.id) t.last = m; } // an old one that is not loaded here
      else if (what === 'new' && !was && prev && t.messages.filter((x) => x.id && x.id < m.id).pop()?.id !== prev) missed(t);
      const fresh = (was || what === 'new') && put(t, m) && what === 'new';
      if (fresh && !mine) { t.typing = 0; if (m.id > t.read) t.unread++; }
      if (what === 'gone' && !mine && m.id > t.read && t.unread) t.unread--;
      snapshot();
      if (wanted === id && !t.loaded) fetchPage(id);
      if (fresh) event('dm', { with: id, message: m, mine });
      if (what === 'heart' && by !== me() && mine && m.hearts.includes(by) && was && !was.hearts?.includes(by)) event('heart', { with: id, message: m, by, mine });
      emit();
    },
    dm_read({ with: id, u, r }) {
      const t = talks.get(id);
      if (!t) return;
      if (u !== me()) t.seen = Math.max(t.seen, r);
      else if (r > t.read) { t.read = r; t.unread = count(t); } // read on another device
      snapshot(); emit();
    },
    dm_typing({ u, on }) {
      const t = talks.get(u) || (isFriend(u) && talk(u));
      if (!t) return;
      t.typing = on ? Date.now() + TYPING : 0;
      if (on) setTimeout(() => { if (t.typing && t.typing <= Date.now()) { t.typing = 0; emit(); } }, TYPING + 50);
      emit();
    },
  };

  // ---------- To the server ----------
  const keepOutbox = () => save('dmout', outbox.length ? outbox : null);
  async function flush() {
    if (flushing || !alive() || !outbox.length || !state.canDm) return;
    flushing = true;
    const g = alive(), stuck = new Set(); // a conversation that has to wait does not hold up the others
    try {
      for (const m of [...outbox]) {
        if (stuck.has(m.to)) continue;
        try {
          const done = await rpc('dm_send', { p_to: m.to, p_kind: m.kind, p_body: m.body, p_cid: m.cid, ...(m.re && { p_re: m.re.id }) });
          if (g !== alive()) return;
          outbox = outbox.filter((x) => x.cid !== m.cid);
          newest = Math.max(newest, done.id); put(talk(m.to), done);
        } catch (e) {
          if (g !== alive() || e.code === 'network') return;
          if (e.code === 'too_fast' || e.code === 'server') { stuck.add(m.to); continue; }
          outbox = outbox.filter((x) => x.cid !== m.cid);
          const x = talks.get(m.to)?.messages.find((y) => y.cid === m.cid); if (x) { x.failed = true; x.pending = false; }
        }
      }
    } finally { flushing = false; if (g === alive()) { keepOutbox(); snapshot(); } emit(); }
  }
  async function sendHearts() {
    if (liking || !alive() || !wishes.size) return;
    liking = true;
    const g = alive();
    try {
      for (const [id, w] of [...wishes]) {
        let list = null;
        try { list = await rpc('dm_heart', { p_id: id, p_on: w.on }); } catch (e) { if (['network', 'server', 'too_fast'].includes(e.code)) break; } // the next tick
        if (g !== alive()) return;
        if (wishes.get(id) !== w) continue; // changed again meanwhile
        wishes.delete(id);
        const m = talks.get(w.with)?.messages.find((x) => x.id === id);
        if (m) m.hearts = list || (m.hearts || []).filter((u) => u !== me());
      }
    } finally { liking = false; emit(); }
  }
  async function tellRead(id, recount) {
    const t = talks.get(id);
    unsaid.set(id, true);
    if (!t || !alive()) { unsaid.delete(id); return; }
    const r = t.read;
    try { await rpc('dm_read', { p_with: id, p_id: r }); if (t.read === r) unsaid.delete(id); if (recount) refresh(); } catch { /* the next tick */ }
  }

  // ---------- Kept on the phone: shown at once at the next start, also without a connection ----------
  function snapshot() {
    snapTimer ||= setTimeout(() => {
      snapTimer = null;
      if (!alive() || !me()) return;
      const list = [...talks.values()].filter((t) => t.last).sort((a, b) => b.last.id - a.last.id);
      save('dms', { user: me(), friends: state.friends.map(({ id, username, color, icon }) => ({ id, username, color, icon })),
        talks: list.map((t, i) => ({ id: t.id, last: t.last, unread: t.unread, read: t.read, seen: t.seen, messages: i < 10 ? t.messages.filter((m) => m.id).slice(-30) : [] })) });
    }, 400);
  }
  function restore(user, name) {
    const snap = load('dms');
    if (snap && snap.user !== user) { forget(); return; }
    if (!snap) return;
    state.friends = snap.friends || []; state.canDm = true;
    for (const d of snap.talks || []) Object.assign(talk(d.id), d, { more: true });
    outbox = (load('dmout') || []).filter((m) => isFriend(m.to));
    for (const { to, ...m } of outbox) if (!talk(to).messages.some((x) => x.cid === m.cid)) talk(to).messages.push({ ...m, id: null, u: user, name, pending: true });
  }
  function forget() { clearTimeout(snapTimer); snapTimer = null; save('dms', null); save('dmout', null); }
  function stop() {
    clearTimeout(snapTimer); snapTimer = null; for (const t of unsaid.values()) if (t !== true) clearTimeout(t);
    talks.clear(); wishes.clear(); unsaid.clear(); loading.clear(); outbox = []; newest = 0; wanted = null; typed = 0; state.canDm = false;
  }

  return {
    take, handlers, restore, forget, stop,
    // The beat's answer: something newer than what has come in here?
    check(id) { if (id > newest) { newest = id; refresh(); } },
    reload() { for (const t of talks.values()) t.loaded = false; }, // after a break: hearts and deletions may have been missed
    tick() { flush(); sendHearts(); for (const [id, x] of unsaid) if (x === true) tellRead(id); if (wanted && !talks.get(wanted)?.loaded) fetchPage(wanted); },
    api: {
      dmOpen(id) { wanted = id; if (id && isFriend(id) && !talk(id).loaded) fetchPage(id); }, // null: none is on the screen
      dmOlder(id) { const t = talks.get(id), first = t?.messages.find((m) => m.id); return t?.more && t.loaded && first ? fetchPage(id, first.id) : undefined; },
      dmSend(id, kind, body, re = null) {
        if (!isFriend(id) || !body.trim()) return;
        const m = { kind, body: body.trim().slice(0, 500), cid: uuid(), t: now(), re: re?.id ? { id: re.id, u: re.u, kind: re.kind, body: re.body.slice(0, 120) } : null };
        outbox.push({ to: id, ...m }); keepOutbox();
        talk(id).messages.push({ ...m, id: null, u: me(), name: state.profile.username, pending: true });
        typed = 0;
        emit(); flush();
      },
      dmRetry(id, cid) {
        const x = talks.get(id)?.messages.find((m) => m.cid === cid && m.failed);
        if (!x) return;
        Object.assign(x, { failed: false, pending: true, t: now() });
        outbox.push({ to: id, kind: x.kind, body: x.body, re: x.re || null, cid, t: x.t }); keepOutbox();
        emit(); flush();
      },
      dmHeart(id, msg, on) {
        const x = talks.get(id)?.messages.find((m) => m.id === msg);
        if (!x || x.kind === 'gone') return;
        wishes.set(msg, { with: id, on }); x.hearts = [...(x.hearts || []).filter((u) => u !== me()), ...(on ? [me()] : [])];
        emit(); sendHearts();
      },
      dmUnsend: (id, msg) => rpc('dm_unsend', { p_id: msg }).then(() => { const t = talks.get(id), x = t?.messages.find((m) => m.id === msg); if (x) put(t, { ...x, kind: 'gone', body: '-', hearts: [], re: null }); snapshot(); emit(); }),
      dmTyping(id, on) { // tells the other one now and then while you write
        if (id !== typedTo) { typed = 0; typedTo = id; }
        if (on ? Date.now() - typed < TYPING - 2000 : !typed) return;
        typed = on ? Date.now() : 0;
        rpc('dm_typing', { p_to: id, p_on: on }).catch(() => {});
      },
      dmRead(id) {
        const t = talks.get(id), last = t && t.messages.reduce((n, m) => (m.u === me() ? n : Math.max(n, m.id || 0)), 0);
        if (!t || !(last > t.read)) { if (t?.unread) { t.unread = 0; emit(); } return; }
        t.read = last; t.unread = 0;
        if (unsaid.get(id) !== true) clearTimeout(unsaid.get(id));
        unsaid.set(id, setTimeout(() => tellRead(id), 300));
        snapshot(); emit();
      },
    },
  };
}
