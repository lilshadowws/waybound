// Runs the neural voice off the main thread: downloads voice files, turns text into phonemes
// (eSpeak NG) and then into audio (Piper voice model through ONNX Runtime). Plain script, not a module.
/* global importScripts, ort, createPiperPhonemize */
'use strict';

const BASE = new URL('../../', self.location.href).href; // the app's root
importScripts(BASE + 'vendor/ort/ort.wasm.min.js', BASE + 'vendor/piper/piper_phonemize.js');
let lib = null, list = null; // the phoneme rules and the list of voices, modules shared with the app and the tests
const phonemeLib = () => (lib || (lib = import(BASE + 'js/neural/phonemes.js')));
const catalog = () => (list || (list = import(BASE + 'js/neural/catalog.js')));

ort.env.wasm.numThreads = 1; // a static site cannot be cross-origin isolated, so no threads
ort.env.wasm.simd = true;
ort.env.wasm.proxy = false;
ort.env.wasm.wasmPaths = BASE + 'vendor/ort/';

const CACHE = 'wb-voices-v1';
const post = (msg, transfer) => self.postMessage(msg, transfer || []);

// ---- phonemes -------------------------------------------------------------
// The eSpeak build slows down and finally fails after a few dozen calls, so it is rebuilt now and then.
let phon = null, phonCalls = 0, phonOut = [];
async function phonModule() {
  if (phon && phonCalls < 30) return phon;
  phon = await createPiperPhonemize({
    print: (l) => phonOut.push(l),
    printErr: () => {},
    locateFile: (f) => BASE + 'vendor/piper/' + f,
  });
  phonCalls = 0;
  return phon;
}
async function rawPhonemes(espeakVoice, text) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const m = await phonModule();
      phonOut = [];
      phonCalls++;
      m.callMain(['-l', espeakVoice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
      return JSON.parse(phonOut.join('')).phonemes;
    } catch (e) {
      phon = null; // start over with a fresh instance
      if (attempt === 2) throw e;
    }
  }
  return [];
}

// ---- voice files ------------------------------------------------------------
async function cachedResponse(url) {
  const cache = await caches.open(CACHE);
  return cache.match(url);
}

// One file of a voice, from the first address that has it. Only the very file the list names is taken.
async function exact({ urls, sha256 }, read) {
  let res;
  for (const url of urls) { res = await fetch(url); if (res.ok && res.body) break; }
  if (!res.ok || !res.body) throw new Error('voice: HTTP ' + res.status);
  const bytes = await read(res);
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(sum, (b) => b.toString(16).padStart(2, '0')).join('') !== sha256) throw new Error('voice: not the file it should be');
  return bytes;
}

async function download(voice) {
  const cache = await caches.open(CACHE);
  const have = await cache.match(voice.modelUrl);
  const haveCfg = await cache.match(voice.configUrl);
  if (have && haveCfg) return;
  const { byId, filesOf } = await catalog();
  const { size } = byId(voice.id), { model, config } = filesOf(byId(voice.id));
  const cfg = await exact(config, (res) => res.arrayBuffer());
  const bytes = await exact(model, async (res) => {
    const all = new Uint8Array(size), reader = res.body.getReader();
    let loaded = 0, last = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (loaded + value.length > size) { reader.cancel().catch(() => {}); throw new Error('voice: more than it should be'); }
      all.set(value, loaded); loaded += value.length;
      const t = Date.now();
      if (t - last > 150) { last = t; post({ ev: 'progress', voice: voice.id, loaded, total: size }); }
    }
    if (loaded < size) throw new Error(`download incomplete (${loaded} of ${size} bytes)`);
    return all;
  });
  post({ ev: 'progress', voice: voice.id, loaded: size, total: size });
  await cache.put(voice.configUrl, new Response(cfg, { headers: { 'content-type': 'application/json' } }));
  await cache.put(voice.modelUrl, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } }));
}

// ---- loaded voice -------------------------------------------------------------
const KEEP_LOADED = 2; // the voice of the directions and that of the pace notes, when those speak another language
const loaded = new Map(); // id -> { id, session, config, adapt }, latest used last

async function load(voice) {
  const have = loaded.get(voice.id);
  if (have) { loaded.delete(voice.id); loaded.set(voice.id, have); return have; }
  // Requests run one after the other (see chain), so two loads never overlap.
  const [m, c] = await Promise.all([cachedResponse(voice.modelUrl), cachedResponse(voice.configUrl)]);
  if (!m || !c) throw new Error('voice is not downloaded');
  const config = await c.json();
  const bytes = new Uint8Array(await m.arrayBuffer());
  while (loaded.size >= KEEP_LOADED) await unload(loaded.keys().next().value);
  const session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  const v = { id: voice.id, session, config, adapt: !!(config.vowel_clusters && config.vowel_clusters.length) };
  loaded.set(voice.id, v);
  return v;
}
async function unload(id) {
  const v = loaded.get(id);
  loaded.delete(id);
  if (v) try { await v.session.release(); } catch { /* ignore */ }
}

// ---- speech ---------------------------------------------------------------------
async function speak(v, text) {
  const { session, config } = v;
  const map = config.phoneme_id_map;
  const P = await phonemeLib();
  const raw = await rawPhonemes(config.espeak.voice, text);
  // Voices made with the newer eSpeak (they list vowel_clusters) need the phonemes adapted; older ones take them as they are.
  const sentences = v.adapt ? P.phonemesFor(config.espeak.voice, raw, config.vowel_clusters) : P.sentences(raw);
  // German is spoken a little slower and with less random variation: at the model's own pace the articles and
  // endings blur together, which listeners found hard to follow (measured: fewer recogniser errors when slower).
  const inf = { ...(config.inference || {}), ...(/^de/.test(config.espeak.voice) ? { length_scale: 1.15, noise_scale: 0.4 } : {}) };
  const rate = config.audio.sample_rate;
  const parts = [];
  for (const s of sentences) {
    if (!s.some((p) => p.trim())) continue;
    const ids = P.toIds(s, map);
    const feeds = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids, (x) => BigInt(x)), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, inf.length_scale ?? 1, inf.noise_w ?? 0.8]), [3]),
    };
    if ((config.num_speakers || 1) > 1) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
    const out = await session.run(feeds);
    parts.push(out[session.outputNames[0]].data);
  }
  return { parts, rate };
}

// Requests run one after the other; a cancelled one that has not started is skipped.
const cancelled = new Set();
let chain = Promise.resolve();

self.onmessage = (e) => {
  const m = e.data;
  if (m.op === 'cancel') { cancelled.add(m.req); return; }
  chain = chain.then(() => handle(m)).catch(() => {});
};

async function handle(m) {
  try {
    if (m.op === 'download') {
      await download(m.voice);
      post({ ev: 'downloaded', voice: m.voice.id });
    } else if (m.op === 'remove') {
      const cache = await caches.open(CACHE);
      await cache.delete(m.voice.modelUrl); await cache.delete(m.voice.configUrl);
      await unload(m.voice.id);
      post({ ev: 'removed', voice: m.voice.id });
    } else if (m.op === 'has') {
      const [a, b] = await Promise.all([cachedResponse(m.voice.modelUrl), cachedResponse(m.voice.configUrl)]);
      post({ ev: 'has', voice: m.voice.id, req: m.req, has: !!(a && b) });
    } else if (m.op === 'load') {
      await load(m.voice);
      post({ ev: 'loaded', voice: m.voice.id, req: m.req, ready: [...loaded.keys()] });
    } else if (m.op === 'synth') {
      if (cancelled.delete(m.req)) { post({ ev: 'cancelled', req: m.req }); return; }
      const v = await load(m.voice);
      if (cancelled.delete(m.req)) { post({ ev: 'cancelled', req: m.req }); return; }
      const t0 = performance.now();
      const { parts, rate } = await speak(v, m.text);
      post({ ev: 'audio', req: m.req, parts, rate, ms: Math.round(performance.now() - t0) }, parts.map((p) => p.buffer));
    }
  } catch (err) {
    post({ ev: 'error', req: m.req, voice: m.voice && m.voice.id, op: m.op, message: String((err && err.message) || err) });
  }
}

post({ ev: 'ready' });
