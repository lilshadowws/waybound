// Sound mixes with other apps' music: the page's audio session is never an exclusive one, nothing plays
// before a tap, no <audio> element is used, sounds never overlap, and the speed trap chime is clearly audible but low and soft-edged.
import assert from 'node:assert/strict';
import { createMixer, chimeSamples, SESSION } from '../js/audiomix.js';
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
  assert.equal(mixer.chime(), false);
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

// The chime: loud enough to hear on the road (about as loud as the voice), but lower pitched and far less
// harsh than the old 1 kHz square beeps
{
  const rate = 44100;
  const c = chimeSamples(rate);
  const peak = c.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  assert.ok(peak > 0.6 && peak <= 0.8, 'loud, with headroom: ' + peak);
  assert.ok(c.length / rate < 1, 'short');
  assert.ok(Math.abs(c[0]) < 1e-3 && Math.abs(c[c.length - 1]) < 1e-3, 'starts and ends in silence, no clicks');
  // the old sound: two 1 kHz square bursts at 0.5
  const old = new Float32Array(Math.round(0.46 * rate));
  for (const t0 of [0, 0.26]) for (let i = 0; i < 0.18 * rate; i++) old[Math.round(t0 * rate) + i] = 0.5 * Math.sign(Math.sin(2 * Math.PI * 1000 * i / rate));
  const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  // brightness: share of energy above 1.5 kHz (a crude first-difference measure, enough to compare)
  const bright = (x) => { let d = 0; for (let i = 1; i < x.length; i++) d += (x[i] - x[i - 1]) ** 2; return Math.sqrt(d / x.length) / rms(x); };
  assert.ok(rms(c) >= 0.15, 'about as loud as the spoken warning (RMS 0.18): ' + rms(c));
  assert.ok(rms(c) < rms(old), 'still not louder than the old square beeps');
  assert.ok(bright(c) < bright(old) / 3, 'much less bright (lower and without square-wave harmonics)');
  // zero crossings give the pitch: every note under the old 1 kHz
  let zc = 0; for (let i = 1; i < 0.2 * rate; i++) if ((c[i - 1] < 0) !== (c[i] < 0)) zc++;
  const f = zc / 2 / 0.2;
  assert.ok(f > 600 && f < 900, 'first note around G5: ' + f);
}
console.log('audiomix: all passed');
