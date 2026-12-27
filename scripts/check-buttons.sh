#!/usr/bin/env bash
# Presses the title bar buttons of the running app, and checks that the window gets the size that belongs to each.
# Used by build.yml on Linux (X11) and macOS. Pictures go to the folder given.
set -euo pipefail
shots=$1

if [ "$(uname)" = Darwin ]; then
  swiftc -O "$(dirname "$0")/mac-window.swift" -o /tmp/mac-window
  bounds() { /tmp/mac-window bounds; }
  click() { /tmp/mac-window click "$1" "$2"; }
  move() { /tmp/mac-window move "$1" "$2"; }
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
  move() { xdotool mousemove "$1" "$2"; }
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

# On Linux the window once came back too small, but only now and then. So there and back, many times.
if [ "$(uname)" != Darwin ]; then
  reach() {
    local w=0 h=0
    for _ in $(seq 30); do
      read -r _ _ w h < <(bounds || echo 0 0 0 0) || true
      if near "$w" "$1" && near "$h" "$2"; then sleep 0.3; read -r _ _ w h < <(bounds); near "$w" "$1" && near "$h" "$2" && return; fi
      sleep 0.1
    done
    picture 2-wrong-size
    echo "FAILED: ${w}x$h, not $1x$2, on round $3"
    exit 1
  }
  for round in $(seq 30); do
    press 147 18; reach 400 460 "$round"
    press 63 15; reach "$width" "$height" "$round"
  done
  echo "ok: 30 times to the widget and back"
fi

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
# The sums follow .home-grid in shell.css.
unit=$(((w - 92) * 2025 / 10000))
tall=$(((h - 48) * 4 / 10))
[ "$unit" -le "$tall" ] || unit=$tall
[ "$unit" -ge 260 ] || unit=260
half=$(((w - 92 - unit - 24) / 2))
breathe=$((unit * 87 / 100))
[ "$breathe" -ge 260 ] || breathe=260
# The second book on the lower shelf, which slides out while the mouse rests on it.
move $((x + 80 + 22 + 36)) $((y + h - 12 - unit * 175 / 100 - 12 - 21 - 40))
for i in 1 2 3 4; do picture "8-book-$i"; done
sleep 1
picture 8-book-out
# Begin, in the middle of the breathing panel, at the top of the last row.
click $((x + 80 + half + 12 + breathe / 2)) $((y + h - 12 - unit * 175 / 100 + unit / 2))
sleep 3
picture 9-breathing
# "Pull one out", at the bottom of the good things: the paper while it unfolds, and open.
from=$((80 + half + breathe + 24))
if [ $((w - 12 - from)) -gt 560 ]; then pull=$((w - 12 - 210)); else pull=$((from + (w - 12 - from) / 4)); fi
click $((x + pull)) $((y + h - 12 - unit * 75 / 100 - 28))
for i in $(seq 10 27); do picture "11-unfolding-$i"; done
sleep 4
picture 12-paper
click $((x + 100)) $((y + h / 2))
sleep 2
if [ "$(uname)" != Darwin ]; then
  xdotool windowsize "$(xdotool search --onlyvisible --name '^Koi Calendar$' | tail -1)" 860 935
  sleep 2
  lower_half 10-tall
fi
