// The neural voice for the speaker: owns the worker and the downloaded voices. Announcements play
// through the shared mixer (../audiomix.js) so they mix with music from other apps; an <audio> element
// is only used where the browser has no Web Audio.
import { tr } from '../i18n.js';
import { VOICES, byId, defaultVoice, familyOf, urlsOf } from './catalog.js';

const LEAD = 0.22;  // seconds of silence before the words: car speakers and Bluetooth need a moment to wake up
const TAIL = 0.12;  // and a little after, so the last syllable is never clipped
const PAUSE = 0.18; // between two sentences of one announcement
const KEEP = 24;    // rendered announcements kept for reuse

const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
export const neuralSupported = () => typeof Worker !== 'undefined' && typeof WebAssembly === 'object' && typeof caches !== 'undefined'
  && (() => { try { return WebAssembly.validate(SIMD); } catch { return false; } })();

// Loudness: every announcement is brought to the same average level (RMS), not the same peak, so a
// quiet voice and a peaky one sound equally loud. Peaks above 0.8 are rounded off softly instead of clipped.
const LOUD_RMS = 0.3;     // pace notes and speed trap warnings: about 4.5 dB more, with the level evened out first (see squeeze)
const TARGET_RMS = 0.18; // about -15 dBFS: clearly audible over road noise and music, peaks rounded off by the soft limiter
const softClip = (x) => { const a = Math.abs(x); return a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.19 * Math.tanh((a - 0.8) / 0.19)); };

// Evens out speech: the loud syllables are turned down (3:1 above the average level) so that the whole
// sentence can be brought up without its peaks hitting the limiter. A short word is then heard over road noise.
function squeeze(p, rate, level) {
  const up = 1 - Math.exp(-1 / (0.004 * rate)), down = 1 - Math.exp(-1 / (0.09 * rate));
  let env = level;
  for (let i = 0; i < p.length; i++) {
    const a = Math.abs(p[i]) * 1.4; // a sine's peak is 1.4 times its RMS
    env += (a - env) * (a > env ? up : down);
    if (env > level) p[i] *= Math.pow(env / level, 1 / 3 - 1);
  }
}

// Sentences of float samples made ready to play: rumble below 70 Hz removed, level matched, a little
// silence in front and behind. Gives the samples (for Web Audio) and the same audio as a 16-bit mono WAV.
export function wavOf(parts, rate, { loud = false } = {}) {
  const lead = Math.round(LEAD * rate), tail = Math.round(TAIL * rate), pause = Math.round(PAUSE * rate);
  const a = Math.exp(-2 * Math.PI * 70 / rate); // one-pole high-pass
  const clean = parts.map((p) => {
    const y = new Float32Array(p.length);
    let px = 0, py = 0;
    for (let i = 0; i < p.length; i++) { const x = p[i]; py = a * (py + x - px); px = x; y[i] = py; }
    return y;
  });
  const level = () => {
    let sum = 0, count = 0;
    for (const p of clean) for (let i = 0; i < p.length; i++) { sum += p[i] * p[i]; count++; }
    return count ? Math.sqrt(sum / count) : 0;
  };
  let rms = level();
  if (loud && rms > 1e-5) { clean.forEach((p) => squeeze(p, rate, rms)); rms = level(); }
  const gain = rms > 1e-5 ? Math.min((loud ? LOUD_RMS : TARGET_RMS) / rms, 30) : 1; // never boost silence-like noise by more than 30x
  const n = lead + clean.reduce((s, p) => s + p.length, 0) + pause * Math.max(0, clean.length - 1) + tail;
  const pcm = new Float32Array(n);
  let at = lead;
  clean.forEach((p, k) => {
    for (let i = 0; i < p.length; i++) pcm[at + i] = Math.max(-1, Math.min(1, softClip(p[i] * gain)));
    at += p.length + (k < clean.length - 1 ? pause : 0);
  });
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o, s2) => { for (let i = 0; i < s2.length; i++) v.setUint8(o + i, s2.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, pcm[i] * 32767, true);
  return { blob: new Blob([buf], { type: 'audio/wav' }), duration: n / rate, pcm, rate };
}

const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

export function createNeural({
  store = globalThis.localStorage,
  makeWorker = () => new Worker(new URL('./worker.js', import.meta.url)),
  makeAudio = () => new Audio(),
  mixer = null, // ../audiomix.js; without it (or without Web Audio) an <audio> element plays
  idleMs = 8 * 60 * 1000,
  strongPhoneVoice = () => false, // (language family) -> the phone has a clearly natural voice for it
} = {}) {
  const subs = new Set();
  const changed = () => subs.forEach((f) => { try { f(); } catch { /* ignore */ } });
  const get = (k, d) => { try { const v = store.getItem('wb.nv.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } };
  const set = (k, v) => { try { store.setItem('wb.nv.' + k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

  const supported = neuralSupported();
  let mode = get('mode', 'natural'); // 'natural' | 'system'
  // Per language family: speak with the phone's own voice even when a downloaded one exists. Every language follows the same
  // rule: if the phone has a premium, enhanced, Siri or network voice for it, that voice is used (those models are far larger
  // than the downloadable ones); otherwise the downloaded natural voice. A choice made in the settings always wins.
  const phoneFirst = (fam) => get('phone.' + fam, !!strongPhoneVoice(fam));
  let have = new Set(get('have', []));
  const progress = new Map(); // voice id -> { loaded, total }
  const errors = new Map();   // voice id -> message
  // Voices ready in the worker, latest last. Two fit, so directions and pace notes can use different languages.
  let ready = [];
  const loadingVoices = new Map(); // voice id -> promise

  // ---- worker ---------------------------------------------------------------
  let worker = null, seq = 0, idleTimer = null;
  const pending = new Map(); // req -> { resolve, reject }
  const downloads = new Map(); // voice id -> { resolve, reject }
  const busy = () => pending.size > 0 || downloads.size > 0;

  function killWorker(why) {
    if (!worker) return;
    try { worker.terminate(); } catch { /* ignore */ }
    worker = null; ready = []; loadingVoices.clear();
    for (const p of pending.values()) p.reject(new Error(why));
    pending.clear();
    for (const d of downloads.values()) d.reject(new Error(why));
    downloads.clear();
  }
  function touch() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (!busy()) { killWorker('idle'); changed(); } else touch(); }, idleMs);
  }
  function getWorker() {
    if (worker) { touch(); return worker; }
    const w = makeWorker();
    worker = w;
    w.onmessage = (e) => {
      if (worker !== w) return;
      const m = e.data;
      if (m.ev === 'progress') { progress.set(m.voice, { loaded: m.loaded, total: m.total }); changed(); }
      else if (m.ev === 'downloaded') { const d = downloads.get(m.voice); downloads.delete(m.voice); progress.delete(m.voice); d?.resolve(); }
      else if (m.ev === 'error') {
        if (m.req && pending.has(m.req)) { const p = pending.get(m.req); pending.delete(m.req); p.reject(new Error(m.message)); }
        else if (m.op === 'download' && downloads.has(m.voice)) { const d = downloads.get(m.voice); downloads.delete(m.voice); d.reject(new Error(m.message)); }
      } else if (m.req && pending.has(m.req)) {
        const p = pending.get(m.req); pending.delete(m.req); p.resolve(m);
      }
    };
    w.onerror = (e) => { if (worker === w) { killWorker((e && e.message) || 'worker failed'); changed(); } };
    touch();
    return w;
  }
  function ask(msg, transfer) {
    const req = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(req, { resolve, reject });
      try { getWorker().postMessage({ ...msg, req }, transfer || []); } catch (e) { pending.delete(req); reject(e); }
    });
  }
  const voiceMsg = (v) => ({ id: v.id, size: v.size, ...urlsOf(v) });

  // ---- voices ---------------------------------------------------------------
  const persistHave = () => set('have', [...have]);
  const pickOf = (family) => byId(get('pick.' + family, '')) || defaultVoice(family);

  // Which downloaded voices are really there (the browser may have cleared its storage).
  async function verify() {
    if (!supported) return;
    for (const id of [...have]) {
      const v = byId(id);
      if (!v) { have.delete(id); continue; }
      try { const r = await ask({ op: 'has', voice: voiceMsg(v) }); if (!r.has) have.delete(id); } catch { /* keep what we believe */ }
    }
    persistHave(); changed();
  }

  async function download(id) {
    const v = byId(id);
    if (!v || !supported) throw new Error(tr('This voice cannot be used on this device'));
    if (downloads.has(id)) return downloads.get(id).promise;
    errors.delete(id);
    try {
      const est = await navigator.storage?.estimate?.();
      if (est && est.quota && est.usage != null && est.quota - est.usage < v.size * 1.3) throw Object.assign(new Error(tr('Not enough free storage on this device')), { full: true });
      navigator.storage?.persist?.().catch?.(() => {});
    } catch (e) { if (e.full) { errors.set(id, e.message); changed(); throw e; } }
    progress.set(id, { loaded: 0, total: v.size });
    let entry;
    const promise = new Promise((resolve, reject) => { entry = { resolve, reject }; });
    entry.promise = promise;
    downloads.set(id, entry);
    changed();
    try {
      getWorker().postMessage({ op: 'download', voice: voiceMsg(v) });
      await promise;
      have.add(id); persistHave();
    } catch (e) {
      errors.set(id, e.message || 'Download failed');
      downloads.delete(id);
      throw e;
    } finally { progress.delete(id); changed(); }
  }

  async function remove(id) {
    const v = byId(id);
    if (!v) return;
    try { await ask({ op: 'remove', voice: voiceMsg(v) }); } catch { /* ignore */ }
    have.delete(id); persistHave();
    ready = ready.filter((x) => x !== id);
    clips.forEach((c, k) => { if (k.startsWith(id + '|')) dropClip(k); });
    changed();
  }

  const installedVoice = (langId) => {
    const fam = familyOf(langId);
    if (!fam) return null;
    const chosen = pickOf(fam);
    if (chosen && have.has(chosen.id)) return chosen;
    return VOICES.find((v) => v.family === fam && have.has(v.id)) || null; // any downloaded one of the language
  };

  // Load a voice into the worker ahead of time (starting navigation does this, so the first sentence is ready).
  async function warm(langId) {
    const v = installedVoice(langId);
    if (!v || !supported) return false;
    if (ready.includes(v.id)) return true;
    if (loadingVoices.has(v.id)) return loadingVoices.get(v.id);
    const p = (async () => {
      try { const r = await ask({ op: 'load', voice: voiceMsg(v) }); ready = r.ready || [v.id]; errors.delete(v.id); return true; }
      catch (e) { errors.set(v.id, e.message); if (/not downloaded/.test(e.message)) { have.delete(v.id); persistHave(); } return false; }
      finally { if (loadingVoices.get(v.id) === p) loadingVoices.delete(v.id); changed(); }
    })();
    loadingVoices.set(v.id, p);
    changed();
    return p;
  }

  // ---- rendered announcements ---------------------------------------------------------
  const clips = new Map(); // "voice|text" -> Promise<clip>, newest last
  const urls = new Map();  // key -> object url
  let playingUrl = '';
  function dropClip(k) {
    clips.delete(k);
    const u = urls.get(k); urls.delete(k);
    if (u && u !== playingUrl) URL.revokeObjectURL(u);
  }
  function render(langId, text, loud = false) {
    const v = installedVoice(langId);
    if (!v) return Promise.reject(new Error('no voice'));
    const key = `${v.id}|${loud ? 'loud|' : ''}${text}`;
    if (clips.has(key)) { const p = clips.get(key); clips.delete(key); clips.set(key, p); return p; }
    const p = (async () => {
      await warm(langId);
      if (!ready.includes(v.id)) throw new Error(errors.get(v.id) || 'voice not ready');
      const r = await ask({ op: 'synth', voice: voiceMsg(v), text });
      const { blob, duration, pcm, rate } = wavOf(r.parts, r.rate, { loud });
      if (useMixer()) return { pcm, rate, duration, key, ms: r.ms };
      const url = URL.createObjectURL(blob);
      urls.set(key, url);
      return { url, duration, key, ms: r.ms };
    })();
    clips.set(key, p);
    p.catch(() => { if (clips.get(key) === p) clips.delete(key); });
    while (clips.size > KEEP) dropClip(clips.keys().next().value);
    return p;
  }

  // ---- audio ----------------------------------------------------------------------------
  // With the mixer, nothing here ever touches a media element: a media element would claim the phone's
  // audio for itself and pause the music of other apps.
  const useMixer = () => !!(mixer && mixer.supported);
  let audio = null;
  const audioEl = () => {
    if (audio) return audio;
    audio = makeAudio();
    audio.preload = 'auto';
    audio.setAttribute?.('playsinline', '');
    return audio;
  };
  let unlocked = false;
  // Browsers only let a page play sound after a tap. With the mixer, the tap starts its audio context
  // (silently). Without it, playing a silent clip once on a tap unlocks the audio element for good.
  let unlocking = null;
  function unlock() {
    if (unlocked) return Promise.resolve(true);
    if (unlocking) return unlocking;
    if (useMixer()) {
      unlocking = mixer.unlock().then((ok) => { unlocked = ok; unlocking = null; if (ok) changed(); return ok; }, () => { unlocking = null; return false; });
      return unlocking;
    }
    const audio = audioEl();
    unlocking = new Promise((resolve) => {
      try {
        audio.src = SILENT_WAV;
        const p = audio.play();
        (p && p.then ? p : Promise.resolve()).then(() => { unlocked = true; audio.pause(); changed(); resolve(true); }).catch(() => resolve(false));
      } catch { resolve(false); }
    }).then((ok) => { unlocking = null; return ok; });
    return unlocking;
  }

  // ---- the engine the speaker uses -------------------------------------------------------
  const engine = {
    available(item) {
      return supported && mode === 'natural' && unlocked && !phoneFirst(familyOf(item.lang)) && !!installedVoice(item.lang) && !errors.has(installedVoice(item.lang).id);
    },
    prepare(item) { return render(item.lang, item.text, !!item.loud); },
    prefetch(item) { return render(item.lang, item.text, !!item.loud); },
    play(clip, hooks) {
      if (clip.pcm && useMixer()) return mixer.play(clip.pcm, clip.rate, hooks);
      if (!clip.url) { const { blob } = wavOf([clip.pcm], clip.rate); clip.url = URL.createObjectURL(blob); urls.set(clip.key, clip.url); }
      const audio = audioEl();
      let dead = false;
      const done = (fn, arg) => { if (dead) return; dead = true; audio.onended = audio.onerror = null; fn(arg); };
      playingUrl = clip.url;
      audio.onended = () => done(hooks.onEnd);
      audio.onerror = () => done(hooks.onError, new Error('audio error'));
      audio.src = clip.url;
      const p = audio.play();
      if (p && p.catch) p.catch((e) => done(hooks.onError, e));
      return { stop() { dead = true; audio.onended = audio.onerror = null; try { audio.pause(); } catch { /* ignore */ } } };
    },
  };

  verify();

  return {
    engine, supported, unlock, warm, download, remove, verify,
    get mode() { return mode; },
    set mode(m) { mode = m === 'system' ? 'system' : 'natural'; set('mode', mode); changed(); },
    get unlocked() { return unlocked; },
    phoneFirst,
    setPhoneFirst(family, on) { set('phone.' + family, !!on); changed(); },
    pick(family, id) { set('pick.' + family, id); changed(); },
    pickOf, installedVoice,
    isInstalled: (id) => have.has(id),
    status(id) {
      if (progress.has(id) || downloads.has(id)) return { state: 'downloading', ...(progress.get(id) || {}) };
      if (errors.has(id) && !have.has(id)) return { state: 'error', message: errors.get(id) };
      if (have.has(id)) return { state: ready.includes(id) ? 'ready' : loadingVoices.has(id) ? 'loading' : 'installed', message: errors.get(id) };
      return { state: 'none' };
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    stats: () => ({ clips: clips.size, ready: [...ready] }),
  };
}
