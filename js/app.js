// Waybound: app glue. Map, search, routing, navigation, speed, theme, friends.
import { CONFIG, parseFirebaseConfig } from './config.js';
import { buildStyle, imageFromId, imageIds, palette } from './style.js';
import { search, reverse } from './search.js';
import * as poi from './poi.js';
import { category as poiCategory } from './poicats.js';
import { MODES, planAll, planOne, planVia, stepText } from './routing.js';
import { icon, kindIcon, modeIcon, vehicleIcon, turnIcon, lanesHtml } from './icons.js';
import { createSaved } from './saved.js';
import { makeDraggable } from './sheetdrag.js';
import { placeFor, stillUrl } from './stills.js';
import {
  distance, bearing, nearestOnLine, cumulative, fmtDistance, fmtDuration, fmtClock, fmtAgo, sunAltitude, escapeHtml,
} from './geo.js';
import * as social from './social.js';
import * as hazards from './hazards.js';
import * as offline from './offline.js';
import * as limits from './limits.js';
import * as speedIndex from './speedindex.js';
import { SOURCES as LIMIT_SOURCES } from './limitsources.js';
import { drawMeter, meterStyle, LIMIT_MARK } from './meters.js';
import { SpeedTracker } from './speed.js';
import { createBlocks } from './blocks.js';
import { createLocationMarker } from './locmark.js';
import { Compass } from './compass.js';
import { LANGS, chooseLang, instruction, instructionThen, hazardSpeech, phrase, sampleOf, sayable, pickVoice, speechTag, hasStrongPhoneVoice } from './voice.js';
import { createSpeaker } from './speaker.js';
import { createNeural } from './neural/engine.js';
import { createMixer, chimeSamples, CHIME } from './audiomix.js';
import { voicesOf, familyOf, TAG_OF } from './neural/catalog.js';
import { createSystemVoice } from './systemvoice.js';
import { createProgress, advance, stepAt } from './progress.js';
import { GpsFilter, Coaster, signalState } from './nav/gps.js';
import { nearestBetween, indexAt, pointAt, matchRoute, OffRoute, Backoff } from './nav/match.js';
import { realSteps, stepStarts, marksFor, dueMark, secondsLeft } from './nav/guide.js';
import { createTripStore } from './nav/trip.js';
import { createScreenLock, createSaver, createWatcher, frameGap } from './nav/power.js';
import { OverSpeed, SectionControl } from './nav/alerts.js';
import { countryAt, knownCountry } from './region.js';
import { Glide, CameraEase } from './glide.js';
import { routeColours } from './routecolors.js';
import { destinationHtml } from './destmark.js';
import { ICON_LOOKS, iconUrl, setAppIcon } from './appicon.js';
import { loadSprite, badgeImage } from './badges.js';
import { LOOKS, LOOK_GROUPS, THEMES, isLook } from './themes.js';
import { drawPreview } from './previews.js';
import { createRally } from './rally/session.js';
import { createElevation } from './rally/elevation.js';
import { callText, noteShort, noteGlyph } from './rally/phrases.js';
import { createBuilder } from './rally/builder.js';
import * as customRoutes from './rally/routes.js';
import { alongOf } from './rally/geometry.js';
import { tr, uiLang, setUiLang, UI_LANGS, collectPage, translatePage, decimal } from './i18n.js';

const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d) => { try { const v = localStorage.getItem('wb.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('wb.' + k, JSON.stringify(v)); } catch { /* storage full or blocked: the setting lasts until you close the app */ } },
};

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const S = {
  look: (() => { const l = store.get('look', 'cyber'); return isLook(l) ? l : 'cyber'; })(), // see LOOKS in themes.js
  themeMode: store.get('themeMode', 'auto'), // 'auto' | 'day' | 'night'
  theme: 'day',                              // effective theme
  buildings3d: store.get('buildings3d', true),
  imperial: store.get('imperial', false),
  sound: store.get('sound', store.get('voice', true) ? 'all' : 'alerts'), // 'all', 'alerts' (warnings only) or 'mute'
  voice: true,        // anything may be spoken at all (follows `sound`)
  brief: store.get('brief', false),       // fewer directions: no early announcement
  loudVoice: store.get('loudVoice', true), // directions made to carry over music and voice chat
  alertSound: store.get('alertSound', store.get('voice', true) ? 'both' : 'chime'), // 'both', 'chime' or 'none'
  alertLead: store.get('alertLead', 'normal'), // how early traps are announced: 'early', 'normal' or 'late'
  alertTypes: { police: true, mobile: true, camera: true, ...store.get('alertTypes', {}) },
  shareAlerts: store.get('shareAlerts', true), // exchange reported traps with your party
  overSpeed: store.get('overSpeed', 'flash'),  // over the limit: 'off', 'flash', 'chime' or 'voice'
  overBy: store.get('overBy', 5),              // ... from this many km/h above it (chime and voice)
  sectionOn: store.get('sectionOn', true),     // average speed in section control
  saver: store.get('saver', 'auto'),           // battery saver: 'auto', 'on' or 'off'
  bgNotify: store.get('bgNotify', false),      // notification when the browser pauses navigation
  voiceLang: store.get('voiceLang', 'auto'), // 'auto' (by country) or a language id from voice.js
  uiLang: store.get('uiLang', 'en'),         // the app's own text: 'en', 'de' or 'auto' (the phone's language), see i18n.js
  autoStart: store.get('autoStart', true), // start the fastest route by itself after 15 s while driving
  alerts: store.get('alerts', true),      // speed trap alerts
  limitsOn: store.get('limitsOn', true),  // speed limit bar (looks the road up on OpenStreetMap)
  limit: null,        // km/h of the road you are on, or null when unknown
  osmCams: store.get('osmCams', true),    // fixed cameras from OpenStreetMap
  rally: store.get('rally', false),           // rally pace notes in car navigation (js/rally/)
  rallyFree: store.get('rallyFree', true),    // ... and in drive mode without a route
  rallyCrests: store.get('rallyCrests', true), // crest and dip calls from terrain elevation
  rallyTurns: store.get('rallyTurns', false), // keep the normal spoken turn directions as well
  paceLang: store.get('paceLang', 'same'),    // language of the pace notes: 'same' as the voice, or a language id from voice.js
  pos: null,          // last GeolocationPosition
  here: null,         // [lon, lat]
  course: null,       // degrees, from movement
  speed: null,        // m/s
  follow: false,
  homeIcon: store.get('homeIcon', 'default'), // 'default', 'match' (follows the map style) or a look id
  autoDrive: store.get('autoDrive', true), // switch to drive mode when fast movement is detected
  drive: false,       // drive mode: follow, heading-up, close and tilted
  solidBar: store.get('solidBar', true), // opaque status bar in the home-screen app (works round an iOS window-size fault)
  driveManual: false, // drive mode was switched on by hand: it stays until you switch it off
  driveFree: false,   // the user moved the map, so the drive camera waits for the locate button
  place: null,        // selected place { title, subtitle, coord }
  results: {},        // mode -> routes | Error | 'loading'
  selected: null,     // { mode, alternative }
  nav: null,          // active navigation
  trails: new Map(),  // friend id -> [[lon, lat], ...]
  panel: null,        // which sheet is open
};

S.voice = S.sound !== 'mute';
setUiLang(S.uiLang);
document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = icon(el.dataset.icon, el.id === 'nav-more' ? 26 : 24); });
collectPage();
translatePage();
const saved = createSaved();

// ---------------------------------------------------------------------------
// Map
// ---------------------------------------------------------------------------
function effectiveTheme() {
  if (S.themeMode !== 'auto') return S.themeMode;
  if (S.here) return sunAltitude(new Date(), S.here[1], S.here[0]) < -4 ? 'night' : 'day';
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day';
}
S.theme = effectiveTheme();

// Fit the page to the window iOS actually gives it. In the iPhone home-screen app the window can end
// about 60 px above the bottom of the screen (an iOS fault); that strip belongs to iOS and a page can
// not draw in it, so the bottom controls are kept above the strip's edge instead of the home indicator.
function applyStatusBar() {
  const m = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (m) m.setAttribute('content', S.solidBar ? 'black' : 'black-translucent');
}
function fitScreen() {
  const root = document.documentElement;
  root.style.setProperty('--app-h', `${window.innerHeight}px`);
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px)';
  document.body.appendChild(probe);
  const top = parseFloat(getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  const portrait = matchMedia('(orientation: portrait)').matches;
  const gap = portrait ? Math.max(screen.width, screen.height) - window.innerHeight : 0;
  // Content reaches under the status bar (top inset > 0) yet the window is that much shorter: the strip.
  const strip = standalone && top >= 20 && gap >= 20;
  root.style.setProperty('--safe-bottom', strip ? '0px' : 'env(safe-area-inset-bottom, 0px)');
  try { map.resize(); } catch { /* the map does not exist yet */ }
}
// Behind the map the page is black: that colour fills the strip iOS leaves at the top in solid status bar mode.
const paintPage = () => { document.documentElement.style.background = '#000'; document.body.style.background = '#000'; }; // iOS paints its own strip with this colour
applyStatusBar();
fitScreen();
['resize', 'orientationchange', 'pageshow'].forEach((ev) => window.addEventListener(ev, () => { fitScreen(); setTimeout(fitScreen, 300); }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) fitScreen(); });
paintPage();

// The round buttons start below whatever stands at the top (search bar, turn banner, party bar).
new ResizeObserver(() => {
  if (!document.body.classList.contains('searching')) document.documentElement.style.setProperty('--top-h', `${Math.round($('top-stack').getBoundingClientRect().bottom)}px`);
}).observe($('top-stack'));

const topH = () => Math.round($('top-stack').getBoundingClientRect().bottom);
const lastView = store.get('view', null);
const map = new maplibregl.Map({
  container: 'map',
  style: buildStyle({ look: S.look, theme: S.theme, buildings3d: S.buildings3d }),
  center: lastView?.center || CONFIG.start.center,
  zoom: lastView?.zoom ?? CONFIG.start.zoom,
  pitch: 0,
  maxPitch: 70,
  attributionControl: false, // the credits are listed at the end of Settings
  dragRotate: true,
  pitchWithRotate: true,
  // Phones with 3x screens would draw 2.25 times the pixels of 2x for a
  // barely visible difference; 2x keeps panning smooth.
  pixelRatio: Math.min(2, window.devicePixelRatio || 1),
});
createBlocks(map, () => S.look);
loadSprite(CONFIG.sprite, map);
if (new URLSearchParams(location.search).has('debug')) window.wbMap = map; // for testing in a browser console
map.addControl(new maplibregl.ScaleControl({ unit: S.imperial ? 'imperial' : 'metric' }), 'bottom-right');

map.on('styleimagemissing', (e) => {
  if (map.hasImage(e.id)) return;
  const img = imageFromId(e.id) || badgeImage(e.id);
  if (img) map.addImage(e.id, img.image, { pixelRatio: img.pixelRatio });
});

function addDot() {
  if (map.hasImage('wb-dot')) return;
  const size = 14, data = new Uint8Array(size * size * 4);
  const dot = (THEMES[S.look] && THEMES[S.look].dot) || palette(S.look, S.theme).poi;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(dot.slice(i, i + 2), 16));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = S.look === 'block' ? Math.max(Math.abs(x - 6.5), Math.abs(y - 6.5)) : Math.hypot(x - 6.5, y - 6.5);
    const i = (y * size + x) * 4;
    if (d < 4.5) { data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; }
    else if (d < 6.5) { data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = 230; }
  }
  map.addImage('wb-dot', { width: size, height: size, data }, { pixelRatio: 2 });
}

function addTextures() {
  // Pixel textures and block icons are drawn here at screen resolution, not downloaded.
  for (const id of imageIds(map.getStyle())) {
    if (map.hasImage(id)) continue;
    const img = imageFromId(id);
    if (img) map.addImage(id, img.image, { pixelRatio: img.pixelRatio });
  }
}

map.on('style.load', () => {
  addTextures();
  addDot();
  addOverlays();
  hazards.restoreLayers();
});

let viewSaveTimer = 0;
map.on('moveend', () => { // the follow camera moves every frame: save the view at most once a second
  if (viewSaveTimer) return;
  viewSaveTimer = setTimeout(() => {
    viewSaveTimer = 0;
    store.set('view', { center: map.getCenter().toArray(), zoom: map.getZoom() });
  }, 1000);
});

// Body classes drive the app chrome: night, and one class per look (t-<look>).
function setBodyClasses() {
  const b = document.body;
  b.classList.toggle('night', S.theme === 'night');
  b.classList.toggle('block', S.look === 'block');
  for (const c of [...b.classList]) if (c.startsWith('t-')) b.classList.remove(c);
  b.classList.add('t-' + S.look);
}

// The icon that "Add to Home Screen" and the browser tab pick up.
function applyHomeIcon() {
  const want = S.homeIcon === 'match' ? S.look : S.homeIcon;
  setAppIcon(ICON_LOOKS.includes(want) ? want : null);
}

function applyStyle() {
  setBodyClasses();
  applyHomeIcon();
  placeEl.innerHTML = destinationHtml(S.look); // the destination marker belongs to the look
  map.setStyle(buildStyle({ look: S.look, theme: S.theme, buildings3d: S.buildings3d }), { diff: false });
  updateFabs();
  renderLimit(true);
  const bg = S.look === 'satellite' ? '#0b0f14' : palette(S.look, S.theme).bg;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg));
  paintPage();
}

function refreshTheme() {
  const t = effectiveTheme();
  if (t !== S.theme) { S.theme = t; applyStyle(); }
}
setInterval(refreshTheme, 60000);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refreshTheme);

function updateFabs() {
  $('btn-look').querySelector('.fab-label').textContent = LOOKS[S.look].name;
  paintLookThumb();
  const th = $('btn-theme'), name = tr(S.themeMode === 'auto' ? 'Auto' : S.themeMode === 'day' ? 'Day' : 'Night');
  th.querySelector('.fab-icon').innerHTML = icon(S.themeMode === 'auto' ? 'auto' : S.themeMode === 'day' ? 'sun' : 'moon');
  th.setAttribute('aria-label', `${tr('Day or night theme')}: ${name}`);
  $('speed-unit').textContent = S.imperial ? 'mph' : 'km/h';
}
// A picture of a look: the still from your part of the world; where there is none (offline, or a new look) a drawn one.
const herePlace = () => placeFor({ country: knownCountry(), pos: S.here, language: navigator.language });
function drawnPreview(look) {
  const c = document.createElement('canvas');
  drawPreview(c, look, S.theme);
  return c.toDataURL();
}
function paintStill(img, look) {
  const url = stillUrl(herePlace(), look, S.theme);
  if (img.dataset.still === url) return;
  img.dataset.still = url;
  img.onerror = () => { img.onerror = null; img.src = drawnPreview(look); };
  img.src = url;
}
const paintLookThumb = () => paintStill($('look-thumb'), S.look);
setBodyClasses();
updateFabs();
limits.setup({ enabled: () => S.limitsOn || S.drive }); // drive mode also needs the roads, to centre the cursor

// Map style gallery: a picture of every look at a place near you, in day or night.
function openLooks() {
  store.set('lookHintSeen', true);
  const place = herePlace();
  openSheet('looks', `<h2>${tr('Map style')}</h2>
    <div class="look-head"><span class="sub">${escapeHtml(tr(place.name))}</span>
      <div class="seg" role="radiogroup" aria-label="${tr('Theme')}">${['auto', 'day', 'night'].map((m) => `<button role="radio" aria-checked="${S.themeMode === m}" data-lktheme="${m}" class="${S.themeMode === m ? 'on' : ''}">${tr(m[0].toUpperCase() + m.slice(1))}</button>`).join('')}</div></div>
    ${LOOK_GROUPS.map((g) => `<div class="lm-title">${tr(g.title)}</div>
    <div class="lm-grid" role="radiogroup" aria-label="${tr(g.title)}">${g.looks.map((id) => `
      <button class="look-card" role="radio" aria-checked="${id === S.look}" data-look="${id}" title="${escapeHtml(tr(LOOKS[id].blurb))}"><img alt="" loading="lazy" decoding="async">
        <span class="lc-text"><b>${escapeHtml(LOOKS[id].name)}</b></span><span class="lc-on">${icon('check', 18)}</span></button>`).join('')}
    </div>`).join('')}`, true);
  const cards = document.querySelectorAll('.look-card');
  cards.forEach((b) => {
    paintStill(b.querySelector('img'), b.dataset.look);
    b.onclick = () => {
      if (b.dataset.look !== S.look) { S.look = b.dataset.look; store.set('look', S.look); applyStyle(); }
      closeSheet();
    };
  });
  document.querySelectorAll('[data-lktheme]').forEach((b) => { b.onclick = () => { setThemeMode(b.dataset.lktheme); const y = $('sheet').scrollTop; openLooks(); $('sheet').scrollTop = y; }; });
}
$('btn-look').onclick = () => (S.panel === 'looks' ? closeSheet() : openLooks());
function setThemeMode(m) {
  S.themeMode = m;
  store.set('themeMode', m);
  S.theme = effectiveTheme();
  applyStyle();
}
$('btn-theme').onclick = () => {
  setThemeMode({ auto: 'day', day: 'night', night: 'auto' }[S.themeMode]);
  toast(S.themeMode === 'auto' ? tr('Auto theme (follows sunset at your location): {theme}', { theme: tr(S.theme) }) : tr(S.themeMode === 'day' ? 'Day theme' : 'Night theme'));
};

// ---------------------------------------------------------------------------
// Overlays (route, party, trails). Re-added after every style change.
// ---------------------------------------------------------------------------
const EMPTY = { type: 'FeatureCollection', features: [] };
const overlayData = { 'wb-alt': EMPTY, 'wb-route': EMPTY, 'wb-trails': EMPTY, 'wb-party': EMPTY };

function addOverlays() {
  for (const [id, data] of Object.entries(overlayData)) {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data });
  }
  const block = S.look === 'block';
  const join = block ? { 'line-join': 'miter', 'line-cap': 'butt' } : { 'line-join': 'round', 'line-cap': 'round' };
  const w = (base) => ['interpolate', ['linear'], ['zoom'], 10, base * 0.6, 16, base * 1.4, 20, base * 3];
  const before = map.getLayer('road-label') ? 'road-label' : undefined;
  const rc = routeColours(S.look, S.theme); // route colours picked per look for contrast with its roads
  const layers = [
    { id: 'wb-trails', type: 'line', source: 'wb-trails', layout: join, paint: { 'line-color': ['get', 'color'], 'line-width': w(4), 'line-opacity': 0.75 } },
    { id: 'wb-party', type: 'line', source: 'wb-party', layout: join, paint: { 'line-color': ['get', 'color'], 'line-width': w(3), 'line-dasharray': [1.5, 1.5], 'line-opacity': 0.8 } },
    { id: 'wb-alt', type: 'line', source: 'wb-alt', layout: join, paint: { 'line-color': rc.alt, 'line-width': w(6), 'line-opacity': 0.8 } },
    ...(rc.glow ? [{ id: 'wb-route-glow', type: 'line', source: 'wb-route', layout: join, paint: { 'line-color': rc.glow, 'line-width': w(18), 'line-blur': 8, 'line-opacity': 0.45 } }] : []),
    { id: 'wb-route-case', type: 'line', source: 'wb-route', layout: join, paint: { 'line-color': rc.casing, 'line-width': w(10) } },
    {
      id: 'wb-route', type: 'line', source: 'wb-route', layout: join,
      paint: {
        'line-color': ['coalesce', ['get', 'color'], rc.line],
        'line-width': w(6),
        'line-dasharray': ['case', ['==', ['get', 'walk'], true], ['literal', [0.6, 1]], ['literal', [1, 0]]],
      },
    },
  ];
  for (const l of layers) if (!map.getLayer(l.id)) map.addLayer(l, before);
}

function setOverlay(id, data) {
  overlayData[id] = data;
  const src = map.getSource(id);
  if (src) src.setData(data);
}

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------
let toastTimer = null;
function toast(msg, action, ms = 3200) {
  const t = $('toast');
  t.innerHTML = `<span>${escapeHtml(msg)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => { t.classList.add('hidden'); action.run(); };
    t.appendChild(b);
  }
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), action ? ms * 2 : ms);
}

// Until the look button has been used once, say where it is at each start.
if (!store.get('lookHintSeen', false)) {
  map.once('load', () => setTimeout(() => {
    if (!store.get('lookHintSeen', false)) toast(tr('Pick a map style with the picture button on the right.'), { label: tr('Show'), run: () => openLooks() }, 4000);
  }, 3500));
}

// ---------------------------------------------------------------------------
// Location, speed and the "me" marker
// ---------------------------------------------------------------------------
const meEl = document.createElement('div');
meEl.className = 'me-marker';
meEl.innerHTML = '<div class="halo"></div><div class="cone hidden"></div>';
const glide = new Glide();
const camEase = new CameraEase(0.7);
const meMarker = new maplibregl.Marker({ element: meEl, rotationAlignment: 'map', pitchAlignment: 'map' });
const locMark = createLocationMarker(map, () => S.look); // the 3D "you" object
let meAdded = false;
let prevFix = null;
let firstFix = true;

// Every fix of the phone comes in here and is cleaned first (nav/gps.js); the rest of the app only sees the result.
const gps = new GpsFilter();
const coaster = new Coaster();
let lastFixAt = 0, lastMoveAt = Date.now(), restAt = null;
function onFix(raw) {
  const { pos } = gps.push(raw);
  if (!pos) return;
  lastFixAt = Date.now();
  // The estimate of a tunnel ends with the first real fix, even when it had run ahead of you.
  if (coaster.active && S.nav) S.nav.progress.at = 0;
  onPosition(pos, raw);
  if (S.speed > 1 || !restAt || distance(restAt, S.here) > Math.max(60, pos.coords.accuracy * 1.5)) { lastMoveAt = lastFixAt; restAt = S.here; }
  const n = S.nav;
  if (n && n.mode === 'car' && !n.off && n.progress.at) coaster.fix(n.progress.along, S.speed || 0, lastFixAt); else coaster.stop();
  paintSignal();
}
// Once a second: no signal at speed (a tunnel) moves you on along the route at the speed you had.
function coast(now = Date.now()) {
  const n = S.nav, along = n && !document.hidden ? coaster.tick(now) : null;
  if (along === null) return false;
  if (along > n.total - 60) { coaster.stop(); return false; } // arriving is never guessed
  const at = pointAt(n.geometry, n.cum, along);
  S.speed = coaster.from.speed; S.course = at.course; S.here = at.pos;
  S.pos = { timestamp: now, estimated: true, coords: { longitude: at.pos[0], latitude: at.pos[1], accuracy: 60 + (now - coaster.from.at) / 1000 * 3, speed: S.speed, heading: at.course, altitude: null, altitudeAccuracy: null } };
  glide.fix(at.pos, S.speed, at.course, performance.now() / 1000);
  advance(n.progress, along, now, S.speed);
  renderSpeed();
  navUpdate(true);
  hazards.check({ here: S.here, course: S.course, speed: S.speed, nav: S.nav });
  return true;
}
// A small note when the position is not to be trusted. Nothing shows while all is well.
const chips = document.createElement('div');
chips.className = 'nav-chips';
chips.innerHTML = '<div id="gps-chip" class="nav-chip hidden" role="status"></div><div id="sec-chip" class="nav-chip hidden" aria-live="off"></div>';
document.body.appendChild(chips);
function paintSignal() {
  const el = $('gps-chip');
  const busy = S.nav || S.drive;
  const state = signalState({ accuracy: S.pos ? S.pos.coords.accuracy : null, sinceFix: Date.now() - lastFixAt, speed: S.speed || 0 });
  const text = !busy ? '' : S.pos && S.pos.estimated ? tr('No GPS: position estimated')
    : state === 'none' ? tr('Looking for GPS…') : state === 'lost' ? tr('GPS signal lost') : state === 'weak' ? tr('Weak GPS signal') : '';
  el.classList.toggle('hidden', !text);
  if (el.textContent !== text) el.textContent = text;
}

function onPosition(pos, raw = pos) {
  const { longitude, latitude, speed, heading, accuracy } = pos.coords;
  const here = [longitude, latitude];
  // Speed: filtered and smoothed (see speed.js).
  S.speed = speedTracker.update(raw);
  // Direction of travel: device heading when moving, else from real movement
  // (more than the GPS error), never from jitter while standing still.
  if (Number.isFinite(heading) && S.speed > 1.5) S.course = heading;
  else if (prevFix && accuracy < 35 && distance(prevFix.p, here) > Math.max(8, accuracy)) S.course = bearing(prevFix.p, here);
  if (!prevFix || accuracy < 35 && distance(prevFix.p, here) > Math.max(8, accuracy)) prevFix = { p: here, t: pos.timestamp };
  S.pos = pos; S.here = here;
  const lim = limits.update(here, S.course, S.speed);
  S.limit = S.limitsOn ? lim : null;
  renderSpeed();
  speedAlerts(lim);

  glide.fix(here, S.speed, S.course, performance.now() / 1000);
  if (!meAdded) { meMarker.setLngLat(here); meMarker.addTo(map); meAdded = true; }
  const cone = meEl.querySelector('.cone');
  if ((S.course !== null && S.speed > 0.8) || compass.heading !== null) cone.classList.remove('hidden');
  else cone.classList.add('hidden');

  if (firstFix) {
    firstFix = false;
    countryAt(here).then(paintLookThumb); // the pictures of the looks come from your part of the world
    refreshTheme();
    if (!lastView || S.follow) { map.jumpTo({ center: here, zoom: 15 }); }
  }
  if (S.nav) navUpdate();
  else if (S.drive && !S.driveFree) driveCamera();
  paceFree();
  driveWatch(); // after the camera, so ending drive mode can reset it
  social.publishLocation(pos).catch(() => {});
  hazards.check({ here, course: S.course, speed: S.speed, nav: S.nav });
}

function renderSpeed() {
  const el = $('speed-val');
  if (S.speed === null || !S.pos) { el.textContent = '--'; renderLimit(); return; }
  const v = S.speed * (S.imperial ? 2.236936 : 3.6);
  el.textContent = v < 1 ? '0' : Math.round(v);
  renderLimit();
}

// Too fast (Settings, Alerts) and the average speed in section control.
const overSpeed = new OverSpeed(), section = new SectionControl();
function speedAlerts(lim) {
  const now = Date.now(), kmh = (S.speed || 0) * 3.6;
  if (S.overSpeed === 'chime' || S.overSpeed === 'voice') {
    const sure = !!lim && !lim.implied && lim.source !== 'advisory' && lim.source !== 'nearby';
    if (overSpeed.update({ kmh, limit: lim ? lim.kmh : null, tolerance: S.overBy, sure }, now)) {
      if (S.overSpeed === 'voice') speakAlert('over', `over:${now}`); else beepSoft();
    }
  } else overSpeed.reset();
  const el = $('sec-chip');
  const z = S.alerts && S.sectionOn ? section.update(hazards.sections(), S.here, S.speed, now) : (section.reset(), null);
  el.classList.toggle('hidden', !z);
  if (z) {
    const u = (x) => Math.round(x * (S.imperial ? 0.621371 : 1));
    el.textContent = `Ø ${u(z.average)}${z.limit ? ' / ' + u(z.limit) : ''} ${S.imperial ? 'mph' : 'km/h'} · ${fmtDistance(z.left, S.imperial)}`;
    el.classList.toggle('over', !!z.limit && z.average > z.limit + 1);
    el.title = tr('Average speed in section control');
  }
}

// The limit meter left of the speed circle: fills bottom to top as you approach
// the limit, and flashes twice (silently) when you go over it.
let limitKey = '', limitOver = false;
function renderLimit(force) {
  const box = $('limit'), bar = $('limit-bar');
  const lim = S.limitsOn && S.limit ? S.limit.kmh : null;
  // Shown whenever it is on and we know where you are; dimmed with a dash while
  // no limit is known for the road.
  const show = S.limitsOn && !!S.pos;
  document.body.classList.toggle('has-limit', show);
  box.classList.toggle('hidden', !show);
  if (!show) { limitOver = false; document.body.classList.remove('speeding'); return; }
  const kmh = (S.speed || 0) * 3.6;
  const frac = lim ? Math.min(1, (kmh / lim) * LIMIT_MARK) : 0;
  box.classList.toggle('nodata', !lim);
  const h = bar.clientHeight;
  const key = `${S.look}|${h}|${Math.round(frac * 60)}`;
  if (force || key !== limitKey) {
    limitKey = key;
    const { w } = drawMeter(bar, S.look, frac);
    document.documentElement.style.setProperty('--lb-w', w + 'px');
  }
  document.body.classList.toggle('speeding', !!lim && S.limit.source !== 'advisory' && kmh > lim + 2);
  const num = lim ? String(S.imperial ? Math.round(lim * 0.621371) : Math.round(lim)) : '–';
  if ($('limit-num').textContent !== num) $('limit-num').textContent = num;
  $('limit-num').classList.toggle('implied', !!(lim && S.limit.implied));
  const src = lim ? tr(limits.sourceLabel(S.limit.source)) : '';
  if ($('limit-src').textContent !== src) $('limit-src').textContent = src;
  if (!lim) { limitOver = false; return; }
  if (S.limit.source === 'advisory') { limitOver = false; return; } // a recommendation: no flash
  if (!limitOver && kmh > lim + 2) { limitOver = true; if (S.overSpeed !== 'off') flashLimit(); }
  else if (limitOver && kmh <= lim) limitOver = false;
}
function flashLimit() {
  const box = $('limit');
  const st = meterStyle(S.look);
  box.dataset.flash = st.flash;
  box.style.setProperty('--glow', st.glow);
  box.classList.remove('flashing');
  void box.offsetWidth; // restart the animation
  box.classList.add('flashing');
}
$('limit').addEventListener('animationend', () => $('limit').classList.remove('flashing'));
new ResizeObserver(() => renderLimit(true)).observe($('limit-bar'));

const speedTracker = new SpeedTracker();
// When fixes stop arriving (standing still, tunnel), ease the display to 0.
setInterval(() => {
  if (document.hidden) return;
  if (!coast()) {
    const before = S.speed;
    S.speed = speedTracker.tick();
    if (S.speed !== before) renderSpeed();
  }
  watcher.tick(S.speed > 4);
  screenLock.check();
  if (S.nav && S.nav.lost) reroute(S.nav);
  paintSignal();
  driveWatch();
  recenterWatch();
}, 1000);

$('speed').onclick = () => {
  S.imperial = !S.imperial;
  store.set('imperial', S.imperial);
  updateFabs(); renderSpeed();
  if (S.nav) navUpdate();
};

// Precise GPS while you navigate, drive, follow yourself or move; the frugal mode once you have rested for three
// minutes. The first sign of movement brings GPS back.
const watcher = createWatcher({
  onFix,
  precise: () => !!S.nav || S.drive || S.follow || !!social.state.party || Date.now() - lastMoveAt < 180000,
  onError: (err) => {
    if (err.code === err.PERMISSION_DENIED) toast(tr('Location is blocked. Allow it in your browser settings to see your speed and route from here.'));
    paintSignal();
  },
});
function startGeolocation() {
  if (!('geolocation' in navigator)) { toast(tr('Location is not available on this device')); return; }
  watcher.start();
}
// Allowed later in the browser's settings: carry on without a reload.
try {
  navigator.permissions.query({ name: 'geolocation' }).then((p) => { p.onchange = () => { if (p.state === 'granted') startGeolocation(); }; }).catch(() => {});
} catch { /* old browser */ }

// Back to the follow camera: navigation or drive mode view again.
function recenter() {
  S.follow = true;
  S.driveFree = false;
  $('btn-locate').classList.add('following');
  if (S.nav) { S.nav.free = false; if (S.here) navUpdate(); }
  else if (S.drive && S.here) driveCamera();
}
$('btn-locate').onclick = () => {
  startGeolocation();
  const wasDriving = !!S.nav || S.drive;
  recenter();
  if (wasDriving) return;
  if (S.here) map.flyTo({ center: S.here, zoom: Math.max(map.getZoom(), 15), duration: 900 });
  else toast(tr('Finding your location…'));
};
// The user takes the camera (drag, pinch or rotate by hand): following pauses. While driving it comes
// back by itself once the map has been left alone for 15 seconds (or at once with the locate button).
const RECENTER_AFTER = 15000; // ms without touching the map
let lastHandCam = 0;
const handCam = () => { lastHandCam = Date.now(); };
map.on('dragstart', () => {
  handCam();
  if (S.drive) { S.driveFree = true; S.follow = false; $('btn-locate').classList.remove('following'); }
  else if (S.follow && !S.nav) { S.follow = false; $('btn-locate').classList.remove('following'); }
  if (S.nav) S.nav.free = true;
});
for (const ev of ['zoomstart', 'rotatestart', 'pitchstart']) {
  map.on(ev, (e) => {
    if (!e.originalEvent) return; // our own camera moves
    handCam();
    if (S.drive && !S.nav) { S.driveFree = true; S.follow = false; $('btn-locate').classList.remove('following'); }
    // while navigating by car a pinch holds the view too, so the zoom you chose stays until it times out
    if (S.nav && S.nav.mode === 'car') { S.nav.free = true; $('btn-locate').classList.remove('following'); }
  });
}
for (const ev of ['drag', 'zoom', 'rotate', 'pitch', 'moveend']) map.on(ev, (e) => { if (e.originalEvent) handCam(); });
// Called every second: is it time to go back to the driving view?
function recenterWatch(now = Date.now()) {
  const drivingFree = S.nav ? S.nav.free && (S.nav.mode === 'car' || S.drive) : S.drive && S.driveFree;
  if (!drivingFree || !S.here) return;
  if (fingerDown()) { lastHandCam = now; return; } // still holding the map
  if (now - lastHandCam >= RECENTER_AFTER) recenter();
}

// ---------------------------------------------------------------------------
// Smooth movement: every frame the marker and the follow camera glide to where
// you should be by now, so the picture moves steadily between GPS fixes.
// ---------------------------------------------------------------------------
let camGoal = null, camActive = false, lastFrame = 0, locFrame = 0, lively = 0, lastCam = '';
const snapOff = [0, 0]; // how far the cursor is drawn from the GPS position to sit in the middle of the road
// The middle of the road at a position: the planned route while navigating, else the road matched from OpenStreetMap.
function roadCentre(p, course) {
  if (S.nav && S.nav.geometry && !S.nav.off) {
    // only the stretch around you: the whole of a long route is too much work for every frame
    const { cum, progress } = S.nav;
    const n = nearestBetween(S.nav.geometry, cum, p, indexAt(cum, progress.along - 150), indexAt(cum, progress.along + 400) + 1);
    if (n.dist <= 30) {
      const a = S.nav.geometry[n.index], b = S.nav.geometry[n.index + 1];
      return [a[0] + (b[0] - a[0]) * n.t, a[1] + (b[1] - a[1]) * n.t];
    }
  }
  const m = limits.snap(p, course);
  return m ? m.pos : null;
}
// While a finger (or the mouse) is on the map the follow camera keeps its hands off:
// moving the camera every frame would cancel the drag before it starts.
const pointersDown = new Map();
map.getCanvasContainer().addEventListener('pointerdown', (e) => pointersDown.set(e.pointerId, performance.now()));
for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, (e) => pointersDown.delete(e.pointerId));
window.addEventListener('blur', () => pointersDown.clear());
function fingerDown() {
  const now = performance.now();
  for (const [id, t] of pointersDown) if (now - t > 30000) pointersDown.delete(id); // a lost 'up' must not freeze the camera
  return pointersDown.size > 0;
}
function followFrame(ts) {
  requestAnimationFrame(followFrame);
  // Standing still or saving battery: fewer pictures.
  if (S.speed > 0.5 || map.isMoving()) lively = ts;
  const pause = frameGap({ moving: ts - lively < 2500, driving: !!S.nav || S.drive, saver: saver.active });
  if (pause && ts - lastFrame * 1000 < pause - 4) return;
  const t = ts / 1000, dt = lastFrame ? Math.min(t - lastFrame, 0.25) : 0;
  lastFrame = t;
  if (!meAdded || document.hidden) return;
  const g = glide.step(t);
  if (!g) return;
  // Driving: draw the cursor in the middle of the road, not off to a side where GPS noise or the
  // lane puts it. The shift eases in and out so it never jumps.
  const target = (S.drive || (S.nav && S.nav.mode === 'car')) && S.speed > 2 ? roadCentre(g.pos, g.course) : null;
  const gx = target ? target[0] - g.pos[0] : 0, gy = target ? target[1] - g.pos[1] : 0;
  const ke = 1 - Math.exp(-Math.min(dt, 0.1) * 5);
  snapOff[0] += (gx - snapOff[0]) * ke; snapOff[1] += (gy - snapOff[1]) * ke;
  const pos = [g.pos[0] + snapOff[0], g.pos[1] + snapOff[1]];
  meMarker.setLngLat(pos);
  // The cursor faces the way you travel when moving, and the way the phone faces (compass) when not.
  const face = g.course !== null && S.speed > 1.5 ? g.course : (compass.heading ?? g.course);
  if (face !== null && (compass.heading !== null || S.speed > 0.8)) meMarker.setRotation(face);
  if ((locFrame++ & 1) === 0) locMark.set(pos, face);

  const navCam = S.nav ? !S.nav.free : S.drive && !S.driveFree;
  const driveLike = navCam && camGoal;
  if (map.isMoving() || fingerDown()) { camActive = false; lastCam = ''; return; } // someone else (a fly-to, the user) has the camera
  if (driveLike) {
    if (!camActive) {
      camEase.seed({ bearing: map.getBearing(), pitch: map.getPitch(), zoom: map.getZoom(), top: map.getPadding().top });
      camActive = true;
    }
    camEase.setTarget(camGoal);
    const c = camEase.step(dt);
    // The map is drawn again only when the view really changed (about 10 cm, a quarter of a pixel when closest).
    const key = `${pos[0].toFixed(6)},${pos[1].toFixed(6)},${c.bearing.toFixed(1)},${c.pitch.toFixed(1)},${c.zoom.toFixed(3)},${Math.round(c.top)}`;
    if (key !== lastCam) { lastCam = key; map.jumpTo({ center: pos, bearing: c.bearing, pitch: c.pitch, zoom: c.zoom, padding: { top: c.top, bottom: 0, left: 0, right: 0 } }); }
  } else {
    camActive = false;
    const key = `${g.pos[0].toFixed(6)},${g.pos[1].toFixed(6)}`;
    if (S.follow && !S.nav && !S.drive && key !== lastCam) { lastCam = key; map.jumpTo({ center: g.pos }); }
  }
}
// Battery saver: the map in single resolution and fewer frames (iPhones do not tell a page their battery level,
// so there it is a switch).
const PIXELS = Math.min(2, window.devicePixelRatio || 1);
const saver = createSaver({
  setting: () => S.saver,
  onChange: (on) => { try { map.setPixelRatio(on ? 1 : PIXELS); } catch { /* keep the sharper map */ } if (on && S.saver === 'auto') toast(tr('Battery low: battery saver is on')); },
});
saver.update();
requestAnimationFrame(followFrame);

// ---------------------------------------------------------------------------
// Drive mode: switches on by itself when you move fast, and gives a close,
// tilted view that points where you are going.
// ---------------------------------------------------------------------------
const DRIVE_ON_SPEED = 15 / 3.6;  // m/s, about 15 km/h, held for DRIVE_ON_FOR
const DRIVE_ON_FOR = 6000;        // ms
const DRIVE_OFF_SPEED = 8 / 3.6;  // below this for DRIVE_OFF_FOR the trip is over
const DRIVE_OFF_FOR = 60000;      // ms; long enough for a red light
let fastSince = 0, slowSince = 0, driveSuppressed = false, drivePillTimer = 0;

function driveWatch(now = Date.now()) {
  const v = S.speed;
  if (v !== null && v >= DRIVE_ON_SPEED) {
    slowSince = 0;
    fastSince = fastSince || now;
    // Not on a train or bus; and not again after you left drive mode by hand
    // until you have actually stopped.
    if (!S.drive && S.autoDrive && !driveSuppressed && now - fastSince >= DRIVE_ON_FOR && !(S.nav && S.nav.mode === 'transit')) startDrive(true);
    return;
  }
  fastSince = 0;
  if (v === null || v < DRIVE_OFF_SPEED) {
    slowSince = slowSince || now;
    if (now - slowSince > 5000) driveSuppressed = false;
    if (S.drive && !S.nav && !S.driveManual && now - slowSince >= DRIVE_OFF_FOR) endDrive();
  } else slowSince = 0; // in between: keep what we have (hysteresis)
}

// The compass drives the cursor and the drive camera. iPhone asks for permission and only from a tap,
// so ask at the first tap in the app (and again on later taps until it is allowed).
const compass = new Compass(() => { if (S.drive && !S.driveFree && !S.nav && S.here) driveCamera(); });
function wakeCompass(fromTap) {
  compass.enable(fromTap);
  if (!compass.granted && !wakeCompass.armed) {
    wakeCompass.armed = true;
    document.addEventListener('pointerup', () => { wakeCompass.armed = false; compass.enable(true).then(() => { if (!compass.granted) wakeCompass(false); }); }, { once: true, capture: true });
  }
}
wakeCompass(false);

// How far the map is padded at the top, which puts you low on the screen: `share` of its height, but never
// so low that the cursor ends up behind the trip panel or the speed trap banner (short screens, landscape).
const CURSOR_ROOM = 46; // half the cursor and a little air, px
function cameraTop(share) {
  const h = window.innerHeight, footer = $('nav-footer');
  let free = $('speed').getBoundingClientRect().top - 8; // the banner starts a little above the speed circle
  if (!footer.classList.contains('hidden')) free = Math.min(free, footer.getBoundingClientRect().top);
  return Math.max(0, Math.min(h * share, 2 * (free - CURSOR_ROOM) - h));
}

function driveCamera(heading) {
  if (!S.here) return;
  const kmh = (S.speed || 0) * 3.6;
  // Close when slow, a little further out the faster you go (18 down to 16.2).
  const zoom = Math.round((18 - Math.min(kmh, 130) / 130 * 1.8) * 10) / 10;
  // Moving: the way you travel. Slow or stopped: the way you face (compass), so the view always follows
  // where you look, as in other navigation apps.
  const moving = S.speed > 2 && S.course !== null;
  const b = heading ?? (moving ? S.course : (compass.heading ?? S.course ?? map.getBearing()));
  camGoal = { bearing: b, pitch: 60, zoom, top: cameraTop(0.45) };
}

function startDrive(auto, manual) {
  if (S.drive) { if (manual) S.driveManual = true; return; }
  S.drive = true; S.driveManual = !!manual; S.driveFree = false; S.follow = true;
  document.body.classList.add('driving');
  wakeCompass(!auto);
  // The Exit pill shows for 5 seconds, then goes; drive mode can be switched off in More.
  document.body.classList.remove('drive-pill-off');
  clearTimeout(drivePillTimer);
  drivePillTimer = setTimeout(() => document.body.classList.add('drive-pill-off'), 5000);
  $('btn-locate').classList.add('following');
  if (!S.nav) driveCamera();
  if (auto) {
    toast(tr('Drive mode on: closer view in your direction of travel.'), {
      label: tr('Turn off'),
      run: () => { S.autoDrive = false; store.set('autoDrive', false); endDrive(true); toast(tr('Auto drive mode is off. You can turn it on in More.')); },
    }, 2500); // with an action the toast stays twice as long: 5 s
  }
}

function endDrive(byUser) {
  if (!S.drive) return;
  S.drive = false; S.driveFree = false; S.driveManual = false;
  if (!S.nav) { camGoal = null; camActive = false; }
  if (byUser) driveSuppressed = true;
  document.body.classList.remove('driving', 'drive-pill-off');
  clearTimeout(drivePillTimer);
  if (!S.nav) {
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    map.easeTo({ pitch: 0, bearing: 0, duration: 800 });
  }
}
$('drive-exit').onclick = () => endDrive(true);

// While you drive, tapping the screen is allowed but gets a short reminder.
let roadAlertTimer = 0, roadAlertAt = 0;
function isDriving() {
  const kmh = (S.speed || 0) * 3.6;
  return kmh > 15 && (S.drive || S.nav?.mode === 'car');
}
document.addEventListener('pointerdown', (e) => {
  if (!isDriving()) return;
  const t = e.target;
  if (!t.closest || t.closest('#map, #road-alert, [data-safe]')) return;
  if (!t.closest('button, a, input, select, textarea, .panel, .fab, .sheet, #speed')) return;
  const now = Date.now();
  if (now - roadAlertAt < 6000) return;
  roadAlertAt = now;
  const el = $('road-alert');
  el.classList.remove('hidden');
  clearTimeout(roadAlertTimer);
  roadAlertTimer = setTimeout(() => el.classList.add('hidden'), 2500);
}, { capture: true, passive: true });

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
// Result icons by OpenStreetMap kind; other kinds keep the emoji of the catalogue (js/poicats.js) or get a pin.
const KIND_ICON = {
  house: 'home', address: 'home', street: 'directions', restaurant: 'restaurant', fast_food: 'restaurant', cafe: 'cafe', supermarket: 'supermarket',
  fuel: 'fuel', charging_station: 'charging', parking: 'parking', hospital: 'pharmacy', pharmacy: 'pharmacy', station: 'transit', bus_stop: 'bus', hotel: 'hotel',
  atm: 'atm', bank: 'atm', toilets: 'toilets', aerodrome: 'plane',
};
let searchTimer = null;
let lastResults = [];
let searchSeq = 0;
const q = $('q');
// Kinds of places offered as one-tap searches (js/poicats.js has the full list and its words).
const QUICK_KINDS = ['fuel', 'charging', 'parking', 'supermarket', 'restaurant', 'cafe', 'pharmacy', 'atm', 'toilets', 'hotel'];
const ROUTE_KINDS = ['fuel', 'charging', 'rest_area', 'parking', 'toilets', 'restaurant', 'cafe', 'supermarket'];
const kindChips = (ids, attr) => `<div class="poi-chips">${ids.map((id) => { const c = poiCategory(id); return `<button type="button" class="poi-chip" ${attr}="${id}">${kindIcon(id, c.icon)} ${escapeHtml(tr(c.label))}</button>`; }).join('')}</div>`;

// Searching has its own state: on a phone the list takes the whole screen, and the magnifier becomes "back".
function setSearching(on) {
  document.body.classList.toggle('searching', on);
  $('q-back').innerHTML = icon(on ? 'back' : 'search');
  if (!on) { $('results').classList.add('hidden'); q.blur(); }
}
function searchKind(id) {
  q.value = tr(poiCategory(id).label);
  $('q-clear').classList.remove('hidden');
  setSearching(true);
  runSearch();
}
const placeRow = (p, ic, title, sub) => {
  const li = document.createElement('li');
  const d = p && S.here ? fmtDistance(distance(S.here, p.coord), S.imperial) : '';
  li.innerHTML = `<span class="r-icon">${ic}</span><div><div class="r-title">${escapeHtml(title)}</div><div class="r-sub">${escapeHtml([sub, d].filter(Boolean).join(' · '))}</div></div>`;
  return li;
};
// The empty search: home and work, starred and recent places, and the kinds of places.
function showQuickKinds() {
  const ul = $('results');
  ul.innerHTML = '';
  const head = (text) => { const li = document.createElement('li'); li.className = 'r-head'; li.innerHTML = `<span>${escapeHtml(text)}</span>`; ul.appendChild(li); return li; };
  for (const [role, label] of [['home', 'Home'], ['work', 'Work']]) {
    const p = saved[role];
    const li = placeRow(p, icon(role, 22), tr(label), p ? p.title : tr('Set address'));
    li.onclick = () => {
      if (p) { choosePlace(p); return; }
      S.assign = role; // the next place picked from the list becomes home or work
      q.placeholder = tr(role === 'home' ? 'Search your home address' : 'Search your work address');
      q.focus();
    };
    ul.appendChild(li);
  }
  head(tr('Places nearby'));
  ul.insertAdjacentHTML('beforeend', `<li class="r-chips">${kindChips(QUICK_KINDS, 'data-kind')}</li>`);
  ul.querySelectorAll('[data-kind]').forEach((b) => {
    b.onmousedown = (e) => e.preventDefault(); // keep the keyboard state while tapping
    b.onclick = () => searchKind(b.dataset.kind);
  });
  const stars = saved.stars(), recent = saved.recent().filter((p) => !saved.roleOf(p));
  if (stars.length) head(tr('Saved places'));
  for (const p of stars) { const li = placeRow(p, icon('starred', 20), p.title, p.subtitle); li.onclick = () => choosePlace(p); ul.appendChild(li); }
  if (recent.length) {
    const h = head(tr('Recent'));
    h.insertAdjacentHTML('beforeend', `<button type="button">${tr('Clear')}</button>`);
    h.querySelector('button').onclick = () => { saved.clearRecent(); showQuickKinds(); };
  }
  for (const p of recent) { const li = placeRow(p, icon('clock', 20), p.title, p.subtitle); li.onclick = () => choosePlace(p); ul.appendChild(li); }
  ul.classList.remove('hidden');
}
// The same kinds as a row of buttons on the map.
function paintQuick() {
  $('quick').innerHTML = QUICK_KINDS.map((id) => `<button type="button" data-kind="${id}">${kindIcon(id, poiCategory(id).icon)}${escapeHtml(tr(poiCategory(id).label))}</button>`).join('');
  $('quick').querySelectorAll('[data-kind]').forEach((b) => { b.onclick = () => searchKind(b.dataset.kind); });
}
paintQuick();

q.addEventListener('input', () => {
  $('q-clear').classList.toggle('hidden', !q.value);
  clearTimeout(searchTimer);
  if (q.value.trim().length < 2) { searchSeq++; if (!q.value.trim()) showQuickKinds(); else $('results').classList.add('hidden'); return; }
  if ($('results').querySelector('.r-head')) $('results').innerHTML = `<li class="r-empty">${tr('Searching…')}</li>`; // the start list makes way
  searchTimer = setTimeout(runSearch, 250);
});
q.addEventListener('focus', () => {
  setSearching(true);
  if (lastResults.length && q.value) $('results').classList.remove('hidden');
  else if (!q.value.trim()) showQuickKinds();
});
$('search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (lastResults[0]) choosePlace(lastResults[0]); else runSearch();
});
$('q-clear').onclick = () => { q.value = ''; lastResults = []; $('q-clear').classList.add('hidden'); q.focus(); showQuickKinds(); };
const emptySearch = () => { q.value = ''; lastResults = []; $('q-clear').classList.add('hidden'); };
function leaveSearch() { S.assign = null; q.placeholder = tr('Search places and addresses'); setSearching(false); }
$('q-back').onclick = () => { if (document.body.classList.contains('searching')) leaveSearch(); else q.focus(); };
map.on('click', leaveSearch);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (document.body.classList.contains('searching')) leaveSearch();
  else if (S.panel) $('sheet-close').click();
});

async function runSearch() {
  const text = q.value.trim();
  if (text.length < 2) return;
  const near = S.here || map.getCenter().toArray();
  const ul = $('results');
  const seq = ++searchSeq;
  let results;
  try {
    // A search by kind ("fuel") shows the address results at once and the places when they arrive.
    results = await search(text, near, {
      route: S.nav && S.nav.mode !== 'transit' ? S.nav : null,
      onPartial: (list, kind) => { if (seq === searchSeq) renderResults(list, tr('Finding {kind} nearby…', { kind: uiLang() === 'en' ? kind.label.toLowerCase() : tr(kind.label) })); },
    });
  } catch (err) {
    if (err.name === 'AbortError' || seq !== searchSeq) return;
    ul.innerHTML = `<li class="r-empty">${tr(navigator.onLine === false ? 'You are offline. Save an offline area in Settings to search places without a connection.' : 'Search is unavailable right now.')}</li>`;
    ul.classList.remove('hidden');
    return;
  }
  if (seq !== searchSeq) return;
  lastResults = results;
  renderResults(results);
}

function resultIcon(r) {
  const own = KIND_ICON[r.kind?.replace(/ /g, '_')];
  return own ? icon(own, 20) : r.icon ? escapeHtml(r.icon) : icon('pin', 20);
}
function renderResults(list, loading = '') {
  const ul = $('results');
  ul.innerHTML = loading ? `<li class="r-empty r-loading">${escapeHtml(loading)}</li>` : list.length ? '' : `<li class="r-empty">${tr('No places found')}</li>`;
  if (!loading && list.some((r) => r.offline)) ul.insertAdjacentHTML('beforeend', `<li class="r-empty r-note">${tr('Offline: places stored on this phone')}</li>`);
  list.forEach((r) => {
    const li = placeRow(r, resultIcon(r), r.title, r.subtitle);
    li.onclick = () => choosePlace(r);
    ul.appendChild(li);
  });
  ul.classList.remove('hidden');
}

// While navigating: places of a kind along the route ahead, opened from the "Coming up" list.
async function showRouteKind(id) {
  const n = S.nav, c = poiCategory(id);
  if (!n || !c) return;
  openSheet('route-poi', `<h2>${escapeHtml(tr('{kind} on your route', { kind: tr(c.label) }))}</h2><div class="sub">${tr('Looking along the next 80 km…')}</div>`);
  let found;
  try {
    found = await poi.alongRoute(id, n, S.here);
    if (!found.pois.length && S.here) found = { ...(await poi.nearby(id, S.here)), nearbyOnly: true };
  } catch {
    found = { pois: [], offline: true };
  }
  if (S.panel !== 'route-poi' || S.nav !== n) return;
  const rows = found.pois.map((p, i) => {
    const d = poi.describe(p);
    const where = p.ahead != null ? tr('{d} ahead', { d: fmtDistance(p.ahead, S.imperial) }) + (p.offRoute > 150 ? `, ${tr('{d} off the route', { d: fmtDistance(p.offRoute, S.imperial) })}` : '') : S.here ? tr('{d} away', { d: fmtDistance(distance(S.here, [p.lon, p.lat]), S.imperial) }) : '';
    return `<li data-i="${i}"><span class="r-icon">${kindIcon(id, d.icon)}</span><div><div class="r-title">${escapeHtml(d.title)}</div><div class="r-sub">${escapeHtml([where, d.subtitle].filter(Boolean).join(' · '))}</div></div></li>`;
  }).join('');
  const note = found.nearbyOnly && found.pois.length ? tr('None right on the route; the nearest to you.') : found.offline ? tr('No connection: showing what is stored on this phone.') : '';
  openSheet('route-poi', `<h2>${escapeHtml(tr('{kind} on your route', { kind: tr(c.label) }))}</h2>
    ${note ? `<div class="sub">${escapeHtml(note)}</div>` : ''}
    ${rows ? `<ul class="results route-poi">${rows}</ul>` : `<div class="sub">${tr(found.offline ? 'Nothing found in the next 80 km (offline).' : 'Nothing found in the next 80 km.')}</div>`}`);
  document.querySelectorAll('.route-poi [data-i]').forEach((li) => {
    li.onclick = () => {
      const p = found.pois[Number(li.dataset.i)], d = poi.describe(p);
      choosePlace({ title: d.title, subtitle: d.subtitle, kind: d.kind, icon: d.icon, coord: [p.lon, p.lat], osm: p.id, info: { hours: p.hours || '', phone: p.phone || '', web: p.web || '' } });
    };
  });
}

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------
const placeEl = document.createElement('div');
placeEl.className = 'place-marker';
placeEl.innerHTML = destinationHtml(S.look);
const placeMarker = new maplibregl.Marker({ element: placeEl, anchor: 'bottom' });

function choosePlace(place, { fly = true } = {}) {
  if (S.assign) {
    saved.set(S.assign, place);
    toast(tr(S.assign === 'home' ? 'Saved as home' : 'Saved as work'));
    q.value = ''; $('q-clear').classList.add('hidden');
  }
  leaveSearch();
  S.place = place;
  placeMarker.setLngLat(place.coord).addTo(map);
  if (fly) {
    if (place.extent && place.kind !== 'address') {
      const [w, n, e, s] = place.extent;
      map.fitBounds([[w, s], [e, n]], { padding: 80, maxZoom: 17, duration: 900 });
    } else {
      map.flyTo({ center: place.coord, zoom: Math.max(map.getZoom(), 16), duration: 900 });
    }
  }
  showPlaceSheet();
}

function showPlaceSheet() {
  const p = S.place;
  const d = S.here ? tr('{d} away', { d: fmtDistance(distance(S.here, p.coord), S.imperial) }) : '';
  const signedIn = social.state.profile;
  const party = social.state.party;
  const role = saved.roleOf(p), isParking = /^parking$/i.test(p.kind || '');
  openSheet('place', `
    <h2>${escapeHtml(p.title)}</h2>
    <div class="sub">${escapeHtml([p.kind && tr(p.kind), p.subtitle].filter(Boolean).join(' · '))}</div>
    ${d ? `<div class="sub">${d}</div>` : ''}
    <div class="row">
      <button class="btn primary" id="pl-go">${icon('directions', 20)}${tr('Directions')}</button>
      ${signedIn ? `<button class="btn" id="pl-party">${icon('flag', 20)}${tr(party ? 'Set as party destination' : 'Start a party here')}</button>` : ''}
      <button class="btn" id="pl-save" aria-expanded="false">${icon(role ? 'starred' : 'star', 20)}${tr(role ? 'Saved' : 'Save')}</button>
      ${isParking ? '' : `<button class="btn" id="pl-park">${icon('parking', 20)}${tr('Parking')}</button>`}
      <button class="btn" id="pl-share">${icon('share', 20)}${tr('Share')}</button>
    </div>
    <div class="row hidden" id="pl-roles">${[['home', 'home', 'Home'], ['work', 'work', 'Work'], ['star', 'star', 'Favourite']].map(([r, ic, l]) => `<button class="btn small${role === r ? ' primary' : ''}" data-role="${r}" aria-pressed="${role === r}">${icon(ic, 18)}${tr(l)}</button>`).join('')}</div>
    ${placeInfoHtml(p.info)}`);
  if ($('pl-park')) $('pl-park').onclick = () => showParking(p, showPlaceSheet);
  $('pl-save').onclick = () => { const hid = $('pl-roles').classList.toggle('hidden'); $('pl-save').setAttribute('aria-expanded', String(!hid)); };
  document.querySelectorAll('[data-role]').forEach((b) => {
    b.onclick = () => {
      const r = b.dataset.role;
      if (r === 'star') saved.toggleStar(p); else saved.set(r, role === r ? null : p);
      showPlaceSheet();
    };
  });
  $('pl-go').onclick = () => directions();
  if ($('pl-party')) $('pl-party').onclick = () => partyHere();
  $('pl-share').onclick = () => {
    const url = `https://www.openstreetmap.org/?mlat=${p.coord[1]}&mlon=${p.coord[0]}#map=17/${p.coord[1]}/${p.coord[0]}`;
    if (navigator.share) navigator.share({ title: p.title, text: p.title, url }).catch(() => {});
    else navigator.clipboard?.writeText(url).then(() => toast(tr('Link copied')));
  };
}

// Car parks around a place, nearest to it first (also offered in the trip panel while driving there).
async function showParking(place, back = null) {
  const title = `<h2>${escapeHtml(tr('Parking near {place}', { place: place.title }))}</h2>`;
  openSheet('parking', `${title}<p class="sub">${tr('Loading…')}</p>`);
  let found;
  try { found = await poi.nearby('parking', place.coord); } catch { found = { pois: [], offline: true }; }
  if (S.panel !== 'parking') return;
  const pois = found.pois.filter((p) => distance(place.coord, [p.lon, p.lat]) < 3000);
  openSheet('parking', `${title}${found.offline ? `<p class="sub">${tr('No connection: showing what is stored on this phone.')}</p>` : ''}
    ${pois.length ? '<ul class="results route-poi" id="pk-list"></ul>' : `<p class="sub">${tr('No places found')}</p>`}
    ${back ? `<div class="row"><button class="btn" id="pk-back">${tr('Back')}</button></div>` : ''}`);
  if (back) $('pk-back').onclick = back;
  for (const p of pois) {
    const d = poi.describe(p), li = document.createElement('li');
    li.innerHTML = `<span class="r-icon">${icon('parking', 20)}</span><div><div class="r-title">${escapeHtml(d.title)}</div><div class="r-sub">${escapeHtml(tr('{d} from there', { d: fmtDistance(distance(place.coord, [p.lon, p.lat]), S.imperial) }))}</div></div>`;
    li.onclick = () => choosePlace({ title: d.title, subtitle: d.subtitle, kind: d.kind, icon: d.icon, coord: [p.lon, p.lat], osm: p.id, info: { hours: p.hours || '', phone: p.phone || '', web: p.web || '' } });
    $('pk-list').appendChild(li);
  }
}

// Opening hours, phone and website of a place from OpenStreetMap, when it has them.
function placeInfoHtml(info) {
  if (!info) return '';
  const web = /^https?:\/\//i.test(info.web || '') ? info.web : info.web ? `https://${info.web}` : '';
  const phone = (info.phone || '').split(';')[0].trim();
  const bits = [];
  if (info.hours) bits.push(`<li>${icon('clock', 22)}<span>${escapeHtml(info.hours.replace(/;\s*/g, '; '))}</span></li>`);
  if (phone) bits.push(`<li>${icon('phone', 22)}<a href="tel:${escapeHtml(phone.replace(/[^\d+]/g, ''))}">${escapeHtml(phone)}</a></li>`);
  if (web) bits.push(`<li>${icon('globe', 22)}<a href="${escapeHtml(web)}" target="_blank" rel="noopener">${escapeHtml(web.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''))}</a></li>`);
  return bits.length ? `<ul class="place-info">${bits.join('')}</ul>` : '';
}

// Tap a labelled place on the map, or long-press anywhere.
map.on('click', 'poi', (e) => {
  if (builder.active) return; // drawing a custom route: taps add points
  const f = e.features[0];
  const name = f.properties['name:latin'] || f.properties.name;
  choosePlace({ title: name, subtitle: '', kind: (f.properties.subclass || f.properties.class || '').replace(/_/g, ' '), coord: f.geometry.coordinates }, { fly: false });
});
map.on('mouseenter', 'poi', () => { map.getCanvas().style.cursor = 'pointer'; });
map.on('mouseleave', 'poi', () => { map.getCanvas().style.cursor = ''; });

let pressTimer = null;
async function pickPoint(lngLat) {
  if (builder.active) return;
  const coord = [lngLat.lng, lngLat.lat];
  const base = { title: tr('Dropped pin'), subtitle: `${coord[1].toFixed(5)}, ${coord[0].toFixed(5)}`, kind: '', coord };
  choosePlace(base, { fly: false });
  try {
    const r = await reverse(coord);
    if (r && S.place === base) choosePlace({ ...r, coord }, { fly: false });
  } catch { /* keep the pin */ }
}
map.on('contextmenu', (e) => pickPoint(e.lngLat));
map.on('touchstart', (e) => {
  if (e.originalEvent.touches.length !== 1) return;
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => pickPoint(e.lngLat), 600);
});
['touchend', 'touchmove', 'touchcancel', 'movestart'].forEach((ev) => map.on(ev, () => clearTimeout(pressTimer)));

// ---------------------------------------------------------------------------
// Sheet
// ---------------------------------------------------------------------------
function openSheet(kind, html, big = false) {
  const fresh = S.panel !== kind || $('sheet').classList.contains('hidden');
  if (fresh) $('sheet').classList.remove('tall');
  $('sheet').classList.toggle('big', big);
  S.panel = kind;
  $('sheet-body').innerHTML = html;
  $('sheet').classList.remove('hidden');
  if (fresh) $('sheet').scrollTop = 0;
  document.body.classList.add('sheet-open');
}
function closeSheet() {
  S.panel = null;
  $('sheet').classList.add('hidden');
  document.body.classList.remove('sheet-open');
}
$('sheet-close').onclick = () => {
  if (S.panel === 'builder') builder.cancel(false);
  if (S.panel === 'routes' || S.panel === 'place') clearRoute();
  if (S.panel === 'place' || S.panel === 'routes') { placeMarker.remove(); emptySearch(); }
  closeSheet();
};

makeDraggable($('sheet'), $('sheet-grip'), { onClose: () => $('sheet-close').click() });

// ---------------------------------------------------------------------------
// Directions: every mode at once, fastest first
// ---------------------------------------------------------------------------
const MODE_ORDER = ['car', 'transit', 'bike', 'foot'];

function directions(dest = S.place) {
  if (!dest) return;
  S.place = dest;
  saved.visit(dest);
  warmVoice(); // load the natural voice while the routes are being chosen, so the first sentence is ready
  let from = S.here;
  if (!from) {
    startGeolocation();
    from = map.getCenter().toArray();
    toast(tr('Your location is not known yet, starting from the map centre'));
  }
  S.results = {};
  S.selected = null;
  MODE_ORDER.forEach((m) => { S.results[m] = 'loading'; });
  renderRoutes();
  S.routeFrom = from;
  S.userPicked = false;
  S.tabOnly = null;
  S.drawnOnce = false;
  // On the road, the fastest route starts by itself after 15 seconds (see beginAutoStart).
  cancelAutoStart();
  S.autoDone = false;
  S.driveRoute = S.autoStart && (S.drive || S.speed > 15 / 3.6);
  planAll(from, dest.coord, MODE_ORDER, (mode, routes, err) => {
    S.results[mode] = routes || err;
    // Pick the fastest so far, unless the person already picked one. A driver gets the car route.
    const fastest = S.driveRoute && Array.isArray(S.results.car) && S.results.car.length ? 'car' : fastestMode();
    if (!S.userPicked && fastest) S.selected = { mode: fastest, alternative: 0 };
    // They opened this tab while it was still loading: show it now.
    let refit = !S.drawnOnce;
    if (S.tabOnly === mode && Array.isArray(routes) && routes.length) { S.selected = { mode, alternative: 0 }; S.tabOnly = null; refit = true; }
    renderRoutes();
    drawSelected(refit);
    if (S.driveRoute && !S.autoDone && !S.userPicked && S.selected && S.selected.mode === 'car') beginAutoStart();
  });
}

// While driving, the recommended route starts after 15 seconds; picking anything else, going Back or closing cancels it.
function beginAutoStart() {
  cancelAutoStart();
  S.autoDone = true;
  S.auto = { left: 15, timer: setInterval(tickAutoStart, 1000) };
  paintAutoStart();
}
function cancelAutoStart() {
  if (S.auto) { clearInterval(S.auto.timer); S.auto = null; }
  const b = $('rt-start'), note = $('rt-auto');
  if (b) b.textContent = tr('Start');
  if (note) note.textContent = '';
}
function tickAutoStart() {
  if (!S.auto) return;
  if (S.panel !== 'routes' || S.nav || !selectedRoute()) { cancelAutoStart(); return; }
  S.auto.left -= 1;
  if (S.auto.left <= 0) { cancelAutoStart(); startNav(); return; }
  paintAutoStart();
}
function paintAutoStart() {
  if (!S.auto) return;
  const b = $('rt-start'), note = $('rt-auto');
  if (b) b.textContent = tr('Start in {s} s', { s: S.auto.left });
  if (note) note.textContent = tr('You are driving, so the fastest route starts by itself. Pick another route, tap Back or close to cancel.');
}

function fastestMode() {
  let best = null;
  for (const m of MODE_ORDER) {
    const r = S.results[m];
    if (Array.isArray(r) && r.length && (!best || r[0].duration < S.results[best][0].duration)) best = m;
  }
  return best;
}

function routeSub(r) {
  if (r.mode === 'transit') {
    const chips = r.legs.filter((l) => l.mode !== 'WALK').map((l) =>
      `<span class="chip" style="${l.color ? `background:${l.color};color:${l.textColor || '#fff'}` : ''}">${escapeHtml(l.label)}</span>`).join('');
    return `${fmtClock(r.start)} → ${fmtClock(r.end)} · ${r.transfers === 1 ? tr('1 change') : tr('{n} changes', { n: r.transfers })}<div class="chips">${chips}</div>`;
  }
  return `${fmtDistance(r.distance, S.imperial)} · ${tr('arrive {time}', { time: fmtClock(new Date(Date.now() + r.duration * 1000)) })}${r.summary ? ' · ' + escapeHtml(tr('via {road}', { road: r.summary })) : ''}`;
}

const stepsHtml = (steps) => steps.map((st, i) => `<li><span class="s-arrow">${turnIcon(st, steps[i + 1], 28)}</span><span>${escapeHtml(stepText(st))}${st.distance ? ` <small>${fmtDistance(st.distance, S.imperial)}</small>` : ''}</span></li>`).join('');
const stopsText = (n) => (n === 1 ? tr('1 stop') : tr('{n} stops', { n }));
function activeMode() { return (S.selected && S.selected.mode) || S.tabOnly || fastestMode() || 'car'; }
function tabTime(m) {
  const r = S.results[m];
  if (r === 'loading') return '…';
  return Array.isArray(r) && r.length ? fmtDuration(r[0].duration) : '–';
}

// One step list for a public transport trip (also shown from the arrow in the bottom banner while travelling).
function legsHtml(route, activeIndex = -1) {
  return `<ul class="legs">${route.legs.map((l, i) => {
    const walk = l.mode === 'WALK';
    const color = l.color || (walk ? 'var(--muted)' : 'var(--accent)');
    const now = activeIndex === i ? ' now' : '';
    if (walk) {
      const steps = l.walk && l.walk.steps && l.walk.steps.length
        ? `<ol class="walk-steps">${stepsHtml(l.walk.steps)}</ol>` : '';
      return `<li class="leg${now}" style="border-color:${color}"><b>${icon('walk', 20)} ${tr('Walk')} ${l.distance ? fmtDistance(l.distance, S.imperial) + ' · ' : ''}${fmtDuration(l.duration)}</b>${tr('to {place}', { place: escapeHtml(l.to) })}${steps}</li>`;
    }
    const chip = `<span class="chip" style="${l.color ? `background:${l.color};color:${l.textColor || '#fff'}` : ''}">${escapeHtml(l.label)}</span>`;
    return `<li class="leg${now}" style="border-color:${color}">
      <b>${vehicleIcon(l.mode, 20)} ${chip} ${l.headsign ? '→ ' + escapeHtml(l.headsign) : ''}</b>
      <div class="leg-row"><span>${fmtClock(l.start)}</span><span>${tr('Board at')} <b class="inl">${escapeHtml(l.from)}</b>${l.fromTrack ? ` · ${tr('platform {n}', { n: escapeHtml(l.fromTrack) })}` : ''}</span></div>
      <div class="leg-row dim"><span></span><span>${l.stops ? stopsText(l.stops) + ' · ' : ''}${fmtDuration(l.duration)}${l.agency ? ' · ' + escapeHtml(l.agency) : ''}</span></div>
      <div class="leg-row"><span>${fmtClock(l.end)}</span><span>${tr('Get off at')} <b class="inl">${escapeHtml(l.to)}</b>${l.toTrack ? ` · ${tr('platform {n}', { n: escapeHtml(l.toTrack) })}` : ''}</span></div></li>`;
  }).join('')}</ul>`;
}

// Walking directions for the walking parts of a trip: street by street, from OSRM's foot routes.
async function loadWalkSteps(route) {
  if (!route || route.mode !== 'transit' || route.walkLoading) return;
  route.walkLoading = true;
  let any = false;
  for (const leg of route.legs) {
    if (leg.mode !== 'WALK' || leg.walk || !leg.fromPos || !leg.toPos) continue;
    try { const r = await planOne('foot', leg.fromPos, leg.toPos); leg.walk = r[0]; any = true; } catch { /* keep "Walk to …" */ }
  }
  route.walkLoading = false;
  if (any) {
    if (S.panel === 'routes' && selectedRoute() === route) renderRoutes();
    if (S.nav && S.nav.route === route) { navKey = ''; if (S.navOpen) navUpdate(); }
  }
}

function renderRoutes() {
  const fastest = fastestMode();
  const active = activeMode();
  const tabs = MODE_ORDER.map((m) => `<button class="tab ${m === active ? 'on' : ''}" role="tab" aria-selected="${m === active}" data-tab="${m}">
      ${modeIcon(m, 24)}<span class="t-time">${tabTime(m)}</span><span class="t-label">${tr(MODES[m].label)}</span></button>`).join('');
  const res = S.results[active];
  let items;
  if (res === 'loading') items = `<div class="route loading"><div><div class="m-time">…</div><div class="m-sub">${tr('{mode}: finding routes', { mode: tr(MODES[active].label) })}</div></div></div>`;
  else if (!Array.isArray(res)) items = `<div class="route failed"><div><div class="m-time">–</div><div class="m-sub">${escapeHtml(res?.message || tr('Not available'))}</div></div></div>`;
  else items = res.slice(0, active === 'transit' ? 4 : 3).map((r, i) => {
    const sel = S.selected && S.selected.mode === active && S.selected.alternative === i;
    const tag = active === fastest && i === 0 ? `<span class="m-tag">${tr('Fastest')}</span>` : '';
    return `<button class="route ${sel ? 'selected' : ''}" data-mode="${active}" data-alt="${i}">
      
      <div><div class="m-time">${fmtDuration(r.duration)}${tag ? ` ${tag}` : i && r.duration - res[0].duration >= 60 ? ` <small class="sub">${tr('+{n} min', { n: Math.round((r.duration - res[0].duration) / 60) })}</small>` : ''}</div><div class="m-sub">${routeSub(r)}</div></div>
      <div class="m-side"><span class="m-go" role="button" tabindex="0" data-go>${tr('Start')}</span></div></button>`;
  }).join('');
  const sel = selectedRoute();
  let detail = '';
  if (sel && sel.mode === 'transit') detail = `<h3>${tr('Lines to take')}</h3>${legsHtml(sel)}`;
  else if (sel && sel.mode === 'foot' && sel.steps.length) {
    detail = `<h3>${tr('Walking directions')}</h3><ol class="walk-steps open">${stepsHtml(sel.steps)}</ol>`;
  }
  const rallyRow = active === 'car' ? `<div class="setting rally-row"><span>${icon('rally', 22)}${tr('Rally pace notes')}</span>${switchBtn('rtrally', S.rally, tr('Rally pace notes'))}</div>` : '';
  openSheet('routes', `
    <h2>${escapeHtml(tr('To {place}', { place: S.place.title }))}</h2>
    <div class="tabs" role="tablist">${tabs}</div>
    <div class="routes">${items}</div>
    ${rallyRow}
    ${detail}
    <div class="row"><button class="btn primary" id="rt-start" ${sel ? '' : 'disabled'}>${tr('Start')}</button>
      <button class="btn" id="rt-back">${tr('Back')}</button></div>
    <p class="note" id="rt-auto"></p>`);
  paintAutoStart();
  document.querySelectorAll('.tab[data-tab]').forEach((b) => {
    b.onclick = () => {
      const m = b.dataset.tab, r = S.results[m];
      S.userPicked = true; cancelAutoStart();
      if (Array.isArray(r) && r.length) { S.selected = { mode: m, alternative: 0 }; S.tabOnly = null; }
      else { S.selected = null; S.tabOnly = m; }
      renderRoutes(); drawSelected(true);
    };
  });
  document.querySelectorAll('.route[data-mode]').forEach((b) => {
    const pick = () => {
      S.selected = { mode: b.dataset.mode, alternative: Number(b.dataset.alt) };
      S.userPicked = true; cancelAutoStart();
    };
    b.onclick = () => { pick(); renderRoutes(); drawSelected(true); };
    // The Start button sits on the right of every route, so you never scroll for it.
    const go = b.querySelector('[data-go]');
    const start = (e) => { e.stopPropagation(); e.preventDefault(); pick(); drawSelected(false); startNav(); };
    go.onclick = start;
    go.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') start(e); };
  });
  $('rt-start').onclick = () => startNav();
  document.querySelectorAll('[data-rtrally]').forEach((b) => { b.onclick = () => { S.rally = b.dataset.rtrally === '1'; store.set('rally', S.rally); renderRoutes(); }; });
  $('rt-back').onclick = () => { clearRoute(); showPlaceSheet(); };
  if (sel && sel.mode === 'transit') loadWalkSteps(sel);
}

function selectedRoute() {
  if (!S.selected) return null;
  const r = S.results[S.selected.mode];
  return Array.isArray(r) ? r[S.selected.alternative] : null;
}

function routeFeatures(r) {
  if (r.mode === 'transit') {
    return r.legs.filter((l) => l.geometry.length > 1).map((l) => ({
      type: 'Feature', properties: { color: l.mode === 'WALK' ? '#6b7280' : (l.color || null), walk: l.mode === 'WALK' },
      geometry: { type: 'LineString', coordinates: l.geometry },
    }));
  }
  return [{ type: 'Feature', properties: { walk: r.mode === 'foot' }, geometry: { type: 'LineString', coordinates: r.geometry } }];
}

function drawSelected(fit) {
  const r = selectedRoute();
  if (!r) { setOverlay('wb-route', EMPTY); setOverlay('wb-alt', EMPTY); return; }
  setOverlay('wb-route', { type: 'FeatureCollection', features: routeFeatures(r) });
  // The other options of this mode stay on the map, dimmer, so you see them all at once.
  const all = (S.results[r.mode] || []).filter((x) => Array.isArray(x.geometry));
  const alts = all.filter((x, i) => i !== S.selected.alternative);
  setOverlay('wb-alt', { type: 'FeatureCollection', features: alts.map((a) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: a.geometry } })) });
  if (fit && r.geometry.length) {
    S.drawnOnce = true;
    const b = new maplibregl.LngLatBounds(r.geometry[0], r.geometry[0]);
    all.forEach((x) => x.geometry.forEach((c) => b.extend(c))); // zoomed out to take in every option
    const mobile = window.innerWidth < 760 && window.innerHeight > 480;
    map.fitBounds(b, { padding: mobile ? { top: topH() + 55, bottom: Math.min(window.innerHeight * 0.62, $('sheet').offsetHeight + 24), left: 40, right: 80 } : { top: 80, bottom: 60, left: Math.min(460, window.innerWidth * 0.55), right: 90 }, maxZoom: 17, duration: 900 });
  }
}

function clearRoute() {
  cancelAutoStart();
  setOverlay('wb-route', EMPTY);
  setOverlay('wb-alt', EMPTY);
  S.results = {}; S.selected = null;
}

// ---------------------------------------------------------------------------
// Navigation (turn by turn for car, bike, walk; guided overview for transit)
// ---------------------------------------------------------------------------
const screenLock = createScreenLock({
  // Said once a week at most, and after the messages of the start.
  onUnavailable: () => {
    if (Date.now() - store.get('lockSaid', 0) < 7 * 86400e3) return;
    store.set('lockSaid', Date.now());
    setTimeout(() => { if (S.nav && !screenLock.held) toast(tr('This browser cannot keep the screen on. Set Auto-Lock to Never in your phone settings while you navigate.'), null, 7000); }, 12000);
  },
});
const keepAwake = (on) => screenLock.set(on);

let navKey = '';

let routeSeq = 0;
function prepareNav(original) {
  const route = { ...original, steps: realSteps(original.steps || []) };
  const geometry = route.geometry;
  const cum = cumulative(geometry);
  const total = cum[cum.length - 1] || 1;
  const starts = stepStarts(geometry, cum, route.steps);
  return { id: 'r' + (++routeSeq), route, geometry, cum, total, starts, said: new Map(), progress: createProgress(), step: 0, off: 0, offRoute: new OffRoute(), retry: new Backoff(), rerouting: false, lost: false, free: false };
}

const trips = createTripStore({
  getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v), removeItem: (k) => localStorage.removeItem(k),
});
let tripSavedAt = 0;
// resume: { along } when a trip carries on after a refresh or crash.
function startNav(resume = null) {
  const route = selectedRoute();
  if (!route) return;
  cancelAutoStart();
  startGeolocation();
  S.nav = { ...prepareNav(route), mode: route.mode, dest: S.place, custom: S.pendingCustom || null };
  S.pendingCustom = null;
  if (S.nav.custom) S.nav.custom.along = customAlongs(S.nav, S.nav.custom.points);
  if (resume && resume.along > 0) S.nav.progress.along = resume.along;
  trips.save(S.nav); tripSavedAt = Date.now();
  rally.reset(); // a new trip: nothing has been read yet
  S.follow = true;
  document.body.classList.add('navigating');
  $('nav-banner').classList.remove('hidden');
  $('nav-footer').classList.remove('hidden');
  paintSound();
  paintRallyButton();
  closeSheet(); // pressing Start closes the route menu for every kind of trip
  S.navOpen = false; navKey = ''; $('nav-steps').classList.add('hidden'); $('nav-more').classList.remove('open'); document.body.classList.remove('nav-open');
  if (route.mode === 'transit') loadWalkSteps(route);
  keepAwake(true);
  // The first sentence waits briefly for the country lookup (Automatic voice language), then speaks.
  const nav = S.nav;
  const first = () => { if (resume) { warmVoice(); return; } if (route.mode !== 'transit') { warmVoice(); speakStep(nav, route.steps[0], null, 'start'); } };
  if (S.voiceLang === 'auto' && !knownCountry() && S.here) {
    nav.holdVoice = true;
    Promise.race([countryAt(S.here), new Promise((r) => setTimeout(r, 1500))]).then(() => { nav.holdVoice = false; if (S.nav === nav) first(); });
  } else { refreshVoiceLang(); first(); }
  if (route.mode !== 'transit') offerNaturalVoice();
  if (S.here) navUpdate();
  else { $('nav-instr').textContent = tr('Waiting for your location…'); $('nav-dist').textContent = ''; }
}

function endNav(msg) {
  if (S.nav) { const id = S.nav.id; speaker.cancel((q) => q.group === id); } // what is still waiting is no use now; the one speaking finishes
  S.nav = null;
  trips.clear(); coaster.stop(); closeNotice(); paintSignal();
  rally.reset(); renderPaceStrip();
  if (!S.drive) { camGoal = null; camActive = false; }
  document.body.classList.remove('navigating');
  $('nav-banner').classList.add('hidden');
  $('nav-footer').classList.add('hidden');
  $('nav-steps').classList.add('hidden'); $('nav-more').classList.remove('open'); document.body.classList.remove('nav-open');
  S.navOpen = false; navKey = '';
  keepAwake(false);
  map.easeTo({ pitch: 0, bearing: 0, duration: 800 });
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  if (msg) toast(msg);
}
$('nav-end').onclick = () => { speaker.stop(); endNav(); clearRoute(); placeMarker.remove(); emptySearch(); closeSheet(); };
// All sound, warnings only, or silence.
const SOUNDS = ['all', 'alerts', 'mute'];
const SOUND_ICON = { all: 'volume', alerts: 'bell', mute: 'mute' };
const SOUND_NAME = { all: () => tr('Directions and alerts'), alerts: () => tr('Alerts only'), mute: () => tr('Muted') };
function paintSound() { const b = $('nav-voice'); b.innerHTML = icon(SOUND_ICON[S.sound]); b.dataset.sound = S.sound; b.title = SOUND_NAME[S.sound](); }
function setSound(mode) {
  S.sound = mode; S.voice = mode !== 'mute';
  store.set('sound', mode); store.set('voice', S.voice);
  paintSound();
  if (mode === 'mute') speaker.stop(); else if (mode === 'alerts') speaker.cancel((q) => q.group !== 'alert', { current: true });
}
$('nav-voice').onclick = () => { setSound(SOUNDS[(SOUNDS.indexOf(S.sound) + 1) % SOUNDS.length]); toast(SOUND_NAME[S.sound]()); };

paintSound();

// The language the voice speaks: your pick, or by the country you are in.
const voiceLang = () => chooseLang(S.voiceLang, knownCountry(), navigator.language);
// Pace notes can speak another one (English calls with German directions, for instance).
const paceLang = () => (LANGS.some((l) => l.id === S.paceLang) ? S.paceLang : voiceLang());
function refreshVoiceLang() {
  if (S.voiceLang !== 'auto') return;
  countryAt(S.here).then(() => { if (S.panel === 'settings') renderSettings(); });
}
// ---- Speech ----------------------------------------------------------------------------------
// Every spoken sentence goes through one queue (speaker.js): each has an id, so asking again never
// repeats it; one plays at a time and is never cut off by a normal one; sentences about a turn that
// is already behind you are dropped. The sound comes from a natural neural voice that runs on the
// phone (neural/), or from the phone's own voice while that is not downloaded or fails.
// All sound mixes with other apps' music instead of pausing it (audiomix.js).
const mixer = createMixer();
const neural = createNeural({ mixer, strongPhoneVoice: (fam) => typeof speechSynthesis !== 'undefined' && !!TAG_OF[fam] && hasStrongPhoneVoice(TAG_OF[fam], speechSynthesis.getVoices()) });
const speechLog = new URLSearchParams(location.search).has('debug') ? (window.wbSpeech = []) : null; // what the speaker did, for testing
let tapHintAt = 0;
const systemVoice = createSystemVoice({
  mixer,
  // The browser keeps quiet until the screen has been tapped once: say so, or the drive stays silent.
  onBlocked: () => { if (Date.now() - tapHintAt > 60000) { tapHintAt = Date.now(); toast(tr('Tap the screen once to turn the sound on'), null, 6000); } },
});
const speaker = createSpeaker({
  engine: neural.engine, fallback: systemVoice, prepareTimeout: 4000, gap: 150, maxAge: 30000,
  onEvent: speechLog ? (e) => speechLog.push({ t: Math.round(performance.now()), ...e }) : undefined,
});
// Browsers allow sound only after a tap; the first tap anywhere unlocks it (silently, so music playing in
// another app carries on). Later taps wake the audio up again if the phone suspended it.
const wakeAudio = () => { if (!neural.unlocked) neural.unlock(); else if (!mixer.unlocked) mixer.unlock(); };
// iOS counts only touchend and click as a tap that may start audio; other browsers take pointerdown.
for (const ev of ['pointerdown', 'touchend', 'click']) addEventListener(ev, wakeAudio, { capture: true, passive: true });
for (const ev of ['touchend', 'click']) addEventListener(ev, () => systemVoice.unlock(), { capture: true, passive: true });

function say(spec, force = false) {
  if (!S.voice && !force) return;
  speaker.say(spec);
}
const navIs = (nav) => () => !!S.nav && S.nav.id === nav.id;
// A step, with its distance when announced ahead ("In 300 meters, turn right onto …").
function speakStep(nav, step, dist, key, mark, after = null) {
  if (S.sound !== 'all') return;
  const l = voiceLang();
  const idx = nav.route.steps.indexOf(step);
  say({
    id: `${nav.id}:${key}`, text: stepSentence(step, dist, after), lang: l, loud: S.loudVoice,
    topic: `${nav.id}:${idx}`, group: nav.id, priority: mark === 'last' ? 'urgent' : 'normal',
    isValid: () => navIs(nav)() && nav.step < Math.max(1, idx),
  });
}
const stepSentence = (step, dist, after) => sayable(after ? instructionThen(step, after, voiceLang(), dist, S.imperial) : instruction(step, voiceLang(), dist, S.imperial));
function speakPhrase(key, nav, priority = 'normal') {
  if (S.sound !== 'all') return;
  const l = voiceLang();
  say({ id: `${nav ? nav.id : 'x'}:${key}`, text: sayable(phrase(key, l)), lang: l, loud: S.loudVoice, group: key === 'arrive' ? 'arrive' : nav?.id, priority, isValid: key === 'updated' && nav ? navIs(nav) : undefined });
}
// Warnings go next in line, but never cut off a sentence that is being spoken.
function speakAlert(key, id) {
  const l = voiceLang();
  say({ id, ttl: 15000, loud: true, group: 'alert', text: sayable(phrase(key, l)), lang: l, priority: 'high', maxAge: 8000 });
}
function speakHazard(type) {
  if (S.alertSound !== 'both') return;
  const l = voiceLang();
  say({ id: `hz:${l}:${type}`, ttl: 15000, loud: true, group: 'alert', text: sayable(hazardSpeech(type, l)), lang: l, priority: 'high', maxAge: 8000 });
}
// Get the natural voice ready (loads the model), so the first sentence of a trip is not waiting for it.
function warmVoice() {
  if (!S.voice) return;
  neural.warm(voiceLang()).catch(() => {});
  if (S.rally && paceLang() !== voiceLang()) neural.warm(paceLang()).catch(() => {});
}
// Once per language: tell people a natural voice exists, if they have none yet.
function offerNaturalVoice() {
  const l = voiceLang(), fam = familyOf(l);
  if (!S.voice || !fam || !neural.supported || neural.mode !== 'natural' || neural.phoneFirst(fam) || neural.installedVoice(l)) return;
  const asked = store.get('nvAsked', []);
  if (asked.includes(fam)) return;
  store.set('nvAsked', [...asked, fam]);
  const v = neural.pickOf(fam);
  toast(tr('A natural voice is available ({size} download, once).', { size: mb(v.size) }), { label: tr('Download'), run: () => { neural.download(v.id).then(() => { toast(tr('Natural voice ready')); warmVoice(); }).catch((e) => toast(tr('Download failed: {why}', { why: e.message }))); toast(tr('Downloading the natural voice…')); } }, 6000);
}

// ---- Rally pace notes ------------------------------------------------------------------------
// A rally co-driver for any road (js/rally/): corners graded 1 (slowest) to 6, hairpins, squares,
// chicanes, junctions, roundabouts, crests and dips, worked out from the road geometry of the route
// (or, in drive mode without a route, of the road you are on) and read just in time through the same
// speech queue as everything else, so calls never overlap and play alongside your music.
const elevation = createElevation({ onTile: () => rally.tileArrived() });
const rally = createRally({
  elevation, crests: () => S.rallyCrests,
  speak: (call, ctx) => {
    if (S.sound !== 'all') return;
    const l = paceLang();
    const pos = call.notes[0].note.pos;
    // Metres from where you are now to the first corner of the call.
    const left = () => (ctx.nav ? call.at - ctx.nav.progress.along : pos && S.here ? distance(S.here, pos) : 0);
    say({
      id: `pn:${call.id}`, text: callText(call, l), lang: l, loud: true, group: ctx.nav ? ctx.nav.id : 'pace-free', topic: null,
      // next in line ahead of other sentences (never cutting one off), and quick to fall back to the phone voice
      priority: 'high', prepareTimeout: 1500, maxAge: 15000, ttl: 60000,
      // Judged again at the moment it would start, with the speed you drive then: a call that could no
      // longer be said before you reach the corner is dropped instead of being read in the corner.
      isValid: () => {
        if (ctx.nav ? !(S.nav === ctx.nav && rallyOn(ctx.nav)) : !(!S.nav && freePaceOn())) return false;
        const v = Math.max(S.speed || 0, 3);
        return left() > Math.max(15, v * Math.min(2.5, 0.6 + (call.talk || 1) * 0.6));
      },
    });
  },
  prefetch: (call) => { if (S.voice) speaker.prefetch({ lang: paceLang(), text: callText(call, paceLang()), loud: true }); },
});
const rallyOn = (nav) => !!(S.rally && nav && nav.mode === 'car' && nav.route.mode === 'car');
const freePaceOn = () => S.rally && S.rallyFree && S.drive && S.sound === 'all';
let paceShown = false;

// Driving without a route: follow the road you are on.
function paceFree() {
  if (S.nav) return;
  if (!freePaceOn() || !S.here || S.course === null || !(S.speed > 3)) {
    if (paceShown) { rally.reset(); renderPaceStrip(); }
    return;
  }
  rally.free(limits.roads(S.here), S.here, S.course, S.speed);
  renderPaceStrip(0);
}

// The strip under the banner (or the search bar) with the next notes.
function renderPaceStrip(along = null) {
  const el = $('pace-strip');
  const show = along !== null && (S.nav ? rallyOn(S.nav) : freePaceOn());
  const items = show ? rally.upcoming(along, 3) : [];
  if (!items.length) { el.classList.add('hidden'); paceShown = show; return; }
  paceShown = true;
  el.classList.remove('hidden');
  el.classList.toggle('free', !S.nav);
  const html = items.map(({ note, dist }, i) => `<span class="pn${i ? '' : ' first'}${note.mods.caution ? ' caution' : ''}"><b>${escapeHtml(noteGlyph(note))}</b><span>${escapeHtml(noteShort(note, uiLang()).replace(/^[LR]\d? ?/, ''))}</span><small>${fmtDistance(dist, S.imperial)}</small></span>`).join('');
  if (el.innerHTML !== html) el.innerHTML = html;
}

// Where along a route each point of a custom route lies (in order).
function customAlongs(nav, points) {
  const out = [];
  let lo = 0;
  for (const p of points) { const a = alongOf(nav.geometry, nav.cum, p, lo); out.push(a); lo = a; }
  return out;
}

// Drive a custom route: from where you are to its first point if you are not there yet, then through
// all of its points. Without a connection the route stored with it is used.
async function startCustomRoute(rec) {
  closeSheet();
  if (!rec || !rec.points || rec.points.length < 2) return;
  const pts = rec.points.slice();
  const fromHere = S.here && distance(S.here, pts[0]) > 150;
  toast(tr('Preparing {name}…', { name: rec.name }));
  let route;
  try {
    route = await planVia('car', fromHere ? [S.here, ...pts] : pts);
  } catch (e) {
    const geom = customRoutes.decodeGeometry(rec.geometry);
    if (geom.length < 2) { toast(tr('Could not calculate the route: {why}', { why: e.message })); return; }
    route = customRoutes.offlineRoute(geom, rec.name);
    toast(tr('No connection to the router: driving the saved route without turn directions'));
  }
  if (S.nav) { speaker.stop(); endNav(); }
  S.place = { title: rec.name, subtitle: tr('Custom route'), kind: 'custom route', coord: pts[pts.length - 1] };
  placeMarker.setLngLat(S.place.coord).addTo(map);
  S.results = { car: [route] };
  S.selected = { mode: 'car', alternative: 0 };
  drawSelected(true);
  S.pendingCustom = { id: rec.id, points: pts };
  if (!S.rally) toast(tr('Tip: switch on Rally pace notes (🏁) for co-driver calls on this route'), null, 5000);
  startNav();
}

const builder = createBuilder({
  map, planVia, openSheet, closeSheet, toast, setOverlay, fmtDistance, imperial: () => S.imperial, escapeHtml,
  onSave: (rec) => customRoutes.saveRoute(rec),
  onDrive: (rec) => startCustomRoute(rec),
});

function paintRallyButton() {
  const b = $('nav-rally');
  if (!b) return;
  const on = S.rally && S.nav && S.nav.mode === 'car';
  b.classList.toggle('on', !!on);
  b.classList.toggle('hidden', !S.nav || S.nav.mode !== 'car');
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
}
$('nav-rally').onclick = () => {
  S.rally = !S.rally; store.set('rally', S.rally);
  paintRallyButton();
  if (!S.rally) { speaker.cancel((q) => String(q.id).startsWith('pn:')); renderPaceStrip(); }
  toast(tr(S.rally ? 'Rally pace notes on' : 'Rally pace notes off'));
  navKey = '';
  if (S.nav && S.here) navUpdate();
};

// Only touches the page when the picture changes: this runs with every GPS fix.
function setIcon(el, html) { if (el.wbHtml !== html) { el.wbHtml = html; el.innerHTML = html; } }
// Under the instruction: the lanes to be in (within a kilometre of the turn) and, when the turn after follows closely, that one too.
function paintAhead(next, toNext = 0, after = null, gap = Infinity, afterNext = null) {
  const lanes = next && toNext < 1000 ? lanesHtml(next) : '';
  setIcon($('nav-lanes'), lanes);
  $('nav-lanes').classList.toggle('hidden', !lanes);
  const then = next && after && gap < 300 && next.maneuver?.type !== 'arrive' ? `${escapeHtml(tr('Then'))} ${turnIcon(after, afterNext, 26)} <span>${escapeHtml(after.maneuver?.type === 'arrive' ? tr('your destination') : after.name || after.ref || '')}</span>` : '';
  setIcon($('nav-then'), then);
  $('nav-then').classList.toggle('hidden', !then);
}

// Banner while travelling by public transport: the street-by-street walking steps, or the vehicle to take.
function transitBanner(n) {
  const route = n.route, now = Date.now();
  let idx = route.legs.findIndex((l) => l.end.getTime() > now);
  if (idx < 0) idx = route.legs.length - 1;
  const leg = route.legs[idx];
  const next = route.legs[idx + 1];
  const arrow = $('nav-arrow'), dist = $('nav-dist'), instr = $('nav-instr');
  dist.classList.add('long');
  paintAhead(null);
  if (leg.mode === 'WALK') {
    const then = next ? tr(', then {what} at {time}', { what: next.label || tr('your connection'), time: fmtClock(next.start) }) : '';
    const toGo = leg.toPos ? distance(S.here, leg.toPos) : null;
    if (leg.walk && leg.walk.steps.length && leg.walk.geometry.length > 1) {
      if (!leg.walkNav) leg.walkNav = prepareNav(leg.walk);
      const w = leg.walkNav, near = nearestOnLine(w.geometry, w.cum, S.here);
      let i = 0;
      while (i + 1 < w.starts.length && w.starts[i + 1] <= near.along) i++;
      const st = w.route.steps[i + 1] || w.route.steps[i];
      const toNext = Math.max(0, (w.starts[i + 1] ?? w.total) - near.along);
      const last = st.maneuver.type === 'arrive';
      setIcon(arrow, last ? icon('walk', 48) : turnIcon(st, w.route.steps[i + 2], 56));
      dist.textContent = last ? tr('Walk to {place}', { place: leg.to }) : fmtDistance(toNext, S.imperial);
      instr.textContent = last ? tr('{d} to go', { d: fmtDistance(Math.max(toNext, 0), S.imperial) }) + then : stepText(st);
      if (S.navOpen) renderNavSteps(idx, i);
    } else {
      setIcon(arrow, icon('walk', 48));
      dist.textContent = tr('Walk to {place}', { place: leg.to });
      instr.textContent = `${toGo !== null ? tr('{d} to go', { d: fmtDistance(toGo, S.imperial) }) : tr('Arrive {time}', { time: fmtClock(leg.end) })}${then}`;
      if (S.navOpen) renderNavSteps(idx, -1);
    }
    return;
  }
  setIcon(arrow, vehicleIcon(leg.mode, 48));
  dist.textContent = `${leg.label}${leg.headsign ? ' → ' + leg.headsign : ''}`;
  if (now < leg.start.getTime()) {
    instr.textContent = `${tr('Board at')} ${leg.from}${leg.fromTrack ? ', ' + tr('platform {n}', { n: leg.fromTrack }) : ''} · ${fmtClock(leg.start)}`;
  } else {
    instr.textContent = `${leg.stops ? stopsText(leg.stops) + ' · ' : ''}${tr('Get off at')} ${leg.to}${leg.toTrack ? ', ' + tr('platform {n}', { n: leg.toTrack }) : ''} · ${fmtClock(leg.end)}`;
  }
  if (S.navOpen) renderNavSteps(idx, -1);
}

// A web app cannot guide you with the screen off; these can, so the destination can go to them.
function handOver(n) {
  const [lon, lat] = n.dest.coord;
  const g = { car: 'driving', bike: 'bicycling', foot: 'walking', transit: 'transit' }[n.mode], a = { car: 'd', bike: 'b', foot: 'w', transit: 'r' }[n.mode];
  return `<h3>${tr('With the screen off')}</h3><p class="note">${tr('Browsers pause Waybound then. Continue in a maps app instead:')}</p><div class="row"><a class="btn small" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=${g}">Google Maps</a><a class="btn small" target="_blank" rel="noopener" href="https://maps.apple.com/?daddr=${lat},${lon}&dirflg=${a}">Apple Maps</a></div>`;
}

// The arrow at the side of the bottom banner opens what is still to come.
function renderNavSteps(i = 0, extra = 0) {
  const n = S.nav, box = $('nav-steps');
  if (!n) return;
  const pace = rallyOn(n) ? rally.upcoming(n.progress.along, 12) : null;
  const key = `${n.mode}:${i}:${n.mode === 'transit' ? extra : ''}:${S.rally}:${pace ? pace.map((x) => x.note.id).join(',') + Math.round(n.progress.along / 50) : ''}`;
  if (key === navKey) return;
  navKey = key;
  let html;
  if (pace) {
    html = `<h3>${tr('Pace notes')}</h3><ol class="walk-steps open pace-list">${pace.map(({ note, dist }) => `<li><span class="s-arrow">${escapeHtml(noteGlyph(note))}</span><span>${escapeHtml(noteShort(note, uiLang()))} <small>${fmtDistance(dist, S.imperial)}</small></span></li>`).join('') || `<li>${tr('No corners ahead')}</li>`}</ol>`;
  } else if (n.mode === 'transit') {
    html = `<h3>${tr('Your trip')}</h3>${legsHtml(n.route, i)}`;
  } else {
    const rest = n.route.steps.slice(i + 1);
    html = `<h3>${tr('On your route')}</h3>${kindChips(ROUTE_KINDS, 'data-routekind')}<h3>${tr('Coming up')}</h3><ol class="walk-steps open">${stepsHtml(rest)}</ol>`;
  }
  html = `<div class="nav-tools"><button class="btn small" data-navtool="settings">${icon('settings', 18)}${tr('Settings')}</button><button class="btn small" data-navtool="overview">${icon('route-overview', 18)}${tr('Whole route')}</button></div>${n.mode === 'car' ? `<div class="nav-tools"><button class="btn small" data-navtool="parking">${icon('parking', 18)}${tr('Parking at the destination')}</button></div>` : ''}${html}`;
  html += handOver(n);
  if (n.mode === 'car') html = `<div class="setting rally-row"><span>${icon('rally', 22)}${tr('Rally pace notes')}</span>${switchBtn('navrally', S.rally, tr('Rally pace notes'))}</div>${html}`;
  const keep = box.scrollTop;
  box.innerHTML = html;
  box.scrollTop = keep;
  box.querySelectorAll('[data-navrally]').forEach((b) => { b.onclick = () => $('nav-rally').onclick(); });
  const now = box.querySelector('.leg.now');
  if (now && n.mode === 'transit') now.scrollIntoView({ block: 'nearest' });
}
$('nav-steps').addEventListener('click', (e) => {
  const b = e.target.closest('[data-routekind]'), t = e.target.closest('[data-navtool]');
  if (b) showRouteKind(b.dataset.routekind);
  if (!t) return;
  $('nav-more').onclick(); // close the panel first
  if (t.dataset.navtool === 'settings') renderSettings('home');
  else if (t.dataset.navtool === 'parking') { if (S.nav) showParking(S.nav.dest); }
  else if (S.nav) { // the whole way that is left; the driving view comes back by itself, or with the locate button
    S.nav.free = true; lastHandCam = Date.now();
    $('btn-locate').classList.remove('following');
    const g = S.nav.geometry, box = new maplibregl.LngLatBounds(S.here || g[0], S.here || g[0]);
    g.slice(Math.max(0, nearestOnLine(g, S.nav.cum, S.here || g[0]).index)).forEach((c) => box.extend(c));
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); // the driving view's own padding would be added
    const h = window.innerHeight;
    map.fitBounds(box, { padding: { top: h * 0.26, bottom: h * 0.28, left: h < 480 ? window.innerWidth * 0.5 : 60, right: 80 }, pitch: 0, bearing: 0, maxZoom: 16, duration: 900 });
  }
});
$('nav-more').onclick = () => {
  S.navOpen = !S.navOpen;
  $('nav-more').classList.toggle('open', S.navOpen);
  $('nav-more').setAttribute('aria-expanded', String(S.navOpen));
  document.body.classList.toggle('nav-open', S.navOpen);
  $('nav-steps').classList.toggle('hidden', !S.navOpen);
  navKey = '';
  if (S.navOpen) navUpdate();
};

// A new route from where you are, the way you are heading. Tried again with growing pauses while there is no
// connection; the old route stays on the map meanwhile.
async function reroute(n) {
  if (S.nav !== n || n.rerouting || !S.here || !n.retry.ready(Date.now())) return;
  n.rerouting = true;
  if (!n.lost) $('nav-instr').textContent = tr('Finding a new route…');
  const along = n.progress.along;
  try {
    const heading = S.speed > 3 && S.course !== null && n.mode === 'car' ? S.course : null;
    const rest = n.custom ? n.custom.points.filter((p, k) => n.custom.along[k] > along + 30) : [];
    const routes = rest.length ? [await planVia(n.mode, [S.here, ...rest])] : await planOne(n.mode, S.here, n.dest.coord, { heading });
    if (S.nav !== n || !n.off) return; // ended, or back on the route meanwhile
    S.nav = { ...prepareNav(routes[0]), mode: n.mode, dest: n.dest, free: n.free, holdVoice: n.holdVoice, custom: n.custom ? { ...n.custom, points: rest } : null };
    if (S.nav.custom) S.nav.custom.along = customAlongs(S.nav, rest);
    speaker.cancel((q) => q.group === n.id); // directions of the old route are no use any more
    setOverlay('wb-route', { type: 'FeatureCollection', features: routeFeatures(S.nav.route) });
    setOverlay('wb-alt', EMPTY);
    trips.save(S.nav);
    speakPhrase('updated', S.nav);
    navUpdate();
  } catch {
    n.retry.fail(Date.now()); n.lost = true;
    if (S.nav === n) $('nav-instr').textContent = tr('No connection for a new route. Return to the marked route, or wait: it is tried again by itself.');
  } finally { n.rerouting = false; }
}
window.addEventListener('online', () => { if (S.nav && S.nav.lost) { S.nav.retry.reset(); reroute(S.nav); } });

// estimated: the position is a guess along the route (no signal), so it can neither leave the route nor arrive.
function navUpdate(estimated = false) {
  const n = S.nav;
  if (!n || !S.here) return;
  const now = Date.now(), transitTrip = n.route.mode === 'transit';
  const accuracy = S.pos?.coords.accuracy || 10;
  const since = n.progress.at ? Math.min(60, (now - n.progress.at) / 1000) : 3600;
  const near = matchRoute(n.geometry, n.cum, S.here, {
    last: n.progress.at || n.progress.along ? n.progress.along : null, room: 150 + Math.max(S.speed || 0, 8) * since * 1.5,
    course: S.course, speed: S.speed || 0, accuracy,
  });
  const where = estimated === true || transitTrip ? 'on' : n.offRoute.update({ dist: near.dist, turn: near.turn, accuracy, speed: S.speed || 0, mode: n.mode });
  n.off = n.offRoute.score || n.offRoute.wrong;
  if (where === 'on' && n.lost) { n.lost = false; n.retry.reset(); }
  // How far along you are only ever grows (GPS noise would otherwise flip the step and repeat announcements).
  const along = where === 'on' && estimated !== true ? advance(n.progress, near.along, now, S.speed) : n.progress.along;
  const i = transitTrip ? 0 : stepAt(n.starts, along);
  const left = Math.max(0, n.total - along);
  const durLeft = transitTrip ? Math.max(0, (n.route.end - now) / 1000) : secondsLeft(n.route.steps, n.starts, n.total, i, along, n.route.duration);
  if (now - tripSavedAt > 5000) { tripSavedAt = now; trips.touch(n); }

  $('nav-left').textContent = fmtDistance(left, S.imperial);
  $('nav-time').textContent = fmtDuration(durLeft);
  $('nav-eta').textContent = fmtClock(new Date(now + durLeft * 1000));
  n.left = left; n.secondsLeft = durLeft;

  if (estimated !== true && accuracy < 100 && (left < 25 || (distance(S.here, n.dest.coord) < 20 && along > n.total * 0.8))) {
    speakPhrase('arrive', n, 'high');
    endNav(tr('You have arrived at {place}', { place: n.dest.title }));
    return;
  }

  // Camera: heading-up, tilted, you near the bottom of the screen.
  if (!n.free) {
    const ahead = Math.min(n.geometry.length - 1, near.index + 1);
    const routeBearing = near.dist < 40 ? pointAt(n.geometry, n.cum, near.along).course : bearing(S.here, n.geometry[ahead]);
    const heading = S.speed > 2 && S.course !== null ? S.course : routeBearing;
    if (n.route.mode === 'car') driveCamera(heading);
    else {
      camGoal = { bearing: heading, pitch: 55, zoom: 17, top: cameraTop(0.35) };
    }
  }

  if (transitTrip) { transitBanner(n); return; }

  if (where === 'off') { reroute(n); return; }
  if (n.lost) return; // off the route without a connection: the banner says so

  // Next maneuver, and the one after it.
  n.step = i;
  const next = n.route.steps[i + 1] || n.route.steps[i];
  const toNext = Math.max(0, (n.starts[i + 1] ?? n.total) - along);
  n.next = next; n.toNext = toNext; n.after = n.route.steps[i + 2] || null; n.afterGap = n.after ? next.distance : null;
  // The step after a roundabout's entry only says how to leave it: "then" means the turn after that.
  const st = n.route.steps, leaving = /^exit (roundabout|rotary)$/.test(st[i + 2]?.maneuver?.type || '');
  const k = i + (leaving ? 3 : 2);
  setIcon($('nav-arrow'), turnIcon(next, st[i + 2], 56));
  paintAhead(next, toNext, st[k], (n.starts[k] ?? Infinity) - (n.starts[i + 1] ?? 0), st[k + 1]);
  $('nav-dist').textContent = fmtDistance(toNext, S.imperial);
  // On the last stretch the sign names where you are going; "You have arrived" comes on arrival (endNav).
  $('nav-instr').textContent = next.maneuver?.type === 'arrive' ? tr('Destination: {place}', { place: n.dest.title }) : stepText(next);
  $('nav-dist').classList.remove('long');
  if (S.navOpen) renderNavSteps(i, toNext);

  // Rally pace notes: read from the road geometry ahead; they replace the normal turn directions
  // unless both are wanted (Settings, Rally pace notes).
  if (rallyOn(n)) {
    if (!n.holdVoice) rally.route(n, along, S.speed);
    renderPaceStrip(along);
    if (!S.rallyTurns) return;
  } else if (paceShown) renderPaceStrip();

  if (n.holdVoice || where !== 'on' || next.maneuver?.type === 'arrive') return; // "You have arrived" is said once, on arrival
  const marks = marksFor(n.mode, S.speed), last = marks.length - 1;
  const said = n.said.get(i + 1) ?? -1;
  // Two turns close together are said in one breath, because there is no time for the second one on its own.
  const quick = n.after && n.after.maneuver?.type !== 'arrive' && !/^exit /.test(n.after.maneuver?.type || '') && n.afterGap < Math.max(80, (S.speed || 0) * 7) ? n.after : null;
  const due = dueMark(marks, toNext, said);
  if (due !== null) {
    n.said.set(i + 1, due);
    if (due === 0 && last === 2 && S.brief) return;
    if (due === last && quick) n.said.set(i + 2, last - 1);
    speakStep(n, next, due === last ? null : toNext, `${i + 1}:${due}`, due === last ? 'last' : '', due === last ? quick : null);
  } else if (S.sound === 'all') {
    // Prepare the audio of the last call while it is still ahead, so it starts the moment it is due.
    if (said < last && toNext > marks[last] && toNext <= marks[last] + 500) speaker.prefetch({ lang: voiceLang(), loud: S.loudVoice, text: stepSentence(next, null, quick) });
  }
}

// ---- Background --------------------------------------------------------------------------------
// Browsers stop GPS and scripts of a page that is not on screen (iPhone, Android and Firefox alike), so a web
// app cannot navigate from the background. What it can do: keep the trip, say so in a notification, and be right
// again within a moment of coming back.
let hiddenAt = 0;
async function showNotice() {
  try {
    if (!S.bgNotify || !S.nav || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    if (!document.hidden || !S.nav) return;
    const n = S.nav;
    await reg.showNotification(tr('Navigation is paused'), {
      tag: 'wb-nav', icon: 'icons/icon-192.png',
      body: tr('Tap to go back to the directions to {place}.', { place: n.dest.title }) + (n.next ? ` ${stepText(n.next)}.` : ''),
    });
  } catch { /* no notifications here */ }
}
async function closeNotice() {
  try { const reg = await navigator.serviceWorker.getRegistration(); for (const x of await reg.getNotifications({ tag: 'wb-nav' })) x.close(); } catch { /* none */ }
}
function leaving() { if (S.nav) trips.touch(S.nav); }
window.addEventListener('pagehide', leaving);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); leaving(); showNotice(); return; }
  closeNotice();
  if (!hiddenAt || Date.now() - hiddenAt < 5000) return;
  // You may be kilometres further: take the next fix as it comes, wherever it is on the route.
  gps.reset(); coaster.stop(); pointersDown.clear();
  if (S.nav) { S.nav.progress.at = 0; S.nav.offRoute.reset(); S.nav.off = 0; S.nav.retry.reset(); $('nav-dist').textContent = ''; $('nav-instr').textContent = tr('Finding your location…'); }
});

// The trip that was running when the page went away.
function resumeTrip(trip) {
  if (S.nav) return;
  S.place = trip.dest;
  placeMarker.setLngLat(trip.dest.coord).addTo(map);
  S.results = { [trip.mode]: [trip.route] };
  S.selected = { mode: trip.mode, alternative: 0 };
  S.pendingCustom = trip.custom;
  drawSelected(false);
  startNav({ along: trip.along });
}
function offerTrip() {
  const trip = trips.load();
  if (!trip) return;
  if (trip.auto) { resumeTrip(trip); toast(tr('Trip to {place} restored. Tap the screen once for sound.', { place: trip.dest.title }), null, 6000); return; }
  const box = document.createElement('div');
  box.className = 'resume panel'; box.setAttribute('role', 'dialog');
  box.innerHTML = `<b>${escapeHtml(tr('Continue to {place}?', { place: trip.dest.title }))}</b><div class="row"><button class="btn primary" data-go>${tr('Continue')}</button><button class="btn" data-no>${tr('End trip')}</button></div>`;
  box.querySelector('[data-go]').onclick = () => { box.remove(); resumeTrip(trip); };
  box.querySelector('[data-no]').onclick = () => { box.remove(); trips.clear(); };
  document.body.appendChild(box);
}

// ---------------------------------------------------------------------------
// Friends and parties
// ---------------------------------------------------------------------------
const friendMarkers = new Map(); // id -> { marker, el }
let partyMarker = null;
let lastPartyDest = null;

function initials(name) { return (name || '?').slice(0, 2).toUpperCase(); }

function renderFriendsOnMap(st) {
  const me = st.user?.id;
  const seen = new Set();
  const visibleIds = new Set([...st.friends.map((f) => f.id), ...st.members.map((m) => m.id)]);
  for (const [id, loc] of st.locations) {
    if (id === me || !visibleIds.has(id)) continue;
    const prof = social.profileOf(id);
    if (!prof) continue;
    seen.add(id);
    const coord = [loc.lon, loc.lat];
    let fm = friendMarkers.get(id);
    if (!fm) {
      const el = document.createElement('div');
      el.className = 'friend-marker';
      el.onclick = (e) => { e.stopPropagation(); showFriend(id); };
      fm = { el, marker: new maplibregl.Marker({ element: el, anchor: 'top' }).setLngLat(coord).addTo(map) };
      friendMarkers.set(id, fm);
    }
    const age = Date.now() - new Date(loc.updated_at).getTime();
    fm.el.classList.toggle('stale', age > 10 * 60000);
    fm.el.innerHTML = `<div class="avatar" style="background:${prof.color}">${escapeHtml(initials(prof.username))}</div><div class="name">${escapeHtml(prof.username)}</div>`;
    fm.marker.setLngLat(coord);
    // Trails: the way each friend has travelled while the app is open.
    const trail = S.trails.get(id) || [];
    const last = trail[trail.length - 1];
    if (!last || distance(last, coord) > 5) { trail.push(coord); if (trail.length > 400) trail.shift(); }
    S.trails.set(id, trail);
  }
  for (const [id, fm] of friendMarkers) if (!seen.has(id)) { fm.marker.remove(); friendMarkers.delete(id); }

  setOverlay('wb-trails', {
    type: 'FeatureCollection',
    features: [...S.trails].filter(([id, t]) => seen.has(id) && t.length > 1).map(([id, t]) => ({
      type: 'Feature', properties: { color: social.profileOf(id)?.color || '#888' }, geometry: { type: 'LineString', coordinates: t },
    })),
  });

  // Party: destination flag and a dashed line from every member to it.
  const p = st.party;
  if (p && p.dest_lat != null) {
    const dest = [p.dest_lon, p.dest_lat];
    if (!partyMarker) {
      const el = document.createElement('div');
      el.className = 'place-marker';
      el.textContent = '🚩';
      el.onclick = (e) => { e.stopPropagation(); openFriends(); };
      partyMarker = new maplibregl.Marker({ element: el, anchor: 'bottom-left' });
    }
    partyMarker.setLngLat(dest).addTo(map);
    const feats = [];
    for (const m of st.members) {
      const loc = m.id === me ? (S.here ? { lon: S.here[0], lat: S.here[1] } : st.locations.get(m.id)) : st.locations.get(m.id);
      if (loc) feats.push({ type: 'Feature', properties: { color: m.color }, geometry: { type: 'LineString', coordinates: [[loc.lon, loc.lat], dest] } });
    }
    setOverlay('wb-party', { type: 'FeatureCollection', features: feats });
    const key = `${p.id}:${p.dest_lat}:${p.dest_lon}`;
    if (lastPartyDest && lastPartyDest !== key && p.owner !== me && !S.nav) {
      toast(tr('Party destination: {place}', { place: p.dest_name || tr('new place') }), { label: tr('Route'), run: () => routeToParty() });
    }
    lastPartyDest = key;
  } else {
    partyMarker?.remove();
    setOverlay('wb-party', EMPTY);
    lastPartyDest = p ? `${p.id}:none` : null;
  }

  const badge = $('friends-badge');
  badge.textContent = st.incoming.length;
  badge.classList.toggle('hidden', !st.incoming.length);
}

function showFriend(id) {
  const prof = social.profileOf(id);
  const loc = social.state.locations.get(id);
  if (!prof || !loc) return;
  const coord = [loc.lon, loc.lat];
  const age = Date.now() - new Date(loc.updated_at).getTime();
  const sp = loc.speed != null ? `${Math.round(loc.speed * (S.imperial ? 2.236936 : 3.6))} ${S.imperial ? 'mph' : 'km/h'}` : '';
  openSheet('friend', `
    <h2>${escapeHtml(prof.username)}</h2>
    <div class="sub">${fmtAgo(age)}${sp ? ' · ' + sp : ''}${S.here ? ' · ' + tr('{d} away', { d: fmtDistance(distance(S.here, coord), S.imperial) }) : ''}</div>
    <div class="row"><button class="btn primary" id="fr-go">${escapeHtml(tr('Go to {place}', { place: prof.username }))}</button><button class="btn" id="fr-show">${tr('Show')}</button></div>`);
  $('fr-go').onclick = () => { S.place = { title: prof.username, subtitle: tr('Friend'), kind: 'friend', coord }; directions(); };
  $('fr-show').onclick = () => map.flyTo({ center: coord, zoom: 16 });
}

function routeToParty() {
  const p = social.state.party;
  if (!p || p.dest_lat == null) return;
  S.place = { title: p.dest_name || tr('Party destination'), subtitle: p.name, kind: 'party', coord: [p.dest_lon, p.dest_lat] };
  placeMarker.setLngLat(S.place.coord).addTo(map);
  directions();
}

async function partyHere() {
  const st = social.state;
  try {
    if (st.party) { await social.setPartyDestination(S.place); toast(tr('Party destination updated')); }
    else { await social.createParty(tr("{name}'s party", { name: st.profile?.username || tr('My') }), S.place); toast(tr('Party started. Invite friends from the Friends panel.')); }
    openFriends();
  } catch (err) { toast(err.message); }
}

function openFriends() {
  if (!social.configured()) return renderSetup();
  if (!social.state.ready) { openSheet('friends', `<h2>${tr('Friends')}</h2><p class="sub">${tr('Connecting…')}</p>`); return; }
  if (!social.state.user) return renderAuth();
  if (social.state.needsUsername) return renderUsername();
  if (!social.state.profile) { openSheet('friends', `<h2>${tr('Friends')}</h2><p class="sub">${tr('Loading…')}</p>`); return; }
  renderFriendsPanel();
}
$('btn-friends').onclick = () => (S.panel === 'friends' ? closeSheet() : openFriends());

function renderSetup() {
  openSheet('friends', `
    <h2>${tr('Friends and parties')}</h2>
    <p class="note">${tr('Friends, live locations and parties need a free Firebase project. Follow "Set up friends and parties" in the README, then paste the <code>firebaseConfig</code> snippet here (saved on this device only), or put it in <code>js/config.js</code> so it works for everyone.')}</p>
    <label class="field">Firebase config<textarea id="fb-config" rows="7" placeholder="${tr('const firebaseConfig = {&#10;  apiKey: &quot;…&quot;,&#10;  authDomain: &quot;…&quot;,&#10;  databaseURL: &quot;…&quot;,&#10;  …&#10;};')}"></textarea></label>
    <div class="row"><button class="btn primary" id="fb-save">${tr('Save and connect')}</button></div>`);
  $('fb-save').onclick = () => {
    const cfg = parseFirebaseConfig($('fb-config').value);
    if (!cfg.apiKey || !cfg.databaseURL) { toast(tr('The config needs at least apiKey and databaseURL')); return; }
    localStorage.setItem('wb.firebase', JSON.stringify(cfg));
    location.reload();
  };
}

function renderAuth(msg = '', emailMode = false) {
  const err = msg ? `<p class="error">${escapeHtml(msg)}</p>` : '';
  if (emailMode) {
    openSheet('friends', `
      <h2>${tr('Sign in with email')}</h2>
      <form id="auth-form">
        <label class="field">${tr('Email')}<input id="au-email" type="email" autocomplete="email" required></label>
        <label class="field">${tr('Password')}<input id="au-pass" type="password" autocomplete="current-password" required minlength="6"></label>
        ${err}
        <div class="row"><button class="btn primary" type="submit" id="au-in">${tr('Sign in')}</button>
        <button class="btn" type="button" id="au-up">${tr('Create account')}</button>
        <button class="btn" type="button" id="au-back">${tr('Back')}</button></div>
      </form>`);
    const go = async (create) => {
      try { await social.emailSignIn($('au-email').value.trim(), $('au-pass').value, create); }
      catch (e) { renderAuth(e.message, true); }
    };
    $('auth-form').onsubmit = (e) => { e.preventDefault(); go(false); };
    $('au-up').onclick = () => { if ($('auth-form').reportValidity()) go(true); };
    $('au-back').onclick = () => renderAuth();
    return;
  }
  openSheet('friends', `
    <h2>${tr('Join Waybound')}</h2>
    <p class="note">${tr('Sign in, pick a username, and your friends can add you. Your location is only shared with friends and party members, and only while sharing is on.')}</p>
    <div class="auth-buttons">
      <button class="btn auth google" id="au-google"><span class="g-logo">G</span> ${tr('Continue with Google')}</button>
      ${social.canUseApple() ? `<button class="btn auth apple" id="au-apple"> ${tr('Continue with Apple')}</button>` : ''}
      <button class="btn auth" id="au-email-btn">${tr('✉ Use email and password')}</button>
    </div>
    ${err}`);
  $('au-google').onclick = () => social.signInWith('google').catch((e) => renderAuth(e.message));
  if ($('au-apple')) $('au-apple').onclick = () => social.signInWith('apple').catch((e) => renderAuth(e.message));
  $('au-email-btn').onclick = () => renderAuth('', true);
}

function renderUsername(msg = '') {
  const suggestion = (social.state.user?.name || social.state.user?.email || '').split(/[@\s]/)[0].replace(/[^A-Za-z0-9_]/g, '').slice(0, 20);
  openSheet('friends', `
    <h2>${tr('Pick a username')}</h2>
    <p class="note">${tr('This is how friends find you. 3 to 20 letters, numbers or _.')}</p>
    <form class="inline-form" id="un-form"><input id="un-name" value="${escapeHtml(suggestion)}" autocapitalize="none" autocomplete="off" maxlength="20" required><button class="btn primary" type="submit">${tr('Save')}</button></form>
    ${msg ? `<p class="error">${escapeHtml(msg)}</p>` : ''}
    <div class="row"><button class="btn small" id="un-out">${tr('Sign out')}</button></div>`);
  $('un-form').onsubmit = async (e) => {
    e.preventDefault();
    try { await social.chooseUsername($('un-name').value); toast(tr('Welcome to Waybound')); }
    catch (err) { renderUsername(err.message); }
  };
  $('un-out').onclick = () => social.signOut();
}

function renderFriendsPanel() {
  const st = social.state;
  const me = st.user.id;
  const person = (p, extra = '') => `<li><div class="avatar" style="background:${p.color}">${escapeHtml(initials(p.username))}</div><div class="who"><b>${escapeHtml(p.username)}</b>${extra}</div>`;
  const friendRows = st.friends.map((f) => {
    const loc = st.locations.get(f.id);
    const where = loc ? `<small>${fmtAgo(Date.now() - new Date(loc.updated_at).getTime())}${S.here ? ' · ' + fmtDistance(distance(S.here, [loc.lon, loc.lat]), S.imperial) : ''}</small>` : `<small>${tr('not sharing location')}</small>`;
    return `${person(f, where)}${loc ? `<button class="btn small" data-show="${f.id}">${tr('Show')}</button>` : ''}<button class="icon-btn" data-remove="${f.id}" aria-label="${tr('Remove friend')}">✕</button></li>`;
  }).join('');
  const incoming = st.incoming.map((f) => `${person(f, `<small>${tr('wants to be friends')}</small>`)}<button class="btn small primary" data-accept="${f.id}">${tr('Accept')}</button><button class="btn small" data-decline="${f.id}">${tr('Decline')}</button></li>`).join('');
  const outgoing = st.outgoing.map((f) => `${person(f, `<small>${tr('request sent')}</small>`)}</li>`).join('');

  let party = '';
  if (st.party) {
    const p = st.party;
    party = `<div class="party-card">
      <b>${escapeHtml(p.name)}</b>
      <div class="sub">${tr('Destination: {place}', { place: p.dest_name ? escapeHtml(p.dest_name) : tr('not set yet (search a place and tap "Set as party destination")') })}</div>
      <div style="margin-top:8px">${tr('Code')} <span class="code">${escapeHtml(p.code)}</span></div>
      <ul class="people" style="margin-top:8px">${st.members.map((m) => `${person(m, m.id === p.owner ? `<small>${tr('host')}</small>` : '')}</li>`).join('')}</ul>
      <div class="row">
        ${p.dest_lat != null ? `<button class="btn primary" id="pt-route">${tr('Route me there')}</button>` : ''}
        <button class="btn" id="pt-invite">${tr('Invite')}</button>
        <button class="btn" id="pt-leave">${tr('Leave')}</button>
      </div></div>`;
  } else {
    const joinable = st.friendParties.map((p) => {
      const host = social.profileOf(p.owner);
      return `<li><div class="avatar" style="background:${host?.color || '#888'}">🚩</div><div class="who"><b>${escapeHtml(p.name)}</b><small>${p.dest_name ? tr('to {place}', { place: escapeHtml(p.dest_name) }) : tr('no destination yet')}</small></div><button class="btn small primary" data-join="${escapeHtml(p.code)}">${tr('Join')}</button></li>`;
    }).join('');
    party = `
      ${joinable ? `<ul class="people">${joinable}</ul>` : ''}
      <form class="inline-form" id="pt-join-form"><input id="pt-code" placeholder="${tr('Party code')}" maxlength="6" autocapitalize="characters"><button class="btn" type="submit">${tr('Join')}</button></form>
      <div class="row"><button class="btn" id="pt-new">${tr('New party')}</button></div>
      <p class="note">${tr('A party has one destination. Everyone in it sees each other live and can route there.')}</p>`;
  }

  openSheet('friends', `
    <h2>${escapeHtml(st.profile?.username || tr('You'))}</h2>
    <div class="setting"><span>${tr('Share my location with friends')}</span>
      <button id="sh-toggle" class="switch${st.sharing ? ' on' : ''}" role="switch" aria-checked="${st.sharing ? 'true' : 'false'}" aria-label="${tr('Share my location with friends')}"><i></i></button></div>
    <h3>${tr('Party')}</h3>${party}
    ${incoming ? `<h3>${tr('Requests')}</h3><ul class="people">${incoming}</ul>` : ''}
    <h3>${tr('Friends')}</h3>
    <form class="inline-form" id="add-form"><input id="add-name" placeholder="${tr('Add by username')}" autocapitalize="none" autocomplete="off"><button class="btn primary" type="submit">${tr('Add')}</button></form>
    <ul class="people">${friendRows}${outgoing}</ul>
    ${!st.friends.length && !outgoing ? `<p class="note">${tr('No friends yet. Ask them for their Waybound username.')}</p>` : ''}
    <div class="row"><button class="btn small" id="sign-out">${tr('Sign out')}</button></div>`);

  $('sh-toggle').onclick = () => { social.setSharing(!st.sharing); };
  $('add-form').onsubmit = async (e) => {
    e.preventDefault();
    const name = $('add-name').value.trim();
    if (!name) return;
    try { const r = await social.addFriend(name); toast(r === 'accepted' ? tr('You and {name} are now friends', { name }) : tr('Request sent to {name}', { name })); }
    catch (err) { toast(err.message); }
  };
  $('sign-out').onclick = () => social.signOut();
  document.querySelectorAll('[data-show]').forEach((b) => { b.onclick = () => { const l = st.locations.get(b.dataset.show); map.flyTo({ center: [l.lon, l.lat], zoom: 16 }); showFriend(b.dataset.show); }; });
  document.querySelectorAll('[data-remove]').forEach((b) => { b.onclick = () => social.removeFriend(b.dataset.remove).catch((e) => toast(e.message)); });
  document.querySelectorAll('[data-accept]').forEach((b) => { b.onclick = () => social.respond(b.dataset.accept, true).catch((e) => toast(e.message)); });
  document.querySelectorAll('[data-decline]').forEach((b) => { b.onclick = () => social.respond(b.dataset.decline, false).catch((e) => toast(e.message)); });
  document.querySelectorAll('[data-join]').forEach((b) => { b.onclick = () => joinParty(b.dataset.join); });
  if ($('pt-join-form')) $('pt-join-form').onsubmit = (e) => { e.preventDefault(); joinParty($('pt-code').value); };
  if ($('pt-new')) $('pt-new').onclick = () => social.createParty(tr("{name}'s party", { name: st.profile?.username || tr('My') }), S.place).catch((e) => toast(e.message));
  if ($('pt-route')) $('pt-route').onclick = () => routeToParty();
  if ($('pt-leave')) $('pt-leave').onclick = () => social.leaveParty().catch((e) => toast(e.message));
  if ($('pt-invite')) $('pt-invite').onclick = () => {
    const url = `${location.origin}${location.pathname}?party=${st.party.code}`;
    const text = tr('Join my Waybound party with code {code}', { code: st.party.code });
    if (navigator.share) navigator.share({ title: tr('Waybound party'), text, url }).catch(() => {});
    else navigator.clipboard?.writeText(`${text}: ${url}`).then(() => toast(tr('Invite link copied')));
  };
  void me;
}

async function joinParty(code) {
  try {
    const p = await social.joinParty(code);
    toast(tr('Joined {name}', { name: p.name }), p.dest_lat != null ? { label: tr('Route'), run: () => routeToParty() } : null);
  } catch (err) { toast(err.message); }
}

// Share the latest position as soon as we are signed in, and keep it fresh while
// standing still (the device only reports new fixes when you move).
function sharePosition() { if (S.pos) social.publishLocation(S.pos).catch(() => {}); }
setInterval(sharePosition, 30000);

social.onChange((st) => {
  renderFriendsOnMap(st);
  if (st.profile && st.sharing) sharePosition();
  if (st.profile) hazards.watch(S.here); else hazards.stopWatching();
  if (S.panel === 'friends') {
    // Don't wipe what the person is typing.
    const typing = document.activeElement && document.activeElement.tagName === 'INPUT' && $('sheet').contains(document.activeElement);
    if (!typing) openFriends();
  }
  if (st.profile && pendingPartyCode) { const c = pendingPartyCode; pendingPartyCode = null; joinParty(c); }
});

// ?party=CODE invite links
let pendingPartyCode = new URLSearchParams(location.search).get('party');
if (pendingPartyCode) history.replaceState(null, '', location.pathname);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
// An iOS-style switch. `value` is the data attribute value the click should set (the opposite of now).
const switchBtn = (attr, on, label, value = on ? '0' : '1') => `<button class="switch${on ? ' on' : ''}" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="${escapeHtml(label)}" data-${attr}="${escapeHtml(String(value))}"><i></i></button>`;
// A row of choices, one of them on.
const seg = (attr, now, items) => `<div class="seg">${items.map(([v, label]) => `<button data-${attr}="${v}" class="${v === now ? 'on' : ''}" aria-pressed="${v === now}">${escapeHtml(label)}</button>`).join('')}</div>`;
// Settings are a list of sections; each opens its own page.
const onOff = (on) => tr(on ? 'on' : 'off');
const langName = (id) => LANGS.find((l) => l.id === id).name;
const SETTINGS_PAGES = [
  { id: 'driving', icon: 'car', title: 'Driving', sub: () => `${tr('Drive mode')} ${onOff(S.drive)} · ${tr('auto drive')} ${onOff(S.autoDrive)} · ${tr('auto start')} ${onOff(S.autoStart)} · ${tr('pace notes')} ${onOff(S.rally)}` },
  { id: 'voice', icon: 'volume', title: 'Voice and language', sub: () => `${SOUND_NAME[S.sound]()} · ${S.voiceLang === 'auto' ? tr('automatic') + ', ' : ''}${langName(voiceLang())} · ${neural.installedVoice(voiceLang()) && neural.mode === 'natural' && !neural.phoneFirst(familyOf(voiceLang())) ? tr('natural voice') : tr('phone voice')}` },
  { id: 'language', icon: 'globe', title: 'App language', sub: () => (S.uiLang === 'auto' ? tr('Automatic') + ', ' : '') + UI_LANGS.find((l) => l.id === uiLang()).name },
  { id: 'map', icon: 'map', title: 'Map and display', sub: () => `${LOOKS[S.look].name} · ${tr(S.themeMode)} · ${S.imperial ? 'mph' : 'km/h'}` },
  { id: 'rally', icon: 'rally', title: 'Rally pace notes', sub: () => `${tr(S.rally ? 'On' : 'Off')} · ${langName(paceLang())} · ${customRoutes.listRoutes().length === 1 ? tr('1 custom route') : tr('{n} custom routes', { n: customRoutes.listRoutes().length })}` },
  { id: 'alerts', icon: 'report', title: 'Alerts and speed limits', sub: () => `${tr('Speed limit bar')} ${onOff(S.limitsOn)} · ${tr('trap alerts')} ${onOff(S.alerts)}` },
  { id: 'battery', icon: 'battery', title: 'Battery and background', sub: () => `${tr('Battery saver')} ${S.saver === 'auto' ? tr('automatic') : onOff(S.saver === 'on')}` },
  { id: 'offline', icon: 'download', title: 'Offline map', sub: () => { const s = offline.info(); return s ? tr('Saved: {km} km', { km: s.radiusKm }) : tr('Nothing saved'); } },
  { id: 'homescreen', icon: 'device', title: 'Home screen app', sub: () => `${tr('Solid status bar')} ${onOff(S.solidBar)} · ${tr('icon')} ${S.homeIcon === 'match' ? tr('follows the map style') : S.homeIcon === 'default' ? tr('default') : LOOKS[S.homeIcon]?.name}` },
  { id: 'about', icon: 'info', title: 'About and credits', sub: () => tr('Tips, screen info, credits') },
];

// One line of a language list. `now` is the current choice.
const langBtn = (attr, id, now, name, small = '') => `<button class="lang${now === id ? ' on' : ''}" role="radio" aria-checked="${now === id}" data-${attr}="${id}"><b>${escapeHtml(name)}</b>${small ? `<small>${escapeHtml(small)}</small>` : ''}</button>`;

function settingsPageHtml(page) {
  switch (page) {
    case 'driving': return `
    <div class="setting"><span>${tr('Drive mode')}</span>${switchBtn('drivenow', S.drive, tr('Drive mode'))}</div>
    <p class="note">${tr('Switching drive mode on starts it right away, even when you stand still. It stays until you switch it off or tap Exit.')}</p>
    <div class="setting"><span>${tr('Auto drive mode')}</span>${switchBtn('autodrive', S.autoDrive, tr('Auto drive mode'))}</div>
    <p class="note">${tr('When on, drive mode starts by itself once you hold about 15 km/h. When off, it only starts when you switch it on above.')}</p>
    <div class="setting"><span>${tr('Start the fastest route by itself')}</span>${switchBtn('autostart', S.autoStart, tr('Start the fastest route by itself'))}</div>
    <p class="note">${tr('When you ask for directions while driving (drive mode on, or faster than about 15 km/h), the fastest car route starts after 15 seconds. Pick another route, tap Back or close the routes to cancel.')}</p>
    <div class="setting"><span>${icon('rally', 22)}${tr('Rally pace notes')}</span>${switchBtn('rally', S.rally, tr('Rally pace notes'))}</div>
    <p class="note">${tr('A rally co-driver reads the corners ahead ("left 4 tightens 2, 150") instead of the normal turn directions. The same switch as on the Rally pace notes page, which has more options and your custom routes.')}</p>`;
    case 'voice': return `
    <div class="setting"><span>${tr('Sound')}</span>${seg('sound', S.sound, [['all', tr('All')], ['alerts', tr('Alerts only')], ['mute', tr('Muted')]])}</div>
    <div class="setting"><span>${tr('Fewer directions')}</span>${switchBtn('brief', S.brief, tr('Fewer directions'))}</div>
    <p class="note">${tr('Leaves out the first, early announcement of each turn.')}</p>
    <div class="setting"><span>${tr('Louder directions')}</span>${switchBtn('loudvoice', S.loudVoice, tr('Louder directions'))}</div>
    <p class="note">${tr('Makes downloaded natural voices carry over music and voice chat. Friends in voice chat always get quieter while a direction or warning is spoken.')}</p>
    <h3>${tr('Natural voice')}</h3>
    <div class="setting"><span>${tr('Use natural voices')}</span>${switchBtn('natural', neural.mode === 'natural', tr('Use natural voices'))}</div>
    <p class="note">${tr('Natural voices are neural voices that run on this phone, with no account and no key. Download one once (about 60 MB, best on Wi-Fi); after that it works without a connection. In every language the best voice wins: if your phone has a premium, enhanced, Siri or network voice for it, that one speaks; otherwise a downloaded natural voice; until one is downloaded, or if it fails, the phone\'s own voice. You can override this per language below.')}</p>
    <div id="nv-list" class="lim-regions"></div>
    <div class="row"><button class="btn small" id="voice-test">${tr('▶ Play an example')}</button></div>
    <h3>${tr('Language')}</h3>
    <div class="lang-list" role="radiogroup" aria-label="${tr('Voice language')}">
      <button class="lang${S.voiceLang === 'auto' ? ' on' : ''}" role="radio" aria-checked="${S.voiceLang === 'auto'}" data-vlang="auto"><b>${tr('Automatic')}</b><small>${tr('By the country you are in, now {lang}', { lang: escapeHtml(langName(voiceLang())) })}</small></button>
      ${LANGS.map((l) => `<button class="lang${S.voiceLang === l.id ? ' on' : ''}" role="radio" aria-checked="${S.voiceLang === l.id}" data-vlang="${l.id}"><b>${escapeHtml(l.name)}</b></button>`).join('')}
    </div>
    <p class="note">${tr('Automatic follows the country you are in (Austria and Switzerland get German, and so on) and falls back to your phone\'s language. It looks the country up from your position through the Photon service, like the place search does, and remembers it. The sentences are put together by the app in each language. The app\'s own text has its own setting: App language.')}</p>`;
    case 'language': return `
    <div class="lang-list" role="radiogroup" aria-label="${tr('App language')}">
      ${langBtn('uilang', 'auto', S.uiLang, tr('Automatic'), tr("Your phone's language, or English"))}
      ${UI_LANGS.map((l) => langBtn('uilang', l.id, S.uiLang, l.name)).join('')}
    </div>
    <p class="note">${tr('The menus, settings and the text on the map screen. The spoken directions and the pace notes have their own languages: see "Voice and language" and "Rally pace notes".')}</p>`;
    case 'map': return `
    <div class="setting"><span>${tr('Map style')}</span><button class="btn" id="open-looks">${escapeHtml(LOOKS[S.look].name)}</button></div>
    <div class="setting"><span>${tr('Theme')}</span><div class="seg">${['auto', 'day', 'night'].map((m) => `<button data-theme="${m}" class="${S.themeMode === m ? 'on' : ''}">${tr(m[0].toUpperCase() + m.slice(1))}</button>`).join('')}</div></div>
    <div class="setting"><span>${tr('3D buildings')}</span>${switchBtn('3d', S.buildings3d, tr('3D buildings'))}</div>
    <div class="setting"><span>${tr('Units')}</span><div class="seg"><button data-units="km" class="${S.imperial ? '' : 'on'}">km/h</button><button data-units="mi" class="${S.imperial ? 'on' : ''}">mph</button></div></div>`;
    case 'rally': return `
    <div class="setting"><span>${tr('Rally pace notes')}</span>${switchBtn('rally', S.rally, tr('Rally pace notes'))}</div>
    <p class="note">${tr('A rally co-driver for ordinary roads. In car navigation, the corners ahead are read from the road\'s real shape, graded 1 (slowest, hairpin-like) to 6 (fast, almost flat), with hairpins, square turns, chicanes, junctions, roundabouts, "tightens" and "opens", "long", caution and brake calls, and the distance to the next note: "Left 4 tightens 2 into right 3, 150". Calls are timed with your speed at that moment so they are said in full about 5 seconds before each corner, never twice and never over each other. Also on the 🏁 button while navigating.')}</p>
    <div class="setting"><span>${tr('Also without a route (drive mode)')}</span>${switchBtn('rallyfree', S.rallyFree, tr('Pace notes in drive mode without a route'))}</div>
    <p class="note">${tr('Follows the road you are on and calls its corners. At a junction without a clear way on, the notes stop at the junction ("T junction") until you have turned.')}</p>
    <div class="setting"><span>${tr('Crests and dips')}</span>${switchBtn('rallycrests', S.rallyCrests, tr('Crests and dips'))}</div>
    <p class="note">${tr('From terrain elevation data (Terrain Tiles on AWS Open Data, 10 to 30 m resolution), loaded for the next few kilometres. They are estimates: bridges, cuttings and forest can hide or fake a crest, so only clear ones are called.')}</p>
    <div class="setting"><span>${tr('Keep the normal turn directions too')}</span>${switchBtn('rallyturns', S.rallyTurns, tr('Keep the normal turn directions too'))}</div>
    <p class="note">${tr('Grades come from OpenStreetMap geometry, not a survey: where a corner is mapped with too few points the call says "maybe". Always drive to the conditions, the law and what you see.')}</p>
    <h3>${tr('Language of the pace notes')}</h3>
    <div class="lang-list" role="radiogroup" aria-label="${tr('Language of the pace notes')}">
      ${langBtn('pacelang', 'same', S.paceLang, tr('Same as the directions'), langName(voiceLang()))}
      ${LANGS.map((l) => langBtn('pacelang', l.id, S.paceLang, l.name)).join('')}
    </div>
    <div class="row"><button class="btn small" id="pace-test">${tr('▶ Play an example')}</button></div>
    <h3>${tr('Voice of the pace notes')}</h3>
    <div id="nv-list" class="lim-regions"></div>
    <p class="note">${tr("The best voice your phone has for that language speaks, by the same rule as for the directions. A downloaded natural voice can be made louder than the phone's own voice, which only goes as loud as the phone's volume.")}</p>
    <h3>${tr('Custom routes')}</h3>
    <div id="cr-list" class="lim-regions"></div>
    <div class="row"><button class="btn small" id="cr-new">${tr('✏ Draw a route')}</button><button class="btn small" id="cr-import">${tr('📂 Import GPX')}</button></div>
    <p class="note">${tr('Draw your own route by tapping points on the map, or import a GPX track. Driving it calculates the roads through your points again and gives it the same pace notes as any route. Stored on this phone.')}</p>`;
    case 'alerts': return `
    <div class="setting"><span>${tr('Speed limit bar')}</span>${switchBtn('limits', S.limitsOn, tr('Speed limit bar'))}</div>
    <div class="setting"><span>${tr('When you are too fast')}</span>${seg('overspeed', S.overSpeed, [['off', tr('Off')], ['flash', tr('Flash')], ['chime', tr('Sound')], ['voice', tr('Voice')]])}</div>
    <div class="setting"><span>${tr('Sound or voice from')}</span>${seg('overby', String(S.overBy), [['0', '+0'], ['5', S.imperial ? '+3' : '+5'], ['10', S.imperial ? '+6' : '+10']])}</div>
    <p class="note">${tr('Only for limits that are known for certain, after two seconds above them. Guessed limits stay silent.')}</p>
    <div class="setting"><span>${tr('Speed trap alerts')}</span>${switchBtn('alerts', S.alerts, tr('Speed trap alerts'))}</div>
    ${Object.entries(hazards.TYPES).map(([k, t]) => `<div class="setting"><span>${escapeHtml(tr(t.label))}</span>${switchBtn('alerttype', S.alertTypes[k], tr(t.label), `${k}:${S.alertTypes[k] ? 0 : 1}`)}</div>`).join('')}
    <div class="setting"><span>${tr('Warn me')}</span>${seg('lead', S.alertLead, [['early', tr('Early')], ['normal', tr('Normal')], ['late', tr('Late')]])}</div>
    <div class="setting"><span>${tr('Trap alert sound')}</span>${seg('alertsound', S.alertSound, [['both', tr('Chime and voice')], ['chime', tr('Chime')], ['none', tr('None')]])}</div>
    <div class="setting"><span>${tr('Share reports with my party')}</span>${switchBtn('sharealerts', S.shareAlerts, tr('Share reports with my party'))}</div>
    <div class="setting"><span>${tr('Average speed in section control')}</span>${switchBtn('section', S.sectionOn, tr('Average speed in section control'))}</div>
    <div class="setting"><span>${tr('Fixed cameras from OpenStreetMap')}</span>${switchBtn('osm', S.osmCams, tr('Fixed cameras from OpenStreetMap'))}</div>
    <p class="note">${tr('The speed limit bar looks up the limit of your road from OpenStreetMap (your position is sent to the Overpass service, like for fixed cameras) and from the official speed limits that authorities publish in several countries, which are served with the app and can be saved for offline use. The small label above the number says where it came from: OSM, the name of the official source (such as GIP in Austria), "default" (the legal limit for that kind of road), "nearby" (taken from a road close by) or "advisory" (a recommended speed). A dashed ring means the limit is a guess. It shows a dash where nothing is known.')}</p>
    <p class="note">${tr('Rules differ by country. In Germany and Switzerland, drivers may not use speed camera warnings while driving. In Austria, apps that show reported locations are generally allowed, but radar detector devices are not. Check the rules where you drive and switch alerts off where they are banned.')}</p>
`;
    case 'battery': return `
    <div class="setting"><span>${tr('Battery saver')}</span>${seg('saver', S.saver, [['auto', tr('Auto')], ['on', tr('On')], ['off', tr('Off')]])}</div>
    <p class="note">${tr('Draws the map less sharp and with fewer pictures per second. Directions, alerts and GPS stay the same.')} ${saver.knowsBattery ? tr('Automatic switches it on below 20 % battery.') : tr('This browser does not tell the app your battery level, so Automatic stays off here. Use On when you need it.')}</p>
    <h3>${tr('In the background')}</h3>
    <p class="note">${tr('Phone browsers stop GPS, directions and location sharing while Waybound is not on screen or the phone is locked. No web app can get around that. Your trip is kept, and carries on as soon as you come back.')}</p>
    ${'Notification' in window && 'serviceWorker' in navigator ? `<div class="setting"><span>${tr('Notify me when navigation pauses')}</span>${switchBtn('bgnotify', S.bgNotify && Notification.permission === 'granted', tr('Notify me when navigation pauses'))}</div>` : ''}
    <p class="note">${tr('For directions with the screen off, open the list of next steps while navigating: it can hand your destination to Google Maps or Apple Maps.')}</p>`;
    case 'offline': return `
    <div id="off-info" class="note"></div>
    <div class="row" id="off-btns"></div>
    <p class="note">${tr('Saves the map, place names, the shops, petrol stations, restaurants and other places (with their opening hours, for search by name or kind), fixed speed cameras and (in countries with official data) speed limits around you on this phone, so the map still draws, search still finds places, the cameras still warn and the limit still shows with a weak or no connection. Works in every country. Reported traps you saw are kept too. 10 km takes roughly 15 to 25 MB, 25 km roughly 60 to 100 MB. Needs a connection while saving.')}</p>
    <h3>${tr('Speed limits offline')}</h3>
    <p class="note">${tr('Saves the speed limits of a whole state or country on this phone, so the limit bar keeps working there with no connection, even outside a saved map area. Updated monthly: tap Update when a newer version is out.')}</p>
    <div id="lim-regions" class="lim-regions"><p class="note">${tr('Loading the list…')}</p></div>
    <div class="row"><button class="btn small" id="cache-clear">${tr('Clear map cache and reload')}</button></div>
    <p class="note">${tr('Throws away the map pieces and app files this phone remembered and loads everything fresh. A saved area, saved speed limits and downloaded natural voices stay.')}</p>
`;
    case 'homescreen': return `
    <div class="setting"><span>${tr('Solid status bar')}</span>${switchBtn('solidbar', S.solidBar, tr('Solid status bar'))}</div>
    <p class="note">${tr('For the iPhone home-screen app. On: a black bar at the top and the map runs to the bottom edge, which works around an iOS fault that otherwise leaves a dark strip at the bottom. Off: the map shows under the clock. Close and reopen the app after changing it.')}</p>
    <div class="setting"><span>${tr('Icon matches the map style')}</span>${switchBtn('homeicon', S.homeIcon === 'match', tr('Icon matches the map style'), S.homeIcon === 'match' ? 'default' : 'match')}</div>
    <div class="icon-grid">${['default', ...ICON_LOOKS].map((id) => `<button class="icon-pick ${S.homeIcon === id ? 'on' : ''}" data-homeicon="${id}" aria-label="${id === 'default' ? 'Waybound' : escapeHtml(LOOKS[id].name)}"><img alt="" width="52" height="52" src="${id === 'default' ? 'icons/icon-192.png' : iconUrl(id, 104)}"><span>${id === 'default' ? 'Waybound' : escapeHtml(LOOKS[id].short)}</span></button>`).join('')}</div>
    <p class="note">${tr('The icon is what Add to Home Screen (and the browser tab) uses. An icon already on your Home Screen cannot be swapped by a web page, so after picking one, remove Waybound from the Home Screen and add it again.')}</p>
`;
    case 'about': return `
    <h3>${tr('In the car')}</h3>
    <p class="note">${tr('Add Waybound to your Home Screen (Share → Add to Home Screen) and mount the phone. Navigation keeps the screen on, speaks turns and shows your speed. Apple CarPlay needs a native iPhone app approved by Apple, which is planned as a follow-up.')}</p>
    <h3>${tr('About')}</h3>
    <p class="note">${tr('Long-press the map to drop a pin. Tap the speed to switch units.')}</p>
    <p class="note" id="scr-info"></p>
    ${localStorage.getItem('wb.firebase') ? `<div class="row"><button class="btn small" id="sb-reset">${tr('Forget Firebase settings on this device')}</button></div>` : ''}
    <h3>${tr('Credits')}</h3>
    <p class="note">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL). Map tiles © <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>, served by <a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a>. Place search by <a href="https://photon.komoot.io/" target="_blank" rel="noopener">Photon</a>. Routes by <a href="https://project-osrm.org/" target="_blank" rel="noopener">OSRM</a> (FOSSGIS) and <a href="https://transitous.org/" target="_blank" rel="noopener">Transitous</a>. Places (search by kind, on your route and offline), speed limits and fixed cameras from OpenStreetMap through the Overpass API and from extracts by <a href="https://download.geofabrik.de/" target="_blank" rel="noopener">Geofabrik</a> (ODbL). </p>
    <p class="note">${tr('Official speed limits')}: ${Object.values(LIMIT_SOURCES).map((s) => `<a href="${s.url}" target="_blank" rel="noopener">${escapeHtml(s.credit)}</a> (${escapeHtml(s.licence)})`).join('; ')}. ${tr('Changed for the app: joined, simplified and cut into tiles.')}</p>`;
    default: return '';
  }
}

// "Left 4 tightens 2 into right 3, 150."
const PACE_SAMPLE = { distAfter: 150, notes: [
  { note: { kind: 'corner', dir: 'L', grade: 4, mods: { tightens: 2 } }, link: null },
  { note: { kind: 'corner', dir: 'R', grade: 3, mods: {} }, link: 'into' },
] };

// Everything on screen again in the new language; a running navigation carries on.
function changeUiLang(choice) {
  S.uiLang = choice; store.set('uiLang', choice);
  setUiLang(choice);
  translatePage();
  paintQuick();
  updateFabs(); renderSpeed(); renderLimit(true);
  navKey = '';
  if (S.nav && S.here) navUpdate();
  renderFriendsOnMap(social.state);
  renderSettings();
}

function renderSettings(page = S.setPage || 'home') {
  S.setPage = page;
  const info = SETTINGS_PAGES.find((x) => x.id === page);
  let html;
  if (!info) {
    html = `<h2>${tr('Settings')}</h2><ul class="set-list">${SETTINGS_PAGES.map((x) => `<li><button class="set-row" data-page="${x.id}"><span class="set-icon">${icon(x.icon, 22)}</span><span class="set-text"><b>${tr(x.title)}</b><small>${escapeHtml(x.sub())}</small></span><span class="set-chev">${icon('next', 20)}</span></button></li>`).join('')}</ul>`;
  } else {
    html = `<div class="set-head"><button class="btn small" id="set-back" aria-label="${tr('Back to Settings')}">${icon('back', 20)}${tr('Settings')}</button></div><h2>${tr(info.title)}</h2>${settingsPageHtml(page)}`;
  }
  openSheet('settings', html, true);
  $('sheet').scrollTop = 0;
  document.querySelectorAll('[data-page]').forEach((b) => { b.onclick = () => renderSettings(b.dataset.page); });
  if ($('set-back')) $('set-back').onclick = () => renderSettings('home');
  if (!info) return;
  if ($('open-looks')) $('open-looks').onclick = () => openLooks();
  document.querySelectorAll('[data-theme]').forEach((b) => { b.onclick = () => { setThemeMode(b.dataset.theme); renderSettings(); }; });
  document.querySelectorAll('[data-3d]').forEach((b) => { b.onclick = () => { S.buildings3d = b.dataset['3d'] === '1'; store.set('buildings3d', S.buildings3d); applyStyle(); if (S.buildings3d && map.getPitch() < 30) map.easeTo({ pitch: 50 }); renderSettings(); }; });
  document.querySelectorAll('[data-units]').forEach((b) => { b.onclick = () => { S.imperial = b.dataset.units === 'mi'; store.set('imperial', S.imperial); updateFabs(); renderSpeed(); renderSettings(); }; });
  document.querySelectorAll('[data-alerts]').forEach((b) => { b.onclick = () => { S.alerts = b.dataset.alerts === '1'; store.set('alerts', S.alerts); if (!S.alerts) hzClear(); renderSettings(); }; });
  document.querySelectorAll('[data-osm]').forEach((b) => { b.onclick = () => { S.osmCams = b.dataset.osm === '1'; store.set('osmCams', S.osmCams); hazards.loadOsm(S.here); renderSettings(); }; });
  document.querySelectorAll('[data-limits]').forEach((b) => { b.onclick = () => { S.limitsOn = b.dataset.limits === '1'; store.set('limitsOn', S.limitsOn); if (!S.limitsOn) S.limit = null; renderLimit(true); renderSettings(); }; });
  document.querySelectorAll('[data-autodrive]').forEach((b) => { b.onclick = () => { S.autoDrive = b.dataset.autodrive === '1'; store.set('autoDrive', S.autoDrive); if (S.autoDrive) driveSuppressed = false; renderSettings(); }; });
  document.querySelectorAll('[data-drivenow]').forEach((b) => { b.onclick = () => { if (b.dataset.drivenow === '1') { driveSuppressed = false; closeSheet(); startDrive(false, true); if (!S.here) toast(tr('Waiting for your location…')); return; } endDrive(true); renderSettings(); }; });
  document.querySelectorAll('[data-autostart]').forEach((b) => { b.onclick = () => { S.autoStart = b.dataset.autostart === '1'; store.set('autoStart', S.autoStart); if (!S.autoStart) cancelAutoStart(); renderSettings(); }; });
  document.querySelectorAll('[data-vlang]').forEach((b) => { b.onclick = () => { S.voiceLang = b.dataset.vlang; store.set('voiceLang', S.voiceLang); if (S.voiceLang === 'auto') refreshVoiceLang(); renderSettings(); }; });
  if ($('voice-test')) $('voice-test').onclick = async () => { const l = voiceLang(); await neural.unlock(); say({ id: 'test:' + Date.now(), text: sayable(sampleOf(l)), lang: l, priority: 'urgent' }, true); };
  if (page === 'voice' || page === 'rally') renderNaturalVoices();
  document.querySelectorAll('[data-pacelang]').forEach((b) => { b.onclick = () => { S.paceLang = b.dataset.pacelang; store.set('paceLang', S.paceLang); warmVoice(); const y = $('sheet').scrollTop; renderSettings(); $('sheet').scrollTop = y; }; });
  if ($('pace-test')) $('pace-test').onclick = async () => { const l = paceLang(); await neural.unlock(); say({ id: 'test:' + Date.now(), text: callText(PACE_SAMPLE, l), lang: l, priority: 'urgent', loud: true }, true); };
  document.querySelectorAll('[data-uilang]').forEach((b) => { b.onclick = () => changeUiLang(b.dataset.uilang); });
  document.querySelectorAll('[data-solidbar]').forEach((b) => { b.onclick = () => { S.solidBar = b.dataset.solidbar === '1'; store.set('solidBar', S.solidBar); applyStatusBar(); toast(tr('Close and reopen the app to apply.')); renderSettings(); }; });
  document.querySelectorAll('[data-homeicon]').forEach((b) => { b.onclick = () => { S.homeIcon = b.dataset.homeicon; store.set('homeIcon', S.homeIcon); applyHomeIcon(); renderSettings(); }; });
  document.querySelectorAll('[data-natural]').forEach((b) => { b.onclick = () => { neural.mode = b.dataset.natural === '1' ? 'natural' : 'system'; renderSettings(); }; });
  // One line per setting: what a tap on it does with the value; the page is drawn again where you were.
  const pick = (attr, fn) => $('sheet').querySelectorAll(`[data-${attr}]`).forEach((b) => { b.onclick = async () => { await fn(b.dataset[attr]); const y = $('sheet').scrollTop; renderSettings(); $('sheet').scrollTop = y; }; });
  const keep = (key, value) => { S[key] = value; store.set(key, value); };
  pick('sound', (v) => setSound(v));
  pick('brief', (v) => keep('brief', v === '1'));
  pick('loudvoice', (v) => keep('loudVoice', v === '1'));
  pick('overspeed', (v) => { keep('overSpeed', v); overSpeed.reset(); });
  pick('overby', (v) => keep('overBy', Number(v)));
  pick('alerttype', (v) => { const [k, on] = v.split(':'); keep('alertTypes', { ...S.alertTypes, [k]: on === '1' }); hazards.refresh(); });
  pick('lead', (v) => keep('alertLead', v));
  pick('alertsound', (v) => keep('alertSound', v));
  pick('sharealerts', (v) => { keep('shareAlerts', v === '1'); if (!S.shareAlerts) hazards.forgetShared(); });
  pick('section', (v) => keep('sectionOn', v === '1'));
  pick('saver', (v) => { keep('saver', v); saver.update(); });
  pick('bgnotify', async (v) => {
    if (v === '1' && await Notification.requestPermission() !== 'granted') { toast(tr('Notifications are blocked for Waybound. Allow them in your phone settings.')); return; }
    keep('bgNotify', v === '1');
  });
  if ($('cache-clear')) $('cache-clear').onclick = async () => {
    $('cache-clear').disabled = true; $('cache-clear').textContent = tr('Clearing…');
    try {
      for (const k of await caches.keys()) if (k !== offline.SAVED_CACHE && k !== speedIndex.REGION_CACHE && k !== 'wb-voices-v1') await caches.delete(k);
      for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    } catch { /* nothing to clear here */ }
    location.reload();
  };
  if ($('sb-reset')) $('sb-reset').onclick = () => { localStorage.removeItem('wb.firebase'); location.reload(); };
  if (page === 'offline') { renderOffline(); renderLimitRegions(); }
  if (page === 'rally') renderCustomRoutes();
  document.querySelectorAll('[data-rally]').forEach((b) => { b.onclick = () => { S.rally = b.dataset.rally === '1'; store.set('rally', S.rally); paintRallyButton(); if (!S.rally) { speaker.cancel((q) => String(q.id).startsWith('pn:')); renderPaceStrip(); } renderSettings(); }; });
  document.querySelectorAll('[data-rallyfree]').forEach((b) => { b.onclick = () => { S.rallyFree = b.dataset.rallyfree === '1'; store.set('rallyFree', S.rallyFree); renderSettings(); }; });
  document.querySelectorAll('[data-rallycrests]').forEach((b) => { b.onclick = () => { S.rallyCrests = b.dataset.rallycrests === '1'; store.set('rallyCrests', S.rallyCrests); renderSettings(); }; });
  document.querySelectorAll('[data-rallyturns]').forEach((b) => { b.onclick = () => { S.rallyTurns = b.dataset.rallyturns === '1'; store.set('rallyTurns', S.rallyTurns); renderSettings(); }; });
  const vv = window.visualViewport;
  if ($('scr-info')) $('scr-info').textContent = `Screen: window ${window.innerWidth}×${window.innerHeight}, visual ${vv ? Math.round(vv.height) : '-'}, device ${screen.width}×${screen.height}, page ${getComputedStyle(document.documentElement).getPropertyValue('--app-h').trim() || '-'}, bottom inset ${getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom').trim() || '-'}${navigator.standalone ? ', home-screen app' : ''}, compass ${compass.heading === null ? (compass.granted ? 'waiting' : 'not allowed yet') : Math.round(compass.heading) + '°'}`;
}

// The custom routes list on the Rally page: drive, edit, export as GPX, delete.
function renderCustomRoutes() {
  const box = $('cr-list');
  if (!box) return;
  const list = customRoutes.listRoutes();
  box.innerHTML = list.length ? list.map((r) => `<div class="setting cr-row"><span><b>${escapeHtml(r.name)}</b><small>${tr('{n} points', { n: r.points.length })}${r.distance ? ' · ' + fmtDistance(r.distance, S.imperial) : ''}</small></span>
      <span class="cr-btns"><button class="btn small primary" data-crdrive="${r.id}">Drive</button><button class="btn small" data-credit="${r.id}">Edit</button><button class="btn small" data-crgpx="${r.id}" aria-label="${tr('Export GPX')}">GPX</button><button class="btn small" data-crdel="${r.id}" aria-label="${tr('Delete')}">✕</button></span></div>`).join('')
    : `<p class="note">${tr('No custom routes yet.')}</p>`;
  box.querySelectorAll('[data-crdrive]').forEach((b) => { b.onclick = () => startCustomRoute(customRoutes.getRoute(b.dataset.crdrive)); });
  box.querySelectorAll('[data-credit]').forEach((b) => { b.onclick = () => { closeSheet(); builder.open(customRoutes.getRoute(b.dataset.credit)); }; });
  box.querySelectorAll('[data-crdel]').forEach((b) => { b.onclick = () => { const r = customRoutes.getRoute(b.dataset.crdel); if (r && confirm(tr('Delete "{name}"?', { name: r.name }))) { customRoutes.deleteRoute(r.id); renderCustomRoutes(); } }; });
  box.querySelectorAll('[data-crgpx]').forEach((b) => {
    b.onclick = () => {
      const r = customRoutes.getRoute(b.dataset.crgpx);
      if (!r) return;
      const geom = customRoutes.decodeGeometry(r.geometry);
      const blob = new Blob([customRoutes.toGpx(r.name, geom.length > 1 ? geom : r.points)], { type: 'application/gpx+xml' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${r.name.replace(/[^\w\- ]+/g, '').trim() || 'route'}.gpx` });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    };
  });
  if ($('cr-new')) $('cr-new').onclick = () => { closeSheet(); builder.open(); };
  if ($('cr-import')) $('cr-import').onclick = () => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.gpx,application/gpx+xml,application/xml,text/xml' });
    input.onchange = async () => {
      const f = input.files && input.files[0];
      if (!f) return;
      try {
        const { name, points } = customRoutes.parseGpx(await f.text());
        if (points.length < 2) { toast(tr('No track or route points found in that file')); return; }
        closeSheet();
        builder.open({ name: name || f.name.replace(/\.gpx$/i, ''), points });
        toast(tr('Imported {n} points, simplified to the shape of the track. Check the route, then Save.', { n: points.length }), null, 6000);
      } catch (e) { toast(tr('Could not read that file: {why}', { why: e.message })); }
    };
    input.click();
  };
}

// "Natural voice": the voices of the current language, with download, use and remove.
function renderNaturalVoices(l = S.setPage === 'rally' ? paceLang() : voiceLang()) {
  const box = $('nv-list');
  if (!box) return;
  const fam = familyOf(l), lang = escapeHtml(langName(l));
  if (!neural.supported) { box.innerHTML = `<p class="note">${tr('This browser cannot run natural voices (it needs WebAssembly with SIMD and offline storage). The phone\'s own voice is used.')}</p>`; return; }
  if (!fam) { box.innerHTML = `<p class="note">${tr("There is no natural voice for {lang} yet. The phone's own voice speaks it.", { lang })}</p>`; return; }
  const phone = neural.phoneFirst(fam);
  const using = neural.mode === 'natural' && !phone ? neural.installedVoice(l) : null;
  const phoneVoice = typeof speechSynthesis !== 'undefined' ? pickVoice(speechTag(l), speechSynthesis.getVoices()) : null;
  const pref = `<div class="setting"><span>${tr("Use my phone's voice for {lang}", { lang })}</span><button class="btn small" data-phonefirst="${phone ? 0 : 1}">${tr(phone ? 'On' : 'Off')}</button></div>`
    + (phone ? `<p class="note">${phoneVoice ? tr('The phone voice is {voice}.', { voice: `<b>${escapeHtml(phoneVoice.name)}</b>` }) : tr('No phone voice found for this language.')} ${phoneVoice && hasStrongPhoneVoice(speechTag(l), speechSynthesis.getVoices()) ? tr('It is one of the phone\'s natural-sounding voices, so it is used unless you switch this off.') : tr('For a much better sound, download a Premium or Enhanced voice: on iPhone, Settings → Accessibility → Spoken Content → Voices; on Android, Settings → Text-to-speech output. It is picked up automatically.')}</p>` : '');
  const head = pref + (using ? `<p class="note">${tr('Speaking with {voice}, a natural voice stored on this phone.', { voice: `<b>${escapeHtml(using.name)}</b>` })}</p>`
    : phone ? '' : `<p class="note"><b>${tr('Speaking with the phone\'s own voice.')}</b> ${neural.mode === 'natural' ? tr('Download a natural voice below for much better sound.') : tr('Natural voices are switched off.')}</p>`);
  box.innerHTML = head + voicesOf(fam).map((v) => {
    const st = neural.status(v.id);
    const inUse = using && using.id === v.id;
    let state = mb(v.size), btns = '';
    if (st.state === 'downloading') { const pc = st.total ? Math.min(100, Math.round((st.loaded / st.total) * 100)) : 0; state = tr('Downloading {pc}%', { pc }); btns = `<span class="nv-bar"><i style="width:${pc}%"></i></span>`; }
    else if (st.state === 'error') { state = escapeHtml(st.message || tr('Failed')); btns = `<button class="btn small" data-nvget="${v.id}">${tr('Try again')}</button>`; }
    else if (neural.isInstalled(v.id)) {
      state = tr(inUse ? 'In use' : 'On this phone');
      btns = (inUse ? '' : `<button class="btn small" data-nvuse="${v.id}">${tr('Use')}</button>`) + `<button class="btn small" data-nvdel="${v.id}">${tr('Remove')}</button>`;
    } else btns = `<button class="btn small" data-nvget="${v.id}">${tr('Download')}</button>`;
    return `<div class="setting lim-region nv-row${inUse ? ' on' : ''}"><span>${escapeHtml(v.name)} <small>${escapeHtml(tr(v.note))} · ${state}</small></span><span class="row">${btns}</span></div>`;
  }).join('');
  box.querySelectorAll('[data-phonefirst]').forEach((b) => { b.onclick = () => neural.setPhoneFirst(fam, b.dataset.phonefirst === '1'); });
  box.querySelectorAll('[data-nvget]').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.nvget;
      neural.unlock();
      neural.download(id).then(() => { neural.pick(fam, id); neural.warm(l); }).catch(() => {});
    };
  });
  box.querySelectorAll('[data-nvuse]').forEach((b) => { b.onclick = () => { neural.pick(fam, b.dataset.nvuse); neural.warm(l); }; });
  box.querySelectorAll('[data-nvdel]').forEach((b) => { b.onclick = () => { neural.remove(b.dataset.nvdel); }; });
}
neural.subscribe(() => { if (S.panel === 'settings' && (S.setPage === 'voice' || S.setPage === 'rally')) renderNaturalVoices(); });

// "Speed limits offline": one row per state of the speed index, saved ones first.
let regJob = null, regErr = '';
const mb = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(b >= 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);
async function renderLimitRegions() {
  const box = $('lim-regions');
  if (!box) return;
  const list = await speedIndex.regions().catch(() => []);
  if (!$('lim-regions')) return; // settings closed meanwhile
  const saved = speedIndex.regionsSaved();
  if (!list.length && !Object.keys(saved).length) { box.innerHTML = `<p class="note">${tr('No list of states available right now (it needs a connection once).')}</p>`; return; }
  const rows = list.length ? list : Object.entries(saved).map(([id, r]) => ({ id, name: r.name, c: r.c, bytes: r.bytes }));
  rows.sort((a, b) => (!!saved[b.id] - !!saved[a.id]) || a.c.localeCompare(b.c) || a.name.localeCompare(b.name));
  let names = null;
  try { names = new Intl.DisplayNames([uiLang()], { type: 'region' }); } catch { /* codes then */ }
  const country = (cc) => { try { return names?.of(cc) || cc; } catch { return cc; } };
  // A whole country's official limits are listed under the country's name alone.
  const nameOf = (r) => (LIMIT_SOURCES[r.id] && !r.id.includes('-') ? country(r.c) : r.name);
  box.innerHTML = (regErr ? `<p class="note">${escapeHtml(regErr)}</p>` : '') + rows.map((r) => {
    const sv = saved[r.id];
    const busy = regJob && regJob.id === r.id;
    const state = busy ? escapeHtml(regJob.text) : (sv ? (sv.outdated ? tr('Saved, update available') : tr('Saved {date}', { date: new Date(sv.t).toLocaleDateString() })) : mb(r.bytes || 0));
    const btns = busy ? `<button class="btn small" data-regcancel="1">${tr('Cancel')}</button>`
      : (sv ? `${sv.outdated ? `<button class="btn small" data-regsave="${escapeHtml(r.id)}">${tr('Update')}</button>` : ''}<button class="btn small" data-regremove="${escapeHtml(r.id)}">${tr('Remove')}</button>`
        : `<button class="btn small" data-regsave="${escapeHtml(r.id)}"${regJob ? ' disabled' : ''}>${tr('Save')}</button>`);
    return `<div class="setting lim-region"><span>${escapeHtml(nameOf(r))} <small>${escapeHtml(nameOf(r) === country(r.c) ? tr('official limits') : country(r.c))} · <span data-regstate="${escapeHtml(r.id)}">${state}</span></small></span><span class="row">${btns}</span></div>`;
  }).join('');
  box.querySelectorAll('[data-regsave]').forEach((b) => { b.onclick = () => startRegionSave(b.dataset.regsave); });
  box.querySelectorAll('[data-regremove]').forEach((b) => { b.onclick = async () => { await speedIndex.removeRegion(b.dataset.regremove); regErr = ''; renderLimitRegions(); }; });
  box.querySelectorAll('[data-regcancel]').forEach((b) => { b.onclick = () => regJob?.ctl.abort(); });
}
async function startRegionSave(id) {
  if (regJob) return;
  const ctl = new AbortController();
  regJob = { id, ctl, text: tr('Starting…') }; regErr = '';
  renderLimitRegions();
  try {
    await speedIndex.saveRegion(id, (done, total) => {
      regJob.text = tr('Saving… {pc}%', { pc: Math.round((done / total) * 100) });
      const el = document.querySelector(`[data-regstate="${CSS.escape(id)}"]`);
      if (el) el.textContent = regJob.text;
    }, ctl.signal);
  } catch (err) {
    if (err.name !== 'AbortError') regErr = tr('Could not save: {why}', { why: err.message });
  }
  regJob = null;
  if (S.panel === 'settings') renderLimitRegions();
}

// Offline map section of the settings (updates its own lines so a running save is not redrawn away).
let offJob = null, offErr = '';
function renderOffline() {
  const infoEl = $('off-info'), btns = $('off-btns');
  if (!infoEl || !btns) return;
  const saved = offline.info();
  if (offJob) {
    infoEl.textContent = offJob.text;
    btns.innerHTML = `<button class="btn small" id="off-cancel">${tr('Cancel')}</button>`;
    $('off-cancel').onclick = () => offJob.ctl.abort();
    return;
  }
  infoEl.textContent = offErr || (saved
    ? `${tr('Saved: {km} km around {place} on {date}', { km: saved.radiusKm, place: `${saved.center[1].toFixed(2)}, ${saved.center[0].toFixed(2)}`, date: new Date(saved.t).toLocaleDateString() })}${saved.places ? tr(', with {n} places', { n: saved.places.toLocaleString() }) : ''}${saved.limitTiles ? tr(', with speed limits') : ''}.`
    : tr('Nothing saved yet.'));
  const here = S.here || [map.getCenter().lng, map.getCenter().lat];
  btns.innerHTML = [10, 25].map((km) => `<button class="btn small" data-save="${km}">${tr(S.here ? 'Save {km} km around me' : 'Save {km} km around the map', { km })}</button>`).join('') + (saved ? `<button class="btn small" id="off-remove">${tr('Remove')}</button>` : '');
  document.querySelectorAll('[data-save]').forEach((b) => { b.onclick = () => startOfflineSave(here, Number(b.dataset.save)); });
  if ($('off-remove')) $('off-remove').onclick = async () => { await offline.removeSaved(); renderOffline(); };
}
async function startOfflineSave(center, km) {
  const ctl = new AbortController();
  offJob = { ctl, text: tr('Starting…') }; offErr = '';
  renderOffline();
  try {
    await offline.saveArea(map, center, km, (done, total, what = 'the map') => {
      offJob.text = tr('Saving {what}… {pc}%', { what: tr(what), pc: Math.round((done / total) * 100) });
      if (S.panel === 'settings') { const el = $('off-info'); if (el) el.textContent = offJob.text; }
    }, ctl.signal);
    offJob = null;
  } catch (err) {
    offJob = null;
    if (err.name !== 'AbortError') offErr = tr('Could not save: {why}', { why: err.message });
  }
  if (S.panel === 'settings') renderOffline();
}
$('btn-settings').onclick = () => (S.panel === 'settings' ? closeSheet() : renderSettings('home'));

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
applyHomeIcon();
startGeolocation();
// Sources for the route line exist once the style is loaded; setOverlay keeps the data until then.
setTimeout(offerTrip, 0);
social.init().catch((err) => { console.warn('Friends unavailable:', err); });

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Handy for debugging in the console.
window.waybound = { map, S, social, compass, me: meMarker, directions, mixer, speaker, neural, hazards };

// ---------------------------------------------------------------------------
// Speed trap alerts and reports
// ---------------------------------------------------------------------------
// A bell chime (audiomix.js), as loud as the phone can play it and mixed over music; the spoken warning follows it, never overlaps it.
const beep = () => { if (S.alertSound !== 'none' && S.sound !== 'mute') mixer.chime(); };
// Two short low notes for "too fast", not to be mistaken for a trap.
let softBeep = null;
function beepSoft() {
  if (S.sound === 'mute') return;
  softBeep = softBeep || chimeSamples(44100, { ...CHIME, notes: [{ f: 440, at: 0 }, { f: 440, at: 0.22 }], length: 0.2, decay: 0.09 });
  mixer.play(softBeep, 44100);
}

// The banner lies along the bottom row, over the buttons on the right, with the speed circle on top of it,
// so the cursor and the road ahead stay free. It closes by itself: the ring around the × runs empty over
// that time. A tap on the × closes it at once. Closed, it stays closed for this trap.
const HZ_SHOW = 12000; // ms
let hzTimer = null;
let hzNow = null;      // the trap the banner is (or was) about: { id, at, byHand }

function hzHide() {
  clearTimeout(hzTimer);
  $('hz-banner').className = 'hz-banner panel hidden';
  document.body.classList.remove('hz-on');
}
function hzOpen(type, inner, onClose = () => {}) {
  const el = $('hz-banner');
  el.className = `hz-banner panel hz-${type}`;
  el.style.setProperty('--hz-time', `${HZ_SHOW}ms`);
  el.innerHTML = `<span class="hz-icon">${hazards.iconHtml(type)}</span>${inner}
    <button class="hz-x" id="hz-x" type="button" data-safe aria-label="${tr('Close')}"><svg viewBox="0 0 48 48" aria-hidden="true"><circle class="track" cx="24" cy="24" r="21"/><circle class="ring" cx="24" cy="24" r="21" pathLength="100"/><path d="M17 17 31 31M31 17 17 31"/></svg></button>`;
  document.body.classList.add('hz-on');
  $('hz-x').onclick = () => { hzHide(); onClose(); };
  clearTimeout(hzTimer);
  hzTimer = setTimeout(hzHide, HZ_SHOW);
}

function hzBanner(h, d) {
  const at = [h.lon, h.lat];
  // The same trap is often known twice (OpenStreetMap and a report): one banner for both.
  if (!hzNow || (hzNow.id !== h.id && distance(hzNow.at, at) > 150)) {
    const now = hzNow = { id: h.id, at, byHand: false };
    hzOpen(h.type, `<div class="hz-text"><b id="hz-dist"></b><span>${escapeHtml(tr(hazards.TYPES[h.type].label))}${h.maxspeed ? ` · ${escapeHtml(h.maxspeed)}` : ''}</span></div>`, () => { now.byHand = true; });
  }
  if ($('hz-dist')) $('hz-dist').textContent = fmtDistance(d, S.imperial);
}

// The trap is behind you (or alerts were switched off): ask about a reported one, unless you closed its banner.
function hzClear(askAbout) {
  const byHand = hzNow && hzNow.byHand;
  hzNow = null;
  hzHide();
  if (!askAbout || byHand || !social.state.profile) return;
  hzOpen(askAbout.type, `<div class="hz-text"><b class="ask">${tr('Still there?')}</b><span>${escapeHtml(tr(hazards.TYPES[askAbout.type].label))}</span></div>
    <button class="btn small" id="hz-yes" data-safe aria-label="${tr('Yes')}">👍<span> ${tr('Yes')}</span></button><button class="btn small" id="hz-no" data-safe aria-label="${tr('Gone')}">👎<span> ${tr('Gone')}</span></button>`);
  const done = (yes) => { hazards.vote(askAbout, yes).catch(() => {}); hzHide(); toast(tr('Thanks!')); };
  $('hz-yes').onclick = () => done(true);
  $('hz-no').onclick = () => done(false);
}

function hzDetails(h) {
  const t = hazards.TYPES[h.type];
  const mine = h.by && h.by === social.state.user?.id;
  const reporter = h.by ? social.profileOf(h.by)?.username : null;
  const when = h.source === 'osm'
    ? tr('From OpenStreetMap') + (h.maxspeed ? ` · ${tr('limit {n}', { n: escapeHtml(h.maxspeed) })}` : '')
    : `${tr('Reported {when}', { when: fmtAgo(Date.now() - h.t) })}${reporter ? ' ' + tr('by {name}', { name: escapeHtml(reporter) }) : ''} · ${tr('{n} confirmed', { n: Object.keys(h.confirms || {}).length })}`;
  openSheet('hazard', `
    <h2>${hazards.iconHtml(h.type, 28)} ${escapeHtml(tr(t.label))}</h2>
    <div class="sub">${when}</div>
    ${h.source === 'user' && social.state.profile ? `<div class="row">
      ${mine ? `<button class="btn danger" id="hz-del">${tr('Remove my report')}</button>` : `<button class="btn" id="hz-d-yes">${tr('👍 Still there')}</button><button class="btn" id="hz-d-no">${tr('👎 Gone')}</button>`}
    </div>` : ''}`);
  if ($('hz-del')) $('hz-del').onclick = () => hazards.remove(h).then(() => { toast(tr('Report removed')); closeSheet(); }).catch((e) => toast(e.message));
  if ($('hz-d-yes')) $('hz-d-yes').onclick = () => hazards.vote(h, true).then(() => { toast(tr('Thanks!')); closeSheet(); });
  if ($('hz-d-no')) $('hz-d-no').onclick = () => hazards.vote(h, false).then(() => { toast(tr('Thanks!')); closeSheet(); });
}

function openReport() {
  if (!social.configured() || !social.state.profile) {
    toast(tr('Sign in under Friends to report speed traps'), { label: tr('Sign in'), run: () => openFriends() });
    return;
  }
  openSheet('report', `
    <h2>${tr('Report here')}</h2>
    <div class="sub">${tr('Everyone on Waybound nearby gets a warning. Reports disappear after 2 hours unless others confirm them.')}</div>
    <div class="report-grid">
      ${Object.entries(hazards.TYPES).map(([k, t]) => `<button class="btn report-btn" data-report="${k}"><span>${hazards.iconHtml(k, 32)}</span>${escapeHtml(tr(t.label))}</button>`).join('')}
    </div>`);
  document.querySelectorAll('[data-report]').forEach((b) => {
    b.onclick = async () => {
      try {
        await hazards.report(b.dataset.report, S.here, S.speed > 2 ? S.course : null);
        if (S.shareAlerts && social.sendAlert) social.sendAlert({ type: b.dataset.report, lat: S.here[1], lon: S.here[0], dir: S.speed > 2 ? S.course : null });
        toast(tr('{what} reported. Thanks!', { what: tr(hazards.TYPES[b.dataset.report].label) }));
        closeSheet();
      } catch (e) { toast(e.message); }
    };
  });
}
$('btn-report').onclick = () => (S.panel === 'report' ? closeSheet() : openReport());

hazards.setup(map, {
  ui: { banner: hzBanner, clear: hzClear, beep, speak: (text, type) => speakHazard(type), details: hzDetails },
  look: () => S.look,
  enabled: () => S.alerts,
  osmEnabled: () => S.osmCams && S.alerts,
  typeEnabled: (type) => S.alertTypes[type] !== false,
  lead: () => S.alertLead,
});
// Reports travel to the people in your party at once, and theirs to you (js/social.js carries them).
if (social.onAlert) social.onAlert((alert, member) => { if (S.shareAlerts) hazards.receive(alert, member && (member.username || member.name)); });
