// Turns the phoneme list from the eSpeak build we ship into the symbol ids a Piper voice expects.
//
// The voices were trained on phonemes from a newer eSpeak than the WebAssembly build can run.
// Most languages come out identical. A few sounds are written differently; ADAPT fixes those
// (the rules are checked against the reference phonemizer in tests/phonemes.test.mjs).

const ENDS = new Set(['.', '?', '!']);
const VOWELS = new Set([...'aeiouyæøœɐɑɒɔəɚɛɜɞɪɨʉʊʌʏɵɘɤɯɶ']);
const isStress = (p) => p === 'ˈ' || p === 'ˌ';

// "r" in front of a vowel or stress mark is a real r; at the end of a syllable the new eSpeak writes ɾ.
function germanR(ph) {
  return ph.map((p, i) => {
    if (p !== 'ɾ') return p;
    const n = ph[i + 1];
    return n !== undefined && (isStress(n) || VOWELS.has(n)) ? 'r' : p;
  });
}

const nextSound = (ph, i) => { let j = i + 1; while (ph[j] === ' ' || isStress(ph[j])) j++; return ph[j]; };

function italian(ph) {
  const out = [];
  for (let i = 0; i < ph.length; i++) {
    const nextI = ph[i + 1] === 'i' && VOWELS.has(ph[i + 2] || ''); // "Vittorio": that r stays
    const p = ph[i] === 'r' && !nextI && ph[i + 1] !== 'ɾ' ? 'ɾ' : ph[i];
    out.push(p);
    if (p === 'i' && VOWELS.has(ph[i + 1 + (isStress(ph[i + 1]) ? 1 : 0)] || '')) out.push('ʲ'); // "via", "destinazione"
  }
  return out;
}

// The shipped eSpeak build writes the German "ur" vowel (ʊɐ, as in Burg, Turm, Kurz) as two broken "?" symbols, which
// used to be dropped: "Burg" was spoken "Bk". Put the two sounds back.
function german(ph) {
  const fixed = [];
  for (let i = 0; i < ph.length; i++) {
    if (ph[i] === '?' && ph[i + 1] === '?') { fixed.push('ʊ', 'ɐ'); i++; } else fixed.push(ph[i]);
  }
  ph = fixed;
  return germanR(ph).map((p, i) => (p === 'y' && ph[i + 1] !== 'ː' ? 'ʏ' : p)); // short ü
}

function english(ph) {
  const out = [];
  for (let i = 0; i < ph.length; i++) {
    const p = ph[i];
    if (p === 'o' && ph[i + 1] === 'ː' && ph[i + 2] === 'ɹ') out.push('ɔ'); // "forty", "north"
    else out.push(p);
  }
  return out;
}

function spanish(ph) {
  const out = [];
  for (let i = 0; i < ph.length; i++) {
    out.push(ph[i]);
    if (ph[i] === 'i' && isStress(ph[i - 1]) && VOWELS.has(ph[i + 1] || '')) out.push('ʲ'); // "Policía"
  }
  return out;
}

// European Portuguese. The shipped eSpeak writes an English ɹ and a trilled r where the newer one has the
// tap ɾ, inserts a short ə after r in clusters ("tɛɾəsɐ"), and writes nasal vowels as a plain vowel plus ŋ
// ("sˈeɪŋtu"), where the newer one marks the vowel nasal and lets the consonant follow the next sound
// ("sˈẽntu", "sˈĩŋku"). "Em" at the start of a sentence is unstressed.
const NASAL = '\u0303';
const PT_DENTAL = new Set([...'tdsznʃʒlɾfv']);
const PT_LIP = new Set([...'pbm']);
const PT_WORDS = { 'metɾʊʃ': 'mˈɛtɾʊʃ', 'metɾʊʃ,': 'mˈɛtɾʊʃ,', 'metɾʊʃ.': 'mˈɛtɾʊʃ.' };
function portuguese(ph) {
  let a = [];
  for (let i = 0; i < ph.length; i++) {
    const p = ph[i];
    if (p === 'ɹ' || p === 'r') { a.push('ɾ'); continue; }
    if (p === 'ə') { // the inserted vowel after r ("kˈaɾəmʊ"): the newer eSpeak has none
      let j = a.length - 1; while (j >= 0 && isStress(a[j])) j--;
      if (a[j] === 'ɾ' && ph[i + 1] !== ' ' && ph[i + 1] !== undefined && !ENDS.has(ph[i + 1]) && ph[i + 1] !== ',') continue;
    }
    a.push(p);
  }
  // nasal vowel + ŋ
  const b = [];
  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    if (p !== 'ŋ' || !b.length) { b.push(p); continue; }
    const next = a[i + 1];
    const atEnd = next === undefined || next === ' ' || next === ',' || ENDS.has(next);
    const prev = b[b.length - 1];
    if (prev === 'ɪ' && b[b.length - 2] === 'e') {
      if (atEnd) { b.push(next === ' ' && /[kɡ]/.test(nextSound(a, i) || '') || (next === ' ' && VOWELS.has(nextSound(a, i) || '')) ? 'ŋ' : 'n'); continue; } // "em", "cem"
      b.splice(b.length - 1, 1, NASAL); // eɪŋt -> ẽnt
    } else if ((prev === 'i' || prev === 'u') && !atEnd) b.push(NASAL);
    else if (prev === 'i' && atEnd) { b.push(NASAL, 'n'); continue; } // "fim"
    b.push(atEnd ? 'ŋ' : PT_DENTAL.has(next) ? 'n' : PT_LIP.has(next) ? 'm' : 'ŋ');
  }
  // "Em" opening a sentence is unstressed; a glide between i and a following vowel ("Aliados", "início")
  const c = [];
  for (let i = 0; i < b.length; i++) {
    const p = b[i];
    if (p === 'ˈ' && (i === 0 || ENDS.has(b[i - 2] || '')) && b[i + 1] === 'e' && b[i + 2] === 'ɪ' && /[nŋ]/.test(b[i + 3] || '') && b[i + 4] === ' ') continue;
    c.push(p);
    if ((p === 'i' || (p === 'ɪ' && b[i - 1] === 'a')) && (VOWELS.has(b[i + 1] || '') || (isStress(b[i + 1]) && VOWELS.has(b[i + 2] || '')))) c.push('ʲ');
  }
  // whole words
  const out = [];
  let word = [];
  const flush = () => {
    // "e" (and) glued to the number before it: "sˈẽntuˌi" -> "sˈẽntu ˌi", with z before the vowel
    const n = word.length;
    if (n > 3 && word[n - 2] === 'ˌ' && word[n - 1] === 'i' && !VOWELS.has(word[n - 3])) {
      // a consonant before it: only a final s-sound glides into the "e" as z
      if (word[n - 3] === 'ʒ' || word[n - 3] === 'ʃ') { word.splice(n - 3, 1, 'z'); }
    }
    if (word.length > 2 && word[word.length - 2] === 'ˌ' && word[word.length - 1] === 'i') { const tail = word.splice(word.length - 2); flushWord(); out.push(' '); word = tail; }
    flushWord();
  };
  const flushWord = () => {
    let k = noStress(word);
    if (k === 'um' || k.endsWith('um') && word.length <= 3) { word[word.length - 1] = 'n'; k = noStress(word); }
    if (k === 'eɪn' || k === 'eɪŋ') word = word.filter((p) => !isStress(p)); // "em" is never stressed
    out.push(...(PT_WORDS[k] ? [...PT_WORDS[k]] : word)); word = [];
  };
  for (const p of c) { if (p === ' ') { flush(); out.push(p); } else word.push(p); }
  flush();
  return out;
}

export const ADAPT = {
  pt: portuguese,
  es: spanish,
  de: german,
  en: english,
  it: italian,
};

// Vowel pairs a voice treats as one symbol ("aɪ"), listed in its config as vowel_clusters.
export function mergeClusters(ph, clusters) {
  if (!clusters || !clusters.length) return ph;
  const set = new Set(clusters.map((c) => c.join('\u0000')));
  const max = Math.max(...clusters.map((c) => c.length));
  const out = [];
  for (let i = 0; i < ph.length;) {
    let hit = 0;
    for (let n = Math.min(max, ph.length - i); n > 1; n--) {
      if (set.has(ph.slice(i, i + n).join('\u0000'))) { hit = n; break; }
    }
    if (hit) { out.push(ph.slice(i, i + hit).join('')); i += hit; } else out.push(ph[i++]);
  }
  return out;
}

// One list of phonemes into sentences, the way Piper speaks them one at a time.
export function sentences(ph) {
  const out = [];
  let cur = [];
  for (const p of ph) {
    cur.push(p);
    if (ENDS.has(p)) { out.push(cur); cur = []; }
  }
  if (cur.some((p) => p.trim())) out.push(cur);
  return out;
}

// espeak voice name -> adaptation family
export const family = (espeakVoice) => String(espeakVoice || '').split(/[-_]/)[0];

// Between words: "i" at the end of one and a vowel at the start of the next get a glide ("ʲ").
const GLIDE_BETWEEN = new Set(['en', 'fr', 'cs']);
function glide(ph) {
  const out = [];
  for (let i = 0; i < ph.length; i++) {
    out.push(ph[i]);
    const p = ph[i];
    if ((p === 'i' || p === 'ɪ' || (p === 'ː' && ph[i - 1] === 'i')) && ph[i + 1] === ' ' && VOWELS.has(nextSound(ph, i))) out.push('ʲ');
  }
  return out;
}

// Street-name words eSpeak gets wrong when it has to guess. Key: what eSpeak writes (stress marks removed); value: the
// sounds a German speaker says. Vienna's long streets are the first entries; more come from what drivers report.
export const GERMAN_NAMES = {
  'alsɜ': 'ˈalzɜ', // Alser: it said "elsö" (weak stress, voiceless s)
  'mɑriːɑːɪlfɜ': 'maˌriːaˈhɪlfɜ', // Mariahilfer: an extra "ahi" in the middle
  'zɪmeːrɪŋɜ': 'zˈɪmərˌɪŋɜ', // Simmeringer: long "e" instead of a short unstressed one
};
const noStress = (w) => w.filter((p) => !isStress(p)).join('');
function names(ph) {
  const out = [];
  let word = [];
  const flush = () => {
    let tail = [];
    while (word.length && /^[.,?!;:]$/.test(word[word.length - 1])) tail.unshift(word.pop());
    const hit = GERMAN_NAMES[noStress(word)];
    out.push(...(hit ? [...hit] : word), ...tail); word = [];
  };
  for (const p of ph) { if (p === ' ') { flush(); out.push(p); } else word.push(p); }
  flush();
  return out;
}

export function phonemesFor(espeakVoice, raw, clusters) {
  const adapt = ADAPT[family(espeakVoice)];
  const fam = family(espeakVoice);
  let adapted = adapt ? adapt(raw) : raw;
  if (fam === 'de') adapted = names(adapted);
  const ph = GLIDE_BETWEEN.has(fam) ? glide(adapted) : adapted;
  return sentences(ph).map((s) => mergeClusters(s, clusters));
}

// Phonemes of one sentence into ids: ^ _ p _ p _ ... $
export function toIds(sentence, map) {
  const ids = [...map['^'], ...map['_']];
  for (const p of sentence) {
    if (!(p in map)) continue;
    ids.push(...map[p], ...map['_']);
  }
  ids.push(...map['$']);
  return ids;
}
