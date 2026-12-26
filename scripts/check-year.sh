#!/usr/bin/env bash
# Used by build.yml after the app was opened with sample-stars.sh: last year must be a PDF now. Copies it to the folder given.
set -euo pipefail
name="Good things $(($(date +%Y) - 1)).pdf"
for dir in ~/Documents/'Koi Calendar' ~/Downloads/'Koi Calendar' ~/.local/share/com.yousifalsaeed.koicalendar ~/Library/'Application Support'/com.yousifalsaeed.koicalendar; do
  [ -f "$dir/$name" ] || continue
  echo "ok: $dir/$name"
  cp "$dir/$name" "$1/year.pdf"
  [ "$(head -c 5 "$1/year.pdf")" = '%PDF-' ]
  exit
done
echo "FAILED: no $name"
exit 1
