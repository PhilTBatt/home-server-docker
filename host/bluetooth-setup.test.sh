#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
script="$here/bluetooth-setup.sh"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

passed=0
failed=0

check() {
  if [ "$2" = "$3" ]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected: $2"
    echo "  got:      $3"
  fi
}

check_has() {
  if [[ "$3" == *"$2"* ]]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected to find: $2"
    echo "  in: $3"
  fi
}

mkdir -p "$work/bin" "$work/bluez" "$work/user"
cat > "$work/bin/systemctl" <<'FAKE'
#!/bin/bash
echo "systemctl $*" >> "$SERVER/ran"
if [ "$1" = restart ] && [ -s "$SERVER/no-restart" ]; then exit 1; fi
exit 0
FAKE
cat > "$work/bin/udevadm" <<'FAKE'
#!/bin/bash
echo "udevadm $*" >> "$SERVER/ran"
FAKE
cat > "$work/bin/id" <<'FAKE'
#!/bin/bash
echo 0
FAKE
cat > "$work/user/id" <<'FAKE'
#!/bin/bash
echo 1000
FAKE
cat > "$work/bluez/bluetoothctl" <<'FAKE'
#!/bin/bash
echo "bluetoothctl $*" >> "$SERVER/ran"
blocked=$(cat "$SERVER"/sys/class/rfkill/rfkill[12]/{soft,hard} | grep -c 1)
if [ "$1" = power ]; then
  if [ "$blocked" != 0 ] || [ -s "$SERVER/stuck" ]; then echo "Failed to set power on: org.bluez.Error.Failed"; exit 1; fi
  echo yes > "$SERVER/powered"
elif [ "$1" = show ]; then
  printf 'Controller 00:00:5E:00:53:01 (public)\n\tPowered: %s\n' "$(cat "$SERVER/powered")"
fi
FAKE
chmod +x "$work"/bin/* "$work"/bluez/* "$work"/user/*

shipped='[General]

# Default adapter name
#Name = BlueZ

#Privacy = off
#JustWorksRepairing = never

[LE]
#MinConnectionInterval=

[Policy]
#AutoEnable=true
'
turn=0
server() {
  local one
  turn=$((turn + 1))
  export SERVER="$work/server.$turn"
  mkdir -p "$SERVER/etc/bluetooth" "$SERVER/sys/class/bluetooth/hci0"
  for one in 0 1 2; do
    mkdir -p "$SERVER/sys/class/rfkill/rfkill$one"
    echo bluetooth > "$SERVER/sys/class/rfkill/rfkill$one/type"
    echo 1 > "$SERVER/sys/class/rfkill/rfkill$one/soft"
    echo 0 > "$SERVER/sys/class/rfkill/rfkill$one/hard"
  done
  echo wlan > "$SERVER/sys/class/rfkill/rfkill0/type"
  conf="$SERVER/etc/bluetooth/main.conf"
  kept="$conf.before-home-hub"
  rule="$SERVER/etc/udev/rules.d/70-home-hub-bluetooth.rules"
  printf '%s' "${1-$shipped}" > "$conf"
  chmod 640 "$conf"
  echo no > "$SERVER/powered"
  : > "$SERVER/ran"
}

setup() {
  output=$(PATH="${SETUP_PATH:-$work/bluez:$work/bin:$PATH}" HOME_HUB_BLUETOOTH_ROOT="$SERVER" HOME_HUB_BLUETOOTH_PAUSE=0 bash "$script" "$@" 2>&1)
  status=$?
}

live() {
  LC_ALL=C awk '/^\[/ { part = $0 } !/^#/ && /=/ { print part $0 }' "$conf" | paste -sd '|'
}

everything() {
  (cd "$SERVER" && find etc sys -type f -exec sha256sum {} + 2> /dev/null | sort -k 2)
}

server
setup
check "on a server fresh from installing bluez, one run does the lot" "0" "$status"
check "both of the Bluetooth switches are on, and the Wi-Fi's is left as it was" "1 0 0" "$(cat "$SERVER"/sys/class/rfkill/*/soft | paste -sd ' ')"
check "the two lines are in the part of the file they count in" "[General]Privacy = device|[General]JustWorksRepairing = confirm" "$(live)"
check "nothing else in the file is different" "$(printf '%s' "$shipped" | sha256sum)" "$(grep -vxE 'Privacy = device|JustWorksRepairing = confirm' "$conf" | sha256sum)"
check "the file is as readable as it was" "640" "$(stat -c %a "$conf")"
check "the file as it was is kept beside it" "$(printf '%s' "$shipped" | sha256sum)" "$(sha256sum < "$kept")"
check "a rule turns only Bluetooth's switches on as the server starts, and never again after, so they can still be turned off" 'ACTION=="add", SUBSYSTEM=="rfkill", ATTR{type}=="bluetooth", ATTR{soft}="0"' "$(cat "$rule")"
check "the service is started with the new file, the rule is read, and Bluetooth is turned on" "udevadm control --reload|systemctl enable --now bluetooth|systemctl restart bluetooth|bluetoothctl power on|bluetoothctl show" "$(paste -sd '|' "$SERVER/ran")"
check_has "it says it's on" "Bluetooth is on. Pair a controller from the phone" "$output"
check_has "and that one paired before has to be paired again" "forgotten there and paired again" "$output"
was=$(everything)
: > "$SERVER/ran"
setup
check "run again it changes nothing" "0 $was" "$status $(everything)"
check "and doesn't cut off a controller that's connected by restarting the service" "0" "$(grep -c restart "$SERVER/ran")"
check "saying what was there already" "3" "$(grep -c '^Already' <<< "$output")"

setup undo
check "undo puts the file back exactly, and takes the rule away" "0 $(printf '%s' "$shipped" | sha256sum) no no" "$status $(sha256sum < "$conf") $([ -e "$kept" ] && echo yes || echo no) $([ -e "$rule" ] && echo yes || echo no)"
check "the file is still as readable as it was" "640" "$(stat -c %a "$conf")"
check_has "and says what's still so" "Bluetooth is still on" "$output"
setup undo
check "undone twice there's nothing to undo" "0 Nothing to undo: there's no rule for the Bluetooth switches." "$status $(head -n 1 <<< "$output")"
server
setup
echo '#mine' >> "$conf"
setup undo
check_has "a file changed since is left alone, and it says where the old one is" "has changed since" "$output"
check "with the change still in it" "1 yes" "$(grep -c '^#mine$' "$conf") $([ -e "$kept" ] && echo yes)"

server $'[General]\nPrivacy = device\nJustWorksRepairing = always\n'
setup
check "lines already put in by hand are left as they are, with no copy and no restart" "[General]Privacy = device|[General]JustWorksRepairing = always no 0" "$(live) $([ -e "$kept" ] && echo yes || echo no) $(grep -c restart "$SERVER/ran")"
setup undo
check "and undo leaves them" "[General]Privacy = device|[General]JustWorksRepairing = always" "$(live)"
server $'[General]\nPrivacy = off\n  JustWorksRepairing=never\nName = hub\n[LE]\nPrivacy = off\n'
setup
check "a line that says something else is put aside, not lost, and one in another part is left" "[General]Privacy = device|[General]JustWorksRepairing = confirm|[General]Name = hub|[LE]Privacy = off 2" "$(live) $(grep -cE '^# *(Privacy = off|JustWorksRepairing=never)$' "$conf")"
server $'[General]\nPrivacy = device\n'
setup
check "with one line there only the other is added" "[General]JustWorksRepairing = confirm|[General]Privacy = device" "$(live)"
server $'[LE]\nMinConnectionInterval=7'
setup
check "a file with no such part gets one" "[LE]MinConnectionInterval=7|[General]Privacy = device|[General]JustWorksRepairing = confirm" "$(live)"
server ''
setup
check "even an empty one" "[General]Privacy = device|[General]JustWorksRepairing = confirm" "$(live)"

server
was=$(everything)
for way in user none nothing; do
  want="needs sudo"
  bin="$work/user:$work/bluez:$work/bin:$PATH"
  if [ "$way" = none ]; then
    command -v bluetoothctl > /dev/null && continue
    want="sudo apt install bluez"
    bin="$work/bin:$PATH"
  elif [ "$way" = nothing ]; then
    mv "$SERVER/sys" "$SERVER/no-sys"
    want="can't see any Bluetooth"
    bin="$work/bluez:$work/bin:$PATH"
    was=$(everything)
  fi
  SETUP_PATH="$bin" setup
  check_has "it stops, and says why ($way)" "$want" "$output"
  check "having changed nothing ($way)" "1 $was " "$status $(everything) $(cat "$SERVER/ran")"
done
server
SETUP_PATH="$work/user:$work/bluez:$work/bin:$PATH" setup undo
check_has "undo needs sudo too, and gives its own command" "sudo bash host/bluetooth-setup.sh undo" "$output"
for words in "forget" "undo now" "--help"; do
  setup $words
  check "\"$words\" is no way to run it, and does nothing" "1 Usage: sudo bash host/bluetooth-setup.sh [undo] " "$status $output $(cat "$SERVER/ran")"
done

server
echo 1 > "$SERVER/sys/class/rfkill/rfkill1/hard"
setup
check "a switch held off by a key on the server is said, not tried" "1 0" "$status $(grep -c 'power on' "$SERVER/ran")"
check_has "in words" "a key or a slider" "$output"
server
echo yes > "$SERVER/stuck"
setup
check "Bluetooth that won't turn on is a failure" "1" "$status"
check_has "and says where to look" "journalctl -u bluetooth" "$output"
server
echo yes > "$SERVER/no-restart"
setup
check "a service that won't restart is one too" "1" "$status"
check_has "and says so" "didn't restart" "$output"

server
setup
one_file=$(sed -n -E 's/^conf="\$root(.*)"$/\1/p' "$script")
check "the runner looks in the same file" "$one_file" "$(sed -n -E 's/^  local conf="\$bt_root(.*)"$/\1/p' "$here/runner.sh")"
check "and is satisfied by what this writes" "yes" "$(eval "$(sed -n '/^bt_lines() {/,/^}/p' "$here/runner.sh")"; bt_root="$SERVER" bt_lines && echo yes)"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
