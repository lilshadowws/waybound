// Waybound configuration.
//
// Every map, search and routing service below is free and needs no API key.
// Friends and parties need a free Firebase project: paste its web app config
// below (see README, "Set up friends and parties"). These values are meant to be
// public; access is protected by the rules in firebase/database.rules.json.

export const CONFIG = {
  firebase: {
    apiKey: '',
    authDomain: '',
    databaseURL: '',   // e.g. 'https://waybound-1234-default-rtdb.europe-west1.firebasedatabase.app'
    projectId: '',
    appId: '',
    apple: false,      // set to true once "Sign in with Apple" is set up (needs an Apple developer account)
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

// A config pasted in the app (Friends panel) is stored on this device only and
// used when the file above is empty.
try {
  const saved = JSON.parse(localStorage.getItem('wb.firebase') || 'null');
  if (saved && saved.apiKey && !CONFIG.firebase.apiKey) Object.assign(CONFIG.firebase, saved);
} catch { /* ignore */ }

// Turns the `const firebaseConfig = { ... }` snippet from the Firebase console
// (or plain JSON) into an object.
export function parseFirebaseConfig(text) {
  const out = {};
  for (const m of text.matchAll(/["']?(\w+)["']?\s*:\s*["']([^"']+)["']/g)) out[m[1]] = m[2];
  return out;
}
