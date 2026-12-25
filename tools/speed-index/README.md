# Static speed index

Official speed limits of every country with usable open data, plus the OpenStreetMap limits of Austria
and Germany, cut into small tiles that the app downloads around you and
keeps for a saved offline area. Built once a month by `.github/workflows/pages.yml` and published
with the app on GitHub Pages under `speed-index/`.

## Sources

| Source | What | Licence | Attribution |
| --- | --- | --- | --- |
| [Geofabrik](https://download.geofabrik.de/) extracts of OpenStreetMap (`austria-latest`, `germany-latest`) | `maxspeed` and related tags of every car road | ODbL | © OpenStreetMap contributors |
| [GIP.at](https://www.gip.gv.at/) OGD reference export (Austrian authorities' road graph, on [data.gv.at](https://www.data.gv.at/datasets/3fefc838-791d-4dde-975b-a4131a54e7c5)) | `MAX_SPEED` layer: each limit on its exact part of a road | CC BY 4.0 | Datenquelle: gip.gv.at |

Use GIP's **reference** export (C), not the **network** export (B). The network export has one value per
link, averaged where the limit changes along it: a link that is partly 50 and partly 100 can say 59.
Index version 1 was built from it, and the app still filters those tiles (`averagedGipLimit` in
`js/speedtiles.js`) for states saved on a phone.

## Official sources of other countries

`js/limitsources.js` lists them (name, licence, credit), `sources.mjs` says how each is downloaded and
read, and `official.mjs` turns one into clean lines. `.github/workflows/limits.yml` runs one job per
source; `pages.yml` puts the results into the index. In the app they rank like GIP: after a limit mapped
in OpenStreetMap on the road itself, before any guess.

What keeps bad numbers out (`normalize.mjs`):

- A value no sign shows (59) is dropped, never rounded. When more than 2% are like that, the source holds
  averages or measured speeds and is refused as a whole.
- Fewer limits than a source's `min` means a broken download. Either way the last good copy is used.
- Records on the same line that disagree give the lower limit, never a value in between.

To add a source, write both entries and run `node tools/speed-index/official.mjs --source <id> --peek` to
see its fields. Pushing to a branch runs all sources and prints the size of the index. GitHub Pages takes
at most 1 GB.

All sources are credited in Settings → Credits.

The US states used are a fixed list in `sources.mjs`, chosen with `official.mjs --source us --by-group`.

## Setting it up

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.** The workflow then deploys
   the app (as before) plus `speed-index/`. Until this is switched the deploy step fails and the
   app simply works without the index.
2. **GIP (Austria):** nothing to set up; the link is in the workflow (`GIP_REFERENCE`). If GIP moves the
   file, change it there, or give another link once as the `gip_url` input of a manual run. If the
   download fails, the index is built from OpenStreetMap only.
3. Run the workflow once by hand with "Rebuild" ticked. Later it rebuilds by itself on the 2nd of
   each month; a normal push reuses the cached index.

## Building locally

```sh
osmium tags-filter austria-latest.osm.pbf -o roads.osm.pbf w/highway=motorway,trunk,primary,secondary,tertiary,unclassified,residential,living_street,road,motorway_link,trunk_link,primary_link,secondary_link,tertiary_link
osmium export roads.osm.pbf -c tools/speed-index/osmium-export.json -f geojsonseq --geometry-types=linestring -o - | gzip -1 > at.geojsonseq.gz
tools/speed-index/gip.sh https://open.gip.gv.at/ogd/C_gip_reference_ogd.zip gip.geojsonseq.gz   # optional
node tools/speed-index/build.mjs --osm AT=at.geojsonseq.gz --gip gip.geojsonseq.gz --official nl=nl.jsonl.gz --out speed-index
```

## States

The build also exports each country's states (OpenStreetMap `admin_level=4` boundaries with an
`ISO3166-2` code, from the same extract) and writes `regions/<code>.json`, the tiles of that state;
`index.json` lists them with their size. In Settings → Speed limits offline a state can be saved on
the phone (cache `wb-speed-regions`), updated when a newer monthly index is out, and removed.

Tile format: see `js/speedtiles.js`. Merge order in the app: see the top of `js/limits.js`.
