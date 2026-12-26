import assert from 'node:assert/strict';
import { wavOf } from '../js/neural/engine.js';
import { VOICES, familyOf, voicesOf, defaultVoice, urlsOf, filesOf } from '../js/neural/catalog.js';
import { LANGS } from '../js/voice.js';

// WAV: header, length, quiet start and end, one loudness for every announcement
const rate = 22050;
const sine = (n, amp) => Float32Array.from({ length: n }, (_, i) => Math.sin(i / 8) * amp);
const { blob, duration } = wavOf([sine(rate, 0.2), sine(rate, 0.4)], rate); // two sentences
const buf = new DataView(await blob.arrayBuffer());
const tag = (o) => String.fromCharCode(...[0, 1, 2, 3].map((i) => buf.getUint8(o + i)));
assert.equal(tag(0), 'RIFF'); assert.equal(tag(8), 'WAVE'); assert.equal(tag(36), 'data');
assert.equal(buf.getUint32(24, true), rate);
assert.equal(buf.getUint32(40, true), buf.byteLength - 44);
const samples = (buf.byteLength - 44) / 2;
assert.ok(Math.abs(duration - samples / rate) < 1e-6);
assert.ok(duration > 2 + 0.2 + 0.1, 'two seconds of speech plus lead, pause and tail');
const stats = (b) => { const d = new DataView(b); let pk = 0, sq = 0, c = 0; for (let i = 44; i < b.byteLength; i += 2) { const x = d.getInt16(i, true) / 32768; pk = Math.max(pk, Math.abs(x)); if (x) { sq += x * x; c++; } } return { pk, rms: Math.sqrt(sq / c) }; };
let leadPeak = 0, tailPeak = 0;
for (let i = 0; i < samples; i++) { const v = Math.abs(buf.getInt16(44 + i * 2, true)); if (i < rate * 0.2) leadPeak = Math.max(leadPeak, v); if (i > samples - rate * 0.1) tailPeak = Math.max(tailPeak, v); }
assert.equal(leadPeak, 0, 'silence in front, so a car speaker has time to wake up');
assert.equal(tailPeak, 0, 'and behind');
// every announcement at the same average loudness, whatever the voice level, and nothing clips
const loud = stats(await wavOf([sine(rate, 0.9)], rate).blob.arrayBuffer());
const quiet = stats(await wavOf([sine(rate, 0.01)], rate).blob.arrayBuffer());
assert.ok(Math.abs(20 * Math.log10(loud.rms / quiet.rms)) < 1, 'same loudness: ' + loud.rms + ' vs ' + quiet.rms);
assert.ok(loud.pk < 0.995 && quiet.pk < 0.995, 'no clipping');
assert.doesNotThrow(() => wavOf([new Float32Array(100)], rate)); // all-zero audio

// Catalog: every voice has a family, files and a size; every language with a family has a default
for (const v of VOICES) {
  assert.ok(v.id && v.name && v.family && v.size > 20e6, v.id);
  const u = urlsOf(v);
  assert.ok(u.modelUrl.endsWith(`${encodeURI(v.id)}.onnx`) && u.configUrl.endsWith(`${encodeURI(v.id)}.onnx.json`) && u.modelUrl.startsWith('https://huggingface.co/rhasspy/piper-voices/resolve/main/'), v.id);
  // downloaded from a fixed state of the collection, and checked
  const f = filesOf(v);
  for (const [part, kept] of [[f.model, u.modelUrl], [f.config, u.configUrl]]) {
    assert.match(part.sha256, /^[0-9a-f]{64}$/, v.id);
    assert.match(part.urls[0], /\/piper-voices\/resolve\/[0-9a-f]{40}\//, v.id);
    assert.equal(part.urls[0].replace(/resolve\/[0-9a-f]{40}/, 'resolve/main'), kept, v.id);
    assert.equal(part.urls[1], kept, v.id);
  }
}
assert.equal(new Set(VOICES.flatMap((v) => [filesOf(v).model.sha256, filesOf(v).config.sha256])).size, VOICES.length * 2, 'every file has its own checksum');
assert.equal(new Set(VOICES.map((v) => v.id)).size, VOICES.length);
for (const l of LANGS) {
  const fam = familyOf(l.id);
  assert.ok(fam, l.id + ' has a neural voice');
  assert.ok(defaultVoice(fam), l.id);
  assert.ok(voicesOf(fam).length >= 1);
}
assert.equal(familyOf('de-DE'), 'de');
assert.equal(familyOf('en-GB'), 'en-GB');
console.log('engine: all passed');
