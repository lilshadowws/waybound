// Speed trap alerts: community reports (police, mobile cameras, fixed cameras)
// shared live through Supabase, plus fixed speed cameras from OpenStreetMap.
//
// Reports belong to a map cell (geohash, 4 letters), so each phone only listens to the
// cells around it. A report shows for 2 hours after the last "still there"
// confirmation (fixed cameras reported by users: 30 days) and disappears early
// when more people say it is gone than confirm it.
import { tr } from './i18n.js';
import { CONFIG } from './config.js';
import { distance, bearing, nearestOnLine } from './geo.js';
import * as social from './social.js';
import { hazardImage, hazardURL } from './hazicons.js';
import { LEAD } from './nav/alerts.js';

export const TYPES = {
  police: { label: 'Police', icon: '👮', color: '#2563eb', ttl: 2 * 3600e3 },
  mobile: { label: 'Mobile speed camera', icon: '📸', color: '#f59e0b', ttl: 2 * 3600e3 },
  camera: { label: 'Fixed speed camera', icon: '📷', color: '#dc2626', ttl: 30 * 24 * 3600e3 },
};

const state = {
  reports: new Map(),  // id -> { id, cell, type, lat, lon, dir, t, last, yes, no, mine, source: 'user' }
  osm: [],             // [{ id, lat, lon, maxspeed, direction, source: 'osm' }]
  osmCenter: null,
  sections: [],        // section control: [{ id, from, to, limit }]
  shared: new Map(),   // alerts sent by people in your session: id -> hazard (source: 'party')
  cells: [],
  alerted: new Map(),  // hazard id -> time of alert
  alertSpots: [],      // where recent alerts were given, to treat two reports of one trap as one
  active: null,        // hazard currently shown in the banner
};

let map = null;
let ui = null; // { banner(h, dist), clear(), beep(), speak(text) }
let enabled = () => true;
let osmEnabled = () => true;
let typeEnabled = () => true;  // is this kind of trap wanted
let lead = () => 'normal';     // how early: a key of LEAD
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
    for (const r of saved?.reports || []) if (known(r) && !state.reports.has(r.id) && isLive(r, now)) state.reports.set(r.id, r);
  } catch { /* ignore */ }
}
// Of a kind this version has, and at a place: anything else could not be shown or announced.
const known = (r) => !!r && Object.hasOwn(TYPES, r.type) && Math.abs(r.lat) <= 90 && Math.abs(r.lon) <= 180 && [r.lat, r.lon].every(Number.isFinite);
const put = (r) => { if (known(r)) state.reports.set(r.id, { mine: state.reports.get(r.id)?.mine, ...r, source: 'user' }); };

export function setup(m, hooks) {
  map = m;
  restoreReports();
  ui = hooks.ui;
  enabled = hooks.enabled;
  osmEnabled = hooks.osmEnabled;
  if (hooks.typeEnabled) typeEnabled = hooks.typeEnabled;
  if (hooks.lead) lead = hooks.lead;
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

// ---------- Community reports ----------
// A report: { id, cell, type, lat, lon, dir, t, last, yes, no, mine }. Who reported it is never told to others.

export function watch(here) {
  if (!social.state.profile || !here) return;
  const cells = cellsAround(here[1], here[0]);
  if (cells.join() === state.cells.join()) return;
  for (const cell of state.cells) if (!cells.includes(cell)) { social.unlisten(`reports:${cell}`); dropCell(cell); }
  state.cells = cells;
  // Opened again after a lost connection, a cell is loaded again too.
  for (const cell of cells) {
    social.listen(`reports:${cell}`, {
      report: (r) => { put(r); saveReports(); render(); },
      gone: ({ id }) => { state.reports.delete(id); saveReports(); render(); },
    }, () => load(cell));
  }
}

let toLoad = new Set(), loadTimer = 0;
function load(cell) { // the cells of one move in one request
  toLoad.add(cell);
  clearTimeout(loadTimer);
  loadTimer = setTimeout(async () => {
    const cells = [...toLoad]; toLoad = new Set();
    try {
      const list = await social.rpc('reports_in', { p_cells: cells });
      for (const c of cells) dropCell(c);
      list.forEach(put);
      saveReports(); render();
    } catch (err) { console.warn('reports', err.message); }
  }, 300);
}

export function stopWatching() {
  if (!state.cells.length) return;
  for (const cell of state.cells) social.unlisten(`reports:${cell}`);
  state.cells = []; state.reports.clear(); saveReports(); render();
}

function dropCell(cell) {
  for (const [id, r] of state.reports) if (r.cell === cell) state.reports.delete(id);
}

const lastSeen = (r) => r.last || r.t;

function isLive(r, now = Date.now()) {
  const ttl = TYPES[r.type]?.ttl || TYPES.police.ttl;
  if (now - lastSeen(r) > ttl) return false;
  const yes = (r.yes || 0) + 1; // the reporter counts as a yes
  const no = r.no || 0;
  // Hidden once more people say it's gone than confirm it (at least two to tie).
  return !(no > yes || (no >= 2 && no === yes));
}

function keep(r) { if (r) { put(r); saveReports(); render(); } return r; }

export async function report(type, here, course) {
  if (!social.state.profile) throw new Error(tr('Sign in under Friends to report'));
  if (!here) throw new Error(tr('Your location is not known yet'));
  return keep(await social.rpc('report_add', { p_cell: geohash(here[1], here[0]), p_type: type, p_lat: +here[1].toFixed(6), p_lon: +here[0].toFixed(6), p_dir: Number.isFinite(course) ? Math.round(course) : null }));
}

export async function vote(h, stillThere) {
  if (!social.state.profile || h.source !== 'user') return;
  keep(await social.rpc('report_vote', { p_id: h.id, p_yes: stillThere }));
}

export async function remove(h) {
  if (h.source !== 'user') return;
  await social.rpc('report_remove', { p_id: h.id });
  state.reports.delete(h.id); saveReports(); render();
}

// ---------- Fixed cameras from OpenStreetMap (Overpass API) ----------

let osmLoading = false;
let osmFailedAt = 0;
const OSM_PREFIX = 'wb.osmcams.';

// A saved set of cameras that covers `here` (any age: an old camera list beats none offline). Its name says the rough place it is for.
function cachedCams(here, maxAge = Infinity) {
  let best = null;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key.startsWith(OSM_PREFIX)) continue;
    try {
      const e = JSON.parse(localStorage.getItem(key));
      const c = key.slice(OSM_PREFIX.length).split(',').reverse().map(Number);
      const r = e.radiusKm || 20;
      if (!(Date.now() - e.t > maxAge || distance(c, here) > r * 0.9 * 1000) && (!best || e.t > best.t)) best = e;
      if (e.center) { delete e.center; localStorage.setItem(key, JSON.stringify(e)); } // older versions kept the exact spot as well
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

// What Overpass answered, as cameras and section control zones.
//
// The `direction` tag of a camera is the way the camera looks, which can be with or against the traffic it
// checks, so it only tells the road's axis (`facing`). An enforcement relation names the point drivers come
// from, which gives the direction of travel for certain (`dir`).
export function parseCameras(elements) {
  const coord = (m) => (Number.isFinite(m?.lon) && Number.isFinite(m?.lat) ? [m.lon, m.lat] : null);
  const known = new Map(), sections = [];
  for (const e of elements) {
    if (e.type !== 'relation' || !e.tags) continue;
    const nodes = (role) => (e.members || []).filter((m) => m.type === 'node' && m.role === role && coord(m));
    const from = nodes('from')[0], to = nodes('to')[0];
    if (e.tags.enforcement === 'average_speed') {
      const line = (e.members || []).filter((m) => m.type === 'way' && m.role === 'section' && m.geometry?.length > 1).flatMap((m) => m.geometry);
      const a = coord(from || line[0]), b = coord(to || line[line.length - 1]);
      if (a && b && distance(a, b) > 200) sections.push({ id: `sec${e.id}`, from: a, to: b, limit: speedOf(e.tags.maxspeed) });
      continue;
    }
    for (const d of nodes('device')) {
      const a = coord(from), far = a && distance(a, coord(d)) > 15;
      const old = known.get(d.ref) || { dirs: [], open: false };
      if (far) old.dirs.push(Math.round(bearing(a, coord(d)))); else old.open = true;
      known.set(d.ref, { ...old, at: coord(d), maxspeed: e.tags.maxspeed || old.maxspeed || null });
    }
  }
  const cams = new Map();
  for (const e of elements) {
    if (e.type !== 'node' || cams.has(e.id)) continue;
    const k = known.get(e.id);
    cams.set(e.id, {
      id: `osm${e.id}`, source: 'osm', type: 'camera', lat: e.lat, lon: e.lon,
      maxspeed: e.tags?.maxspeed || k?.maxspeed || null,
      // one certain direction only: a camera checked from both sides warns both ways
      dir: k && !k.open && k.dirs.length === 1 ? k.dirs[0] : null,
      facing: cameraDirection(e.tags?.direction ?? e.tags?.['camera:direction']),
    });
  }
  for (const [ref, k] of known) if (!cams.has(ref)) cams.set(ref, { id: `osm${ref}`, source: 'osm', type: 'camera', lat: k.at[1], lon: k.at[0], maxspeed: k.maxspeed, dir: !k.open && k.dirs.length === 1 ? k.dirs[0] : null, facing: null });
  return { cams: [...cams.values()], sections };
}
// '80', '50 mph' -> km/h
export function speedOf(v) {
  const m = /^\s*(\d+)\s*(mph)?/i.exec(v || '');
  return m ? Math.round(Number(m[1]) * (m[2] ? 1.609344 : 1)) : null;
}
// Lists saved before relations were read kept the camera's view as if it were the direction of travel.
function useCams(e, here) {
  state.osm = e.v === 2 ? e.cams : e.cams.map((c) => ({ ...c, facing: c.dir ?? null, dir: null }));
  state.sections = e.sections || [];
  state.osmCenter = here;
  render();
}
export const sections = () => state.sections;

// Whether a trap concerns someone travelling along `course`.
export function facesYou(h, course) {
  if (course === null || course === undefined) return true;
  const off = (d) => Math.abs(((d - course + 540) % 360) - 180);
  if (h.dir != null) return off(h.dir) <= 60;
  if (h.facing != null) { const d = off(h.facing); return d <= 55 || d >= 125; } // looks along the road, not across it
  return true;
}

// Fixed cameras around `here` from OpenStreetMap. `force` (saving an area for offline use) skips the cache.
export async function loadOsm(here, { force = false, radiusKm = 25 } = {}) {
  if (!here || osmLoading) return false;
  if (!force && !osmEnabled()) return false;
  if (!force && Date.now() - osmFailedAt < 60e3) { // offline or failing: use what is saved
    if (!state.osm.length) { const c = cachedCams(here); if (c) useCams(c, here); }
    return false;
  }
  if (!force && state.osmCenter && distance(state.osmCenter, here) < 8000) return true;
  if (!force) {
    const fresh = cachedCams(here, 7 * 24 * 3600e3);
    if (fresh && fresh.v === 2) { useCams(fresh, here); return true; }
  }
  osmLoading = true;
  try {
    const r = radiusKm / 111; // degrees of latitude
    const bbox = [here[1] - r, here[0] - r * 1.6, here[1] + r, here[0] + r * 1.6].map((x) => x.toFixed(4)).join(',');
    // Speed cameras are mapped three ways: highway=speed_camera, enforcement=maxspeed (also on
    // gantries and poles) and enforcement=average_speed (the ends of section control).
    const query = `[out:json][timeout:25];(node["highway"="speed_camera"](${bbox});node["enforcement"="maxspeed"](${bbox});node["enforcement"="average_speed"](${bbox});node["device"="speed_camera"](${bbox}););out body;rel["type"="enforcement"]["enforcement"~"^(maxspeed|average_speed)$"](${bbox});out body geom;`;
    let json = null, lastErr = null;
    for (const host of [CONFIG.overpass, ...(CONFIG.overpassFallback || [])]) {
      try {
        const res = await fetch(host, { method: 'POST', body: new URLSearchParams({ data: query }) });
        if (res.ok) { json = await res.json(); break; }
        lastErr = new Error(`Overpass ${res.status}`);
      } catch (e) { lastErr = e; }
    }
    if (!json) throw lastErr || new Error(tr('Overpass unavailable'));
    const found = { v: 2, ...parseCameras(json.elements) };
    try { localStorage.setItem(`${OSM_PREFIX}${here[1].toFixed(2)},${here[0].toFixed(2)}`, JSON.stringify({ t: Date.now(), radiusKm, ...found })); } catch { /* full */ }
    useCams(found, here);
    return true;
  } catch (err) {
    osmFailedAt = Date.now();
    console.warn('Speed cameras from OpenStreetMap unavailable:', err.message);
    const c = cachedCams(here); // fall back to the last list for this area
    if (c && !state.osm.length) useCams(c, here);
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
  // The community report of the same trap may arrive after your party's: the report stays, because it can be voted on.
  const party = [...state.shared.values()].filter((r) => isLive(r, now) && !user.some((u) => u.type === r.type && distance([u.lon, u.lat], [r.lon, r.lat]) < 100));
  return [...user, ...party, ...(osmEnabled() ? state.osm : [])].filter((h) => typeEnabled(h.type));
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

// An alert from someone in your session. The same place told twice is kept once.
export function receive(h, from = null) {
  if (!known(h)) return false;
  const at = [h.lon, h.lat];
  // An expired one does not count: somebody may well be standing there again.
  if ([...state.reports.values(), ...state.shared.values()].some((x) => isLive(x) && x.type === h.type && distance([x.lon, x.lat], at) < 100)) return false;
  const id = `party:${h.type}:${h.lat.toFixed(4)},${h.lon.toFixed(4)}`;
  state.shared.set(id, { id, type: h.type, lat: h.lat, lon: h.lon, dir: Number.isFinite(h.dir) ? h.dir : null, t: Date.now(), from, source: 'party' });
  if (state.shared.size > 100) state.shared.delete(state.shared.keys().next().value);
  render();
  return true;
}
export function forgetShared() { state.shared.clear(); render(); }
export function refresh() { render(); } // a setting changed

// How far ahead a trap is announced: 250 m at 65 km/h or less, about 30 s ahead on faster roads, times your setting.
export function warnDistance(speed, setting = 'normal') {
  const base = speed !== null && speed <= 65 / 3.6 ? 250 : Math.max(500, Math.min(1500, (speed || 14) * 30));
  return base * (LEAD[setting] || 1);
}

// Called on every position fix. `nav` is the active navigation (or null).
export function check({ here, course, speed, nav }) {
  if (!enabled() || !here) return;
  watch(here);
  loadOsm(here);
  const moving = speed !== null && speed > 4; // above ~15 km/h
  if (!moving && !nav) { if (state.active) { ui.clear(); state.active = null; } return; }

  const lookahead = warnDistance(speed, lead());
  const onRoute = nav && nav.geometry && nav.progress && !nav.off;
  let best = null;
  for (const h of all()) {
    const p = [h.lon, h.lat];
    let d = distance(here, p);
    if (d > lookahead) continue;
    let ahead;
    if (onRoute) {
      const it = nearestOnLine(nav.geometry, nav.cum, p);
      const road = it.along - nav.progress.along; // metres still to drive, round every bend
      ahead = it.dist < 40 && road > 0 && road <= lookahead * 1.3;
      if (ahead) d = Math.max(d, road);
    } else {
      if (course === null) continue;
      const diff = Math.abs(((bearing(here, p) - course + 540) % 360) - 180);
      ahead = diff < 40 || (d < 120 && diff < 80);
    }
    if (ahead && !facesYou(h, course)) ahead = false; // it checks the other direction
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
        ui.speak(`${TYPES[h.type].label} ahead`, h.type, h);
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
