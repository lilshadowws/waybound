// Sound mixes with other apps' music: the page's audio session is never an exclusive one, nothing plays
// before a tap, no <audio> element is used, sounds never overlap, and the speed trap chime is clearly audible but soft-edged.
import assert from 'node:assert/strict';
import { createMixer, SESSION } from '../js/audiomix.js';
import { alertSamples, TRAP_SOUNDS } from '../js/alertsounds.js';
import { createNeural, wavOf } from '../js/neural/engine.js';
import { createSpeaker } from '../js/speaker.js';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const EXCLUSIVE = new Set(['playback', 'play-and-record', 'transient-solo']);

// ---- a fake browser: Web Audio context and Audio Session API that record what happens ----
function fakeWin() {
  const log = { sessions: [], starts: [], contexts: 0, mediaElements: 0 };
  const session = { _t: 'auto', get type() { return this._t; }, set type(t) { this._t = t; log.sessions.push(t); } };
  class Ctx {
    constructor() { log.contexts++; this.state = 'suspended'; this.sampleRate = 48000; this.currentTime = 0; this.destination = {}; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    createBuffer(ch, n, rate) { const d = new Float32Array(n); return { duration: n / rate, getChannelData: () => d }; }
    createGain() { return { gain: { value: 1 }, connect() {} }; }
    createBufferSource() {
      const ctx = this;
      const src = { buffer: null, onended: null, connect() {}, start(at) { log.starts.push({ at, dur: src.buffer.duration }); src.timer = setTimeout(() => src.onended && src.onended(), 5); }, stop() { clearTimeout(src.timer); } };
      void ctx; return src;
    }
  }
  return { win: { AudioContext: Ctx, navigator: { audioSession: session } }, log, session };
}

// The session is mixable from the start, before anything plays, and while sounds play.
{
  const { win, log, session } = fakeWin();
  const mixer = createMixer({ win, restMs: 5, idleMs: 30 });
  assert.equal(session.type, SESSION.idle, 'ambient from the moment the app opens');
  assert.equal(log.contexts, 0, 'no audio context (no sound at all) until a tap');
  assert.equal(await mixer.unlock(), true);
  assert.equal(log.starts.length, 0, 'unlocking plays nothing');
  let ended = 0;
  mixer.play(new Float32Array(4800), 48000, { onEnd: () => ended++ });
  mixer.play(new Float32Array(4800), 48000, { onEnd: () => ended++ });
  await tick(1);
  assert.equal(session.type, SESSION.active);
  assert.equal(log.starts.length, 2);
  assert.ok(log.starts[1].at >= log.starts[0].at + log.starts[0].dur - 1e-9, 'the second sound waits for the first');
  await tick(20);
  assert.equal(ended, 2);
  await tick(10);
  assert.equal(session.type, SESSION.idle, 'back to ambient after the sounds');
  for (const t of log.sessions) assert.ok(!EXCLUSIVE.has(t), 'never an exclusive session type: ' + t);
  await tick(40);
  assert.equal(mixer.state().ctx, 'suspended', 'the audio is released when quiet');
  // a later sound wakes it again
  mixer.play(new Float32Array(480), 48000, { onEnd: () => ended++ });
  await tick(20);
  assert.equal(ended, 3);
  // stopping a sound releases it
  const h = mixer.play(new Float32Array(48000), 48000, {});
  await tick(1); h.stop(); assert.equal(mixer.state().active, 0);
}

// Without Web Audio, play reports an error instead of hanging
{
  const mixer = createMixer({ win: { navigator: {} } });
  assert.equal(mixer.supported, false);
  const err = await new Promise((r) => mixer.play(new Float32Array(10), 8000, { onError: r }));
  assert.ok(err instanceof Error);
  assert.equal(mixer.chime(), null);
}

// The neural voice plays through the mixer and never creates an <audio> element
{
  const { win, log } = fakeWin();
  const mixer = createMixer({ win, restMs: 5 });
  const store = new Map();
  const neural = createNeural({
    mixer,
    store: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) },
    makeWorker: () => ({ postMessage() {}, terminate() {} }),
    makeAudio: () => { log.mediaElements++; return {}; },
  });
  assert.equal(await neural.unlock(), true);
  const { pcm, rate } = wavOf([new Float32Array(2205).fill(0.1)], 22050);
  let ended = false;
  neural.engine.play({ pcm, rate, duration: pcm.length / rate, key: 'k' }, { onEnd: () => { ended = true; }, onError: (e) => { throw e; } });
  await tick(20);
  assert.ok(ended);
  assert.equal(log.mediaElements, 0, 'no media element, so other apps keep their audio focus');
}

// The speaker queue on top of the mixer: announcements and the chime never overlap
{
  const { win, log } = fakeWin();
  const mixer = createMixer({ win, restMs: 5 });
  await mixer.unlock();
  const engine = { available: () => true, prepare: (it) => Promise.resolve({ pcm: new Float32Array(480 * it.text.length), rate: 48000, duration: it.text.length / 100 }), play: (c, hooks) => mixer.play(c.pcm, c.rate, hooks) };
  const speaker = createSpeaker({ engine, gap: 0 });
  mixer.chime();
  speaker.say({ id: 'a', text: 'Police ahead.' });
  speaker.say({ id: 'b', text: 'Turn left.' });
  await tick(60);
  const s = log.starts.sort((x, y) => x.at - y.at);
  assert.ok(s.length >= 2);
  for (let i = 1; i < s.length; i++) assert.ok(s[i].at >= s[i - 1].at + s[i - 1].dur - 1e-9, 'sound ' + i + ' starts after the one before ended');
}

// The trap sounds: loud enough to hear on the road, and pleasant: they swell up instead of starting at full level
// (which startles), stay clean, are pitched under 1 kHz and start softer than they go on.
for (const name of [...TRAP_SOUNDS, 'over']) for (const rate of [44100, 48000]) {
  const x = alertSamples(name, rate), rms = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / (b - a)); };
  const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(peak <= 0.96 && peak > (name === 'over' ? 0.5 : 0.9), `${name}: close to full scale, never above: ${peak}`);
  assert.ok(x.length / rate < 2, name + ': short');
  assert.ok(Math.abs(x[0]) < 1e-3 && Math.abs(x[x.length - 1]) < 1e-3, name + ': starts and ends in silence');
  // the level over time, in steps of 1 ms
  const ms = rate / 1000, env = []; for (let t = 0; t + 6 < x.length / ms; t++) env.push(rms(Math.round(t * ms), Math.round((t + 6) * ms)));
  const first = Math.max(...env.slice(0, 100)), rise = env.findIndex((e) => e > 0.9 * first) - env.findIndex((e) => e > 0.1 * first);
  assert.ok(rise >= 10, `${name}: rises over ${rise} ms`);
  assert.ok(first < 0.95 * Math.max(...env), name + ': the first note is not the loudest');
  if (name !== 'over') assert.ok(Math.max(...env) > 0.25, name + ': carries over the road');
  // nothing clipped: no run of samples stuck at the top
  let run = 0, most = 0; for (let i = 1; i < x.length; i++) { run = Math.abs(x[i]) > 0.8 && Math.abs(x[i] - x[i - 1]) < 1e-4 ? run + 1 : 0; most = Math.max(most, run); }
  assert.ok(most < 4, name + ': clean');
}

// iPhone: Safari ignores speech without a word until the page has spoken from a tap. The empty sentence of
// unlock() opens it; a sentence that is ignored is given up soon, so it does not hold up the next one.
{
  let allowed = false, inTap = false;
  const spoken = [];
  Object.defineProperty(globalThis, 'navigator', { value: { vendor: 'Apple Computer, Inc.', language: 'de-AT' }, configurable: true });
  globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  globalThis.speechSynthesis = {
    speaking: false, pending: false, paused: false, getVoices: () => [], cancel() {}, resume() {},
    speak(u) { if (inTap) allowed = true; if (!allowed) return; spoken.push(u.text); setTimeout(() => { u.onstart?.(); u.onend?.(); }, 1); },
  };
  const { createSystemVoice } = await import('../js/systemvoice.js');
  let blocked = 0;
  const voice = createSystemVoice({ onBlocked: () => blocked++ });
  const ends = [];
  const speaker = createSpeaker({ engine: null, fallback: voice, gap: 0, onEvent: (e) => { if (e.type === 'end') ends.push(e.how); } });
  const t0 = Date.now();
  speaker.say({ id: 'pn:1', text: 'Left 4.', lang: 'en-GB' });
  while (!ends.length) await tick(20);
  assert.ok(Date.now() - t0 < 2000, 'an ignored sentence is given up within 2 seconds');
  assert.deepEqual([ends[0], blocked, spoken.length], ['error', 1, 0]);
  voice.unlock(); await tick(5);
  assert.equal(voice.unlocked, false, 'not a tap: still locked, so the next tap tries again');
  inTap = true; voice.unlock(); inTap = false; await tick(5);
  assert.equal(voice.unlocked, true);
  voice.unlock();
  assert.deepEqual(spoken, [''], 'one empty sentence, once');
  speaker.say({ id: 'pn:2', text: 'Right 3.', lang: 'en-GB' }); await tick(250);
  assert.deepEqual(spoken, ['', 'Right 3.']);
}

// Pace notes and warnings are louder than directions, without clipping
{
  const rate = 22050, p = new Float32Array(rate * 2);
  // speech-like: syllables of different strength with gaps, a peaky wave
  for (let i = 0; i < p.length; i++) { const t = i / rate, syl = Math.max(0, Math.sin(2 * Math.PI * 2.5 * t)) * (0.4 + 0.6 * ((Math.floor(t * 2.5) % 3) / 2)); p[i] = 0.3 * syl * Math.sin(2 * Math.PI * 180 * t) ** 5; }
  const lvl = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  const normal = wavOf([p.slice()], rate).pcm, loud = wavOf([p.slice()], rate, { loud: true }).pcm;
  const db = 20 * Math.log10(lvl(loud) / lvl(normal));
  assert.ok(db > 3, `at least 3 dB louder: ${db.toFixed(1)}`);
  assert.ok(loud.reduce((m, x) => Math.max(m, Math.abs(x)), 0) < 1, 'no clipping');
}
console.log('audiomix: all passed');
