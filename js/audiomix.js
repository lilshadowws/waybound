import { alertSamples } from './alertsounds.js';

// Every sound Waybound makes (spoken directions, pace notes and the speed trap sounds) plays on top of whatever else
// is playing on the phone: music in Spotify, Apple Music or any other app keeps going.
//
// How:
//  - Sounds go through one Web Audio context, never an <audio> element. Browsers treat a media element
//    as music playback of its own: iOS Safari then gives the page an exclusive audio session, which
//    pauses other apps, and Chrome on Android takes full audio focus for clips longer than a few
//    seconds, which pauses them too. Web Audio has neither effect (its default session type is ambient).
//  - Where the Audio Session API exists (Safari 16.4 and later), the page says so explicitly: "ambient"
//    while quiet, so opening and using the app never interrupts anything, and "transient" while a sound
//    plays, the type meant for short sounds on top of other audio (the system may duck music under it).
//    Both types mix; neither may pause another app.
//  - Nothing plays at all until the first tap (browsers require it), and opening the app plays nothing.
//  - The context is suspended again after a while without sound, so the page does not hold the audio
//    hardware between announcements.
//  - Two sounds never overlap: a new one starts after the one already scheduled has finished.

export const SESSION = { idle: 'ambient', active: 'transient' };

export function createMixer({
  win = globalThis,
  idleMs = 20000,  // suspend the context after this long without sound
  restMs = 400,    // back to the ambient session type this long after the last sound
} = {}) {
  const Ctx = win.AudioContext || win.webkitAudioContext;
  const session = win.navigator && win.navigator.audioSession;
  let ctx = null, active = 0, idleTimer = null, restTimer = null, busyUntil = 0;
  const alerts = new Map(); // name -> { rate, samples }

  const setSession = (type) => { try { if (session && session.type !== type) session.type = type; } catch { /* unsupported type */ } };
  setSession(SESSION.idle); // before anything can make a sound: never take over other apps' audio

  function context() {
    if (ctx || !Ctx) return ctx;
    try { ctx = new Ctx({ latencyHint: 'playback' }); } catch { try { ctx = new Ctx(); } catch { ctx = null; } }
    return ctx;
  }
  const resume = () => (ctx && ctx.state !== 'running' && ctx.state !== 'closed' ? Promise.resolve(ctx.resume()).catch(() => {}) : Promise.resolve());

  // Call from a tap. Creating and resuming an audio context plays nothing and pauses nothing.
  function unlock() {
    const c = context();
    if (!c) return Promise.resolve(false);
    return resume().then(() => { scheduleIdle(); return c.state === 'running'; });
  }

  function scheduleIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (!active && ctx && ctx.state === 'running') Promise.resolve(ctx.suspend()).catch(() => {}); }, idleMs);
  }
  function begin() {
    active++;
    clearTimeout(restTimer); clearTimeout(idleTimer);
    setSession(SESSION.active);
    return resume();
  }
  function end() {
    active = Math.max(0, active - 1);
    if (active) return;
    clearTimeout(restTimer);
    restTimer = setTimeout(() => { if (!active) setSession(SESSION.idle); }, restMs);
    scheduleIdle();
  }

  // Play mono float samples. hooks: { onEnd, onError }. Returns { stop() }.
  function play(samples, rate, hooks = {}, { gain = 1 } = {}) {
    let dead = false, src = null;
    const finish = (fn, arg) => { if (dead) return; dead = true; end(); fn && fn(arg); };
    if (!context()) { setTimeout(() => finish(hooks.onError, new Error('no audio')), 0); return { stop() { dead = true; } }; }
    begin().then(() => {
      if (dead) return;
      try {
        if (ctx.state !== 'running') throw new Error('audio is locked');
        const buf = ctx.createBuffer(1, Math.max(1, samples.length), rate);
        buf.getChannelData(0).set(samples);
        src = ctx.createBufferSource();
        src.buffer = buf;
        let out = src;
        if (gain !== 1) { const g = ctx.createGain(); g.gain.value = gain; src.connect(g); out = g; }
        out.connect(ctx.destination);
        const at = Math.max(ctx.currentTime + 0.01, busyUntil);
        busyUntil = at + buf.duration;
        src.onended = () => finish(hooks.onEnd);
        src.start(at);
      } catch (e) { finish(hooks.onError, e); }
    });
    return {
      stop() {
        if (dead) return;
        dead = true;
        if (src) { src.onended = null; try { src.stop(); } catch { /* not started */ } }
        if (ctx) busyUntil = Math.min(busyUntil, ctx.currentTime);
        end();
      },
    };
  }

  // One of the app's own sounds (alertsounds.js). Returns { stop() }, or null without audio.
  function chime(name = 'bell') {
    const c = context();
    if (!c || c.state === 'closed') return null;
    let a = alerts.get(name);
    if (!a || a.rate !== c.sampleRate) alerts.set(name, a = { rate: c.sampleRate, samples: alertSamples(name, c.sampleRate) });
    return play(a.samples, a.rate);
  }

  // Wrap a sound that is not ours to schedule (the phone's own speech) so the session type follows it.
  const hold = () => { begin(); let done = false; return () => { if (!done) { done = true; end(); } }; };

  return {
    supported: !!Ctx,
    unlock, play, chime, hold,
    get unlocked() { return !!ctx && ctx.state === 'running'; },
    get ready() { return !!ctx && ctx.state !== 'closed'; },
    state: () => ({ ctx: ctx ? ctx.state : 'none', active, session: session ? session.type : null }),
  };
}
