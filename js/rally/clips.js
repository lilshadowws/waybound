// The co-driver's voice: every pace note there is, spoken once by one natural English voice and shipped
// with the app (sounds/, made by tools/pace-voice/). A call is put together from whole notes, "left four
// tightens two", never from single words, so each note keeps its own melody. Every note exists in two
// readings, one that goes on (the voice stays up) and one that ends the sentence (it falls), and also
// with "into" and "and" in front.
//
// One file: 4 bytes length, an index, then one small MP3 per clip. It is fetched when pace notes are used
// for the first time and kept for good (sw.js), so it works without a connection.

export const PACK = 'sounds/pace-en-v1.bin';

const DIGITS = new Set([50, 70, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000]);
// Pauses in front of a clip, in seconds. The one before the distance is long: "right four ... fifty" must
// not become "four fifty".
export const PAUSE = { lead: 0.13, link: 0.09, more: 0.05, distance: 0.3 };

function core(n) {
  const d = n.dir || '', m = n.mods || {};
  switch (n.kind) {
    case 'corner': return `${d}${n.grade}${typeof m.tightens === 'number' ? `t${m.tightens}` : typeof m.opens === 'number' ? `o${m.opens}` : ''}`;
    case 'hairpin': case 'square': case 'kink': case 'keep': case 'exit': return n.kind + d;
    case 'chicane': return `chicane${d}${n.dir2}${n.grade <= 6 ? n.grade : ''}`;
    case 'roundabout': return `roundabout${n.exit || d}`;
    case 'crest': case 'dip': return (m.big ? 'big' : '') + n.kind;
    default: return n.kind;
  }
}

// A call as the clips to play one after another: [{ key, pause }]. A key ends in "~" (goes on) or "." (ends).
export function callClips(call) {
  const out = [], add = (key, pause) => out.push({ key, pause: out.length ? pause : 0 });
  const first = call.notes[0].note.mods || {};
  if (call.brake) add('brake', PAUSE.lead); else if (first.caution) add('caution', PAUSE.lead);
  call.notes.forEach(({ note, link }, i) => {
    const m = note.mods || {};
    let to = i ? (link === 'into' ? 'into ' : 'and ') : '';
    let pause = i ? PAUSE.link : PAUSE.lead;
    if (m.junction && note.kind !== 'tjunction') { add(to + (m.tjunction ? 'tjunction' : 'junction'), pause); to = ''; pause = PAUSE.lead; }
    add(to + core(note), pause);
    if (m.maybe) add('maybe', PAUSE.more);
    if (m.veryLong) add('verylong', PAUSE.more); else if (m.long) add('long', PAUSE.more);
    if (m.overCrest) add('overcrest', PAUSE.more);
  });
  out.forEach((c, i) => { c.key += i === out.length - 1 && !call.distAfter ? '.' : '~'; });
  if (call.distAfter) { if (!DIGITS.has(call.distAfter)) return null; add(`${call.distAfter}.`, PAUSE.distance); }
  return out;
}

// Reads the file: { index: Map key -> [offset, bytes, lead, seconds], data }
export function readPack(buf) {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  return { level: head.level, index: new Map(Object.entries(head.clips)), data: 4 + n };
}

// Where a sound starts, whatever silence the browser's MP3 decoder has put in front of it.
export function onset(x, level) {
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) >= level) return i;
  return 0;
}

export function createPaceVoice({ mixer, load = () => fetch(PACK).then((r) => { if (!r.ok) throw new Error(`${PACK}: ${r.status}`); return r.arrayBuffer(); }), win = globalThis } = {}) {
  const Offline = win.OfflineAudioContext || win.webkitOfflineAudioContext;
  let pack = null, loading = null, failedAt = 0, ctx = null;
  const clips = new Map(); // key -> Promise<{ pcm, rate }>, the last hundred or so
  const calls = new Map(); // id -> Promise<clip>, the last few

  // Fetches the voice. Fine to call often: once it is here nothing happens, after a failure it waits a while.
  function warm() {
    if (pack) return Promise.resolve(true);
    if (loading) return loading;
    if (!Offline || Date.now() - failedAt < 20000) return Promise.resolve(false);
    loading = Promise.resolve().then(load).then((buf) => { pack = { ...readPack(buf), buf }; return true; })
      .catch((e) => { failedAt = Date.now(); console.warn('Pace note voice:', e.message); return false; })
      .finally(() => { loading = null; });
    return loading;
  }

  function decode(buf) {
    // the callback form, for older Safari
    ctx = ctx || new Offline(1, 1, 44100);
    return new Promise((ok, no) => { const p = ctx.decodeAudioData(buf, ok, no); if (p && p.catch) p.catch(no); });
  }
  function clip(key) {
    if (clips.has(key)) { const p = clips.get(key); clips.delete(key); clips.set(key, p); return p; }
    const e = pack.index.get(key);
    const p = !e ? Promise.reject(new Error('no clip: ' + key)) : decode(pack.buf.slice(pack.data + e[0], pack.data + e[0] + e[1])).then((b) => {
      const x = b.getChannelData(0), rate = b.sampleRate;
      const from = Math.max(0, onset(x, pack.level) - Math.round(e[2] * rate));
      return { pcm: x.slice(from, from + Math.round(e[3] * rate)), rate };
    });
    clips.set(key, p);
    p.catch(() => clips.delete(key));
    if (clips.size > 100) clips.delete(clips.keys().next().value);
    return p;
  }
  const has = (call) => { const c = pack && callClips(call); return !!c && c.every((x) => pack.index.has(x.key)); };

  async function render(call) {
    if (!await warm()) throw new Error('voice not loaded');
    if (!has(call)) throw new Error('not in the library');
    const list = callClips(call), id = list.map((c) => c.key).join('|');
    if (calls.has(id)) return calls.get(id);
    const p = Promise.all(list.map((c) => clip(c.key))).then((parts) => {
      const rate = parts[0].rate, at = [];
      let n = 0;
      parts.forEach((c, i) => { n += Math.round(list[i].pause * rate); at.push(n); n += c.pcm.length; });
      const pcm = new Float32Array(n);
      parts.forEach((c, i) => pcm.set(c.pcm, at[i]));
      return { pcm, rate, duration: n / rate };
    });
    calls.set(id, p);
    p.catch(() => calls.delete(id));
    if (calls.size > 12) calls.delete(calls.keys().next().value);
    return p;
  }

  return {
    warm,
    get ready() { return !!pack; },
    // How long a call takes to say, in seconds (null while the voice is not here).
    seconds(call) { return has(call) ? callClips(call).reduce((s, c) => s + c.pause + pack.index.get(c.key)[3], 0) : null; },
    engine: {
      available: (item) => !!item.call && !!Offline && mixer.ready && (pack ? has(item.call) : !failedAt || Date.now() - failedAt >= 20000),
      prepare: (item) => render(item.call),
      prefetch: (item) => render(item.call),
      play: (c, hooks) => mixer.play(c.pcm, c.rate, hooks),
    },
  };
}
