// Every sound Waybound makes (spoken directions and the speed trap chime) plays on top of whatever else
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

// The speed trap chime: three bell-like notes going down (G5, E5, C5), rung twice. Sine tones with a good
// part of their second to fourth harmonic, up where small phone speakers and ears are strongest (1.5 to
// 3 kHz), with a quick but click-free attack. The sum is pressed against full scale (drive, a soft
// curve without edges), so it is as loud as a phone can play it over road noise and music.
export const CHIME = {
  notes: [0, 0.72].flatMap((t) => [{ f: 783.99, at: t }, { f: 659.25, at: t + 0.17 }, { f: 523.25, at: t + 0.34 }]),
  partials: [[1, 1], [2, 0.6], [3, 0.35], [4, 0.15]], // harmonic, relative level
  attack: 0.008,
  decay: 0.34,   // time constant of the exponential decay, seconds
  length: 0.55,  // per note, seconds
  drive: 2.2,    // how hard the sum is pressed (1: hardly at all)
  peak: 0.95,    // linear, of full scale
};

export function chimeSamples(rate = 44100, c = CHIME) {
  const n = Math.ceil((c.notes[c.notes.length - 1].at + c.length) * rate);
  const out = new Float32Array(n);
  const norm = c.partials.reduce((s, [, a]) => s + a, 0);
  for (const note of c.notes) {
    const start = Math.round(note.at * rate), len = Math.round(c.length * rate);
    for (let i = 0; i < len && start + i < n; i++) {
      const t = i / rate;
      const env = Math.min(1, t / c.attack) * Math.exp(-Math.max(0, t - c.attack) / c.decay)
        * Math.min(1, (len - i) / (0.03 * rate)); // fade the tail to exact silence
      let s = 0;
      for (const [h, a] of c.partials) s += a * Math.sin(2 * Math.PI * note.f * h * t);
      out[start + i] += (s / norm) * env;
    }
  }
  // the notes ring into each other: scale the sum, not each note, to the peak
  let pk = 0;
  for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(out[i]));
  if (pk > 0) for (let i = 0; i < n; i++) out[i] = c.peak * Math.tanh((c.drive * out[i]) / pk) / Math.tanh(c.drive);
  return out;
}

export function createMixer({
  win = globalThis,
  idleMs = 20000,  // suspend the context after this long without sound
  restMs = 400,    // back to the ambient session type this long after the last sound
} = {}) {
  const Ctx = win.AudioContext || win.webkitAudioContext;
  const session = win.navigator && win.navigator.audioSession;
  let voiceChat = false;
  const activeFns = new Set(); // told when a sound of the app starts and ends
  let ctx = null, active = 0, idleTimer = null, restTimer = null, busyUntil = 0, chimeBuf = null;

  const setSession = (type) => { try { if (session && session.type !== type) session.type = type; } catch { /* unsupported type */ } };
  const sessionNow = () => (voiceChat ? 'play-and-record' : active ? SESSION.active : SESSION.idle);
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
    idleTimer = setTimeout(() => { if (!active && !voiceChat && ctx && ctx.state === 'running') Promise.resolve(ctx.suspend()).catch(() => {}); }, idleMs);
  }
  function begin() {
    active++;
    if (active === 1) for (const f of activeFns) f(true);
    clearTimeout(restTimer); clearTimeout(idleTimer);
    setSession(sessionNow());
    return resume();
  }
  function end() {
    active = Math.max(0, active - 1);
    if (active) return;
    for (const f of activeFns) f(false);
    clearTimeout(restTimer);
    restTimer = setTimeout(() => { if (!active) setSession(sessionNow()); }, restMs);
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

  function chime() {
    const c = context();
    if (!c || c.state === 'closed') return false;
    if (!chimeBuf || chimeBuf.rate !== c.sampleRate) chimeBuf = { rate: c.sampleRate, samples: chimeSamples(c.sampleRate) };
    play(chimeBuf.samples, chimeBuf.rate);
    return true;
  }

  // Wrap a sound that is not ours to schedule (the phone's own speech) so the session type follows it.
  const hold = () => { begin(); let done = false; return () => { if (!done) { done = true; end(); } }; };

  const onActive = (fn) => { activeFns.add(fn); return () => activeFns.delete(fn); };

  // ---------- Voice chat (js/party/voice.js) ----------
  // While the microphone is open the phone needs the "play-and-record" session, and the context stays awake.
  function setVoiceChat(on) {
    if (voiceChat === on) return;
    voiceChat = on;
    setSession(sessionNow());
    if (on) { context(); resume(); } else scheduleIdle();
  }
  // One volume control for all voices. They go down to a fifth while the app speaks a direction or warning.
  //
  // Two ways to play a voice:
  //  - Web Audio, in a context of its own that is made after the microphone opened (so with the phone's call settings).
  //  - "direct": a plain audio element. iPhones and Safari always use it, because there Web Audio is turned down or goes
  //    silent while the microphone is open, and only the element takes part in the echo cancellation. An iPhone does not
  //    let a page set its volume, so there the voices pause while the app speaks. Other browsers fall back to
  //    it when their context does not run, or when a voice arrives but Web Audio gets nothing of it.
  const DUCK = 0.2;
  const apple = /^Apple/.test((win.navigator && win.navigator.vendor) || '');
  function voiceBus(volume = 1) {
    let c = null, g = null, direct = apple || !Ctx, stuck = 0, lastTime = -1;
    let vol = volume, low = active > 0;
    const voices = new Set();
    const level = () => (low ? vol * DUCK : vol);
    if (!direct) {
      try { c = new Ctx({ latencyHint: 'interactive' }); g = c.createGain(); g.gain.value = level(); g.connect(c.destination); } catch { direct = true; }
    }
    const wake = () => { if (c && c.state !== 'running' && c.state !== 'closed') Promise.resolve(c.resume()).catch(() => {}); for (const v of voices) v.wake(); };
    const ramp = (s) => { if (g) g.gain.setTargetAtTime(level(), c.currentTime, s); for (const v of voices) v.paint(); };
    const off = onActive((on) => { low = on; ramp(on ? 0.04 : 0.25); });
    wake();
    // Phones stop sound for a call, Siri or a locked screen: start it again by itself, at the latest with the next tap.
    const watch = setInterval(() => {
      wake();
      if (!c) return;
      stuck = c.state === 'running' && c.currentTime !== lastTime ? 0 : stuck + 1;
      lastTime = c.currentTime;
      if (stuck >= 3) for (const v of voices) v.goDirect();
    }, 1000);
    const doc = win.document;
    for (const e of ['touchend', 'click', 'visibilitychange']) doc?.addEventListener(e, wake, { capture: true, passive: true });
    return {
      setVolume(v) { vol = v; ramp(0.05); },
      get gain() { return g ? g.gain.value : level(); },
      state: () => ({ way: direct ? 'element' : [...voices].some((v) => v.direct) ? 'fallback' : 'webaudio', ctx: c ? c.state : 'none', playing: [...voices].filter((v) => v.playing()).length }),
      // One person's voice. arriving(): how loud it is as it comes in (0 to 1), or null when the browser does not say.
      add(stream, arriving = () => null) {
        let own = 1, src = null, an = null, gain = null, deaf = 0;
        const el = win.Audio ? new win.Audio() : null; // Chrome only hands a remote voice to Web Audio while an element holds it, too
        const buf = new Float32Array(512);
        const peak = () => { an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; return Math.sqrt(s / buf.length); };
        const v = {
          direct,
          paint() {
            if (gain) gain.gain.setTargetAtTime(v.direct ? 0 : own, c.currentTime, 0.03);
            if (!el) return;
            const want = Math.min(1, own * level());
            if (!v.direct) { el.muted = true; return; }
            el.volume = want;
            el.muted = want === 0 || (low && Math.abs(el.volume - want) > 0.01); // the volume cannot be set here
          },
          wake() { if (el && el.paused && el.srcObject) Promise.resolve(el.play()).catch(() => {}); },
          goDirect() { if (v.direct || !el) return; v.direct = true; v.paint(); v.wake(); },
          playing: () => (v.direct ? !!el && !el.paused && !el.muted : c.state === 'running'),
          setGain(x) { own = x; v.paint(); },
          level() {
            const coming = arriving();
            if (v.direct || !an) return coming ?? 0;
            const heard = peak();
            deaf = heard === 0 && coming > 0.01 ? deaf + 1 : 0;
            if (deaf > 10) v.goDirect();
            return heard;
          },
          close() { voices.delete(v); try { src?.disconnect(); an?.disconnect(); gain?.disconnect(); } catch { /* gone */ } if (el) { el.pause?.(); el.srcObject = null; } },
        };
        if (!direct) {
          try { src = c.createMediaStreamSource(stream); gain = c.createGain(); an = c.createAnalyser(); an.fftSize = 512; src.connect(an); an.connect(gain); gain.connect(g); } catch { an = null; v.direct = true; }
        }
        if (el) { el.autoplay = true; el.setAttribute?.('playsinline', ''); el.srcObject = stream; }
        voices.add(v); v.paint(); v.wake();
        return v;
      },
      close() {
        off(); clearInterval(watch);
        for (const e of ['touchend', 'click', 'visibilitychange']) doc?.removeEventListener(e, wake, { capture: true });
        for (const v of [...voices]) v.close();
        if (c) Promise.resolve(c.close()).catch(() => {});
      },
    };
  }

  return {
    supported: !!Ctx,
    unlock, play, chime, hold, onActive, setVoiceChat, voiceBus,
    get unlocked() { return !!ctx && ctx.state === 'running'; },
    get ready() { return !!ctx && ctx.state !== 'closed'; },
    state: () => ({ ctx: ctx ? ctx.state : 'none', active, session: session ? session.type : null }),
  };
}
