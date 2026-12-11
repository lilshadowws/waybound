# Waybound

Maps and navigation where friends' ways are bound together. *Way* + *bound*: you and your friends see each other live, set one destination as a party, and everyone's route leads there.

It looks like a normal maps app, and one tap switches it to a **block look** inspired by blocky voxel games: grass, water and plank textures, buildings stacked in whole blocks, pixel-sharp rendering.

## What it does

| Your ask | Status |
| --- | --- |
| 1. Normal map with a toggle to a Minecraft-style look | ✅ "Normal / Block" button. The block look uses generated pixel textures, blocky roads and buildings snapped to 3 m blocks, rendered at half resolution with hard pixel edges. |
| 2. Navigate your city and look up places | ✅ Search for places, addresses and categories (biased to where you are), tap labels on the map, or long-press anywhere to drop a pin. |
| 3. Use it in the car, ideally via CarPlay | ✅ Driving mode on the phone: heading-up 3D camera, turn arrows, spoken directions, automatic re-routing, screen stays on. ⏳ **CarPlay is not possible for a web app** (see below). |
| 4. Day and night theme | ✅ Auto (switches at sunset and sunrise for your location), Day, or Night. Map and UI both change. |
| 5. Show your speed | ✅ Speed bubble bottom-left. Tap it to switch km/h and mph. |
| 6. Roads, buildings and places shown accurately | ✅ OpenStreetMap data: roads by class, building footprints with real heights in 3D, parks, water, land use, shops, restaurants and other places with icons, house numbers. |
| 7. Shortest way to your destination by any transport | ✅ Car, public transport, bike and walking are calculated at the same time and listed fastest first. Public transport shows lines, times and changes. |
| 8. Friends by username, see where they are, parties with a shared destination | ✅ Built on Supabase. Needs a one-time setup (below), then: add friends by username, see them live on the map with their trails, start a party at a destination, invite by code or link, and route everyone there. |

## Stack

- **Web app (PWA)**: plain HTML, CSS and JavaScript modules, no build step. Hosted on GitHub Pages and installable on iPhone via Share → Add to Home Screen.
- **Map renderer**: [MapLibre GL JS](https://maplibre.org/) 5 (bundled in `vendor/`).
- **Map data**: [OpenFreeMap](https://openfreemap.org/) vector tiles from [OpenStreetMap](https://www.openstreetmap.org/copyright). Free, no API key.
- **Search**: [Photon](https://photon.komoot.io/) by komoot. Free, no key.
- **Routing**: [OSRM](https://project-osrm.org/) servers run by FOSSGIS for car, bike and foot; [Transitous](https://transitous.org/) for public transport. Free, no key.
- **Friends and parties**: [Supabase](https://supabase.com/) (Postgres, auth, realtime). Free tier.

These free community services are fine for personal use and testing. If Waybound grows to many users, switch to paid or self-hosted equivalents; every URL lives in `js/config.js`.

## Files

```
index.html            app shell
css/app.css           UI, day/night and block styling
js/app.js             map, search, routing UI, navigation, speed, theme, friends UI
js/style.js           map style for normal/block × day/night, pixel textures
js/routing.js         all transport modes, turn instructions
js/search.js          place search
js/social.js          friends, live locations, parties (Supabase)
js/geo.js             distance, polyline, sun position, formatting
js/config.js          service URLs and Supabase keys
supabase/schema.sql   database tables, security rules and functions
sw.js, manifest.webmanifest, icons/   installable app
```

Run locally with any static server, for example `python3 -m http.server` in this folder, then open http://localhost:8000. Location needs `https` or `localhost`.

## Set up friends and parties

1. Create a free project at [supabase.com](https://supabase.com/dashboard).
2. In **SQL Editor**, paste the contents of `supabase/schema.sql` and click **Run**.
3. In **Authentication → Sign In / Providers → Email**, turn off **Confirm email** if you want accounts to work straight away (otherwise people confirm by email first).
4. In **Project Settings → API**, copy the **Project URL** and the **anon public** key.
5. Paste both into `js/config.js` (`supabaseUrl`, `supabaseAnonKey`) and push. The anon key is meant to be public; the security rules in the schema decide who can see what.
   For a quick test you can instead paste them in the app under **Friends**; that only affects your device.

Privacy rules (enforced by the database, not the app): your location is visible only to accepted friends and to people in your current party, and only while "Share my location" is on. Turning sharing off deletes your last position.

## CarPlay

Apple CarPlay only runs native iOS apps, and navigation apps need a CarPlay entitlement that Apple grants on request. A web app cannot appear on the CarPlay screen. The plan:

1. Now: use Waybound's driving mode on the phone, mounted on the dashboard, added to the Home Screen.
2. Follow-up: a native Swift app that reuses the same services (MapLibre Native for iOS, the same routing and Supabase backend), plus a CarPlay map template. Needs an Apple Developer account (99 USD per year) and Apple's approval of the CarPlay navigation entitlement.

## Next steps

- CarPlay (native iOS app), as above.
- Lane guidance and speed limits from OpenStreetMap `maxspeed`.
- Party chat and "arrived" notifications.
- Offline areas: download a city for use without signal.
- Translations of turn instructions (currently English).
