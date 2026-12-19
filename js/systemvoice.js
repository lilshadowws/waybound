// The phone's own speech (speechSynthesis) as an engine for the speaker. Used when no neural voice is
// downloaded, while one is still loading, or when it fails. Nothing here queues: the speaker does that.
import { pickVoice, speechTag } from './voice.js';

// With a mixer, the page's audio session follows the speech (see ../audiomix.js).
export function createSystemVoice({ mixer = null } = {}) {
  const ok = typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
  let current = null;        // kept referenced while it speaks: Safari drops utterances nothing refers to
  let cancelledAt = 0;

  return {
    available: () => ok,
    prepare(item) { return Promise.resolve({ text: item.text, lang: item.lang, duration: Math.max(1.5, item.text.length * 0.075) }); },
    play(clip, hooks) {
      let dead = false, timer = null;
      const release = mixer ? mixer.hold() : () => {};
      const done = (fn, arg) => { if (dead) return; dead = true; release(); if (current === u) current = null; fn(arg); };
      const tag = speechTag(clip.lang);
      const voice = pickVoice(tag, speechSynthesis.getVoices());
      const u = new SpeechSynthesisUtterance(clip.text);
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang : tag.split('-')[0];
      u.rate = 1; u.pitch = 1; u.volume = 1;
      u.onend = () => done(hooks.onEnd);
      u.onerror = (e) => (e && (e.error === 'interrupted' || e.error === 'canceled') ? done(hooks.onEnd) : done(hooks.onError, new Error((e && e.error) || 'speech failed')));
      current = u;
      const go = () => { if (dead) return; if (speechSynthesis.paused) speechSynthesis.resume(); speechSynthesis.speak(u); };
      // Safari ignores a speak() that comes right after a cancel()
      const wait = 180 - (Date.now() - cancelledAt);
      if (wait > 0) timer = setTimeout(go, wait); else go();
      return {
        stop() {
          if (!dead) release();
          dead = true; clearTimeout(timer);
          u.onend = u.onerror = null;
          try { speechSynthesis.cancel(); cancelledAt = Date.now(); } catch { /* ignore */ }
          if (current === u) current = null;
        },
      };
    },
  };
}
