// The recorded pace notes: every call the app can make has its clips, they are joined in the right order with
// the right pauses, and another voice speaks when they cannot be used. Run: node tests/paceclips.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { callClips, createPaceVoice, onset, readPack, PACK, PAUSE } from '../js/rally/clips.js';
import { createSpeaker } from '../js/speaker.js';
import { roundDistance } from '../js/rally/caller.js';

const file = fs.readFileSync(new URL('../' + PACK, import.meta.url));
const buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
const pack = readPack(buf);
const keys = (call) => callClips(call).map((c) => c.key);
const corner = (dir, grade, mods = {}) => ({ kind: 'corner', dir, grade, mods });

// words to clips
assert.deepEqual(keys({ notes: [{ note: corner('L', 4, { tightens: 2 }) }, { note: corner('R', 3), link: 'into' }], distAfter: 150 }), ['L4t2~', 'into R3~', '150.']);
assert.deepEqual(keys({ brake: true, notes: [{ note: corner('R', 2, { caution: true, long: true }) }] }), ['brake~', 'R2~', 'long.'], 'brake replaces caution');
assert.deepEqual(keys({ notes: [{ note: { kind: 'square', dir: 'L', grade: 1, mods: { caution: true, junction: true, maybe: true } } }] }), ['caution~', 'junction~', 'squareL~', 'maybe.']);
assert.deepEqual(keys({ notes: [{ note: corner('R', 5, { overCrest: true }) }, { note: { kind: 'square', dir: 'R', mods: { junction: true, tjunction: true } }, link: 'and' }] }), ['R5~', 'overcrest~', 'and tjunction~', 'squareR.']);
{
  const c = callClips({ notes: [{ note: corner('R', 4) }], distAfter: 50 });
  assert.ok(c[0].pause === 0 && c[1].pause >= 0.25, '"right four, fifty" must not sound like "four fifty"');
}

// every note there can be, in every place of a call
const notes = [];
for (const dir of 'LR') {
  for (let g = 1; g <= 6; g++) {
    notes.push(corner(dir, g), { kind: 'chicane', dir, dir2: dir === 'L' ? 'R' : 'L', grade: g, mods: {} });
    for (let x = 1; x <= 6; x++) if (x !== g) notes.push(corner(dir, g, x < g ? { tightens: x } : { opens: x }));
  }
  notes.push({ kind: 'chicane', dir, dir2: dir === 'L' ? 'R' : 'L', grade: 7, mods: {} });
  for (const kind of ['hairpin', 'square', 'kink', 'keep', 'exit', 'roundabout']) notes.push({ kind, dir, grade: 1, mods: {} });
}
for (let exit = 1; exit <= 8; exit++) notes.push({ kind: 'roundabout', exit, mods: {} });
notes.push({ kind: 'roundabout', mods: {} }, { kind: 'tjunction', mods: { junction: true } });
for (const kind of ['crest', 'dip']) for (const big of [true, false]) notes.push({ kind, mods: { big } });
const extras = [{}, { long: true }, { veryLong: true }, { overCrest: true }, { maybe: true }, { junction: true }, { junction: true, tjunction: true }, { caution: true }];
let calls = 0;
for (const n of notes) for (const m of extras) for (const link of [null, 'into', 'and']) for (const distAfter of [null, 50, 1000]) {
  const note = { ...n, mods: { ...n.mods, ...m } }, call = { notes: link ? [{ note: notes[0] }, { note, link }] : [{ note }], distAfter, brake: calls % 2 === 0 };
  for (const k of keys(call)) assert.ok(pack.index.has(k), 'no clip for ' + k);
  calls++;
}
assert.ok(calls > 6000);
for (let m = 40; m < 1200; m += 5) assert.ok(pack.index.has(roundDistance(m) + '.'), 'distance ' + m);

// the file: clips one after another, each an MP3 of a sensible length
let at = 0;
for (const [k, [from, bytes, lead, seconds]] of pack.index) {
  assert.equal(from, at, k); at += bytes;
  assert.ok(seconds > 0.2 && seconds < 2.6 && lead > -0.005 && lead < 0.2, `${k}: ${seconds} s, ${lead}`);
  const b = new Uint8Array(buf, pack.data + from, 2); assert.ok(b[0] === 0xff && (b[1] & 0xe0) === 0xe0, k + ' is an MP3');
}
assert.equal(pack.data + at, buf.byteLength);
assert.ok(buf.byteLength < 7e6, 'small enough to load on the road');

// Joining, with a decoder that puts a different silence in front every time
const RATE = 44100;
let delay = 0, decoded = 0;
class Offline {
  decodeAudioData(b, ok) {
    decoded++;
    const e = [...pack.index].find(([, x]) => x[1] === b.byteLength && Buffer.compare(Buffer.from(b), file.subarray(pack.data + x[0], pack.data + x[0] + x[1])) === 0)[1];
    const x = new Float32Array(RATE * 4), start = 1000 + (delay = (delay + 777) % 3000), n = Math.round(e[3] * RATE);
    x.fill(pack.level / 2, start, start + n); x.fill(0.5, start + Math.round(e[2] * RATE), start + n);
    ok({ sampleRate: RATE, getChannelData: () => x });
  }
}
const mixer = { ready: true, played: [], play(pcm, rate, hooks) { this.played.push(pcm); setTimeout(hooks.onEnd, 1); return { stop() {} }; } };
const call = { notes: [{ note: corner('L', 4, { tightens: 2 }) }, { note: corner('R', 3), link: 'into' }], distAfter: 150 };
{
  let loads = 0;
  const v = createPaceVoice({ mixer, load: async () => { loads++; return buf; }, win: { OfflineAudioContext: Offline } });
  assert.equal(v.seconds(call), null, 'unknown until the voice is here');
  assert.ok(v.engine.available({ call }) && !v.engine.available({ text: 'Turn left' }), 'only for calls');
  const [a, b] = await Promise.all([v.engine.prepare({ call }), v.engine.prepare({ call })]);
  assert.equal(a, b); assert.equal(loads, 1); assert.equal(decoded, 3);
  assert.ok(Math.abs(a.duration - v.seconds(call)) < 0.001, 'the length is known in advance');
  const [, into, dist] = ['L4t2~', 'into R3~', '150.'].map((k) => pack.index.get(k)), first = pack.index.get('L4t2~');
  const loud = (t) => a.pcm[Math.round(t * RATE)];
  assert.ok(loud(first[2] + 0.002) === 0.5 && loud(first[3] - 0.002) === 0.5 && loud(first[3] + 0.01) === 0, 'cut where it starts and ends, whatever the decoder adds');
  const t = first[3] + PAUSE.link + into[3];
  assert.ok(loud(t + 0.01) === 0 && loud(t + PAUSE.distance - 0.01) === 0 && loud(t + PAUSE.distance + dist[2] + 0.002) === 0.5, 'the pause before the distance');
  assert.ok(!v.engine.available({ call: { notes: [{ note: { kind: 'roundabout', exit: 12, mods: {} } }] } }), 'no clip: another voice');
  assert.equal(onset(new Float32Array(10), 0.1), 0);
}

// Through the speaker: the recordings speak the calls, the other voice everything else and whatever they cannot
{
  const run = async (load) => {
    const said = [], other = { available: () => true, prepare: async () => ({ duration: 0.01 }), play: (c, h) => { said.push('other'); setTimeout(h.onEnd, 1); return { stop() {} }; } };
    const rec = createPaceVoice({ mixer: { ready: true, play: (pcm, rate, h) => { said.push('recorded'); setTimeout(h.onEnd, 1); return { stop() {} }; } }, load, win: { OfflineAudioContext: Offline } });
    const sp = createSpeaker({ engine: other, fallback: other, gap: 0 });
    sp.say({ id: 'a', text: 'Turn left' }); sp.say({ id: 'b', text: 'Left 4.', voice: rec.engine, call, prepareTimeout: 50 });
    for (let i = 0; i < 60 && said.length < 2; i++) await new Promise((r) => setTimeout(r, 5));
    return said;
  };
  assert.deepEqual(await run(async () => buf), ['other', 'recorded']);
  const warn = console.warn; console.warn = () => {};
  assert.deepEqual(await run(async () => { throw new Error('offline'); }), ['other', 'other']);
  console.warn = warn;
  assert.deepEqual(await run(() => new Promise(() => {})), ['other', 'other'], 'too slow');
}
console.log('paceclips: all passed');
