#!/usr/bin/env bash
# Presses the title bar buttons of the running app, and checks that the window gets the size that belongs to each.
# Used by build.yml on Linux (X11) and macOS. Pictures go to the folder given.
set -euo pipefail
shots=$1

if [ "$(uname)" = Darwin ]; then
  swiftc -O "$(dirname "$0")/mac-window.swift" -o /tmp/mac-window
  bounds() { /tmp/mac-window bounds; }
  click() { /tmp/mac-window click "$1" "$2"; }
  scroll() { /tmp/mac-window scroll "$1" "$2"; }
  picture() { screencapture -x "$shots/$1.png"; }
  reopen() { open '/Applications/Koi Calendar.app'; }
else
  bounds() {
    local id
    id=$(xdotool search --onlyvisible --name '^Koi Calendar$' 2>/dev/null | tail -1)
    [ -n "$id" ] || return 1
    xdotool getwindowgeometry --shell "$id" | awk -F= '{v[$1]=$2} END {print v["X"], v["Y"], v["WIDTH"], v["HEIGHT"]}'
  }
  click() { xdotool mousemove "$1" "$2" sleep 0.2 click 1; }
  scroll() { xdotool mousemove "$1" "$2" sleep 0.2 click --repeat 40 --delay 40 5; }
  picture() { import -window root "$shots/$1.png"; }
  reopen() { koi-calendar > /dev/null 2>&1 & }
fi

# press <middle of the button, from the right edge> <and from the top>
press() {
  read -r x y w _ < <(bounds)
  click $((x + w - $1)) $((y + $2))
}

# Must reach the size, and still have it a moment later.
expect() {
  local name=$1 width=$2 height=$3 w=0 h=0
  for _ in $(seq 40); do
    read -r _ _ w h < <(bounds || echo 0 0 0 0) || true
    if near "$w" "$width" && near "$h" "$height"; then
      sleep 1.5
      read -r _ _ w h < <(bounds || echo 0 0 0 0) || true
      picture "$name"
      if near "$w" "$width" && near "$h" "$height"; then
        echo "ok: $name ${w}x$h"
        return
      fi
      break
    fi
    sleep 0.25
  done
  picture "$name"
  echo "FAILED: $name is ${w}x$h, not ${width}x$height"
  exit 1
}
near() { local d=$(($1 - $2)); [ "${d#-}" -le 4 ]; }

until bounds > /dev/null; do sleep 0.5; done
sleep 3
read -r _ _ width height < <(bounds)
echo "starts at ${width}x$height"

press 147 18; expect 1-widget 400 460
press 63 15; expect 2-full-again "$width" "$height"

press 63 18
sleep 2
read -r _ _ big_width big_height < <(bounds)
if [ $((big_width * big_height)) -le $((width * height)) ]; then
  picture 3-maximized
  # Slow, or not at all?
  sleep 8
  echo "FAILED: did not maximize. After 8 more seconds: $(bounds)"
  exit 1
fi
expect 3-maximized "$big_width" "$big_height"
press 147 18; expect 4-widget-from-maximized 400 460
press 63 15; expect 5-maximized-again "$big_width" "$big_height"
press 63 18; expect 6-normal-size-kept "$width" "$height"

press 21 18
for _ in $(seq 20); do bounds > /dev/null || break; sleep 0.25; done
if bounds > /dev/null; then echo "FAILED: did not hide"; exit 1; fi
reopen
expect 7-reopened "$width" "$height"

# Pictures of the lower half of the home page, to look at. Nothing here is checked.
lower_half() {
  read -r x y w h < <(bounds)
  scroll $((x + w / 2)) $((y + h / 2))
  sleep 2
  picture "$1"
}
lower_half 8-lower-half
# Begin, in the middle of the breathing panel, at the top of the last row. The sums follow .home-grid in shell.css.
side=$(((w - 92) * 2025 / 10000))
tall=$(((h - 48) * 4 / 10))
[ "$side" -le "$tall" ] || side=$tall
[ "$side" -ge 260 ] || side=260
breathe=$((side * 72 / 100))
[ "$breathe" -ge 225 ] || breathe=225
left=$((w - 92 - side - 12))
start=$(((left - side) / 2))
[ "$start" -ge $((side + 12)) ] || start=$((side + 12))
click $((x + 80 + start + side / 2)) $((y + h - 12 - side * 175 / 100 + breathe / 2))
sleep 3
picture 9-breathing
if [ "$(uname)" != Darwin ]; then
  xdotool windowsize "$(xdotool search --onlyvisible --name '^Koi Calendar$' | tail -1)" 860 935
  sleep 2
  lower_half 10-tall
fi
