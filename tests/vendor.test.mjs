// The outside code in vendor/ is exactly what tools/vendor/build.mjs made of the originals: nothing changed by hand, nothing slipped in.
//   node tests/vendor.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';

const root = new URL('../', import.meta.url), read = (f) => fs.readFileSync(new URL(f, root));
const sums = JSON.parse(read('tools/vendor/checksums.json')), { dependencies: want } = JSON.parse(read('tools/vendor/package.json')), lock = JSON.parse(read('tools/vendor/package-lock.json'));
const files = fs.readdirSync(new URL('vendor/', root), { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => fs.statSync(new URL('vendor/' + f, root)).isFile()).sort();
assert.deepEqual(files, Object.keys(sums).sort(), 'files in vendor/ and in tools/vendor/checksums.json');
for (const f of files) assert.equal(createHash('sha256').update(read('vendor/' + f)).digest('hex'), sums[f], `vendor/${f} was changed: see tools/vendor/build.mjs`);

// The versions the package list names are those in the files, and each is one exact version with a checksum
for (const [name, v] of Object.entries(want)) {
  assert.match(v, /^\d+\.\d+\.\d+$/, name); assert.equal(lock.packages['node_modules/' + name].version, v, name);
}
for (const [name, p] of Object.entries(lock.packages)) if (name) assert.ok(/^https:\/\/registry\.npmjs\.org\//.test(p.resolved) && /^sha512-/.test(p.integrity), name);
const says = (f, text) => assert.ok(read('vendor/' + f).subarray(0, 400).toString().includes(text), `${f} is not ${text}`);
says('maplibre-gl.js', `/v${want['maplibre-gl']}/`); says('earcut.js', `earcut ${want.earcut},`); says('supabase/supabase.js', `supabase-js ${want['@supabase/supabase-js']},`); says('ort/ort.wasm.min.js', `v${want['onnxruntime-web']}`);
console.log('vendor: all passed');
