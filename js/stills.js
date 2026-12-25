// Real pictures of each look, taken from the app's own map at a nice place in your part of the world.
// The files live in stills/<place>/<look>-<day|night>.webp and are made by tools/stills/render.mjs.
// PLACES is the one list both use. They load only when the gallery is opened.

// at: where the camera looks [lon, lat]; the first place of a country is the one its people see.
export const PLACES = [
  { id: 'vienna', name: 'Karlskirche, Vienna', cc: ['AT'], at: [16.3719, 48.1987], zoom: 17.1, bearing: 160, pitch: 60 },
  { id: 'salzburg', name: 'Salzburg', cc: ['AT'], at: [13.0457, 47.7985], zoom: 17, bearing: 165, pitch: 60 },
  { id: 'munich', name: 'Marienplatz, Munich', cc: ['DE'], at: [11.5755, 48.1378], zoom: 17.1, bearing: 20, pitch: 60 },
  { id: 'berlin', name: 'Museum Island, Berlin', cc: ['DE'], at: [13.3985, 52.5185], zoom: 16.8, bearing: 330, pitch: 60 },
  { id: 'zurich', name: 'Old town, Zurich', cc: ['CH', 'LI'], at: [8.5425, 47.3705], zoom: 16.9, bearing: 350, pitch: 60 },
  { id: 'prague', name: 'Old Town, Prague', cc: ['CZ', 'SK', 'PL', 'HU'], at: [14.4175, 50.0868], zoom: 16.9, bearing: 270, pitch: 60 },
  { id: 'venice', name: 'Grand Canal, Venice', cc: ['IT', 'SI', 'HR', 'MT'], at: [12.3345, 45.4365], zoom: 17, bearing: 30, pitch: 60 },
  { id: 'paris', name: 'Île de la Cité, Paris', cc: ['FR', 'BE', 'LU', 'MC'], at: [2.3470, 48.8553], zoom: 16.8, bearing: 300, pitch: 60 },
  { id: 'barcelona', name: 'Eixample, Barcelona', cc: ['ES', 'PT', 'AD'], at: [2.1700, 41.3990], zoom: 16.9, bearing: 45, pitch: 60 },
  { id: 'amsterdam', name: 'Canals, Amsterdam', cc: ['NL'], at: [4.8860, 52.3700], zoom: 17.1, bearing: 20, pitch: 60 },
  { id: 'london', name: 'Westminster, London', cc: ['GB', 'IE'], at: [-0.1235, 51.5010], zoom: 16.8, bearing: 20, pitch: 60 },
  { id: 'stockholm', name: 'Gamla Stan, Stockholm', cc: ['SE', 'NO', 'DK', 'FI', 'IS', 'EE', 'LV', 'LT'], at: [18.0705, 59.3255], zoom: 16.8, bearing: 340, pitch: 60 },
  { id: 'newyork', name: 'Lower Manhattan, New York', cc: ['US', 'CA'], at: [-74.0105, 40.7065], zoom: 16.6, bearing: 30, pitch: 62 },
  { id: 'rio', name: 'Botafogo, Rio de Janeiro', cc: ['BR', 'AR', 'CL', 'UY', 'PY', 'CO', 'PE', 'MX'], at: [-43.1825, -22.9480], zoom: 16.7, bearing: 60, pitch: 60 },
  { id: 'tokyo', name: 'Ginza, Tokyo', cc: ['JP', 'KR', 'CN', 'TW', 'HK', 'SG', 'TH', 'VN', 'MY', 'ID', 'PH', 'IN'], at: [139.7650, 35.6715], zoom: 16.9, bearing: 45, pitch: 60 },
  { id: 'sydney', name: 'Circular Quay, Sydney', cc: ['AU', 'NZ'], at: [151.2110, -33.8590], zoom: 16.7, bearing: 10, pitch: 60 },
];
export const DEFAULT_PLACE = 'vienna';
export const STILL = { w: 480, h: 360 }; // px of the files, 4:3

const RAD = Math.PI / 180;
function km(a, b) {
  const h = Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// The place for you: in your country the nearest one, else the nearest anywhere; without a position the
// country's first, then the country of the phone's language, then Vienna.
export function placeFor({ country = null, pos = null, language = '' } = {}) {
  const near = (list) => (pos ? list.slice().sort((a, b) => km(a.at, pos) - km(b.at, pos))[0] : list[0]);
  const of = (cc) => (cc ? PLACES.filter((p) => p.cc.includes(String(cc).toUpperCase())) : []);
  const own = of(country);
  if (own.length) return near(own);
  if (pos) return near(PLACES);
  const lang = of((String(language).match(/[-_]([A-Za-z]{2})\b/) || [])[1]);
  return lang[0] || PLACES.find((p) => p.id === DEFAULT_PLACE);
}

export const stillUrl = (place, look, theme) => `stills/${place.id}/${look}-${theme}.webp`;
