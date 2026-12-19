// Ground height for crest and dip calls, from the free Terrarium terrain tiles (Mapzen / AWS Open
// Data "Terrain Tiles": SRTM, national terrain models and others, about 10 to 30 m resolution, no key,
// CORS open). Height = R * 256 + G + B / 256 - 32768 metres.
//
// Tiles are fetched only along the road ahead (a few kilometres at a time), kept in memory (LRU),
// and the browser's HTTP cache keeps them across trips. Without a connection nothing is fetched and
// crests and dips are simply not called; corners do not need elevation.

export const TERRARIUM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const ZOOM = 13;
const SIZE = 256;

export const terrariumHeight = (r, g, b) => r * 256 + g + b / 256 - 32768;

// Tile and pixel position of a point at a zoom.
export function tilePos(lon, lat, z = ZOOM) {
  const n = 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const s = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
  return { tx: Math.floor(x), ty: Math.floor(y), px: (x - Math.floor(x)) * SIZE, py: (y - Math.floor(y)) * SIZE };
}

// Bilinear height from decoded tile heights (Float32Array SIZE*SIZE). Edge pixels clamp.
export function sampleTile(h, px, py) {
  const x = Math.max(0, Math.min(SIZE - 1.001, px - 0.5)), y = Math.max(0, Math.min(SIZE - 1.001, py - 0.5));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const i = y0 * SIZE + x0;
  const a = h[i], b = h[i + 1], c = h[i + SIZE], d = h[i + SIZE + 1];
  return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
}

// Browser decoder: PNG bytes -> heights.
async function decodeBrowser(blob) {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(SIZE, SIZE) : Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  bmp.close?.();
  const px = ctx.getImageData(0, 0, SIZE, SIZE).data;
  const h = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < h.length; i++) h[i] = terrariumHeight(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
  return h;
}

export function createElevation({
  url = TERRARIUM, zoom = ZOOM, maxTiles = 48,
  load = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`terrain ${r.status}`); return decodeBrowser(await r.blob()); },
  onTile = () => {},
} = {}) {
  const tiles = new Map();   // key -> Float32Array | 'loading' | 'failed'
  let failedAt = 0;
  const key = (x, y) => `${zoom}/${x}/${y}`;

  function request(x, y) {
    const k = key(x, y);
    if (tiles.has(k)) return;
    if (Date.now() - failedAt < 60e3) return; // the service or the connection is down: try again later
    tiles.set(k, 'loading');
    load(url.replace('{z}', zoom).replace('{x}', x).replace('{y}', y))
      .then((h) => {
        tiles.set(k, h);
        while (tiles.size > maxTiles) { const first = tiles.keys().next().value; tiles.delete(first); }
        onTile(k);
      })
      .catch(() => { tiles.delete(k); failedAt = Date.now(); });
  }

  // Height at a point, or NaN while its tile is not loaded (then it is requested).
  function at(p) {
    const { tx, ty, px, py } = tilePos(p[0], p[1], zoom);
    const t = tiles.get(key(tx, ty));
    if (t instanceof Float32Array) {
      tiles.delete(key(tx, ty)); tiles.set(key(tx, ty), t); // recently used
      return sampleTile(t, px, py);
    }
    if (!t) request(tx, ty);
    return NaN;
  }

  // Request the tiles a stretch of line needs (points every few hundred metres are enough at zoom 13).
  function prepare(points) {
    for (const p of points) { const { tx, ty } = tilePos(p[0], p[1], zoom); request(tx, ty); }
  }

  const ready = (points) => points.every((p) => { const { tx, ty } = tilePos(p[0], p[1], zoom); return tiles.get(key(tx, ty)) instanceof Float32Array; });

  return { at, prepare, ready, get size() { return tiles.size; } };
}
