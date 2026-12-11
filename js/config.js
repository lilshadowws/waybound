// Waybound configuration.
//
// Every map, search and routing service below is free and needs no API key.
// Friends and parties need a Supabase project: paste its URL and "anon" public key
// below (see README, "Set up friends and parties"). The anon key is meant to be
// public; access is protected by the row level security rules in supabase/schema.sql.

export const CONFIG = {
  supabaseUrl: '',      // e.g. 'https://abcdefghijklmnop.supabase.co'
  supabaseAnonKey: '',  // the long "anon public" key from Project Settings > API

  // OpenFreeMap: OpenStreetMap vector tiles, fonts and icons.
  tiles: 'https://tiles.openfreemap.org/planet',
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sprite: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm',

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

  // Where the map starts before your location is known.
  start: { center: [10.0, 51.0], zoom: 5 },
};

// Allow overriding the Supabase values without editing this file, e.g. from the
// settings panel (stored in localStorage on this device only).
try {
  const saved = JSON.parse(localStorage.getItem('wb.supabase') || 'null');
  if (saved && saved.url && saved.key && !CONFIG.supabaseUrl) {
    CONFIG.supabaseUrl = saved.url;
    CONFIG.supabaseAnonKey = saved.key;
  }
} catch { /* ignore */ }
