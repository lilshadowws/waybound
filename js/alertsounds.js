// The app's own sounds: three to choose from for speed traps, and a low one for "too fast".
//
// Made from what research on warning sounds agrees on (Patterson 1989 "Guidelines for the design of
// auditory warning sounds"; FHWA-RD-03-065 chapter 6; Marshall, Lee and Austria 2007 on annoyance in cars):
//  - rounded onsets, around 20 ms: a sound that is at full level within 10 ms startles;
//  - a short burst with its own rhythm, half a second to two seconds, the first note softer than the rest;
//  - a pitch between 150 and 1000 Hz with four or more harmonics spread above it, so that road noise and
//    music cannot cover all of them, and a phone's small speaker still carries it;
//  - harmonic tones, which sound less alarming than random mixtures, and never pressed into distortion.
// Every note is a sum of sines that fade at their own pace, the high ones first, as in a struck bar or
// bell, with a little room around it. Nothing is clipped. `partials`: multiple of the pitch, level, fade in
// seconds. `phase`: where each sine starts, chosen so that their peaks do not meet, which leaves room to be louder.

const SOUNDS = {
  // two soft taps and a ringing bell, a fourth higher
  bell: {
    notes: [[783.99, 0, 0.7], [783.99, 0.17, 0.85], [1046.5, 0.34, 1]],
    partials: [[1, 1, 0.7], [2, 0.6, 0.6], [3, 0.42, 0.42], [4, 0.22, 0.28], [5.4, 0.06, 0.1]], phase: [0, 5.9, 0.48, 5.38, 1.38],
    attack: 0.03, length: 1.3, warm: 0.0012, room: 0.16,
  },
  // wooden bars, running up a chord
  marimba: {
    notes: [[523.25, 0, 0.7], [659.25, 0.12, 0.8], [783.99, 0.24, 0.9], [1046.5, 0.42, 1]],
    partials: [[1, 1, 0.42], [2, 0.42, 0.34], [3, 0.28, 0.22], [4, 0.42, 0.13], [9.2, 0.03, 0.03]], phase: [0, 3.97, 4.96, 4.86, 1.16],
    attack: 0.026, length: 0.8, warm: 0.0008, room: 0.14,
  },
  // two round tones that swell instead of being struck, as in newer cars
  soft: {
    notes: [[659.25, 0, 0.8], [987.77, 0.27, 1]],
    partials: [[1, 1, 0.5], [2, 0.6, 0.48], [3, 0.36, 0.42], [4, 0.2, 0.34], [5, 0.1, 0.26]], phase: [0, 1.14, 6.03, 1.65, 1.63],
    attack: 0.045, hold: 0.12, length: 1.1, warm: 0.0016, room: 0.18,
  },
  // too fast: twice the same low note, not to be mistaken for a trap
  over: {
    notes: [[440, 0, 0.85], [440, 0.24, 1]],
    partials: [[1, 1, 0.14], [2, 0.6, 0.13], [3, 0.36, 0.11], [4, 0.2, 0.09]], phase: [0, 1.6, 4.7, 3.1],
    attack: 0.03, length: 0.5, warm: 0.001, room: 0.08, peak: 0.6,
  },
};
export const TRAP_SOUNDS = ['bell', 'marimba', 'soft'];

// A small room: four echoes of different length that feed themselves, dulled a little every time round.
function room(dry, rate) {
  const wet = new Float32Array(dry.length);
  for (const [ms, back] of [[29.7, 0.62], [37.1, 0.6], [41.1, 0.57], [43.7, 0.55]]) {
    const n = Math.round((ms / 1000) * rate), line = new Float32Array(n);
    for (let i = 0, k = 0, low = 0; i < dry.length; i++, k = (k + 1) % n) {
      const out = line[k];
      low += (out - low) * 0.55;
      line[k] = dry[i] + low * back;
      wet[i] += out * 0.25;
    }
  }
  return wet;
}

// Lifts what is softer than the loudest moment, by a gain that follows the sound's level over 60 ms: far too
// slow to bend the waves themselves, so it gets louder and stays clean.
function even(x, rate) {
  const w = Math.round(0.03 * rate), sum = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) sum[i + 1] = sum[i] + x[i] * x[i];
  const level = (i) => { const a = Math.max(0, i - w), b = Math.min(x.length, i + w); return Math.sqrt((sum[b] - sum[a]) / (b - a)); };
  let top = 0;
  for (let i = 0; i < x.length; i += 64) top = Math.max(top, level(i));
  let near = level(0);
  for (let i = 0; i < x.length; i += 64) {
    const next = level(i + 64);
    for (let j = 0; j < 64 && i + j < x.length; j++) x[i + j] *= Math.min(1.8, ((near + ((next - near) * j) / 64) / top + 1e-6) ** -0.4);
    near = next;
  }
}

export function alertSamples(name = 'bell', rate = 44100) {
  const s = SOUNDS[name] || SOUNDS.bell;
  const last = s.notes[s.notes.length - 1];
  const out = new Float32Array(Math.ceil((last[1] + s.length + 0.12) * rate));
  for (const [f, at, level] of s.notes) {
    const from = Math.round(at * rate), n = Math.round(s.length * rate);
    for (const [j, [h, a, fade]] of s.partials.entries()) {
      if (f * h > rate * 0.45) continue;
      // a pair of sines a hair apart: they drift against each other, which sounds warm instead of electronic
      const w1 = 2 * Math.PI * f * h * (1 - s.warm / 2) / rate, w2 = 2 * Math.PI * f * h * (1 + s.warm / 2) / rate;
      const p = s.phase[j];
      for (let i = 0; i < n && from + i < out.length; i++) {
        const t = i / rate;
        const up = t < s.attack ? 0.5 - 0.5 * Math.cos((Math.PI * t) / s.attack) : 1;
        const env = up * Math.exp(-Math.max(0, t - s.attack - (s.hold || 0)) / fade) * Math.min(1, (n - i) / (0.08 * rate));
        out[from + i] += level * a * env * (0.6 * Math.sin(w1 * i + p) + 0.4 * Math.sin(w2 * i + p));
      }
    }
  }
  const wet = room(out, rate);
  for (let i = 0; i < out.length; i++) {
    out[i] = (out[i] + s.room * wet[i]) * Math.min(1, (out.length - 1 - i) / (0.1 * rate)); // ends in exact silence
  }
  even(out, rate);
  const top = out.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const k = (s.peak || 0.95) / top;
  for (let i = 0; i < out.length; i++) out[i] *= k;
  return out;
}
