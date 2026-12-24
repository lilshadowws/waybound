# Static speed index

Speed limits for Austria and Germany, cut into small tiles that the app downloads around you and
keeps for a saved offline area. Built once a month by `.github/workflows/pages.yml` and published
with the app on GitHub Pages under `speed-index/`.

## Sources

| Source | What | Licence | Attribution |
| --- | --- | --- | --- |
| [Geofabrik](https://download.geofabrik.de/) extracts of OpenStreetMap (`austria-latest`, `germany-latest`) | `maxspeed` and related tags of every car road | ODbL | © OpenStreetMap contributors |
| [GIP.at](https://www.gip.gv.at/) OGD export (Austrian authorities' road graph, on [data.gv.at](https://www.data.gv.at/datasets/3fefc838-791d-4dde-975b-a4131a54e7c5)) | `VMAX_CAR_T` / `VMAX_CAR_B` (`MAXSPEED_*_CAR` in the routing export) per link (km/h, along / against the link) | CC BY 4.0 | Datenquelle: gip.gv.at |

GIP averages the limits along each link in this export (a link that is partly 50 and partly 100 can
say 59), so only values that can be on a sign are used: multiples of 10 up to 130, and 5. The rest are
marked as unknown (`gipLimit` in `js/speedtiles.js`), and the build log says how many there were.

Both are credited in Settings → Credits.

## Setting it up

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.** The workflow then deploys
   the app (as before) plus `speed-index/`. Until this is switched the deploy step fails and the
   app simply works without the index.
2. **GIP (optional, Austria):** GIP has no stable download link, so paste the current one: open the
   dataset on data.gv.at, copy the link of the "GIP Network" GeoPackage (zip or gpkg), and save it as
   a repository variable `GIP_URL` (Settings → Secrets and variables → Actions → Variables), or
   give it once as the `gip_url` input of a manual run (Actions → Pages → Run workflow). The script
   looks for the layer with a `MAXSPEED_TOW_CAR` (or older `VMAX_CAR_T`) column. Without it the
   index is built from OpenStreetMap only.
3. Run the workflow once by hand with "Rebuild" ticked. Later it rebuilds by itself on the 2nd of
   each month; a normal push reuses the cached index.

## Building locally

```sh
osmium tags-filter austria-latest.osm.pbf -o roads.osm.pbf w/highway=motorway,trunk,primary,secondary,tertiary,unclassified,residential,living_street,road,motorway_link,trunk_link,primary_link,secondary_link,tertiary_link
osmium export roads.osm.pbf -c tools/speed-index/osmium-export.json -f geojsonseq --geometry-types=linestring -o - | gzip -1 > at.geojsonseq.gz
tools/speed-index/gip.sh "<GIP GeoPackage link>" gip.geojsonseq.gz   # optional
node tools/speed-index/build.mjs --osm AT=at.geojsonseq.gz --gip gip.geojsonseq.gz --out speed-index
```

## States

The build also exports each country's states (OpenStreetMap `admin_level=4` boundaries with an
`ISO3166-2` code, from the same extract) and writes `regions/<code>.json`, the tiles of that state;
`index.json` lists them with their size. In Settings → Speed limits offline a state can be saved on
the phone (cache `wb-speed-regions`), updated when a newer monthly index is out, and removed.

Tile format: see `js/speedtiles.js`. Merge order in the app: see the top of `js/limits.js`.
