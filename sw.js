// Waybound service worker: app shell offline, recently seen map tiles cached.
const VERSION = 'wb-v109';
const SHELL = [
  './', 'index.html', 'css/app.css', 'css/nav.css', 'manifest.webmanifest',
  'js/app.js', 'js/i18n.js', 'js/icons.js', 'js/saved.js', 'js/sheetdrag.js', 'js/stills.js', 'js/lang/de.js', 'js/config.js', 'js/style.js', 'js/geo.js', 'js/search.js', 'js/poi.js', 'js/poicats.js', 'js/routing.js', 'js/social.js', 'js/party/core.js', 'js/party/dm.js', 'js/party/live.js', 'js/party/chat.js', 'js/party/ui.js', 'vendor/supabase/supabase.js', 'css/party.css', 'js/hazards.js', 'js/blockart.js', 'js/brickgrid.js', 'js/smoothart.js', 'js/mapfonts.js', 'js/facades.js', 'js/groundart.js', 'js/roadart.js', 'js/roads.js', 'js/voxelart.js', 'js/mesh.js', 'js/roofs.js', 'js/brickroof.js', 'js/props.js', 'js/worldmats.js', 'js/scenery.js', 'js/speed.js', 'js/blocks.js', 'js/locmark.js', 'js/kart.js', 'js/minecart.js', 'js/model.js', 'js/raster.js', 'js/cursorcolors.js', 'js/glide.js', 'js/compass.js', 'js/offline.js', 'js/routecolors.js', 'js/destmark.js', 'js/appicon.js', 'js/badges.js', 'js/palettes.js', 'js/themes.js', 'js/previews.js', 'js/limits.js', 'js/limitrules.js', 'js/speedindex.js', 'js/speedtiles.js', 'js/limitsources.js', 'js/meters.js', 'js/hazicons.js', 'js/voice.js', 'js/names.js', 'js/region.js', 'js/speaker.js', 'js/progress.js', 'js/nav/gps.js', 'js/nav/match.js', 'js/nav/guide.js', 'js/nav/trip.js', 'js/nav/power.js', 'js/nav/alerts.js', 'js/systemvoice.js', 'js/audiomix.js', 'js/alertsounds.js', 'js/neural/engine.js', 'js/neural/catalog.js', 'js/neural/phonemes.js', 'js/neural/worker.js', 'js/rally/geometry.js', 'js/rally/analyze.js', 'js/rally/phrases.js', 'js/rally/clips.js', 'js/rally/caller.js', 'js/rally/elevation.js', 'js/rally/roadahead.js', 'js/rally/routes.js', 'js/rally/builder.js', 'js/rally/session.js',
  'vendor/maplibre-gl.js', 'vendor/earcut.js', 'vendor/maplibre-gl.css', 'icons/icon-192.png',
];
const TILE_CACHE = 'wb-tiles';
const TILE_LIMIT = 4000;
const SAVED_CACHE = 'wb-saved-tiles'; // the area saved on purpose (js/offline.js), never trimmed
const STATIC_CACHE = 'wb-map-static'; // fonts, icons and tile index
const LIMIT_CACHE = 'wb-speed-index'; // speed index tiles (js/speedindex.js reads and trims it itself)
const LIMIT_SAVED = 'wb-speed-regions'; // states saved on purpose (js/speedindex.js)
const VOICE_CACHE = 'wb-voices-v1'; // natural voices downloaded on purpose (js/neural/worker.js)
const NEURAL_CACHE = 'wb-neural-assets-v2'; // the voice engine itself (vendor/ort, vendor/piper) and the pace note recordings (sounds/): big, and unchanged between app versions (v2: eSpeak data with Portuguese)

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k !== VERSION && k !== TILE_CACHE && k !== SAVED_CACHE && k !== STATIC_CACHE && k !== LIMIT_CACHE && k !== LIMIT_SAVED && k !== VOICE_CACHE && k !== NEURAL_CACHE).map((k) => caches.delete(k)),
  )).then(() => self.clients.claim()));
});

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - TILE_LIMIT; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;

  // The speed index: js/speedindex.js keeps its own cache, so it is not copied here too.
  if (url.origin === location.origin && url.pathname.includes('/speed-index/')) return;

  // The voice engine files and the pace note recordings are large and never change in place: cache first, kept across app updates.
  if (url.origin === location.origin && /\/(vendor\/(ort|piper)|sounds)\//.test(url.pathname)) {
    e.respondWith(caches.open(NEURAL_CACHE).then(async (c) => {
      const hit = await c.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
    return;
  }

  if (url.origin === location.origin) { e.respondWith(appFile(e)); return; }

  if (url.hostname === 'tiles.openfreemap.org') {
    const isTile = /\/\d+\/\d+\/\d+(\.\w+)?$/.test(url.pathname) && !url.pathname.startsWith('/fonts/') && !url.pathname.startsWith('/sprites/');
    e.respondWith(isTile ? tile(e.request) : support(e.request));
  }
});

// App files: network first so updates arrive, the stored copy when offline. On a connection that hangs, the page is
// taken from the phone after 3 seconds, and then all its files are, so that one start never mixes two versions
// (a file that stalls later on has 8 seconds, one that is not stored 30).
let weak = false, start = 0;
const running = new Set(); // requests under way: { stop, client, since, silent (no answer yet) }
// A hung request keeps its connection, and a browser has only a few per site: left alone, those of a closed page
// (the pictures of the look menu, say) would leave none for the next start, which then got the old stored version.
function endHung() {
  for (const r of running) {
    if (r.silent && Date.now() - r.since > 3000) r.stop.abort();
    else if (r.client) self.clients.get(r.client).then((c) => { if (!c) r.stop.abort(); }).catch(() => {});
  }
}
async function appNet(e, stop) {
  const job = { stop, client: e.clientId, since: Date.now(), silent: true }, end = setTimeout(() => stop.abort(), 30000);
  running.add(job);
  let kept = null;
  try {
    const res = await fetch(e.request, { signal: stop.signal });
    // Without what stands behind the ? in the address: a sign-in or invitation code there is nobody's business later on.
    if (res.ok) { const copy = res.clone(), at = e.request.url.split(/[?#]/)[0]; kept = caches.open(VERSION).then((c) => c.put(at, copy)).catch(() => {}); }
    return res;
  } finally {
    job.silent = false; clearTimeout(end);
    if (kept) kept.then(() => running.delete(job)); else running.delete(job); // the rest of the file is still coming
  }
}
function appFile(e) {
  const page = e.request.mode === 'navigate', stored = () => caches.match(e.request, { ignoreSearch: true }), stop = new AbortController();
  if (page) { weak = false; start++; endHung(); }
  const mine = start; // what a page before this one still waits for says nothing about the connection now
  if (weak) return stored().then((hit) => hit || appNet(e, stop));
  return new Promise((done, fail) => {
    const fromPhone = async (err) => {
      const hit = await stored();
      if (hit) { if (mine === start) weak = true; done(hit); stop.abort(); } else if (err) fail(err); // (a hung request would hold up the next start)
    };
    const timer = setTimeout(fromPhone, page ? 3000 : 8000);
    appNet(e, stop).then((res) => { clearTimeout(timer); done(res); }, (err) => { clearTimeout(timer); fromPhone(err); });
  });
}

// Map tiles: the saved area first, then tiles seen before, then the network (kept for next time).
async function tile(req) {
  const saved = await caches.open(SAVED_CACHE).then((c) => c.match(req)).catch(() => null);
  if (saved) return saved;
  const cache = await caches.open(TILE_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) { cache.put(req, res.clone()); trim(cache); }
  return res;
}

// Fonts, icons and the tile index: cache first so a weak connection never stalls the map; refreshed in the background.
async function support(req) {
  const saved = await caches.open(SAVED_CACHE).then((c) => c.match(req)).catch(() => null);
  const cache = await caches.open(STATIC_CACHE);
  const hit = saved || await cache.match(req);
  const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
  if (hit) { net.catch(() => {}); return hit; }
  return net;
}

// "Navigation is paused": a tap brings the app back.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => (all.length ? all[0].focus() : self.clients.openWindow('./'))));
});
