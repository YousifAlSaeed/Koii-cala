#!/usr/bin/env bash
# Started by Sway in build.yml. Opens the app in tiles as if on Hyprland, which cannot run without a graphics card.
mkdir -p "$XDG_RUNTIME_DIR/hypr/check"
printf '%s\n%s\n' "$$" "$WAYLAND_DISPLAY" > "$XDG_RUNTIME_DIR/hypr/check/hyprland.lock"
export HYPRLAND_INSTANCE_SIGNATURE=check GDK_BACKEND=wayland WEBKIT_DISABLE_DMABUF_RENDERER=1
app() { swaymsg -t get_tree | jq -c '.. | objects | select(.pid? and (.name // "" | test("Koi Calendar"))) | [.rect.width, .rect.height, .geometry.width, .geometry.height]'; }
koi-calendar > shots/app.log 2>&1 &
for _ in $(seq 60); do [ -n "$(app)" ] && break; sleep 0.5; done
sleep 8
grim shots/1-alone.png; app | tee shots/sizes.txt
foot & sleep 3
grim shots/2-half.png; app | tee -a shots/sizes.txt
foot & foot & sleep 4
grim shots/3-narrow.png; app | tee -a shots/sizes.txt
pgrep -x koi-calendar && touch shots/ok
swaymsg exit
