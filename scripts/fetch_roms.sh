#!/bin/sh
# Puts ep128emu's ROM package next to the built page (dist/roms/), so that
# the page loads it from its own site (same origin: no CORS or certificate
# problems of other servers). Used by the GitHub builds only: the ROMs are
# not in the repository. The package is checked by its SHA-256; if no source
# gives it, the build goes on without it (the page then tries
# tvc.homeserver.hu, and asks for the file).
set -u
OUT="${1:-dist}/roms"
NAME=ep128emu_roms-2.0.11.bin
SHA=775f65b46d8b857bce468e106c1216fc3acbdbd72d84878d8f5e6fb6bb460441
mkdir -p "$OUT"
for url in \
  "https://ep128.hu/Emu/$NAME" \
  "https://tvc.homeserver.hu/dl.php?file=$NAME" \
  "http://ep128.hu/Emu/$NAME"; do
  if curl -fsSL --retry 2 -m 60 -o "$OUT/$NAME.tmp" "$url" &&
     echo "$SHA  $OUT/$NAME.tmp" | sha256sum -c --status; then
    mv "$OUT/$NAME.tmp" "$OUT/$NAME"
    echo "ROM package: $url"
    exit 0
  fi
  echo "ROM package: not from $url"
done
rm -f "$OUT/$NAME.tmp"
echo "::warning::The ROM package could not be downloaded; the page goes out without it"
exit 0
