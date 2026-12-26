// The neural voices on offer: Piper voices (MIT licensed software) from the rhasspy/piper-voices collection.
// Every one was checked to speak the navigation phrases of its language correctly (see tests/phonemes.test.mjs)
// and to be understood by a speech recogniser. The first voice of a language is its default.
//
// Quality tier: "medium" for every language. Piper's "high" models (English, German, Italian only) took 6 to 8
// times as long to speak a sentence (real-time factor about 0.6 on one desktop core, against 0.09), which on a
// phone means directions arriving late, so they are not offered. Where a phone has a Premium or Enhanced voice
// for a language, that voice is used first instead (engine.js), the same rule for every language.

const HOST = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/'; // also the names under which phones keep their voices
// The collection changes nearly every day. A voice comes from this state of it, and has to be, byte by byte, the file named in SHA256.
const STATE = '6992629d6fdfcf57cbf19cae34e747a532a390f6';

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

// The voice and its settings (SHA-256). A phone refuses any other file, so nobody can slip it a changed one.
const SHA256 = {
  'en_US-lessac-medium': ['5efe09e69902187827af646e1a6e9d269dee769f9877d17b16b1b46eeaaf019f', 'efe19c417bed055f2d69908248c6ba650fa135bc868b0e6abb3da181dab690a0'],
  'en_US-ryan-medium': ['33b53106e049f68a51f014e4fa10bf5a04e0f7d6668692dc05228cc4554c1d71', 'd29061675e660113d51f81650e922134d94cab750271f9ce2bcb05121f925a60'],
  'en_US-amy-medium': ['cf9ccdec59f05adee47173f6fb4d89e8b0c5f30c178748d2572fe4efd1d2724c', '27490c2197e3e7b566b051fc0b1dae21200e72b44c209731419effdbbe0789e5'],
  'en_US-hfc_male-medium': ['e5c439ef26fa3a230a307f5dd96521ccfb9de16ea3796016920e6c7a624ef542', '1212ae4c83758e9479a63f71b6e408827990f643e0febcc11d408c664c66ffad'],
  'en_GB-cori-medium': ['2e0a55e140de672aa19b182602b407607bd2e6c35fc6020c0b1516053c02e995', '7204f5ead17759278419129290e51ebb414f09f7ac6cd0e567532592956bbbac'],
  'en_GB-alan-medium': ['149984ff0aedb53d9d5a0051f5ce5d0532bca5237d7a8f16ec624d4d98904dd1', '7031e69a78c5341023de991664157704abc5c2e1e8068cdf0e91c7338fcfe685'],
  'en_GB-alba-medium': ['1f9da809b6da1ef4190bb5dd6cce4f4af803274539e9cf9e0693085150bac3d7', 'ed4b1f015a8aae5eb26d4bdeed7b712c660f5698a0dd954aa6df9c8be60b900b'],
  'en_GB-northern_english_male-medium': ['41199d55776c142c151e018cf77bea80ca5f01b7b834f81cd781df5b751bf2fb', '0159d481609238e47e31114496d004b86d7b49d1f95a81adfb6e5ff758d99013'],
  'en_GB-jenny_dioco-medium': ['62ba183a504cfcd8816ec1b50ee856ed318ccc9dd22fd0bedd7d839c95dfa20e', '2d28804145e37cf6b277d17417769a2c84f6e4157273678dfe495240cc6e00e9'],
  'de_DE-thorsten-medium': ['fd270eb3d1ebf91d763f8a0f949b1b1bebdfefaea18c3aaf8577dd34536e064f', 'e5bb7410dcbbcc0be6f4544f6bc66612b315ab5cb3099ec44bb46d860bc7cca9'],
  'de_DE-kerstin-medium': ['c56d70475fb99248a20e60dafbcd107475e60d7e01deec18ba65201d288d015d', 'cf620f4fa16400f7e49d16b08fda3979d50f12d245870c0657e3b2e7ebf05081'],
  'fr_FR-siwis-medium': ['b1d946fd68d0347155fa59bce0a018924abbef3c1561181db45ca463d83963ef', '3b3efdbcdcae930c40d8255527170ec5c87bf05e510b67f53d75fd028df40f43'],
  'fr_FR-tom-medium': ['bf65074ccdeeeeaa832e75edb1c0a513c01c9a972bdf085ff8a6e71ea234fd41', '2f7f885ad5a0aad802e3cc24e4f57239febdcb142b4876de5d238094674361cc'],
  'es_ES-davefx-medium': ['d2c9224e122321aac3c33343957fff4d0f465226cb74c66b0f520ca3f8c0dd07', '7d82d069eccca0f87963bd23c33166fe1ef6d24a6b231543931bfe692397f256'],
  'it_IT-paola-medium': ['f9b8658aa8c01f8280aa88488f6e7643a639b6225a81514c40440a01f6364a20', '10e46e8534dd2d4051f1534ba6542f189f854454acea44a6d45ff464a83260fa'],
  'nl_NL-pim-medium': ['1e1ed370c3b60ca734e525bdcd1f05f71b42bfb0a15693f1e89c012d72052d2a', 'eaf09475a6b62191e2f3045202d63b9eb77d5f9769cf2de2f12d4d3c046bf3ac'],
  'nl_NL-ronnie-medium': ['c6b69203247c9ff9aaadf59ec51147fffb16bb2c2892eb92d5b75d2f9d096622', 'bc75a8810d25fe8e12f44b70f5964913ab7ffbc253cf342d82ed8f112cc527b8'],
  'pl_PL-darkman-medium': ['cf757ee307e3a7c23d5d8f69934deab51683d01c1c6be376d3e13146020f1530', '1208a7d257daba8d0a421e9f55ec8210db009d785cd4f7e0b0c9936b3168f1a0'],
  'pl_PL-gosia-medium': ['d322ded1f1daffeab41bbacd43d6f62ac83a4a5d4d63a297aa39f345f506b358', 'f0cc2f4f53d60274a79bf6ec9d8d17c02e188ae3c7cc170f6d308a97526c351b'],
  'pl_PL-mc_speech-medium': ['4c926111b26753c1b0804bebc239ab490e9d5a16d1b1f5b6aed291cd884e370a', '1271c137539ca544acb94d66cea23430b54be8011ce3fba41cff5c8dbed82a16'],
  'cs_CZ-jirka-medium': ['9bc0b76bb8f26e1d542bf7ed2ce8a6c764605a5f6edcc7663bd637d0b684c5d9', '0f3e02a631b1c17b4d6bb2fda7f113d5d52788c6494884f4e376b4b6f50cea1e'],
  'cs_CZ-kasandra-medium': ['09d08aa23691ed2d53fb3db242cfe82b189adf9c1812dd5fe928b5789ed76df7', '5039f9e49def4f4f8438db031868800a13bf4c6246b62afdb0947f4c5478770e'],
  'pt_PT-tugão-medium': ['f90d87efaa88ba0d24018f7e74a0ea3feeddeb407bf46332322a3824e9451219', '511b014b3baeeb7dabc0c96b35ebdc1a039e9436f6912ec94cd85e6a7a6a533e'],
};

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
// Where a voice comes from: its fixed state, or, should the collection ever drop that, wherever the same file is now.
export function filesOf(v) {
  const from = (end) => [HOST.replace('/main/', `/${STATE}/`), HOST].map((h) => h + encodeURI(v.path) + end);
  return { model: { urls: from('.onnx'), sha256: SHA256[v.id][0] }, config: { urls: from('.onnx.json'), sha256: SHA256[v.id][1] } };
}
export const mb = (bytes) => Math.round(bytes / 1e6) + ' MB';
