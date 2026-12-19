// The neural voices on offer: Piper voices (MIT licensed software) from the rhasspy/piper-voices collection.
// Every one was checked to speak the navigation phrases of its language correctly (see tests/phonemes.test.mjs)
// and to be understood by a speech recogniser. The first voice of a language is its default.
//
// Quality tier: "medium" for every language. Piper's "high" models (English, German, Italian only) took 6 to 8
// times as long to speak a sentence (real-time factor about 0.6 on one desktop core, against 0.09), which on a
// phone means directions arriving late, so they are not offered. Where a phone has a Premium or Enhanced voice
// for a language, that voice is used first instead (engine.js), the same rule for every language.

const HOST = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';

export const VOICES = [
  { id: 'en_US-lessac-medium', family: 'en-US', name: 'Lessac', note: 'woman', path: 'en/en_US/lessac/medium/en_US-lessac-medium', size: 63201294 },
  { id: 'en_US-ryan-medium', family: 'en-US', name: 'Ryan', note: 'man', path: 'en/en_US/ryan/medium/en_US-ryan-medium', size: 63221984 },
  { id: 'en_US-amy-medium', family: 'en-US', name: 'Amy', note: 'woman', path: 'en/en_US/amy/medium/en_US-amy-medium', size: 63221984 },
  { id: 'en_US-hfc_male-medium', family: 'en-US', name: 'HFC', note: 'man', path: 'en/en_US/hfc_male/medium/en_US-hfc_male-medium', size: 63221984 },
  { id: 'en_GB-cori-medium', family: 'en-GB', name: 'Cori', note: 'woman', path: 'en/en_GB/cori/medium/en_GB-cori-medium', size: 63221984 },
  { id: 'en_GB-alan-medium', family: 'en-GB', name: 'Alan', note: 'man', path: 'en/en_GB/alan/medium/en_GB-alan-medium', size: 63221984 },
  { id: 'en_GB-alba-medium', family: 'en-GB', name: 'Alba', note: 'woman, Scottish', path: 'en/en_GB/alba/medium/en_GB-alba-medium', size: 63221984 },
  { id: 'en_GB-northern_english_male-medium', family: 'en-GB', name: 'Northern', note: 'man, Northern English', path: 'en/en_GB/northern_english_male/medium/en_GB-northern_english_male-medium', size: 63221984 },
  { id: 'en_GB-jenny_dioco-medium', family: 'en-GB', name: 'Jenny', note: 'woman', path: 'en/en_GB/jenny_dioco/medium/en_GB-jenny_dioco-medium', size: 63221984 },
  { id: 'de_DE-thorsten-medium', family: 'de', name: 'Thorsten', note: 'man', path: 'de/de_DE/thorsten/medium/de_DE-thorsten-medium', size: 63221984 },
  { id: 'de_DE-kerstin-medium', family: 'de', name: 'Kerstin', note: 'woman', path: 'de/de_DE/kerstin/medium/de_DE-kerstin-medium', size: 63221984 },
  { id: 'fr_FR-siwis-medium', family: 'fr', name: 'Siwis', note: 'woman', path: 'fr/fr_FR/siwis/medium/fr_FR-siwis-medium', size: 63221984 },
  { id: 'fr_FR-tom-medium', family: 'fr', name: 'Tom', note: 'man', path: 'fr/fr_FR/tom/medium/fr_FR-tom-medium', size: 63511038 },
  { id: 'es_ES-davefx-medium', family: 'es', name: 'Davefx', note: 'man', path: 'es/es_ES/davefx/medium/es_ES-davefx-medium', size: 63221984 },
  { id: 'it_IT-paola-medium', family: 'it', name: 'Paola', note: 'woman', path: 'it/it_IT/paola/medium/it_IT-paola-medium', size: 63221984 },
  { id: 'nl_NL-pim-medium', family: 'nl', name: 'Pim', note: 'man', path: 'nl/nl_NL/pim/medium/nl_NL-pim-medium', size: 63221984 },
  { id: 'nl_NL-ronnie-medium', family: 'nl', name: 'Ronnie', note: 'man', path: 'nl/nl_NL/ronnie/medium/nl_NL-ronnie-medium', size: 63221984 },
  { id: 'pl_PL-darkman-medium', family: 'pl', name: 'Darkman', note: 'man', path: 'pl/pl_PL/darkman/medium/pl_PL-darkman-medium', size: 63221984 },
  { id: 'pl_PL-gosia-medium', family: 'pl', name: 'Gosia', note: 'woman', path: 'pl/pl_PL/gosia/medium/pl_PL-gosia-medium', size: 63221984 },
  { id: 'pl_PL-mc_speech-medium', family: 'pl', name: 'MC Speech', note: 'man', path: 'pl/pl_PL/mc_speech/medium/pl_PL-mc_speech-medium', size: 63221984 },
  { id: 'cs_CZ-jirka-medium', family: 'cs', name: 'Jirka', note: 'man', path: 'cs/cs_CZ/jirka/medium/cs_CZ-jirka-medium', size: 63221984 },
  { id: 'cs_CZ-kasandra-medium', family: 'cs', name: 'Kasandra', note: 'woman', path: 'cs/cs_CZ/kasandra/medium/cs_CZ-kasandra-medium', size: 63511038 },
  { id: 'pt_PT-tugão-medium', family: 'pt', name: 'Tugão', note: 'man', path: 'pt/pt_PT/tugão/medium/pt_PT-tugão-medium', size: 63221984 },
];

// Voice language (from voice.js) -> the family of voices that speaks it. Every language has one.
const FAMILY = {
  'en-US': 'en-US', 'en-GB': 'en-GB', 'de-DE': 'de', 'fr-FR': 'fr',
  'es-ES': 'es', 'it-IT': 'it', 'nl-NL': 'nl', 'pl-PL': 'pl', 'cs-CZ': 'cs', 'pt-PT': 'pt',
};
// The speech tag that goes with a family, to look for phone voices.
export const TAG_OF = { 'en-US': 'en-US', 'en-GB': 'en-GB', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', it: 'it-IT', nl: 'nl-NL', pl: 'pl-PL', cs: 'cs-CZ', pt: 'pt-PT' };
export const familyOf = (langId) => FAMILY[langId] || null;
export const voicesOf = (family) => VOICES.filter((v) => v.family === family);
export const defaultVoice = (family) => voicesOf(family)[0] || null;
export const byId = (id) => VOICES.find((v) => v.id === id) || null;
export const urlsOf = (v) => ({ modelUrl: `${HOST}${encodeURI(v.path)}.onnx`, configUrl: `${HOST}${encodeURI(v.path)}.onnx.json` });
export const mb = (bytes) => Math.round(bytes / 1e6) + ' MB';
