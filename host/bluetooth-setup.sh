#!/bin/bash

set -u

root="${HOME_HUB_BLUETOOTH_ROOT:-}"
conf="$root/etc/bluetooth/main.conf"
kept="$conf.before-home-hub"
rule="$root/etc/udev/rules.d/70-home-hub-bluetooth.rules"
rule_line='ACTION=="add", SUBSYSTEM=="rfkill", ATTR{type}=="bluetooth", ATTR{soft}="0"'
usage="Usage: sudo bash host/bluetooth-setup.sh [undo]"

if [ $# -gt 1 ] || { [ $# -eq 1 ] && [ "$1" != undo ]; }; then
  echo "$usage" >&2
  exit 1
fi
if [ "$(id -u)" -ne 0 ]; then
  echo "This changes the server's own files, so it needs sudo: sudo bash host/bluetooth-setup.sh${1:+ $1}" >&2
  exit 1
fi

part=""
trap '[ -z "$part" ] || rm -f -- "$part"' EXIT

with_lines() {
  LC_ALL=C awk '
    function key_of(line) { sub(/^[ \t]*/, "", line); sub(/[ \t]*=.*$/, "", line); return line }
    function value_of(line) { sub(/^[^=]*=[ \t]*/, "", line); sub(/[ \t\r]*$/, "", line); return line }
    function add() { if (need["Privacy"]) print "Privacy = device"; if (need["JustWorksRepairing"]) print "JustWorksRepairing = confirm"; added = 1 }
    BEGIN { need["Privacy"] = 1; need["JustWorksRepairing"] = 1 }
    NR == FNR {
      if ($0 ~ /^[ \t]*\[/) here = ($0 ~ /^[ \t]*\[General\][ \t\r]*$/)
      else if (here && $0 ~ /^[ \t]*(Privacy|JustWorksRepairing)[ \t]*=/) need[key_of($0)] = (key_of($0) == "Privacy") ? value_of($0) != "device" : value_of($0) !~ /^(confirm|always)$/
      next
    }
    FNR == 1 { here = 0 }
    /^[ \t]*\[/ {
      here = ($0 ~ /^[ \t]*\[General\][ \t\r]*$/)
      print
      if (here && !added) add()
      next
    }
    here && /^[ \t]*(Privacy|JustWorksRepairing)[ \t]*=/ && need[key_of($0)] { print "#" $0; next }
    { print }
    END { if (!added && (need["Privacy"] || need["JustWorksRepairing"])) { print "[General]"; add() } }' "$1" "$1"
}

put_conf() {
  chown --reference="$conf" "$part" 2> /dev/null
  chmod --reference="$conf" "$part" && mv -f -- "$part" "$conf" && part=""
}

restart_service() {
  if ! systemctl restart bluetooth; then
    echo "Ubuntu's Bluetooth service didn't restart. What it said: sudo journalctl -u bluetooth -n 20" >&2
    exit 1
  fi
}

if [ "${1:-}" = undo ]; then
  if [ -e "$rule" ]; then
    rm -f -- "$rule"
    udevadm control --reload
    echo "Undone: the server no longer turns its Bluetooth switches on as it starts."
  else
    echo "Nothing to undo: there's no rule for the Bluetooth switches."
  fi
  if [ ! -e "$kept" ]; then
    echo "Left alone: $conf had its two lines before this set it up, or was never changed by it."
  elif part=$(mktemp "$conf.XXXXXX") && with_lines "$kept" > "$part" && cmp -s "$part" "$conf"; then
    cat -- "$kept" > "$part" && put_conf && rm -f -- "$kept"
    restart_service
    echo "Undone: $conf is as it was before."
  else
    echo "Left alone: $conf has changed since this set it up. The copy from before is $kept: compare the two, and take the lines out by hand with sudoedit."
  fi
  echo "Bluetooth is still on, and controllers that are paired still are. To stop it for good: sudo systemctl disable --now bluetooth"
  exit 0
fi

switches=()
hard=no
for one in "$root"/sys/class/rfkill/*; do
  [ "$(cat "$one/type" 2> /dev/null)" = bluetooth ] || continue
  switches+=("$one")
  if [ "$(cat "$one/hard" 2> /dev/null)" = 1 ]; then hard=yes; fi
done
adapter=no
for one in "$root"/sys/class/bluetooth/hci*; do if [ -e "$one" ]; then adapter=yes; fi; done

if [ ${#switches[@]} -eq 0 ] && [ "$adapter" = no ]; then
  echo "Linux can't see any Bluetooth on this server, so there's nothing to set up and nothing was changed." >&2
  exit 1
fi
if ! command -v bluetoothctl > /dev/null || [ ! -f "$conf" ]; then
  echo "Ubuntu's Bluetooth service isn't installed, so nothing was changed. Install it, then run this again: sudo apt install bluez" >&2
  exit 1
fi

changed=no
part=$(mktemp "$conf.XXXXXX") || exit 1
if ! with_lines "$conf" > "$part" || [ ! -s "$part" ]; then
  echo "Couldn't work out the new $conf, so nothing was changed." >&2
  exit 1
fi
if cmp -s "$part" "$conf"; then
  echo "Already there: the two lines an Xbox pad needs, in $conf."
else
  if [ ! -e "$kept" ] && ! cp -p -- "$conf" "$kept"; then
    echo "Couldn't keep a copy of $conf, so nothing was changed." >&2
    exit 1
  fi
  if ! put_conf; then
    echo "Couldn't write $conf, so nothing was changed." >&2
    exit 1
  fi
  changed=yes
  echo "Done: the two lines an Xbox pad needs are in $conf. The file as it was is $kept."
fi

if [ "$(cat "$rule" 2> /dev/null)" = "$rule_line" ]; then
  echo "Already there: the rule that turns the Bluetooth switches on as the server starts."
else
  mkdir -p -- "${rule%/*}" && printf '%s\n' "$rule_line" > "$rule" || { echo "Couldn't write $rule" >&2; exit 1; }
  udevadm control --reload
  echo "Done: a rule that turns the Bluetooth switches on as the server starts, in $rule."
fi

turned=0
for one in ${switches[@]+"${switches[@]}"}; do
  if [ "$(cat "$one/soft" 2> /dev/null)" != 0 ]; then
    echo 0 > "$one/soft"
    turned=$((turned + 1))
  fi
done
if [ "$turned" -eq 0 ]; then echo "Already on: the server's Bluetooth switches."; else echo "Done: turned on $turned of the server's Bluetooth switches. Wi-Fi wasn't touched."; fi

systemctl enable --now bluetooth > /dev/null 2>&1
if [ "$changed" = yes ]; then restart_service; fi

if [ "$hard" = yes ]; then
  echo "One thing is left: Bluetooth is held off by a key or a slider on the server itself (a flight mode key, say). Nothing typed here can turn that on." >&2
  exit 1
fi
for try in 1 2 3 4 5; do
  timeout --kill-after=2 10 bluetoothctl power on > /dev/null 2>&1 < /dev/null
  if timeout --kill-after=2 10 bluetoothctl show 2> /dev/null < /dev/null | grep -q '^[[:space:]]*Powered: yes'; then
    echo "Bluetooth is on. Pair a controller from the phone: House, Gadgets, Bluetooth controllers."
    if [ "$changed" = yes ]; then echo "A controller that was paired before this should be forgotten there and paired again."; fi
    exit 0
  fi
  [ "$try" = 5 ] || sleep "${HOME_HUB_BLUETOOTH_PAUSE:-2}"
done
echo "Everything's set up, but Bluetooth didn't turn on. What the service said: sudo journalctl -u bluetooth -n 20" >&2
exit 1
