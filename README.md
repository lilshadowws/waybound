# Waybound

Maps and navigation where friends' ways are bound together. *Way* + *bound*: you and your friends see each other live, set one destination as a party, and everyone's route leads there.

It opens in a **block look** inspired by blocky voxel games (grass, water and plank textures, buildings stacked in whole blocks, pixel-sharp rendering), and the top-right button opens a grouped style menu: **Game worlds** (Block and seven original, game-inspired looks: Los Santos, Ashen Kingdom, Neon City, Wild West, Kart Circuit, Brick Town and Stellar Ruins) and, at the bottom, **Classic** (Normal, Satellite). Each look has its own palette, building style and place icons, and follows day/night. Your position is a small 3D object that belongs to the look (a racing kart in Kart Circuit, a mine cart loaded with minerals in Block), in eight colours per look that belong to its world and stand out on its roads by day and night (Settings → Map and display → Cursor colour).

## What it does

| Your ask | Status |
| --- | --- |
| 1. Normal map with a toggle to a Minecraft-style look | ✅ Map style menu (Block, Normal, Satellite); block is the default and a hint at the bottom points to the button until it's used. The block look uses pixel-art textures (grass, water, leaves), pixel-art place icons per kind of place (a side-view train for stations, a tram for tram stops, a minecart for the subway, a bus for bus stops, and their own icons for supermarkets, bakeries, clothes, jewellery, hairdressers, beauty, shoes, electronics, florists, furniture, hardware, gifts, opticians and butchers, with a chest for other shops), and windows that keep their real size at every zoom, and buildings stacked in 3 m blocks whose walls are picked by height and footprint size (timber huts, brick houses, concrete halls, stone apartment blocks, glass towers), with stepped tiled roofs on houses and blocks of flats and flat roofs with a rooftop housing on towers and halls. Windows light up at night. The normal look gets the same buildings and roofs in plain colours, and round place badges coloured by kind of place. Satellite shows Esri World Imagery with roads, labels and place badges on top, dimmed at night. Text stays smooth and everything is drawn at full screen resolution. |
| 2. Navigate your city and look up places | ✅ Search for places, addresses and categories (biased to where you are), tap labels on the map, or long-press anywhere to drop a pin. **Places worldwide:** search by kind of place in any country and in nine languages ("fuel", "Tankstelle", "pharmacie", "supermercado cerca de mi", "pizza", "wc", "toilets on route"), or tap a one-tap kind under the search box. Results show the nearest ones with address, opening hours, phone and website. While navigating, the ▲ list has "On your route" buttons (fuel, charging, rest areas, parking, toilets, food) that list what lies ahead along the route. Places of a saved offline area can be searched by name and by kind without a connection. See [Places worldwide](#places-worldwide). |
| 3. Use it in the car, ideally via CarPlay | ✅ Driving mode on the phone: heading-up 3D camera, turn arrows, spoken directions, automatic re-routing, screen stays on. ⏳ **CarPlay is not possible for a web app** (see below). |
| 4. Day and night theme | ✅ Auto (switches at sunset and sunrise for your location), Day, or Night. Map and UI both change. |
| 5. Show your speed | ✅ Speed bubble bottom-left. Tap it to switch km/h and mph. **Drive mode** switches on by itself when you hold about 30 km/h for 6 seconds: a close, tilted view that points the way you are going, a little further out the faster you go. It ends after a minute below 8 km/h (a red light doesn't end it), or tap **Exit**. Dragging or pinching the map pauses it (also while navigating by car); the driving view comes back by itself after 15 seconds without touching the map, or at once with the locate button. Turn it off under More, Driving. The Exit pill shows for 5 seconds when drive mode starts. **Speed limit bar:** left of the speed circle, a meter fills bottom to top as you approach the limit of your road (taken from OpenStreetMap `maxspeed`, looked up around you and matched as you move; where a street has no limit tag at all, the legal default is used for plain residential streets, with a dashed sign; otherwise the meter is dimmed with a dash) and flashes twice, silently, when you go over. Normal and Satellite get a red-yellow-green bar; each game look has its own piece: TNT crates (Block), wanted stars (Los Santos), a slender golden sword (Ashen Kingdom), a neon monoblade (Neon City), dynamite (Wild West), a lightning bolt (Kart Circuit) a brick stack (Brick Town) and a stack of ceramic charge cells (Stellar Ruins). Turn it off under More, Driving. **Speed camera alerts** use icons in the style of the active look, sound a three-note bell chime, about as loud as the voice, that stays audible over music and road noise, and show at the bottom of the screen. While you drive, tapping buttons still works, with a short "Keep your eyes on the road" reminder. |
| 6. Roads, buildings and places shown accurately | ✅ OpenStreetMap data: roads by class, building footprints with real heights in 3D, parks, water, land use, shops, restaurants and other places with icons, house numbers. |
| 7. Shortest way to your destination by any transport | ✅ Car, public transport, bike and walking are calculated at the same time and listed fastest first. Public transport shows lines, times and changes. |
| Speed trap alerts, like Waze | ✅ Tap **Report** to mark police, a mobile speed camera or a fixed camera where you are. Everyone on Waybound nearby sees it live. While driving you get a banner, a chime and a spoken warning about 30 seconds ahead (or anything on your route). The banner lies along the bottom row, behind the speed circle and over the buttons on the right, so the cursor stays free; it closes after 12 seconds (the ring around the × runs empty) or at once with the ×. After passing a report you're asked "Still there?". Reports expire 2 hours after the last confirmation, or sooner when people vote them gone. Fixed cameras mapped in OpenStreetMap are shown too. Both can be turned off in Settings. |
| Rally pace notes | ✅ A rally co-driver for ordinary roads (Settings → Rally pace notes, the 🏁 switch on the route list, or the 🏁 button / ▲ panel while navigating). See [Rally pace notes](#rally-pace-notes) below. |
| 8. Friends by username, see where they are, parties with a shared destination | ✅ Sign in with Google (email as backup), pick a username, add friends, start a party and invite by code or link. Everybody sees each other live, with a list of arrival times at the destination, shared stops, meeting points and routes, a chat with quick messages, and host controls. One Supabase project serves everybody; see [Friends and parties](#friends-and-parties). |

## Navigation on phones

The logic lives in `js/nav/` (no DOM, tested in `tests/nav.test.mjs`); `js/app.js` ties it to the screen.

| Part | What it does |
|---|---|
| `gps.js` | Drops repeated, old, coarse and impossible fixes, blends the rest with the expected movement, and carries you along the route for up to 2 minutes or 4 km when GPS drops at speed (tunnels). A chip on the left says when the position is weak or estimated. An estimate never triggers arrival or a new route. |
| `match.js` | Finds your place on the route by distance, direction of travel and where you just were. Leaving the route, or driving against it, asks for a new route that starts the way you are heading; without a connection it retries with growing pauses and at once when the connection returns. |
| `guide.js` | Announces turns by time, not fixed distance (at 130 km/h about 2 km, 550 m and 160 m ahead), joins two quick turns ("turn right, then turn left") and skips plain street name changes. Remaining time comes from the router's time per step. |
| `trip.js` | Keeps the running trip on the phone. After a refresh or crash it carries on by itself when it ran within the last 20 minutes, and asks up to 12 hours later. |
| `power.js` | Screen lock, the healing GPS watch, frugal GPS after 3 minutes at rest, and the battery saver (Settings, Battery and background). |
| `alerts.js` | Over-limit warning (off, flash, sound, voice; from +0, +5 or +10 km/h) and average speed in section control (from OpenStreetMap enforcement relations). |

**Background.** iPhone, Android and Firefox stop GPS and scripts of a web page that is not on screen or when the phone is locked. No web app can navigate or share a location from there; that needs a native app. Waybound keeps the trip, can post a "Navigation is paused" notification, is right again with the first fix after you return, and can hand the destination to Google Maps or Apple Maps. Home-screen apps can keep the screen on from iOS 18.4; before that, set Auto-Lock to Never while driving.

**Sound.** 🔊 all, 🔔 alerts only, 🔇 muted.

**Cameras.** The OpenStreetMap `direction` tag is the way a camera looks, not the way you drive, so it only rules out cameras across your road. Where an enforcement relation gives the direction of travel, the opposite direction stays quiet.

**Tests.** `for f in tests/*.test.mjs; do node $f; done`, and `node tests/browser/nav.mjs` drives the real app in Chromium (Playwright) through a tunnel, a wrong turn without a connection, a refresh, the background, bad GPS and a phone without wake lock. GitHub runs all tests, also those with a server, for every pull request (`.github/workflows/tests.yml`).

## Stack

- **Web app (PWA)**: plain HTML, CSS and JavaScript modules, no build step. Hosted on GitHub Pages and installable on iPhone via Share → Add to Home Screen.
- **Map renderer**: [MapLibre GL JS](https://maplibre.org/) 5 (bundled in `vendor/`). The bundled copy is patched in three ways (`tools/vendor/maplibre.mjs` does it): (1) the building wall pattern shader (`fillExtrusionPattern`) and the ground pattern shader use full float precision, because phones otherwise compute texture coordinates in half precision and windows wobble at close zoom; (2) building patterns are drawn at a fixed ground size (texel = 1 CSS px at zoom 19) instead of being fixed in screen pixels within a zoom level, so windows keep their size and place at every zoom (`Xi(...,19)` in the extrusion uniforms); (3) both pattern shaders average several texture samples along the slant (`wbAA`), since map textures have no mipmaps and thin lines otherwise shimmer on walls seen at a grazing angle; far away they fade to the average of 16 spread-out samples.
- **Map data**: [OpenFreeMap](https://openfreemap.org/) vector tiles from [OpenStreetMap](https://www.openstreetmap.org/copyright). Free, no API key.
- **Search**: [Photon](https://photon.komoot.io/) by komoot. Free, no key.
- **Places by kind (POIs)**: OpenStreetMap through the [Overpass API](https://overpass-api.de/), cached per map tile on the phone (IndexedDB) and kept with an offline area. Worldwide, no key. See [Places worldwide](#places-worldwide).
- **Routing**: [OSRM](https://project-osrm.org/) servers run by FOSSGIS for car, bike and foot; [Transitous](https://transitous.org/) for public transport. Free, no key.
- **Speed limits**: OpenStreetMap `maxspeed` tags via Overpass, plus a static index built monthly, served with the app and saved with an offline area: the speed limits that authorities publish themselves (such as [GIP](https://www.gip.gv.at/) in Austria; all are listed in `js/limitsources.js`) and OpenStreetMap limits of Austria and Germany from [Geofabrik](https://download.geofabrik.de/) extracts. See `tools/speed-index/README.md`.
- **Fixed speed cameras**: OpenStreetMap `highway=speed_camera` points via the [Overpass API](https://overpass-api.de/), cached for a week per area. Coverage depends on local mappers: good in much of Austria and Germany, patchy elsewhere.
- **Spoken directions**: natural neural voices that run on the phone itself, no account and no API key. [Piper](https://github.com/rhasspy/piper) voice models (MIT; each voice has its own licence on its model card) run through [ONNX Runtime Web](https://onnxruntime.ai/) (MIT) in a Web Worker, with [eSpeak NG](https://github.com/espeak-ng/espeak-ng) (GPL-3.0) turning text into phonemes. The engine (`vendor/ort`, `vendor/piper`, about 13 MB) is served with the app; a voice (about 63 MB) is downloaded once from the [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices) collection on Hugging Face, compared with its checksum in `js/neural/catalog.js`, stored in the browser's Cache Storage, and works offline afterwards. Languages: English (US, UK), German, French, Spanish, Italian, Dutch, Polish, Czech and Portuguese, all with a natural voice (Portuguese needed the eSpeak Portuguese dictionary, added to `vendor/piper` by `tools/vendor/build.mjs`, and its own phoneme rules). Every voice is Piper's medium tier: the high tier (English, German, Italian only) speaks 6 to 8 times slower and would make directions late on a phone. One rule for every language picks the voice: the phone's own voice when it has a premium, enhanced, Siri, network or well-known natural voice for that language (larger models than anything that can run in a page), otherwise the natural voice; Settings → Voice and language can switch it per language. The phone voice picker prefers Premium and Enhanced voices. Until a voice is downloaded, or if it fails, the phone's own `speechSynthesis` voice speaks. Street names are spoken-form expanded (`js/names.js`: abbreviations, road numbers, German articles) and every sentence ends with a full stop for a natural falling tone; the audio is loudness-matched (RMS) with a 70 Hz high-pass and a soft limiter. All sentences go through one queue (`js/speaker.js`) with ids, priorities and stale checks. `js/neural/phonemes.js` adapts the phonemes of the shipped eSpeak build to what the newer Piper voices were trained on; `tests/phonemes.test.mjs` pins that against reference output.
- **Sound and music**: Waybound never pauses, stops or restarts music from Spotify, Apple Music or any other app. All sound (spoken directions, pace notes and the speed trap sounds) plays through one Web Audio context (`js/audiomix.js`), never an `<audio>` element, because browsers treat a media element as music playback of its own: iOS then pauses other apps, and Chrome on Android takes full audio focus for longer clips. Where the [Audio Session API](https://www.w3.org/TR/audio-session/) exists (Safari on iPhone), the page declares itself `ambient` while quiet and `transient` while speaking, both types that mix with other audio. Safari on iPhone also ignores the phone's own voice, without any error, until the page has spoken once from a tap; the first tap speaks an empty sentence for that, and if the voice is still blocked when it is needed, the app asks for a tap. Opening the app plays nothing; sounds are queued so they never overlap. Limits: in `ambient` mode iOS follows the ring/silent switch, so a phone on silent also mutes the directions; and the phone's own voice (used until a natural voice is downloaded, or by choice) is played by the browser, which on some phones lowers the music while it speaks.
- **Rally pace notes**: corners from the route's OpenStreetMap geometry (as returned by OSRM), junctions and roundabouts from the OSRM steps, crests and dips from the free [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on AWS Open Data (Terrarium PNG, no key; SRTM, national terrain models and others, see their attribution), and for driving without a route the OSM roads already loaded for the speed limit. All in `js/rally/`.
- **Friends and parties**: one [Supabase](https://supabase.com/) project on the free plan (sign-in, Postgres, Realtime). The client is bundled in `vendor/supabase/`.

These free community services are fine for personal use and testing. If Waybound grows to many users, switch to paid or self-hosted equivalents; every URL lives in `js/config.js`.

## Files

```
index.html            app shell
css/app.css           UI, day/night, look menu and per-look chrome colours
js/app.js             map, search, routing UI, navigation, speed, theme, friends UI
js/style.js           map style for normal/block × day/night, pixel textures
js/blocks.js          3D buildings for both looks: splits tile buildings, picks walls, builds roofs
js/badges.js          place badges per look (discs, radar blips, diamonds, hexagons, stamps, item boxes, bricks)
js/palettes.js        colours of the Classic looks
js/smoothart.js       smooth painted textures for Brick Town, Wild West and Kart Circuit (toy cottages, item shops, pit garages, castles, grandstands)
js/brickgrid.js       Brick Town's stud size, shared by floor tiles, walls and roofs
js/brickroof.js       Brick Town's roofs: slope bricks in courses, brick parapets, studded plates, chimneys, hatches, water tanks
js/locmark.js         the 3D "you are here" marker, one design per look, with a heading glow
js/kart.js            Kart Circuit's marker: an original racing kart, modelled from curves
js/minecart.js        Block's marker: an original mine cart, built of small cubes
js/model.js           draws those two models: their light, their layer on the map, their pictures in the settings
js/cursorcolors.js    the marker's colours, eight per look: minerals, armour, city gangs, horse coats, drivers' karts, bricks, suits (tests/cursorcolors.test.mjs checks their contrast)
js/raster.js          a tiny 3D renderer: the light between the kart's parts, and the marker's pictures in the settings
js/facades.js         painted house fronts in metres (windows, balconies, shops) per look
js/voxelart.js        house fronts of the Block look, built from blocks
js/groundart.js       seamless ground: lawns, forest, sand, paving, water, map paper
js/roadart.js         road surfaces close up (asphalt, cobbles, ruts, wet neon, road plates)
js/roads.js           real road widths in metres
js/roofs.js           sloped roofs, battlements, spires, false-front gables per look
js/mesh.js, props.js  small meshes: trees, lamps, benches, signs, and which look has which
js/worldmats.js       colours, surfaces, sun and night light of the 3D scenery
js/scenery.js         draws roofs, trees, lamps, shadows and night light on the map
js/mapfonts.js        each look's own lettering (vendor/fonts, SIL Open Font License)
js/themes.js          the game-inspired looks: palettes, walls, labels, menu groups (Game worlds, then Classic)
js/previews.js        a drawn picture of each look, for when its still is not there (offline)
js/stills.js          real pictures of each look at a place in your part of the world (stills/), and which one you see
js/icons.js           the app's own icons, turn arrows (roundabouts with the real exit) and lane arrows
js/saved.js           home, work, starred and recent places, on this phone only
js/sheetdrag.js       dragging the bottom panel by its handle
js/limits.js          speed limit of the road you are on: merges the sources below
js/limitrules.js      reading OSM maxspeed tags (zones, country defaults, conditional limits)
js/speedindex.js      static speed index (official limits, and OSM for Austria and Germany), offline too
js/limitsources.js    the official speed limit sources: names, licences, credits
js/speedtiles.js      the index's tile format, shared with tools/speed-index/build.mjs
tools/speed-index/    monthly index build (see its README)
js/i18n.js            the app's own text: English in the code, other languages in js/lang/ (de)
js/audiomix.js        every sound mixes with other apps' music: Web Audio, audio session
js/alertsounds.js     the speed trap sounds (bell, marimba, soft) and the low one for "too fast", and the research they follow
js/meters.js          the speed limit meter, one shape per look
js/hazicons.js        speed camera and police icons per look
js/routing.js         all transport modes, turn instructions
js/search.js          place search (Photon, plus search by kind of place)
js/poi.js             places worldwide: Overpass by map tile, on-phone cache, nearby / along route / offline name search
js/poicats.js         the kinds of places: OSM tags and search words in nine languages
js/social.js          sign-in, friends and parties for the rest of the app; connects js/party/ to Supabase
js/party/             live (positions, arrival times), core (state, channels, reconnecting, outbox), dm (private messages), chat (the list of chats and the page of one), ui (markers, bar, panel)
supabase/             database, access rules and functions
tests/                unit tests; tests/browser/ the app in a real browser; tests/supabase/ the real Supabase services on your own machine
tools/vendor/         builds everything in vendor/ from the original packages, and checks it (checksums.json)
.github/workflows/    publishing, tests, the weekly check of outside code, the monthly speed index
js/rally/             rally pace notes: geometry, analyze (corners, grades, junctions, crests),
                      caller (timing, chaining, no repeats), phrases (English), clips (the recorded voice), elevation,
                      roadahead (no route), routes + builder (custom routes, GPX), session (glue)
js/geo.js             distance, polyline, sun position, formatting
js/config.js          service URLs and the address of the Supabase project
sounds/               the recorded pace notes, made by tools/pace-voice/ (see its README)
sw.js, manifest.webmanifest, icons/   installable app
```

Run locally with any static server, for example `python3 -m http.server --bind localhost` in this folder, then open http://localhost:8000. Location needs `https` or `localhost`. With the test services of `tests/supabase/up.sh`, use `node tests/browser/server.mjs 8000` instead: the page itself only allows the published server.

## Rally pace notes

Switch on under **Settings → Rally pace notes** (or the 🏁 switch in the route list). In car navigation the normal turn directions are replaced by co-driver calls (keep both with "Keep the normal turn directions too"):

- **Corners** graded by their tightest radius over 20 m: 1 (< 20 m, slowest) to 6 (< 250 m, fastest); one grade faster when the corner turns less than 35 degrees. **Hairpin** (135 degrees or more, under 25 m), **square** (a right angle, under 18 m), **kink**, **chicane**, **tightens 2** / **opens 4**, **long** / **very long**, **caution** (a slow corner after 250 m or more of fast road) and **brake** (you approach a slow corner much faster than about 3 m/s² of cornering allows).
- **Junctions** ("junction, left square", "T junction, right 2"), **roundabouts** with the exit, **keep left / exit right** at forks and ramps, from the route's steps.
- **Crests and dips** ("left 4 over crest", "big crest") from terrain elevation for the next 8 km, only where the change of gradient is clear and the slopes are plausible for a road (bridges and cuttings are skipped).
- **Distance** to the next note, in rally metres: "Left 3 tightens 2 into right 4, 150."

Calls are timed with the speed you drive at that moment so that they have been said in full about 5 seconds before the corner: the time it takes to say the call (known from the recordings) and to start the audio is added, so at 130 km/h a call starts much further out than at 50 km/h (at least 70 m, at most 450 m ahead). Just before a call starts it is checked again against your speed then; one that could no longer be finished before the corner is dropped rather than read in the corner. Calls go ahead of other waiting sentences (they never cut one off), and their audio is prepared while the corner is still ahead. Corners closer together than about 40 m or 2.5 seconds are read as one call ("into", "and"), at most three. Each note is read once: what was read is remembered by its place on the map, so a re-route or a re-analysis does not repeat it, while the next lap of a loop does get it again. A note you are already at is dropped rather than read late. Every call goes through the same speech queue as the other announcements (`js/speaker.js`), so calls never overlap or cut each other off and play alongside music like the other announcements; if the recordings are not ready within 1.5 s, the phone's voice speaks the call.

**Voice and language**: pace notes are always in English, on screen too, whatever language the directions and the app have (with "Keep the normal turn directions too" you hear both). Every note is recorded once with one natural voice, 698 clips in `sounds/pace-en-v1.bin` (6 MB, loaded the first time pace notes are used and kept for offline use), and `js/rally/clips.js` joins them into calls: whole notes such as "left four tightens two", in a version that goes on and one that ends, with a clear pause before the distance so that "right four, fifty" is never heard as "four fifty". `tools/pace-voice/` makes the recordings. Until they are loaded, or if a call has no clip, an English voice of the phone or a downloaded one reads the call. The recordings are about 4 dB louder than directions, as loud as speed trap warnings from a downloaded voice.

**Custom routes** (Settings → Rally pace notes → Custom routes): draw one by tapping points on the map (drag to move, "Back to start" for a loop), or import a GPX track (simplified to at most 25 shape points). Driving one calculates the roads through its points again, so it gets the same analysis as any route; re-routes go through the points not yet passed; the last calculated geometry is stored and used when the router cannot be reached. Routes can be exported as GPX.

**Without a route**, in drive mode, the road you are on is followed through the OpenStreetMap roads loaded for the speed limit (about 700 m around you): the same road, or the road that clearly continues it. At a T junction the notes stop with "T junction" until you have turned.

**Limits of the data**: grades come from mapped geometry, not a survey. Where a corner is drawn with too few points the call says "maybe". OSRM's geometry has no surface, width, bridge or tunnel information, so "gravel", "narrows" or "over bridge" are not called; those would need an extra OSM lookup (Overpass) along the route, which the module structure (`analyze.js` adds notes from any source) is ready for. Elevation tiles are 10 to 30 m terrain models, so crests over short bumps are missed and forest canopy in SRTM areas can shift them.

## Places worldwide

Search by kind of place ("fuel", "Apotheke", "farmacia", "toilets on route") works the same in every country, from capitals to villages, because it reads OpenStreetMap tags, which are the same everywhere. Nothing in the code lists countries or cities.

**How it works.** `js/poicats.js` lists about 70 kinds of places (fuel, EV charging, parking, rest areas, supermarkets, bakeries, restaurants, pizza, cafés, pharmacies, hospitals, doctors, ATMs, banks, post offices, toilets, drinking water, hotels, campsites, stations, airports, museums, sights, parks and more). For each it has the OpenStreetMap tags and the search words in English, German, French, Spanish, Italian, Dutch, Polish, Czech and Portuguese (accents and case don't matter, plurals and "near me" phrases are understood, a word after the kind filters by brand or name: "tankstelle shell"). `js/poi.js` cuts the world into map tiles (zoom 12: about 10 km at the equator, 6 km in central Europe). A search asks Overpass once for the 3×3 tiles around you and stores the answer per tile and kind on the phone. When fewer than three are found it widens to zoom 10 tiles (about 120 km across), and to zoom 8 (about 500 km) only when there is still nothing, so rare places in remote areas are found too. While navigating, the tiles along the next 80 km of the route are asked for, and places within 1.5 km of the route are listed in driving order. Ordinary searches by name still go to Photon, which covers the whole planet; places found by kind come first, then Photon's results.

**Freshness and storage.** A stored tile is fresh for 14 days, then refreshed the next time it is needed online; with no connection the older answer is still used. Up to 3,000 tiles are kept besides an offline area (a few MB). Saving an offline map area (Settings → Offline map) also keeps every named shop, amenity, tourism and leisure place and every catalogued kind in that area, so search by kind and by name both work offline there; removing the area removes them.

**Why not a bundled dataset.** OpenStreetMap has well over 100 million points of interest; even a trimmed worldwide extract is several GB, far more than GitHub Pages (1 GB per site) or a phone should hold, and building it needs the 80 GB planet file, more than a GitHub Actions runner has. Overture Maps Places (CDLA-Permissive 2.0) was also considered: it is only distributed as GeoParquet files of many GB that need a server to query, which this app doesn't have. On-demand tiles from Overpass plus the on-phone cache give worldwide coverage with no server of our own and no setup.

**Licence.** OpenStreetMap data is © OpenStreetMap contributors under the ODbL; the credits in Settings say so. Results are stored only on the user's own phone.

**Limits.** Coverage is as good as OpenStreetMap is locally (excellent in Europe and most cities, thinner in some rural regions). The public Overpass servers are free and shared, so a search may take a second or two the first time and they may be busy; the app falls back to the other servers in `js/config.js`. For many users, run your own Overpass server (or use a paid one) and put its URL in `CONFIG.overpass`; nothing else changes.

## Friends and parties

Everybody uses the same Supabase project; nobody has to set anything up on their own phone.

| Part | How it works |
|---|---|
| Joining | A 6-character code or a link (`?party=CODE`, kept while you sign in). Friends of members can join without a code unless the host switches that off. Up to 12 players. |
| Live positions | Sent when something changed: faster in turns and at speed, rarely while parked. In between, the other phones move the marker along speed and direction on a shared clock. |
| Arrival times | Every phone calculates its own (from its navigation, or by asking the router now and then) and shares it. The bar and the party panel sort by arrival. |
| Plan | One destination, stops in order, a meeting point that comes first until somebody taps Done, and one shared route to follow on the same roads. Changes are applied one after the other in the database, so two people can edit at once. |
| Host | Remove players, co-hosts, hand over, lock, new code, who may plan and invite, chat on or off, one map style for all. When the host has been offline for 2 minutes anybody can take over; when the host leaves, the longest-standing co-host or member becomes host. |
| Chat | Laid out like direct messages: your messages on the right, blocks per person, times between blocks (tap a message for its time), hearts (tap a message, or two quick taps) and answers to one message (tap or swipe it), who is typing, who has seen the last one. Quick messages travel as a code, so everybody reads them in their own language. While you drive, messages can be read aloud. Typing and read marks go from phone to phone and are not stored. |
| Private messages | The list of chats has the active party on top and your friends below, the one who wrote last first, with unread counts. A private chat works like the party's, plus deleting your own messages for both and loading earlier ones. Unread counts and read marks are the same on all your devices. Only friends can write to each other; ending the friendship hides the chat for both. While you drive only the name of the sender is read out. |
| Bad connection | The party stays on screen, messages wait and are sent once, and everything missed is fetched on return. A refresh or crash brings you back into the party. |

**Privacy** (enforced by the database, not just the app): the app cannot read any table. Everything goes through functions that check who is asking (`supabase/migrations/`). Your position is visible only to accepted friends and the people in your party, and only while sharing is on. Positions travel over channels with secret names that change whenever somebody leaves, is removed or stops being a friend; what was sent there is not shown to anybody who comes later, and the server's copies are gone within a day. Turning sharing off deletes your last position. Private messages are readable through the app only by the two friends; they are not end-to-end encrypted, so whoever runs the Supabase project could read them. They are deleted after a year, or with the account of either of the two. Settings has "Delete my account", which removes everything stored. The phone itself remembers the places you save, the running trip and the last view of the map; what it keeps only to know the area (the country, the speed cameras, the offline map) names the place to about a kilometre.

### Set up the shared project (once)

The project `waybound` (Frankfurt, free plan) exists and is entered in `js/config.js`. These are the steps to do it again:

1. Create a project at [supabase.com](https://supabase.com/dashboard) (free plan, region near you).
2. Run the files in `supabase/migrations/`, oldest first, in the **SQL editor**.
3. **Realtime → Settings**: switch off **Allow public access**.
4. **Authentication → URL Configuration**: site URL `https://lilshadowws.github.io/waybound/`, and the same address with `**` at the end as a redirect URL.
5. **Authentication → Sign In / Providers → Email**: minimum password length 12. The app names whatever number is set there.
6. **Google sign-in**: in the [Google Cloud console](https://console.cloud.google.com/auth/clients) create an OAuth client of type *Web application* with the redirect URL `https://<project>.supabase.co/auth/v1/callback`, then enter its ID and secret under **Authentication → Sign In / Providers → Google**.
7. Put the project URL and the **publishable** key into `supabase` in `js/config.js`. Both are meant to be public. Never put a secret or `service_role` key there: this repository is public.

**Free plan limits**: 200 phones connected at the same time, 2 million live messages a month, 500 MB of database, 50,000 people signing in a month. A free project is paused after a week without use, so `.github/workflows/keepalive.yml` calls it once a day (GitHub runs it from the default branch only). Supabase's built-in mail sender allows only a few mails an hour, so Google is the better way to sign in.

**Tests**: `node tests/party.test.mjs` needs nothing else. With Docker, `tests/supabase/up.sh` starts the real Supabase services on your machine; then `node tests/party.live.mjs` plays through parties with up to 16 simulated phones, and `node tests/browser/party.mjs` drives three real browsers through joining, the chat, a lost connection and host controls. `node tests/dm.live.mjs` and `node tests/browser/dm.mjs` do the same for private messages, including strangers who try to read along. `node tests/party.edge.mjs` plays the rough side: bad internet, a host whose phone dies, many changes at once. `node tests/guard.live.mjs` tries what people with bad intentions would. `node tests/browser/signin.mjs` checks the way back from Google. Without Docker: `node tests/browser/offline.mjs`, a start without a connection, and `node tests/browser/hostile.mjs`, map and route services that answer with nonsense or worse.

## Security

Found a weakness? [SECURITY.md](SECURITY.md) says how to report it.

- **What the page may do.** `index.html` begins with a content security policy: only the app's own scripts run, and it can only talk to the services listed there. A new service has to be added to that list as well, and after a change to the short script in `index.html` its new checksum; `node tests/page.test.mjs` says what is missing. The app does not run inside other websites.
- **What comes from outside is only shown, never run.** Names, messages, positions and settings from other phones, and the answers of the map, search and route services, are escaped, and numbers, colours and addresses are checked. `tests/outside.test.mjs`, `tests/party.edge.mjs` and `tests/browser/hostile.mjs` answer with nonsense and with markup.
- **The database** gives out nothing by itself, see Privacy above. How often somebody may do something is limited there too. A new function starts closed; give it to signed-in people with `grant execute`, as the files in `supabase/migrations/` do.
- **Outside code** lies in `vendor/`, so no other server can change it. To update something, raise its version in `tools/vendor/package.json`, run `npm install --ignore-scripts` and `node build.mjs --write` there. `.github/workflows/outside.yml` compares everything with the original packages once a week and looks for known security holes.
- **Publishing.** The workflows only read the repository, name every outside step by its commit, and only the last job of `pages.yml` may publish. Never put a secret into this repository or its workflows: it is public.

**Waze's speed traps** can't be added: Waze only shares its data with approved partners (mainly road authorities) through the Waze for Cities programme, and reading it any other way breaks Waze's terms. Waybound instead combines its own community reports with OpenStreetMap's fixed cameras.

**Speed camera warnings and the law**: in Germany and Switzerland drivers may not use speed camera warnings while driving. In Austria, apps that show reported locations are generally allowed, but radar detector devices are banned. Check the rules where you drive; alerts can be turned off under More → Settings.

## Game-inspired looks

The themes are original art in the mood of each game; they use no logos, characters or assets from the games, and the menu names are descriptive. Textures and icons are drawn in the browser the first time a look is used, so the first load stays light. Previews: see `docs/previews/`.

| Look | Mood |
|---|---|
| Los Santos | sun-bleached atlas; close up asphalt with double yellow lines, stucco, brick and glass, tiled roofs, palms, billboards |
| Ashen Kingdom | washed ink map in golden light; cobbled streets, gothic halls, slate roofs and spires, braziers, golden trees |
| Neon City | smoggy dusk by day, deep night after dark; wet streets, neon rims and signs, holo trees |
| Wild West | inked chart on old paper; rutted dirt streets, clapboard houses with porches and false fronts, shingle roofs, telegraph poles |
| Kart Circuit | toy-bright race world; red and white kerbs, toy cottages, castles, mushrooms, item boxes |
| Brick Town | smooth slick-top floor tiles, grey road plates, glossy bricks, brick-built roofs along the walls with real studs up close, brick trees and little figures |
| Stellar Ruins | slate-blue hologram map with light outlines, dark blocks, pins and orange accents |

Every look has the same features: textured ground and water, hill shading, streets at their real width with surfaces, markings and pavements, varied house fronts with shops on the ground floor, shaped roofs, trees and street furniture, building shadows by day and pools of light at night. Trees and lamps are placed from the map data on a grid fixed to the world, so everyone in a party sees the same ones. The nearest 1,500 houses get full detail; if pictures come slower than about 30 a second while the map moves, the scenery is reduced by itself. `tests/themes.test.mjs` checks that no look misses a piece.

## Satellite imagery

The satellite style uses Esri World Imagery and shows the required credit ("Powered by Esri" plus the imagery sources) in the map's attribution. The tiles load without a key. Esri's terms expect an ArcGIS account for apps, though, so for a public app create a free ArcGIS Location Platform account and put its API key in `CONFIG.satellite.apiKey` in `js/config.js`.

## CarPlay

Apple CarPlay only runs native iOS apps, and navigation apps need a CarPlay entitlement that Apple grants on request. A web app cannot appear on the CarPlay screen. The plan:

1. Now: use Waybound's driving mode on the phone, mounted on the dashboard, added to the Home Screen.
2. Follow-up: a native Swift app that reuses the same services (MapLibre Native for iOS, the same routing and Supabase backend), plus a CarPlay map template. Needs an Apple Developer account (99 USD per year) and Apple's approval of the CarPlay navigation entitlement.

## Next steps

- CarPlay (native iOS app), as above.
- Lane guidance and speed limits from OpenStreetMap `maxspeed`.
- Offline areas: download a city for use without signal.
- Translations of turn instructions (currently English).
