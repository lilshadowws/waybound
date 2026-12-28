// Spoken directions as a queue of unique announcements.
//
// Every announcement has an id (route + step + distance mark, for instance), so the same
// announcement can never be queued or spoken twice, however often the navigation code asks.
// One announcement plays at a time. A running announcement is never cut off by a normal one;
// only an urgent one may interrupt it. Audio is prepared when an announcement is queued, so it
// is ready by the time its turn comes, and a late or failed result for an old announcement is
// ignored instead of being played over a newer one.
//
// The speaker knows nothing about audio. An engine supplies:
//   available(item) -> boolean         can this engine speak the item right now
//   prepare(item)   -> Promise<clip>   ready-to-play audio (clip.duration in seconds, if known)
//   play(clip, { onEnd, onError }) -> { stop() }
// An announcement may bring an engine of its own (`voice`: the recorded pace notes), asked first.
// If the main engine fails or is too slow for an announcement, the fallback engine speaks it.

export const PRIORITY = { normal: 0, high: 1, urgent: 2 };

export function createSpeaker({
  engine,
  fallback = null,
  now = () => Date.now(),
  timers = { set: (f, ms) => setTimeout(f, ms), clear: (t) => clearTimeout(t) },
  prepareTimeout = 2500, // longer than this and the fallback voice speaks the item
  gap = 120,             // pause between two announcements
  maxQueue = 3,          // announcements waiting; the oldest normal one is dropped beyond this
  maxAge = 25000,        // a waiting announcement older than this is no longer worth saying
  dedupeTtl = 120000,    // an id is remembered for this long
  onEvent = () => {},
} = {}) {
  const queue = [];
  const seen = new Map(); // id -> time it may be used again
  let current = null;     // { item, token, handle, timer, startedAt, duration }
  let token = 0;
  let gapTimer = null;

  const emit = (type, item, extra) => { try { onEvent({ type, id: item?.id, text: item?.text, ...extra }); } catch { /* observers must not break speech */ } };
  const prune = () => { const t = now(); for (const [k, v] of seen) if (v <= t) seen.delete(k); };

  function drop(item, why) {
    const i = queue.indexOf(item);
    if (i >= 0) queue.splice(i, 1);
    item.state = 'dropped';
    item.attempt++; // anything still pending for it is stale now
    emit('drop', item, { why });
  }

  const deadReason = (item) => {
    if (item.cancelled) return 'cancelled';
    if (item.isValid && !item.isValid()) return 'obsolete';
    if (now() - item.queuedAt > item.maxAge) return 'expired';
    return '';
  };

  // Get an item's audio ready (once). A slow or failing main engine hands the item to the fallback.
  function prepare(item, useFallback = false) {
    if (item.state === 'dropped' || item.state === 'playing' || item.state === 'done') return;
    const main = item.voice && item.voice.available(item) ? item.voice : engine;
    const eng = useFallback || !main || (main.available && !main.available(item)) ? (fallback || main) : main;
    if (!eng) { drop(item, 'no engine'); return; }
    const attempt = ++item.attempt;
    item.engine = eng;
    item.state = 'preparing';
    let timer = null;
    const settle = (clip, err) => {
      if (item.attempt !== attempt || item.state !== 'preparing') return; // late answer for something that moved on
      if (timer) timers.clear(timer);
      if (err || !clip) {
        if (eng !== fallback && fallback) { emit('fallback', item, { why: err ? String(err.message || err) : 'empty' }); prepare(item, true); return; }
        drop(item, 'engine failed'); pump(); return;
      }
      item.clip = clip;
      item.state = 'ready';
      emit('ready', item, { engine: eng === fallback ? 'fallback' : 'main' });
      pump();
    };
    if (eng !== fallback && fallback) {
      timer = timers.set(() => { if (item.attempt === attempt && item.state === 'preparing') { emit('fallback', item, { why: 'slow' }); prepare(item, true); } }, item.prepareTimeout || prepareTimeout);
    }
    let p;
    try { p = Promise.resolve(eng.prepare(item)); } catch (e) { p = Promise.reject(e); }
    p.then((clip) => settle(clip, null), (err) => settle(null, err || new Error('failed')));
  }

  function stopCurrent(why) {
    if (!current) return null;
    const c = current;
    current = null;
    token++; // callbacks of the stopped playback are stale from here on
    if (c.timer) timers.clear(c.timer);
    try { c.handle?.stop?.(); } catch { /* already stopped */ }
    emit('stop', c.item, { why });
    return c;
  }

  function finish(t, how) {
    if (!current || current.token !== t) return; // a stale or duplicate end event
    const c = current;
    current = null;
    token++;
    if (c.timer) timers.clear(c.timer);
    if (how !== 'ended') { try { c.handle?.stop?.(); } catch { /* ignore */ } }
    c.item.state = 'done';
    emit('end', c.item, { how });
    startGap();
  }

  function fail(t, err) {
    if (!current || current.token !== t) return;
    const c = current;
    if (c.item.engine !== fallback && fallback && !c.item.triedFallback && now() - c.startedAt < 1500) {
      // the main engine could not start (for instance the browser blocked the sound): speak it the other way
      current = null; token++;
      if (c.timer) timers.clear(c.timer);
      try { c.handle?.stop?.(); } catch { /* ignore */ }
      c.item.triedFallback = true;
      emit('fallback', c.item, { why: 'play failed: ' + String(err?.message || err) });
      c.item.state = 'queued';
      queue.unshift(c.item);
      prepare(c.item, true);
      return;
    }
    finish(t, 'error');
  }

  function startGap() {
    if (gapTimer || !gap) { pump(); return; }
    gapTimer = timers.set(() => { gapTimer = null; pump(); }, gap);
  }

  function start(item) {
    queue.splice(queue.indexOf(item), 1);
    const t = ++token;
    item.state = 'playing';
    const startedAt = now();
    const duration = item.clip?.duration > 0 ? item.clip.duration : Math.max(2, item.text.length * 0.09);
    current = { item, token: t, handle: null, startedAt, duration, timer: null };
    // If the end event never comes, carry on anyway.
    current.timer = timers.set(() => finish(t, 'watchdog'), duration * 1600 + 3000);
    emit('play', item, { engine: item.engine === fallback ? 'fallback' : item.engine === item.voice ? 'own' : 'main' });
    try {
      current.handle = item.engine.play(item.clip, { onEnd: () => finish(t, 'ended'), onError: (e) => fail(t, e) });
    } catch (e) { fail(t, e); }
  }

  function pump() {
    if (current || gapTimer) return;
    while (queue.length) {
      const why = deadReason(queue[0]);
      if (!why) break;
      drop(queue[0], why);
    }
    const item = queue[0];
    if (!item) return;
    if (item.state === 'queued') prepare(item);
    if (item.state === 'ready') start(item);
  }

  function say(spec) {
    const item = {
      id: spec.id || `text:${spec.lang || ''}:${spec.text}`,
      text: String(spec.text || '').trim(),
      lang: spec.lang,
      voice: spec.voice || null,
      call: spec.call || null,
      loud: !!spec.loud, // has to be heard over the road (pace notes, warnings): the engine makes it louder if it can
      priority: PRIORITY[spec.priority] ?? 0,
      topic: spec.topic || null,
      group: spec.group || null,
      isValid: spec.isValid || null,
      maxAge: spec.maxAge || maxAge,
      prepareTimeout: spec.prepareTimeout || 0, // time-critical items (pace notes) fall back to the other voice sooner
      queuedAt: now(),
      state: 'queued', attempt: 0, clip: null, engine: null, cancelled: false,
    };
    if (!item.text) return 'empty';
    prune();
    if (seen.has(item.id) || queue.some((q) => q.id === item.id) || current?.item.id === item.id) {
      emit('duplicate', item);
      return 'duplicate';
    }
    if (item.isValid && !item.isValid()) { emit('drop', item, { why: 'obsolete' }); return 'obsolete'; }
    seen.set(item.id, now() + (spec.ttl || (spec.id ? dedupeTtl : 4000)));

    // A newer announcement about the same thing replaces older ones that have not started.
    if (item.topic) for (const q of [...queue]) if (q.topic === item.topic && q.priority <= item.priority) drop(q, 'replaced');

    // Higher priority first, then in order of arrival.
    let at = queue.length;
    while (at > 0 && queue[at - 1].priority < item.priority) at--;
    queue.splice(at, 0, item);
    emit('queue', item, { position: at });

    while (queue.length > maxQueue) {
      const victim = queue.find((q) => q.priority === 0 && q !== item) || queue.find((q) => q !== item);
      if (!victim) break;
      drop(victim, 'overflow');
    }

    if (current && item.priority >= PRIORITY.urgent && current.item.priority < PRIORITY.urgent) {
      const c = stopCurrent('interrupted');
      const ratio = (now() - c.startedAt) / 1000 / c.duration;
      c.item.state = 'done';
      // say the interrupted one again afterwards only if it is still true and was barely started
      if (ratio < 0.4 && !deadReason(c.item) && !c.item.noRepeat) {
        c.item.state = 'queued'; c.item.attempt++; c.item.clip = null;
        queue.splice(queue.indexOf(item) + 1, 0, c.item);
        emit('requeue', c.item);
      }
      if (gapTimer) { timers.clear(gapTimer); gapTimer = null; }
    }

    // Prepare everything that is waiting right away, so the audio is ready when its turn comes.
    for (const q of queue) if (q.state === 'queued') prepare(q);
    pump();
    return 'queued';
  }

  // Remove waiting announcements (and optionally the one playing) that match.
  function cancel(match, { current: includeCurrent = false } = {}) {
    for (const q of [...queue]) if (match(q)) { q.cancelled = true; drop(q, 'cancelled'); }
    if (includeCurrent && current && match(current.item)) { const c = stopCurrent('cancelled'); c.item.state = 'done'; startGap(); }
  }

  // Silence now: used when voice guidance is turned off or navigation ends.
  function stop() {
    for (const q of [...queue]) { q.cancelled = true; drop(q, 'stopped'); }
    stopCurrent('stopped');
    if (gapTimer) { timers.clear(gapTimer); gapTimer = null; }
  }

  // Make audio ready ahead of time without queueing it.
  function prefetch(spec) {
    const main = spec.voice && spec.voice.available(spec) ? spec.voice : engine;
    const eng = main && (!main.available || main.available(spec)) ? main : null;
    if (!eng || !eng.prefetch) return;
    try { Promise.resolve(eng.prefetch(spec)).catch(() => {}); } catch { /* ignore */ }
  }

  const state = () => ({
    playing: current ? current.item.id : null,
    queued: queue.map((q) => q.id),
    gap: !!gapTimer,
  });

  return { say, cancel, stop, prefetch, state, PRIORITY };
}
