// Waybound service worker: app shell offline, recently seen map tiles cached.
const VERSION = 'wb-v28';
const SHELL = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/app.js', 'js/config.js', 'js/style.js', 'js/geo.js', 'js/search.js', 'js/routing.js', 'js/social.js', 'js/hazards.js', 'js/blockart.js', 'js/brickgrid.js', 'js/smoothart.js', 'js/speed.js', 'js/blocks.js', 'js/locmark.js', 'js/glide.js', 'js/routecolors.js', 'js/destmark.js', 'js/appicon.js', 'js/badges.js', 'js/palettes.js', 'js/themes.js', 'js/previews.js', 'js/limits.js', 'js/meters.js', 'js/hazicons.js',
  'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'icons/icon-192.png',
];
const TILE_CACHE = 'wb-tiles';
const TILE_LIMIT = 1500;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k !== VERSION && k !== TILE_CACHE).map((k) => caches.delete(k)),
  )).then(() => self.clients.claim()));
});

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - TILE_LIMIT; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;

  // Same-origin app files: network first so updates arrive, cache when offline.
  if (url.origin === location.origin) {
    e.respondWith(fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }

  // Map tiles, fonts and icons: cache first, refresh in the background.
  if (url.hostname === 'tiles.openfreemap.org') {
    e.respondWith(caches.open(TILE_CACHE).then(async (cache) => {
      const hit = await cache.match(e.request);
      const net = fetch(e.request).then((res) => {
        if (res.ok) { cache.put(e.request, res.clone()); trim(cache); }
        return res;
      }).catch(() => hit);
      return hit || net;
    }));
  }
});
