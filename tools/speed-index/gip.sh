#!/usr/bin/env bash
# Turns the GIP.at reference export (a GeoPackage, or a zip with one inside) into GeoJSON Text Sequences
# of its Max Speed layer, for build.mjs. Usage: gip.sh <url> <out.geojsonseq.gz>
set -euo pipefail
url="$1"; out="$2"
work="$(mktemp -d)"
"$(dirname "$0")/download.sh" "$url" "$work/gip.download"
if unzip -tq "$work/gip.download" >/dev/null 2>&1; then
  unzip -q "$work/gip.download" -d "$work/x"
else
  mkdir -p "$work/x"; mv "$work/gip.download" "$work/x/gip.gpkg"
fi
# The Max Speed layer holds the limits as recorded. (The network export's VMAX_CAR_T is an average along
# each link, e.g. 59, and must not be used.)
found=""
while IFS= read -r -d '' gpkg; do
  for layer in $(ogrinfo -ro -q "$gpkg" | sed -nE 's/^[0-9]+: ([^ ]+).*/\1/p'); do
    if ogrinfo -ro -so "$gpkg" "$layer" | grep -qiE '^edge_percentage_from:' && [[ "${layer,,}" == *max*speed* ]]; then found="$gpkg|$layer"; break 2; fi
  done
done < <(find "$work/x" -iname '*.gpkg' -print0)
if [ -z "$found" ]; then
  echo "::warning::No GIP Max Speed layer found in $url (it needs the reference export, C_gip_reference_ogd); building without GIP."
  exit 0
fi
gpkg="${found%%|*}"; layer="${found##*|}"
echo "GIP: layer $layer of $(basename "$gpkg")"
ogr2ogr -f GeoJSONSeq -t_srs EPSG:4326 -lco RS=YES /vsistdout/ "$gpkg" "$layer" | gzip -1 > "$out"
rm -rf "$work"
