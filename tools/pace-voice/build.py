#!/usr/bin/env python3
"""Makes sounds/pace-en-v1.bin: every pace note, spoken by one natural English voice. See README.md.

    pip install onnxruntime numpy scipy huggingface_hub     (and ffmpeg with libmp3lame)
    python build.py speak work --part 0/4      each part on its own processor core
    python build.py pack work ../../sounds/pace-en-v1.bin
"""
import argparse, json, os, struct, subprocess, zlib
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy.ndimage import minimum_filter1d
from scipy.signal import butter, sosfilt, sosfiltfilt

REPO, STATE = 'onnx-community/Kokoro-82M-v1.0-ONNX-timestamped', 'dd4401a9add81ac692d20e240d22ec9dda82cc29'
VOICE, SPEED, RATE = 'af_heart', 1.08, 24000
FRAME = 600       # samples per unit of length the model reports
READINGS = 3      # of every clip, in different surroundings; the most even one is kept

# ---- the words, in the model's phonemes ----
P = {'left': 'lˈɛft', 'right': 'ɹˈIt', 'one': 'wˈʌn', 'two': 'tˈu', 'three': 'θɹˈi', 'four': 'fˈɔɹ', 'five': 'fˈIv', 'six': 'sˈɪks',
     'seven': 'sˈɛvən', 'eight': 'ˈAt', 'hairpin': 'hˈɛɹpˌɪn', 'square': 'skwˈɛɹ', 'kink': 'kˈɪŋk', 'chicane': 'ʃɪkˈAn', 'keep': 'kˈip',
     'exit': 'ˈɛɡzᵻt', 'roundabout': 'ɹˈWndəbˌWt', 'crest': 'kɹˈɛst', 'big': 'bˈɪɡ', 'dip': 'dˈɪp', 'tee': 'tˈi', 'junction': 'ʤˈʌŋkʃən',
     'caution': 'kˈɔʃən', 'brake': 'bɹˈAk', 'tightens': 'tˈItᵊnz', 'opens': 'ˈOpənz', 'long': 'lˈɔŋ', 'very': 'vˈɛɹi', 'over': 'ˈOvəɹ',
     'maybe': 'mˈAbi', 'into': 'ˈɪntu', 'and': 'ˈænd', 'fifty': 'fˈɪfti', 'seventy': 'sˈɛvənti', 'hundred': 'hˈʌndɹəd', 'twenty': 'twˈɛnti', 'thousand': 'θˈWzᵊnd'}
N = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']
SIDE = {'L': 'left', 'R': 'right'}


def clips():
    """Every clip: key (as in js/rally/clips.js) -> words."""
    notes = {}
    for d, side in SIDE.items():
        for g in range(1, 7):
            notes[f'{d}{g}'] = f'{side} {N[g]}'
            for x in range(1, 7):
                if x < g: notes[f'{d}{g}t{x}'] = f'{side} {N[g]} tightens {N[x]}'
                if x > g: notes[f'{d}{g}o{x}'] = f'{side} {N[g]} opens {N[x]}'
        notes[f'hairpin{d}'], notes[f'square{d}'], notes[f'kink{d}'] = f'{side} hairpin', f'{side} square', f'kink {side}'
        notes[f'keep{d}'], notes[f'exit{d}'], notes[f'roundabout{d}'] = f'keep {side}', f'exit {side}', f'roundabout {side}'
        other = 'R' if d == 'L' else 'L'
        for g in range(0, 7): notes[f'chicane{d}{other}{g or ""}'] = f'chicane {side} {SIDE[other]} {N[g]}'.strip()
    notes['roundabout'] = 'roundabout'
    for n in range(1, 9): notes[f'roundabout{n}'] = f'roundabout exit {N[n]}'
    notes.update(crest='crest', bigcrest='big crest', dip='dip', bigdip='big dip', tjunction='tee junction')
    out = {}
    for link in ('', 'into ', 'and '):
        for k, w in notes.items():
            out[f'{link}{k}~'] = out[f'{link}{k}.'] = link + w
        out[f'{link}junction~'] = f'{link}junction'
    out['brake~'], out['caution~'] = 'brake', 'caution'
    for k, w in dict(maybe='maybe', long='long', verylong='very long', overcrest='over crest').items(): out[f'{k}~'] = out[f'{k}.'] = w
    for m, w in {50: 'fifty', 70: 'seventy', 100: 'one hundred', 120: 'one twenty', 150: 'one fifty', 200: 'two hundred', 250: 'two fifty', 300: 'three hundred',
                 400: 'four hundred', 500: 'five hundred', 600: 'six hundred', 800: 'eight hundred', 1000: 'one thousand'}.items(): out[f'{m}.'] = w
    return out


# ---- speaking ----
def model():
    os.environ.setdefault('HF_HUB_DISABLE_XET', '1')
    import onnxruntime as ort
    from huggingface_hub import hf_hub_download as get
    f = {k: get(REPO, k, revision=STATE) for k in ('onnx/model.onnx', 'tokenizer.json', f'voices/{VOICE}.bin')}
    opts = ort.SessionOptions(); opts.intra_op_num_threads = 1
    ses = ort.InferenceSession(f['onnx/model.onnx'], opts)
    vocab = json.load(open(f['tokenizer.json'], encoding='utf8'))['model']['vocab']
    style = np.fromfile(f[f'voices/{VOICE}.bin'], np.float32).reshape(-1, 1, 256)

    def say(phrases, sep=', '):
        """Speaks the phrases as one sentence. Returns the sound and, per phrase, from which to which sample it may reach."""
        text, spans = '', []
        for i, w in enumerate(phrases):
            a = len(text); text += ' '.join(P[x] for x in w.split()); spans.append((a, len(text)))
            text += sep if i < len(phrases) - 1 else '.'
        ids = [0] + [vocab[c] for c in text] + [0]
        # the style of a sentence of 120 sounds for all of them, so the voice is the same everywhere
        wav, dur = ses.run(None, {'input_ids': np.array([ids], np.int64), 'style': style[120], 'speed': np.array([SPEED], np.float32)})[:2]
        at = np.concatenate([[0], np.cumsum(np.maximum(1, np.round(dur.ravel())))]) * FRAME
        return wav.ravel(), [(int(at[a + 1]), int(at[b + 1]), int(at[a]) if a else 0, int(at[min(b + 3, len(at) - 1)])) for a, b in spans]
    return say


def level(x, ms=8):
    n = int(RATE * ms / 1000)
    return np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same') + 1e-12)


def cut(wav, span):
    """The phrase without the silence round it; how quiet it is at both cuts tells how clean they are."""
    a, b, lo, hi = span
    e = level(wav); top = e[a:b].max(); quiet = top * 0.012
    s = a + int(np.argmax(e[a:b] > top * 0.1))
    while s > max(0, lo - 2400) and e[s] > quiet: s -= 24
    t = b - int(np.argmax(e[a:b][::-1] > top * 0.1))
    while t < min(len(wav) - 1, hi) and e[t] > quiet: t += 24
    x = wav[s:t].copy(); f = 96
    x[:f] *= np.linspace(0, 1, f); x[-f:] *= np.linspace(1, 0, f)
    return x, max(e[s], e[t]) / top


def pitch(x):
    """Median pitch in Hz of the voiced parts."""
    y = sosfiltfilt(butter(2, 900, fs=RATE, output='sos'), x)[::4]; r = RATE // 4; out = []; n = 240
    for i in range(0, len(y) - n, 60):
        w = y[i:i + n] - y[i:i + n].mean(); p = (w * w).sum()
        if p < (y * y).mean() * n * 0.3: continue
        c = np.correlate(w, w, 'full')[n - 1:]; lo, hi = r // 400, r // 110
        k = lo + int(np.argmax(c[lo:hi]))
        if c[k] > 0.45 * c[0]: out.append(r / k)
    return float(np.median(out)) if out else float('nan')


def speak(work, part):
    os.makedirs(work, exist_ok=True)
    i, n = map(int, part.split('/')); all_ = clips(); keys = sorted(all_)
    mid = [k for k in keys if k[-1] == '~']; end = [k for k in keys if k[-1] == '.']
    fill = [all_[k] for k in keys if k[0] in 'LR' and k[-1] == '~' and len(k) <= 5]
    say = model(); rng = np.random.default_rng(100 + i); got = {}
    jobs = [(r, j) for r in range(READINGS) for j in range(0, max(len(mid), len(end)))]
    orders = [(np.random.default_rng(r).permutation(len(mid)), np.random.default_rng(50 + r).permutation(len(end))) for r in range(READINGS)]
    for c, (r, j) in enumerate(jobs):
        if c % n != i: continue
        # a filler first, then one or two clips that go on, then one that ends
        m = [mid[orders[r][0][j % len(mid)]]]; e = end[orders[r][1][j % len(end)]]
        wav, spans = say([str(rng.choice(fill)), all_[m[0]], all_[e]])
        for k, s in zip(m + [e], spans[1:]):
            x, dirt = cut(wav, s); got.setdefault(k, []).append((x, dirt, pitch(x)))
        if c % 80 == i: print(part, c, '/', len(jobs), flush=True)
    # "long" runs into the word before it: said once more after a full stop
    for c, side in enumerate(['left', 'right'] * 3 if i == 0 else []):
        wav, spans = say([f'{side} {N[1 + c]}', 'long'], '. '); x, dirt = cut(wav, spans[1]); got.setdefault('long.', []).append((x, dirt, pitch(x)))
    np.savez(f'{work}/part{i}.npz', **{f'{k}#{q}': np.append(x, [d, f]) for k, v in got.items() for q, (x, d, f) in enumerate(v)})


# ---- choosing, sound and packing ----
def master(x):
    """Crisp, even and loud: nothing under the voice, a lift where consonants are, the soft parts brought up by a slow gain, peaks held by a quick one."""
    x = sosfilt(butter(2, 110, 'high', fs=RATE, output='sos'), np.pad(x, (0, 240)))
    x = x + 0.55 * sosfilt(butter(1, [2000, 5200], 'band', fs=RATE, output='sos'), x)
    e = level(x, 30); x = x * np.minimum((e / e.max() + 1e-4) ** -0.45, 2.6)
    ear = butter(2, 400, 'high', fs=RATE, output='sos')  # what a phone's speaker gives back
    w = 96; bell = np.hanning(2 * w + 1); bell /= bell.sum()  # peaks are seen 4 ms ahead
    for _ in range(4):
        y = sosfilt(ear, x); e = level(y, 30)
        x = x * LOUD / np.sqrt(np.mean(y[e > 0.1 * e.max()] ** 2))
        need = np.minimum(1, PEAK / np.maximum(np.abs(x), 1e-6))
        x = x * np.convolve(np.pad(minimum_filter1d(need, 2 * w + 1), w, 'edge'), bell, 'valid')
    x[-120:] *= np.linspace(1, 0, 120)
    return x


def mp3(x):
    pad = np.zeros(int(0.06 * RATE)); raw = (np.concatenate([pad, x, pad]) * 32767).astype('<i2').tobytes()
    enc = subprocess.run(['ffmpeg', '-v', 'error', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '48k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-'], input=raw, capture_output=True, check=True).stdout
    dec = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', '-', '-f', 's16le', '-ar', str(RATE), '-'], input=enc, capture_output=True, check=True).stdout, '<i2') / 32768
    return enc, dec


LOUD, PEAK = 0.25, 0.86  # as loud as a call from a downloaded voice
LEVEL = 0.02  # a clip starts to count at this level; the player finds it again after decoding


def pack(work, out):
    all_ = clips(); got = {}
    for f in sorted(os.listdir(work)):
        if not f.endswith('.npz'): continue
        z = np.load(f'{work}/{f}')
        for k in z.files: v = z[k]; got.setdefault(k.rsplit('#', 1)[0], []).append((v[:-2], v[-2], v[-1]))
    assert set(got) == set(all_), sorted(set(all_) - set(got))[:9]
    ref = {e: np.nanmedian([c[2] for k, v in got.items() if k[-1] == e for c in v]) for e in '~.'}
    def bad(k, c, v):  # semitones off the usual pitch, length off this clip's usual, dirty cuts
        n = np.median([len(q[0]) for q in v])
        return (abs(12 * np.log2(c[2] / ref[k[-1]])) if c[2] == c[2] else 3) + 8 * abs(np.log(len(c[0]) / n)) + 30 * max(0, c[1] - 0.02)
    best = {k: min(v, key=lambda c: bad(k, c, v)) for k, v in got.items()}
    keys = sorted(best); sound = {k: master(best[k][0]) for k in keys}
    with ThreadPoolExecutor(4) as t: enc = dict(zip(keys, t.map(lambda k: mp3(sound[k]), keys)))
    index, data = {}, b''
    for k in keys:
        e, dec = enc[k]; x = sound[k]
        # the lead: from the clip's true start to where it first reaches LEVEL, measured on the decoded sound
        c = np.correlate(dec[:len(x) + 6000], x[:4000], 'valid'); start = int(np.argmax(c)); first = int(np.argmax(np.abs(dec) >= LEVEL))
        index[k] = [len(data), len(e), round((first - start) / RATE, 4), round(len(x) / RATE, 3)]; data += e
    head = json.dumps({'voice': f'Kokoro {VOICE}', 'level': LEVEL, 'clips': index}, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    open(out, 'wb').write(struct.pack('<I', len(head)) + head + data)
    print(len(keys), 'clips', round(sum(v[3] for v in index.values())), 's', os.path.getsize(out) // 1000, 'kB; pitch', ref, 'worst', sorted(((round(bad(k, best[k], got[k]), 1), k) for k in keys), reverse=True)[:12])


if __name__ == '__main__':
    a = argparse.ArgumentParser(); s = a.add_subparsers(dest='do', required=True)
    p = s.add_parser('speak'); p.add_argument('work'); p.add_argument('--part', default='0/1')
    p = s.add_parser('pack'); p.add_argument('work'); p.add_argument('out')
    o = a.parse_args(); speak(o.work, o.part) if o.do == 'speak' else pack(o.work, o.out)
