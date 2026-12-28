# The voice of the pace notes

`sounds/pace-en-v1.bin` holds every pace note, spoken once by one natural English voice, 698 clips. `js/rally/clips.js`
puts a call together from them. It is made here, on a computer, not on the phone:

```
pip install onnxruntime numpy scipy huggingface_hub        # and ffmpeg with libmp3lame
for i in 0 1 2 3; do python build.py speak work --part $i/4 & done; wait      # about 15 minutes on four cores
python build.py pack work ../../sounds/pace-en-v1.bin                         # about a minute
```

- **Voice**: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) 1.0, voice `af_heart` (Apache-2.0), at a pinned revision. Of the
  voices compared it was understood best by a speech recogniser in road noise.
- **Whole notes**, not words: "left four tightens two" is one clip. Each exists going on (`L4t2~`) and ending the sentence (`L4t2.`),
  and also with "into" and "and" in front. The model speaks each clip in the middle of a longer call, three times in different
  surroundings, and tells how long each sound lasted, which is where it is cut. The take with the cleanest cuts, the usual length and
  the usual pitch is kept.
- **Sound**: rumble removed, consonants lifted a little, every clip equally loud, as loud as a pace note from a downloaded voice.
- **A new note** in `js/rally/` needs a clip: add it to `clips()` and to `callClips()` in `clips.js`, and give the file a new number (its
  name is how phones know that it changed: `PACK` in `clips.js`). `tests/paceclips.test.mjs` finds calls without a clip. Until a
  clip exists, the phone's voice reads the whole call.

The file: 4 bytes length (little endian), a JSON index `{ level, clips: { key: [offset, bytes, lead, seconds] } }`, then the MP3s one
after another. `lead` is how long after its true start a clip first reaches `level`: MP3 decoders add different amounts of silence in
front, and this finds the start again.
