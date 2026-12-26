// What the page may load and where it may send something (the policy in index.html): strict, and with everything the app needs.
// And what is published: only the app, not everything that lies in the repository.
//   node tests/page.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const page = read('index.html');
const rules = Object.fromEntries(page.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)[1].split(';').map((r) => r.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));

// Scripts: only our own files, and the one in the page, named by its checksum
const inline = [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)].filter((m) => !/\bsrc=/i.test(m[1])).map((m) => `'sha256-${createHash('sha256').update(m[2]).digest('base64')}'`);
assert.deepEqual(rules['script-src'], ["'self'", "'wasm-unsafe-eval'", ...inline], 'the script in index.html changed: its new checksum belongs into script-src');
for (const [k, v] of Object.entries(rules)) assert.ok(!v.some((x) => /unsafe-eval'/.test(x) && x !== "'wasm-unsafe-eval'" || /^(\*|https?:|wss?:)$/.test(x)), `${k} lets everything through`);
for (const k of ['object-src', 'base-uri', 'form-action', 'frame-src']) assert.deepEqual(rules[k], ["'none'"], k);
assert.deepEqual(rules['default-src'], ["'self'"]);
assert.ok(page.indexOf('Content-Security-Policy') < page.search(/<(script|link|style)\b/), 'the rules come first: they do not hold for what stands before them');

// Such things would not run any more, so the code must not have them
const files = ['index.html', ...['js', 'js/party', 'js/neural', 'js/nav', 'js/rally', 'js/lang'].flatMap((d) => fs.readdirSync(new URL('../' + d, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`))];
for (const f of files) {
  const s = read(f);
  assert.doesNotMatch(s, /<[a-z][^>`]*\son(click|error|load|input|change|submit|touch\w*|pointer\w*)=/i, `${f}: a script inside an attribute`);
  assert.doesNotMatch(s, /javascript:/i, `${f}: a javascript: address`);
  assert.doesNotMatch(s, /createElement\(['"](style|iframe|object|embed)['"]\)|<style|<iframe|\beval\(|new Function\(/i, `${f}: refused by the rules in index.html`);
}

// Every service the app talks to
globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
const { CONFIG } = await import('../js/config.js');
const { VOICES, filesOf } = await import('../js/neural/catalog.js');
const may = (kind, url) => { const u = new URL(url.replace(/[{}]/g, '')); return rules[kind].some((r) => { const m = /^(https|wss):\/\/(\*\.)?(.+)$/.exec(r); return m && u.protocol === m[1] + ':' && (m[2] ? u.hostname.endsWith('.' + m[3]) : u.hostname === m[3]); }); };
const services = [CONFIG.supabase.url, CONFIG.supabase.url.replace('https', 'wss'), CONFIG.tiles, CONFIG.glyphs, CONFIG.sprite, CONFIG.satellite.tiles, CONFIG.geocoder, ...Object.values(CONFIG.osrm), CONFIG.transit, CONFIG.overpass, ...CONFIG.overpassFallback, ...filesOf(VOICES[0]).model.urls];
const terrain = read('js/rally/elevation.js').match(/https:\/\/[^`'"]+/)[0], hill = read('js/style.js').match(/https:\/\/s3[^`'"]+/)[0];
for (const url of [...services, terrain, hill]) assert.ok(may('connect-src', url), `${url} is not allowed by connect-src`);
for (const url of [CONFIG.sprite, CONFIG.tiles, CONFIG.satellite.tiles, hill]) assert.ok(may('img-src', url), `${url} is not allowed by img-src`);
// and nobody else
const hosts = new Set([...services, terrain, hill].map((u) => new URL(u.replace(/[{}]/g, '')).hostname));
for (const r of [...rules['connect-src'], ...rules['img-src']].filter((x) => x.includes('//'))) { const h = r.replace(/^\w+:\/\//, ''); assert.ok(h.startsWith('*.') ? /^\*\.(huggingface\.co|hf\.co|overpass-api\.de)$/.test(h) : hosts.has(h), `${r}: nothing in the app uses it`); }
assert.match(page, /<meta name="referrer" content="strict-origin-when-cross-origin">/);

// What goes out (.github/workflows/pages.yml): everything the app needs, and nothing new by accident
const work = read('.github/workflows/pages.yml'), out = work.match(/cp -r ([\w. -]+) _site\/\n/)[1].split(' '), stays = (f) => /^\.|\.md$/.test(f) || ['docs', 'supabase', 'tests', 'tools', 'speed-index', 'node_modules'].includes(f);
for (const f of fs.readdirSync(new URL('..', import.meta.url))) assert.ok(out.includes(f) !== stays(f), `${f}: does the app need it? Then it belongs into "Assemble the site" in pages.yml, otherwise into the list in this test`);
const used = [...read('sw.js').match(/const SHELL = \[([^\]]*)\]/)[1].matchAll(/'([\w-][\w.-]*)[^']*'/g), ...page.matchAll(/(?:href|src)="([\w-][\w.-]*)[/"]/g)].map((m) => m[1]);
assert.ok(used.length > 50, String(used.length));
for (const f of new Set(used)) assert.ok(out.includes(f), `${f} is not published`);
// Every step from elsewhere is named by its commit, and no workflow may do more than it needs
for (const f of fs.readdirSync(new URL('../.github/workflows', import.meta.url))) {
  const y = read('.github/workflows/' + f);
  for (const [, what] of y.matchAll(/uses: +(\S+)/g)) assert.match(what, /^(\.\/|[\w./-]+@[0-9a-f]{40}$)/, `${f}: ${what} can change without anybody noticing`);
  assert.match(y, /^permissions:\n  contents: read\n(?! )/m, `${f}: starts with reading only`);
  assert.doesNotMatch(y, /pull_request_target|secrets\./, f);
  for (const [, body] of y.matchAll(/run: \|\n((?: {8,}.*\n|\n)+)/g)) assert.doesNotMatch(body, /\$\{\{/, `${f}: a value inside a script; hand it over with env`);
}
console.log('page: all passed');
