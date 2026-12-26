// Are the natural voices (js/neural/catalog.js) still where the app looks for them, and still the same files?
//   node tools/vendor/voices.mjs          asks Hugging Face for the checksum of each, without downloading the voices
import { createHash } from 'node:crypto';
import { VOICES, filesOf } from '../../js/neural/catalog.js';

async function look({ urls, sha256 }, big) {
  for (const url of urls) {
    const res = await fetch(url, big ? { method: 'HEAD', redirect: 'manual' } : {}); // a big file: the answer names the checksum, then leads on to the storage
    if (res.status >= 400) continue;
    const have = big ? res.headers.get('x-linked-etag')?.replace(/"/g, '') : createHash('sha256').update(Buffer.from(await res.arrayBuffer())).digest('hex');
    return have === sha256 ? (url === urls[0] ? '' : 'only the current state of the collection has it') : 'another file';
  }
  return 'gone';
}
let gone = 0;
await Promise.all(VOICES.map(async (v) => {
  const { model, config } = filesOf(v), why = [await look(model, true), await look(config, false)];
  if (why.some((w) => w && !/^only/.test(w))) gone++;
  if (why.some(Boolean)) console.log(`${v.id}: voice ${why[0] || 'fine'}, settings ${why[1] || 'fine'}`);
}));
console.log(gone ? `${gone} of ${VOICES.length} voices can not be downloaded any more` : `${VOICES.length} voices, all as expected`);
process.exit(gone ? 1 : 0);
