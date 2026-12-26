// The outside code in vendor/: which package each file comes from, and whether it is still exactly that.
//
//   cd tools/vendor && npm ci --ignore-scripts    the originals from npm, checked against package-lock.json; runs none of their scripts
//   node build.mjs                                compares every file in vendor/ with what the originals give
//   node build.mjs --write                        writes vendor/ and checksums.json anew (after changing a version in package.json)
//   npm audit                                     known security holes in these versions
//
// tests/vendor.test.mjs compares vendor/ with checksums.json, which needs no connection.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { patch } from './maplibre.mjs';

const here = import.meta.dirname, vendor = path.join(here, '../../vendor');
const get = (pkg, file) => fs.readFileSync(path.join(here, 'node_modules', pkg, file));
const version = (pkg) => JSON.parse(get(pkg, 'package.json')).version;

const FONTS = { 'barlow-condensed': 700, cinzel: 700, 'exo-2': 600, fredoka: 600, nunito: 800, oxanium: 700, rye: 400, vollkorn: 700 };
// eSpeak NG turns text into phonemes. Its data has the pronunciation of every language it knows (18 MB); Waybound takes those
// it speaks, and everything that is not a pronunciation (voices, phoneme tables, intonations). A new language: add it here.
const SPOKEN = ['cs', 'de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt'];

function phonemizer() {
  const js = get('@diffusionstudio/piper-wasm', 'build/piper_phonemize.js').toString(), all = get('@diffusionstudio/piper-wasm', 'build/piper_phonemize.data');
  const list = /loadPackage\((\{"files":.*?"remote_package_size":\d+\})\)/s, meta = JSON.parse(js.match(list)[1]), parts = [];
  let at = 0;
  const files = meta.files.filter((f) => !f.filename.endsWith('_dict') || SPOKEN.some((l) => f.filename.endsWith(`/${l}_dict`))).map((f) => {
    parts.push(all.subarray(f.start, f.end));
    return { ...f, start: at, end: at += f.end - f.start };
  });
  return { js: js.replace(list, () => `loadPackage(${JSON.stringify({ ...meta, files, remote_package_size: at })})`), data: Buffer.concat(parts) };
}
function supabase() { // the client alone, as one module
  const { outputFiles } = buildSync({ stdin: { contents: 'export { createClient } from "@supabase/supabase-js";', resolveDir: here }, bundle: true, minify: true, format: 'esm', target: 'es2020', write: false });
  return `/*! @supabase/supabase-js ${version('@supabase/supabase-js')}, MIT licence, https://github.com/supabase/supabase-js (bundled with esbuild: createClient only) */\n${outputFiles[0].text}`;
}
function made() {
  const voice = phonemizer(), out = {
    'maplibre-gl.js': patch(get('maplibre-gl', 'dist/maplibre-gl.js').toString()),
    'maplibre-gl.css': get('maplibre-gl', 'dist/maplibre-gl.css'),
    'MAPLIBRE-LICENSE.txt': get('maplibre-gl', 'LICENSE.txt'),
    'earcut.js': `// earcut ${version('earcut')}, ISC License, Copyright (c) Mapbox. https://github.com/mapbox/earcut\n${get('earcut', 'src/earcut.js')}`,
    'supabase/supabase.js': supabase(),
    'ort/ort.wasm.min.js': get('onnxruntime-web', 'dist/ort.wasm.min.js'),
    'ort/ort-wasm-simd.wasm': get('onnxruntime-web', 'dist/ort-wasm-simd.wasm'),
    'piper/piper_phonemize.js': voice.js,
    'piper/piper_phonemize.data': voice.data,
    'piper/piper_phonemize.wasm': get('@diffusionstudio/piper-wasm', 'build/piper_phonemize.wasm'),
  };
  for (const [font, weight] of Object.entries(FONTS)) {
    out[`fonts/${font}-LICENSE.txt`] = get('@fontsource/' + font, 'LICENSE');
    for (const part of ['latin', 'latin-ext']) out[`fonts/${font}-${part}-${weight}.woff2`] = get('@fontsource/' + font, `files/${font}-${part}-${weight}-normal.woff2`);
  }
  return out;
}

const out = made(), files = Object.keys(out).sort(), write = process.argv.includes('--write');
let wrong = 0;
for (const f of files) {
  const file = path.join(vendor, f), have = fs.existsSync(file) ? fs.readFileSync(file) : null;
  if (have?.equals(Buffer.from(out[f]))) continue;
  if (write) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, out[f]); console.log('written  ' + f); } else { wrong++; console.log(`${have ? 'CHANGED' : 'MISSING'}  ${f}`); }
}
for (const f of fs.readdirSync(vendor, { recursive: true }).map((x) => x.replaceAll('\\', '/'))) if (!out[f] && fs.statSync(path.join(vendor, f)).isFile()) { wrong++; console.log('UNKNOWN  ' + f); }
if (write) fs.writeFileSync(path.join(here, 'checksums.json'), JSON.stringify(Object.fromEntries(files.map((f) => [f, createHash('sha256').update(out[f]).digest('hex')])), null, 2) + '\n');
console.log(wrong ? `${wrong} files are not what the originals give` : `${files.length} files, all as in the originals`);
process.exit(wrong ? 1 : 0);
