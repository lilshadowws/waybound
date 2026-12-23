// The phone's own speech (speechSynthesis) as an engine for the speaker. Used when no neural voice is
// downloaded, while one is still loading, or when it fails. Nothing here queues: the speaker does that.
import { pickVoice, speechTag } from './voice.js';

// With a mixer, the page's audio session follows the speech (see ../audiomix.js).
//
// iPhone: Safari ignores speak() without a word (no error, no event) until the page has spoken once from
// a tap. A trip that starts by itself, or pace notes in drive mode, never does, so they stayed silent and
// each lost sentence held up the next. unlock(), called on every tap until it has worked, speaks an empty
// sentence; a sentence that is still ignored is given up quickly and reported through onBlocked.
export function createSystemVoice({ mixer = null, onBlocked = () => {} } = {}) {
  const apple = typeof navigator !== 'undefined' && /^Apple/.test(navigator.vendor || ''); // every browser on an iPhone
  const ok = typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
  let current = null;        // kept referenced while it speaks: Safari drops utterances nothing refers to
  let cancelledAt = 0;
  let unlocked = false;      // the browser has let us speak
  let silent = null;         // the empty sentence, kept referenced too

  return {
    available: () => ok,
    get unlocked() { return unlocked; },
    unlock() {
      if (!ok || !apple || unlocked || speechSynthesis.speaking || speechSynthesis.pending) return;
      const yes = () => { unlocked = true; silent = null; };
      silent = new SpeechSynthesisUtterance('');
      silent.volume = 0;
      silent.onstart = silent.onend = yes;
      try { speechSynthesis.speak(silent); } catch { /* the next tap tries again */ }
    },
    prepare(item) { return Promise.resolve({ text: item.text, lang: item.lang, duration: Math.max(1.5, item.text.length * 0.075) }); },
    play(clip, hooks) {
      let dead = false, timer = null, watch = null, started = false;
      const release = mixer ? mixer.hold() : () => {};
      const done = (fn, arg) => { if (dead) return; dead = true; clearTimeout(watch); release(); if (current === u) current = null; fn(arg); };
      const tag = speechTag(clip.lang);
      const voice = pickVoice(tag, speechSynthesis.getVoices());
      const u = new SpeechSynthesisUtterance(clip.text);
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang : tag.split('-')[0];
      u.rate = 1; u.pitch = 1; u.volume = 1;
      u.onstart = () => { started = true; unlocked = true; };
      u.onend = () => done(hooks.onEnd);
      u.onerror = (e) => (e && (e.error === 'interrupted' || e.error === 'canceled') ? done(hooks.onEnd) : done(hooks.onError, new Error((e && e.error) || 'speech failed')));
      current = u;
      const go = () => { if (dead) return; if (speechSynthesis.paused) speechSynthesis.resume(); speechSynthesis.speak(u);
        watch = setTimeout(() => {
          if (dead || started || speechSynthesis.speaking || speechSynthesis.pending) return;
          done(hooks.onError, new Error('speech is blocked until a tap'));
          onBlocked();
        }, 1200);
      };
      // Safari ignores a speak() that comes right after a cancel()
      const wait = 180 - (Date.now() - cancelledAt);
      if (wait > 0) timer = setTimeout(go, wait); else go();
      return {
        stop() {
          if (!dead) release();
          dead = true; clearTimeout(timer); clearTimeout(watch);
          u.onstart = u.onend = u.onerror = null;
          try { speechSynthesis.cancel(); cancelledAt = Date.now(); } catch { /* ignore */ }
          if (current === u) current = null;
        },
      };
    },
  };
}
