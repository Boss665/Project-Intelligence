#!/usr/bin/env bash
# Shows how much storage the app uses. Run it on the server:
#   bash /opt/routing-stack/web/scripts/storage.sh
# Read-only: it only measures, and changes nothing.
# Another volume name: VOLUME=my_volume bash scripts/storage.sh
set -euo pipefail

VOLUME="${VOLUME:-routing-stack_web-data}"

echo "== Server disk =="
df -h / | awk 'NR==1 || NR==2'

echo
echo "== The app's data ($VOLUME) =="
docker run --rm -v "$VOLUME":/data:ro alpine sh -c '
  echo "Total:                 $(du -sh /data | cut -f1)"
  echo "Database (app.db*):    $(du -ch /data/app.db* 2>/dev/null | tail -1 | cut -f1)"
  echo "Uploaded files:        $(du -sh /data/files 2>/dev/null | cut -f1)  ($(find /data/files -type f 2>/dev/null | wc -l) files)"
  echo
  echo "Biggest files:"
  find /data -type f -exec du -k {} + 2>/dev/null | sort -rn | head -5 | awk "{printf \"  %.1f MB  %s\n\", \$1/1024, \$2}"
'

echo
echo "== Everything Docker holds =="
docker system df
