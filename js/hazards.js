// Speed trap alerts: community reports (police, mobile cameras, fixed cameras)
// shared live through Firebase, plus fixed speed cameras from OpenStreetMap.
//
// Reports live under reports/{geohash4}/{id} so each phone only listens to the
// cells around it. A report shows for 2 hours after the last "still there"
// confirmation (fixed cameras reported by users: 30 days) and disappears early
// when more people say it is gone than confirm it.
import { tr } from './i18n.js';
import { CONFIG } from './config.js';
import { distance, bearing, nearestOnLine } from './geo.js';
import * as social from './social.js';
import { hazardImage, hazardURL } from './hazicons.js';

export const TYPES = {
  police: { label: 'Police', icon: '👮', color: '#2563eb', ttl: 2 * 3600e3 },
  mobile: { label: 'Mobile speed camera', icon: '📸', color: '#f59e0b', ttl: 2 * 3600e3 },
  camera: { label: 'Fixed speed camera', icon: '📷', color: '#dc2626', ttl: 30 * 24 * 3600e3 },
};

const state = {
  reports: new Map(),  // id -> { id, cell, type, lat, lon, t, by, confirms, gone, source: 'user' }
  osm: [],             // [{ id, lat, lon, maxspeed, direction, source: 'osm' }]
  osmCenter: null,
  cells: [],
  alerted: new Map(),  // hazard id -> time of alert
  alertSpots: [],      // where recent alerts were given, to treat two reports of one trap as one
  active: null,        // hazard currently shown in the banner
};

let map = null;
let ui = null; // { banner(h, dist), clear(), beep(), speak(text) }
let enabled = () => true;
let osmEnabled = () => true;
let getLook = () => 'block';

// Icon markup for the banner and sheets, in the look that is active.
export function iconHtml(type, size = 34) {
  return `<img class="hz-img" width="${size}" height="${size}" alt="" src="${hazardURL(getLook(), type, TYPES[type].icon)}">`;
}

// Community reports are kept on the phone too, so the cameras and police you
// last saw are still shown when the connection drops or the app starts offline.
const REPORTS_KEY = 'wb.reports';
let saveTimer = 0;
function saveReports() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(REPORTS_KEY, JSON.stringify({ t: Date.now(), reports: [...state.reports.values()] })); } catch { /* full */ }
  }, 1500);
}
function restoreReports() {
  try {
    const saved = JSON.parse(localStorage.getItem(REPORTS_KEY) || 'null');
    const now = Date.now();
    for (const r of saved?.reports || []) if (!state.reports.has(r.id) && isLive(r, now)) state.reports.set(r.id, r);
  } catch { /* ignore */ }
}

export function setup(m, hooks) {
  map = m;
  restoreReports();
  ui = hooks.ui;
  enabled = hooks.enabled;
  osmEnabled = hooks.osmEnabled;
  if (hooks.look) getLook = hooks.look;
  map.on('click', 'wb-hazards', (e) => {
    const id = e.features[0].properties.id;
    const h = all().find((x) => x.id === id);
    if (h) ui.details(h);
  });
  restoreLayers();
}

// ---------- Geohash (cells for listening) ----------

const B32 = '0123456789bcdefghjkmnpqrstuvwxyz';
function geohash(lat, lon, precision = 4) {
  let latR = [-90, 90], lonR = [-180, 180], hash = '', bit = 0, ch = 0, even = true;
  while (hash.length < precision) {
    const r = even ? lonR : latR;
    const v = even ? lon : lat;
    const mid = (r[0] + r[1]) / 2;
    if (v >= mid) { ch |= 1 << (4 - bit); r[0] = mid; } else r[1] = mid;
    even = !even;
    if (++bit === 5) { hash += B32[ch]; bit = 0; ch = 0; }
  }
  return hash;
}
function cellsAround(lat, lon) {
  const out = new Set();
  for (const dy of [-0.18, 0, 0.18]) for (const dx of [-0.36, 0, 0.36]) out.add(geohash(lat + dy, lon + dx));
  return [...out];
}

// ---------- Firebase reports ----------

const subs = new Map();

function fb() { return social.handles(); }

export function watch(here) {
  const f = fb();
  if (!f || !social.state.user || !here) return;
  const cells = cellsAround(here[1], here[0]);
  if (cells.join() === state.cells.join()) return;
  state.cells = cells;
  for (const [cell, unsub] of subs) if (!cells.includes(cell)) { unsub(); subs.delete(cell); dropCell(cell); }
  for (const cell of cells) {
    if (subs.has(cell)) continue;
    subs.set(cell, f.D.onValue(f.D.ref(f.db, `reports/${cell}`), (snap) => {
      dropCell(cell);
      const v = snap.val() || {};
      for (const [id, r] of Object.entries(v)) state.reports.set(id, { id, cell, source: 'user', confirms: {}, gone: {}, ...r });
      saveReports();
      render();
    }, (err) => console.warn('reports', err.message)));
  }
}

export function stopWatching() {
  for (const unsub of subs.values()) unsub();
  subs.clear(); state.cells = []; state.reports.clear(); saveReports(); render();
}

function dropCell(cell) {
  for (const [id, r] of state.reports) if (r.cell === cell) state.reports.delete(id);
}

function lastSeen(r) {
  return Math.max(r.t, ...Object.values(r.confirms || {}));
}

function isLive(r, now = Date.now()) {
  const ttl = TYPES[r.type]?.ttl || TYPES.police.ttl;
  if (now - lastSeen(r) > ttl) return false;
  const yes = Object.keys(r.confirms || {}).length + 1; // the reporter counts as a yes
  const no = Object.keys(r.gone || {}).length;
  // Hidden once more people say it's gone than confirm it (at least two to tie).
  return !(no > yes || (no >= 2 && no === yes));
}

export async function report(type, here, course) {
  const f = fb();
  if (!f || !social.state.profile) throw new Error(tr('Sign in under Friends to report'));
  if (!here) throw new Error(tr('Your location is not known yet'));
  const cell = geohash(here[1], here[0]);
  const ref = f.D.push(f.D.ref(f.db, `reports/${cell}`));
  await f.D.set(ref, {
    type, lat: +here[1].toFixed(6), lon: +here[0].toFixed(6), t: f.D.serverTimestamp(), by: social.state.user.id,
    ...(Number.isFinite(course) ? { dir: Math.round(course) } : {}),
  });
  cleanupOld(cell);
}

export async function vote(h, stillThere) {
  const f = fb();
  if (!f || !social.state.user || h.source !== 'user') return;
  const me = social.state.user.id;
  const base = `reports/${h.cell}/${h.id}`;
  await f.D.update(f.D.ref(f.db), {
    [`${base}/confirms/${me}`]: stillThere ? f.D.serverTimestamp() : null,
    [`${base}/gone/${me}`]: stillThere ? null : f.D.serverTimestamp(),
  });
}

export async function remove(h) {
  const f = fb();
  if (!f || h.source !== 'user') return;
  await f.D.remove(f.D.ref(f.db, `reports/${h.cell}/${h.id}`));
}

// Delete reports that expired long ago, so the database stays small.
function cleanupOld(cell) {
  const f = fb();
  const cutoff = Date.now() - 6 * 3600e3;
  for (const r of state.reports.values()) {
    if (r.cell === cell && r.type !== 'camera' && lastSeen(r) < cutoff && r.t < cutoff) {
      f.D.remove(f.D.ref(f.db, `reports/${cell}/${r.id}`)).catch(() => {});
    }
  }
}

// ---------- Fixed cameras from OpenStreetMap (Overpass API) ----------

let osmLoading = false;
let osmFailedAt = 0;
const OSM_PREFIX = 'wb.osmcams.';

// A saved set of cameras that covers `here` (any age: an old camera list beats none offline).
function cachedCams(here, maxAge = Infinity) {
  let best = null;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key.startsWith(OSM_PREFIX)) continue;
    try {
      const e = JSON.parse(localStorage.getItem(key));
      const c = e.center || key.slice(OSM_PREFIX.length).split(',').reverse().map(Number); // old entries: tenth-degree key
      const r = e.radiusKm || 20;
      if (Date.now() - e.t > maxAge || distance(c, here) > r * 0.9 * 1000) continue;
      if (!best || e.t > best.t) best = { ...e, center: c };
    } catch { /* ignore */ }
  }
  return best;
}

// OSM direction tags: degrees, or a compass point such as "NE".
const POINTS = { N: 0, NNE: 22, NE: 45, ENE: 67, E: 90, ESE: 112, SE: 135, SSE: 157, S: 180, SSW: 202, SW: 225, WSW: 247, W: 270, WNW: 292, NW: 315, NNW: 337 };
export function cameraDirection(v) {
  if (v == null) return null;
  const s = String(v).trim().toUpperCase();
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s) % 360;
  return s in POINTS ? POINTS[s] : null;
}

// Fixed cameras around `here` from OpenStreetMap. `force` (saving an area for offline use) skips the cache.
export async function loadOsm(here, { force = false, radiusKm = 25 } = {}) {
  if (!here || osmLoading) return false;
  if (!force && !osmEnabled()) return false;
  if (!force && Date.now() - osmFailedAt < 60e3) { // offline or failing: use what is saved
    if (!state.osm.length) { const c = cachedCams(here); if (c) { state.osm = c.cams; state.osmCenter = here; render(); } }
    return false;
  }
  if (!force && state.osmCenter && distance(state.osmCenter, here) < 8000) return true;
  if (!force) {
    const fresh = cachedCams(here, 7 * 24 * 3600e3);
    if (fresh) { state.osm = fresh.cams; state.osmCenter = here; render(); return true; }
  }
  osmLoading = true;
  try {
    const r = radiusKm / 111; // degrees of latitude
    const bbox = [here[1] - r, here[0] - r * 1.6, here[1] + r, here[0] + r * 1.6].map((x) => x.toFixed(4)).join(',');
    // Speed cameras are mapped three ways: highway=speed_camera, enforcement=maxspeed (also on
    // gantries and poles) and enforcement=average_speed (the ends of section control).
    const query = `[out:json][timeout:25];(node["highway"="speed_camera"](${bbox});node["enforcement"="maxspeed"](${bbox});node["enforcement"="average_speed"](${bbox});node["device"="speed_camera"](${bbox}););out body;`;
    let json = null, lastErr = null;
    for (const host of [CONFIG.overpass, ...(CONFIG.overpassFallback || [])]) {
      try {
        const res = await fetch(host, { method: 'POST', body: new URLSearchParams({ data: query }) });
        if (res.ok) { json = await res.json(); break; }
        lastErr = new Error(`Overpass ${res.status}`);
      } catch (e) { lastErr = e; }
    }
    if (!json) throw lastErr || new Error(tr('Overpass unavailable'));
    const seen = new Set();
    const cams = json.elements.filter((e) => e.type === 'node' && !seen.has(e.id) && seen.add(e.id)).map((e) => ({
      id: `osm${e.id}`, source: 'osm', type: 'camera', lat: e.lat, lon: e.lon,
      maxspeed: e.tags?.maxspeed || null,
      dir: cameraDirection(e.tags?.direction ?? e.tags?.['camera:direction']),
    }));
    state.osm = cams; state.osmCenter = here;
    try { localStorage.setItem(`${OSM_PREFIX}${here[1].toFixed(2)},${here[0].toFixed(2)}`, JSON.stringify({ t: Date.now(), center: here, radiusKm, cams })); } catch { /* full */ }
    render();
    return true;
  } catch (err) {
    osmFailedAt = Date.now();
    console.warn('Speed cameras from OpenStreetMap unavailable:', err.message);
    const c = cachedCams(here); // fall back to the last list for this area
    if (c && !state.osm.length) { state.osm = c.cams; state.osmCenter = here; render(); }
    return false;
  } finally { osmLoading = false; }
}

// Forget the camera lists kept for offline use.
export function forgetSavedCameras() {
  for (const key of Object.keys(localStorage)) if (key.startsWith(OSM_PREFIX)) localStorage.removeItem(key);
}

// ---------- Map layer ----------

function all() {
  const now = Date.now();
  const user = [...state.reports.values()].filter((r) => isLive(r, now));
  return osmEnabled() ? [...user, ...state.osm] : user;
}

export function restoreLayers() {
  if (!map) return;
  try { addLayers(); } catch { /* style still loading; style.load calls this again */ }
}

function addLayers() {
  const look = getLook();
  for (const [type, t] of Object.entries(TYPES)) {
    const id = `wb-hz-${look}-${type}`;
    if (!map.hasImage(id)) map.addImage(id, hazardImage(look, type, t.icon), { pixelRatio: 2 });
  }
  if (!map.getSource('wb-hazards')) map.addSource('wb-hazards', { type: 'geojson', data: geojson() });
  if (!map.getLayer('wb-hazards')) {
    map.addLayer({
      id: 'wb-hazards', type: 'symbol', source: 'wb-hazards', minzoom: 10,
      layout: {
        'icon-image': ['concat', 'wb-hz-', look, '-', ['get', 'type']],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.55, 15, 0.9],
        'icon-allow-overlap': true,
      },
    });
  } else map.setLayoutProperty('wb-hazards', 'icon-image', ['concat', 'wb-hz-', look, '-', ['get', 'type']]);
}

function geojson() {
  return {
    type: 'FeatureCollection',
    features: all().map((h) => ({ type: 'Feature', properties: { id: h.id, type: h.type }, geometry: { type: 'Point', coordinates: [h.lon, h.lat] } })),
  };
}

function render() {
  const src = map && map.getSource('wb-hazards');
  if (src) src.setData(geojson());
}
setInterval(render, 60000); // expire old reports on screen

// ---------- Alerts while driving ----------

// Called on every position fix. `nav` is the active navigation (or null).
export function check({ here, course, speed, nav }) {
  if (!enabled() || !here) return;
  watch(here);
  loadOsm(here);
  const moving = speed !== null && speed > 4; // above ~15 km/h
  if (!moving && !nav) { if (state.active) { ui.clear(); state.active = null; } return; }

  // 250 m ahead at 65 km/h or less; about 30 s ahead on faster roads.
  const lookahead = speed !== null && speed <= 65 / 3.6 ? 250 : Math.max(500, Math.min(1500, (speed || 14) * 30));
  let best = null;
  for (const h of all()) {
    const p = [h.lon, h.lat];
    const d = distance(here, p);
    if (d > lookahead) continue;
    let ahead;
    if (nav && nav.geometry) {
      const me = nearestOnLine(nav.geometry, nav.cum, here);
      const it = nearestOnLine(nav.geometry, nav.cum, p);
      ahead = it.dist < 40 && it.along > me.along;
    } else {
      if (course === null) continue;
      const diff = Math.abs(((bearing(here, p) - course + 540) % 360) - 180);
      ahead = diff < 40 || (d < 120 && diff < 80);
    }
    // Fixed cameras with a known direction only count when you drive that way.
    if (ahead && h.dir != null && course !== null) {
      const dd = Math.abs(((h.dir - course + 540) % 360) - 180);
      if (dd > 60) ahead = false;
    }
    if (ahead && (!best || d < best.d)) best = { h, d };
  }

  if (best) {
    const { h, d } = best;
    if (!state.alerted.has(h.id)) {
      state.alerted.set(h.id, Date.now());
      // The same trap is often both in OpenStreetMap and reported by someone: one alert for both.
      const twin = state.alertSpots.some((a) => Date.now() - a.t < 180e3 && distance([a.lon, a.lat], [h.lon, h.lat]) < 150);
      state.alertSpots.push({ lon: h.lon, lat: h.lat, t: Date.now() });
      if (!twin) {
        ui.beep();
        ui.speak(`${TYPES[h.type].label} ahead`, h.type);
      }
    }
    state.active = h;
    ui.banner(h, d);
  } else if (state.active) {
    // Just passed it: ask whether a community report is still there.
    const passed = state.active;
    state.active = null;
    ui.clear(passed.source === 'user' ? passed : null);
  }
  // An alert is given once per approach. It is forgotten when you have driven well away from the
  // trap (so a second pass warns again), or after an hour.
  const now = Date.now();
  state.alertSpots = state.alertSpots.filter((a) => now - a.t < 180e3);
  const byId = new Map(all().map((x) => [x.id, x]));
  for (const [id, t] of state.alerted) {
    const h = byId.get(id);
    if (!h || now - t > 3600e3 || distance(here, [h.lon, h.lat]) > lookahead + 400) state.alerted.delete(id);
  }
}

export function count() { return all().length; }
