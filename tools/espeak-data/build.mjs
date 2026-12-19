// Rebuilds vendor/piper/piper_phonemize.data: the eSpeak NG data the in-browser phonemizer loads, trimmed
// to the languages Waybound speaks. The full package (about 18 MB, every eSpeak language) comes from the
// piper-wasm npm package, whose piper_phonemize.wasm is byte-identical to the one in vendor/piper.
//
//   npm pack piper-wasm@1.0.0 && tar xzf piper-wasm-1.0.0.tgz
//   node tools/espeak-data/build.mjs package/build
//
// Keeps every file the current trimmed package has (voice definitions, phoneme tables, intonations), and
// the pronunciation dictionaries listed in DICTS. To add a language, add its eSpeak dictionary here.
import fs from 'node:fs';
import path from 'node:path';

const DICTS = ['cs', 'de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt'];
const VENDOR = new URL('../../vendor/piper/', import.meta.url).pathname;
const src = process.argv[2];
if (!src) { console.error('usage: node tools/espeak-data/build.mjs <piper-wasm package build dir>'); process.exit(1); }

const META = /loadPackage\((\{"files":.*?"remote_package_size":\d+\})\)/s;
const read = (dir) => {
  const js = fs.readFileSync(path.join(dir, 'piper_phonemize.js'), 'utf8');
  const m = js.match(META);
  if (!m) throw new Error('no package metadata in ' + dir);
  return { js, meta: JSON.parse(m[1]), data: fs.readFileSync(path.join(dir, 'piper_phonemize.data')) };
};
const full = read(src), mine = read(VENDOR);
if (!fs.readFileSync(path.join(src, 'piper_phonemize.wasm')).equals(fs.readFileSync(path.join(VENDOR, 'piper_phonemize.wasm')))) {
  throw new Error('the source package was built from a different eSpeak: its data would not match the wasm');
}
const isDict = (f) => /_dict$/.test(f);
const want = new Set(mine.meta.files.map((f) => f.filename).filter((f) => !isDict(f)));
for (const d of DICTS) want.add(`/espeak-ng-data/${d}_dict`);

const files = [], chunks = [];
let at = 0;
for (const f of full.meta.files) {
  if (!want.has(f.filename)) continue;
  const bytes = full.data.subarray(f.start, f.end);
  files.push({ ...f, start: at, end: at + bytes.length });
  chunks.push(bytes); at += bytes.length;
  want.delete(f.filename);
}
if (want.size) throw new Error('missing in the source package: ' + [...want].join(', '));
const meta = { ...mine.meta, files, remote_package_size: at };
fs.writeFileSync(path.join(VENDOR, 'piper_phonemize.data'), Buffer.concat(chunks));
fs.writeFileSync(path.join(VENDOR, 'piper_phonemize.js'), mine.js.replace(META, () => `loadPackage(${JSON.stringify(meta)})`));
console.log(`${files.length} files, ${(at / 1e6).toFixed(2)} MB, dictionaries: ${DICTS.join(' ')}`);
