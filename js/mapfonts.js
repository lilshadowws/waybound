// Lettering of the game looks: each has its own open typeface (SIL Open Font
// License, files and licences in vendor/fonts). The map library draws these
// glyphs on the phone itself, so nothing is fetched from the glyph server and
// scripts a typeface lacks (Cyrillic, Greek, ...) fall back to the phone's font.

const LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215';
const EXT = 'U+0100-0130, U+0132-0151, U+0154-02BA, U+02BD-02C5, U+02C7-02CC, U+1E00-1E9F, U+1EF2-1EFF, U+2C60-2C7F, U+A720-A7FF';

// look -> text: names on roads and places, title: names of towns and districts
export const MAP_FONTS = {
  la: { text: ['WB Barlow', 'barlow-condensed', 700] },
  souls: { text: ['WB Cinzel', 'cinzel', 700] },
  cyber: { text: ['WB Oxanium', 'oxanium', 700] },
  west: { text: ['WB Vollkorn', 'vollkorn', 700], title: ['WB Rye', 'rye', 400] },
  kart: { text: ['WB Fredoka', 'fredoka', 600] },
  lego: { text: ['WB Nunito', 'nunito', 800] },
  stellar: { text: ['WB Exo', 'exo-2', 600] },
};

// Font stacks for the map style, or null for the looks that use the glyph server.
export function fontStacks(look) {
  const f = MAP_FONTS[look];
  if (!f) return null;
  return { text: [f.text[0], 'sans-serif'], title: [(f.title || f.text)[0], 'sans-serif'] };
}

const loading = new Map();
// Resolves to true once the look's typeface can be drawn (false when it could not be loaded).
export function loadMapFonts(look, base = new URL('../vendor/fonts/', import.meta.url)) {
  const f = MAP_FONTS[look];
  if (!f || typeof FontFace === 'undefined') return Promise.resolve(false);
  if (!loading.has(look)) {
    const faces = Object.values(f).flatMap(([family, file, weight]) => [['latin', LATIN], ['latin-ext', EXT]].map(([part, range]) => {
      // The map library asks for weight 400 whatever the family is called, so the face answers to every weight.
      const face = new FontFace(family, `url(${new URL(`${file}-${part}-${weight}.woff2`, base)})`, { unicodeRange: range, weight: '100 900' });
      document.fonts.add(face);
      return face.load();
    }));
    loading.set(look, Promise.all(faces).then(() => true, () => { loading.delete(look); return false; }));
  }
  return loading.get(look);
}
