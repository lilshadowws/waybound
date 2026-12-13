#!/usr/bin/env bash
# Downloads a large file, resuming where a dropped connection stopped (Geofabrik's Germany extract
# is about 4.5 GB and a single connection can be cut after many minutes).
# Usage: download.sh <url> <file> [md5-url]
set -euo pipefail
url="$1"; out="$2"; md5url="${3:-}"
for attempt in 1 2 3 4 5 6 7 8; do
  rc=0
  curl -fL --retry 5 --retry-all-errors --retry-delay 10 --speed-limit 50000 --speed-time 120 -C - -o "$out" "$url" || rc=$?
  if [ "$rc" = 33 ]; then rm -f "$out"; continue; fi # server cannot resume: start over
  if [ "$rc" = 0 ]; then
    if [ -z "$md5url" ]; then exit 0; fi
    want="$(curl -fsSL --retry 5 "$md5url" | cut -d' ' -f1)"
    have="$(md5sum "$out" | cut -d' ' -f1)"
    if [ "$want" = "$have" ]; then exit 0; fi
    echo "::warning::Checksum mismatch for $url (attempt $attempt); downloading again."
    rm -f "$out"
  else
    echo "::warning::Download of $url interrupted (attempt $attempt); resuming."
  fi
  sleep $((attempt * 15))
done
echo "::error::Could not download $url"
exit 1
