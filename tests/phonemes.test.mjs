// The shipped eSpeak build must give the Piper voices the phonemes they were trained on.
// tests/fixtures/phonemes-ref.json holds what the reference phonemizer (piper-tts) produces for real
// navigation sentences; the build in vendor/piper plus js/neural/phonemes.js has to match it exactly.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { phonemesFor, mergeClusters, sentences, toIds } from '../js/neural/phonemes.js';

const require = createRequire(import.meta.url);
const create = require('../vendor/piper/piper_phonemize.js');
const dir = new URL('../vendor/piper/', import.meta.url).pathname;
const CLUSTERS = [['a', 'ɪ'], ['a', 'ʊ'], ['e', 'ɪ'], ['o', 'ʊ'], ['ɔ', 'ɪ']];

let out = [], mod = null, calls = 0;
async function raw(voice, text) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (!mod || calls >= 30) { mod = await create({ print: (l) => out.push(l), printErr: () => {}, locateFile: (f) => dir + f }); calls = 0; }
      out = []; calls++;
      mod.callMain(['-l', voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
      return JSON.parse(out.join('')).phonemes;
    } catch (e) { mod = null; if (attempt === 2) throw e; }
  }
}

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/phonemes-ref.json', import.meta.url)));
let n = 0;
for (const [lang, { voice, cases }] of Object.entries(fixture)) {
  for (const [text, want] of cases) {
    const got = phonemesFor(voice, await raw(voice, text), CLUSTERS).map((s) => s.join(''));
    assert.deepEqual(got, want, `${lang}: ${text}`);
    n++;
  }
}

// the mechanics
assert.deepEqual(mergeClusters(['a', 'ɪ', 'n'], CLUSTERS), ['aɪ', 'n']);
assert.deepEqual(mergeClusters(['a', 'ɪ', 'n'], null), ['a', 'ɪ', 'n']);
assert.deepEqual(sentences([...'ab.', ...'cd']).map((s) => s.join('')), ['ab.', 'cd']);
assert.deepEqual(sentences(['a', '.', ' ']).map((s) => s.join('')), ['a.']);
const map = { '^': [1], '$': [2], '_': [0], a: [14], b: [15] };
assert.deepEqual(toIds(['a', 'b', 'x'], map), [1, 0, 14, 0, 15, 0, 2]);
// German: the r of "drei" is an r, the r at the end of "vier" stays the other one
const de = phonemesFor('de', [...'dɾˈaɪ', ' ', ...'fˈiːɾ'], CLUSTERS)[0].join('');
assert.equal(de, 'drˈaɪ fˈiːɾ');
console.log(`phonemes: ${n} sentences match the reference`);
// German "ur" (Burg, Turm): the shipped eSpeak writes ʊɐ as two broken symbols; they must come back as ʊɐ
assert.equal(phonemesFor('de', [...'bˈ', '?', '?', 'k'], CLUSTERS)[0].join(''), 'bˈʊɐk');
assert.equal(phonemesFor('de', [...'zˈaltsb', '?', '?', 'ɡɜ'], CLUSTERS)[0].join(''), 'zˈaltsbʊɐɡɜ');
// German street names that eSpeak guesses wrong, also at the end of a sentence or clause
assert.equal(phonemesFor('de', [...'ˌalsɜ', '.'], CLUSTERS)[0].join(''), 'ˈalzɜ.');
assert.equal(phonemesFor('de', [...'ˌalsɜ', ' ', ...'ʃtrˈɑːsə'], CLUSTERS)[0].join(''), 'ˈalzɜ ʃtrˈɑːsə');
