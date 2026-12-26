// Waybound configuration.
//
// Every map, search and routing service below is free and needs no API key.
// Friends and parties run on one Supabase project for everybody (see README, "Friends and parties").
// Its address and publishable key are meant to be public; the rules in supabase/migrations decide
// who may see what. Secret keys never belong in this file.

export const CONFIG = {
  supabase: {
    url: 'https://pszkhhoxueydolzacnuc.supabase.co',
    key: 'sb_publishable_mB1IWASdHOEEPIEZpShyRw_xLueWqwl', // publishable: meant to be public
    email: true, // offer email and password besides Google
  },

  // OpenFreeMap: OpenStreetMap vector tiles, fonts and icons.
  tiles: 'https://tiles.openfreemap.org/planet',
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sprite: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm',
  // Satellite imagery: Esri World Imagery. Works without a key; to stay within
  // Esri's terms for a public app, create a free ArcGIS Location Platform
  // account and put its API key here (sent as ?token=).
  satellite: {
    tiles: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    apiKey: '',
    attribution: 'Powered by <a href="https://www.esri.com" target="_blank">Esri</a> | Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
  },

  // Photon (komoot): place and address search over OpenStreetMap data.
  geocoder: 'https://photon.komoot.io/api/',

  // FOSSGIS OSRM servers: car, bike and foot routing.
  osrm: {
    car: 'https://routing.openstreetmap.de/routed-car/route/v1/driving/',
    bike: 'https://routing.openstreetmap.de/routed-bike/route/v1/driving/',
    foot: 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/',
  },

  // Transitous: community public transport routing (MOTIS).
  transit: 'https://api.transitous.org/api/',

  // Overpass API: fixed speed cameras and speed limits mapped in OpenStreetMap.
  overpass: 'https://overpass-api.de/api/interpreter',
  overpassFallback: ['https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'], // tried when the first fails

  // Static speed index: official speed limits (js/limitsources.js) and OpenStreetMap limits of Austria and Germany, built
  // monthly by .github/workflows/pages.yml and served next to the app. '' switches it off.
  speedIndex: 'speed-index/',

  // Where the map starts before your location is known.
  start: { center: [10.0, 51.0], zoom: 5 },
};

// Another server for testing, only where the app itself runs on this computer: localStorage['wb.supabase'] = '{"url":"http://127.0.0.1:54321","key":"…"}'
try { if (['localhost', '127.0.0.1'].includes(location.hostname)) Object.assign(CONFIG.supabase, JSON.parse(localStorage.getItem('wb.supabase') || '{}')); } catch { /* ignore */ }
