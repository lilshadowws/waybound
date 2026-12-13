#!/usr/bin/env bash
# Turns a GIP.at OGD export (a GeoPackage, or a zip with one inside) into GeoJSON Text Sequences of
# the links with their car speed limits, for build.mjs. Usage: gip.sh <url> <out.geojsonseq.gz>
set -euo pipefail
url="$1"; out="$2"
work="$(mktemp -d)"
"$(dirname "$0")/download.sh" "$url" "$work/gip.download"
if unzip -tq "$work/gip.download" >/dev/null 2>&1; then
  unzip -q "$work/gip.download" -d "$work/x"
else
  mkdir -p "$work/x"; mv "$work/gip.download" "$work/x/gip.gpkg"
fi
# The layer with the car speed limit per link: MAXSPEED_TOW_CAR in current exports, VMAX_CAR_T in older ones.
found=""
while IFS= read -r -d '' gpkg; do
  for layer in $(ogrinfo -ro -q "$gpkg" | sed -nE 's/^[0-9]+: ([^ ]+).*/\1/p'); do
    if ogrinfo -ro -so "$gpkg" "$layer" | grep -qiE '^(maxspeed_tow_car|vmax_car_t):'; then found="$gpkg|$layer"; break 2; fi
  done
done < <(find "$work/x" -iname '*.gpkg' -print0)
if [ -z "$found" ]; then
  echo "::warning::No GIP layer with MAXSPEED_TOW_CAR or VMAX_CAR_T found in $url; building without GIP."
  exit 0
fi
gpkg="${found%%|*}"; layer="${found##*|}"
echo "GIP: layer $layer of $(basename "$gpkg")"
ogr2ogr -f GeoJSONSeq -t_srs EPSG:4326 -lco RS=YES /vsistdout/ "$gpkg" "$layer" | gzip -1 > "$out"
rm -rf "$work"
