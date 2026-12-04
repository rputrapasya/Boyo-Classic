#!/bin/sh
# SNAKE CLASSIC — launcher desktop: buka game sebagai jendela aplikasi (tanpa address bar)
DIR=$(cd "$(dirname "$0")" && pwd)
URL="file://$DIR/index.html"

for b in chromium chromium-browser google-chrome google-chrome-stable brave-browser microsoft-edge; do
  if command -v "$b" >/dev/null 2>&1; then
    exec "$b" --app="$URL" --window-size=460,640 --no-first-run --no-default-browser-check
  fi
done

# Fallback: Firefox (jendela biasa, tidak ada mode app)
if command -v firefox >/dev/null 2>&1; then
  exec firefox --new-window "$URL"
fi

echo "Tidak ada browser yang ditemukan." >&2
exit 1
