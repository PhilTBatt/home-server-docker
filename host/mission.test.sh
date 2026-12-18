#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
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

check_lacks() {
  if [[ "$3" != *"$2"* ]]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected not to find: $2"
    echo "  in: $3"
  fi
}

lab="$work/lab"
mkdir -p "$lab/etc" "$lab/home/lab-reports" "$lab/home/overnight/reports"
printf 'home-hub-lab\n' > "$lab/etc/marker"
chmod 0644 "$lab/etc/marker"
export HOME_HUB_LAB_MARKER_UID="$(id -u)"
try_json() {
  printf '{"kind":"lab-try","version":1,"id":"%s","ok":true}' "$1"
}
for id in 20261129T010000Z 20261130T010000Z 20261201T010000Z; do
  mkdir "$lab/home/lab-reports/$id"
  try_json "$id" > "$lab/home/lab-reports/$id/report.json"
done
printf '{"night":"2026-11-30","result":"ran","tasks":[]}\n' > "$lab/home/overnight/reports/2026-11-30.json"
printf '{"night":"2026-12-01","result":"ran","tasks":[]}\n' > "$lab/home/overnight/reports/2026-12-01.json"
mkdir "$lab/home/lab-reports/notes" "$lab/home/lab-reports/20261128T010000Z" "$lab/home/lab-reports/20261127T010000Z" "$lab/home/lab-reports/20261126T010000Z" "$lab/home/lab-reports/20261125T010000Z"
printf '{"two":1}\n{"lines":2}\n' > "$lab/home/lab-reports/20261128T010000Z/report.json"
printf '{"word":"caf\xc3\xa9"}' > "$lab/home/lab-reports/20261127T010000Z/report.json"
head -c 65537 /dev/zero | tr '\0' 'x' > "$lab/home/lab-reports/20261126T010000Z/report.json"
ln -s "$lab/home/lab-reports/20261201T010000Z/report.json" "$lab/home/lab-reports/20261125T010000Z/report.json"
printf '{}' > "$lab/home/overnight/reports/notes.json"
printf '{"bad":"\x01"}' > "$lab/home/overnight/reports/2026-11-29.json"

export_on_lab() {
  HOME="$lab/home" HOME_HUB_LAB_MARKER="$lab/etc/marker" HOME_HUB_LAB_USER_ID=1000 bash "$here/mission-export.sh"
}

result=$(export_on_lab)
check "the export lists the newest lab tries first, then the newest nights, and counts them at the end" "mission-export 1
lab-try 20261201T010000Z $(try_json 20261201T010000Z)
lab-try 20261130T010000Z $(try_json 20261130T010000Z)
lab-try 20261129T010000Z $(try_json 20261129T010000Z)
night 2026-12-01 {\"night\":\"2026-12-01\",\"result\":\"ran\",\"tasks\":[]}
night 2026-11-30 {\"night\":\"2026-11-30\",\"result\":\"ran\",\"tasks\":[]}
end 5" "$result"

for n in $(seq 10 40); do
  id="20261001T0000${n}Z"
  mkdir -p "$lab/home/lab-reports/$id"
  try_json "$id" > "$lab/home/lab-reports/$id/report.json"
done
for n in $(seq 10 28); do printf '{"night":"2026-10-%s"}' "$n" > "$lab/home/overnight/reports/2026-10-$n.json"; done
result=$(export_on_lab)
check "at most twenty lab tries" "20" "$(grep -c '^lab-try ' <<< "$result")"
check "and fourteen nights" "14" "$(grep -c '^night ' <<< "$result")"
check "the end line counts what was sent" "end 34" "$(tail -n 1 <<< "$result")"

check "the export refuses without the lab's marker" "mission-export 1 refused" "$(HOME="$lab/home" HOME_HUB_LAB_MARKER="$lab/etc/none" HOME_HUB_LAB_USER_ID=1000 bash "$here/mission-export.sh")"
HOME="$lab/home" HOME_HUB_LAB_MARKER="$lab/etc/none" HOME_HUB_LAB_USER_ID=1000 bash "$here/mission-export.sh" > /dev/null
check "and ends 3" "3" "$?"
printf 'home-hub\n' > "$lab/etc/wrong"
check "with a marker that says something else" "mission-export 1 refused" "$(HOME="$lab/home" HOME_HUB_LAB_MARKER="$lab/etc/wrong" HOME_HUB_LAB_USER_ID=1000 bash "$here/mission-export.sh")"
ln -s "$lab/etc/marker" "$lab/etc/link"
check "with a marker that's a link" "mission-export 1 refused" "$(HOME="$lab/home" HOME_HUB_LAB_MARKER="$lab/etc/link" HOME_HUB_LAB_USER_ID=1000 bash "$here/mission-export.sh")"
check "with a marker someone else owns, like lab-try and overnight" "mission-export 1 refused" "$(HOME="$lab/home" HOME_HUB_LAB_MARKER="$lab/etc/marker" HOME_HUB_LAB_MARKER_UID=12345 HOME_HUB_LAB_USER_ID=1000 bash "$here/mission-export.sh")"
chmod 0664 "$lab/etc/marker"
check "with a marker others can change" "mission-export 1 refused" "$(HOME="$lab/home" HOME_HUB_LAB_MARKER="$lab/etc/marker" HOME_HUB_LAB_USER_ID=1000 bash "$here/mission-export.sh")"
chmod 0644 "$lab/etc/marker"
check "and as root" "mission-export 1 refused" "$(HOME="$lab/home" HOME_HUB_LAB_MARKER="$lab/etc/marker" HOME_HUB_LAB_USER_ID=0 bash "$here/mission-export.sh")"
check "with no reports yet it sends an empty list" "mission-export 1
end 0" "$(HOME="$work/empty-home" HOME_HUB_LAB_MARKER="$lab/etc/marker" HOME_HUB_LAB_USER_ID=1000 bash "$here/mission-export.sh")"

server="$work/server"
out="$server/var/mission"
mkdir -p "$server/docker/api" "$server/docker/host" "$server/home/.ssh" "$server/bin" "$out"
printf 'API_TOKEN=x\nMISSION=on\n' > "$server/docker/api/.env"
printf 'MISSION_LAB=lab-user@example-lab\n' > "$server/docker/host/mission.env"
printf 'not a real key\n' > "$server/home/.ssh/home-hub-mission"
printf 'example-lab ssh-ed25519 AAAA\n' > "$server/home/.ssh/home-hub-mission.known_hosts"
cat > "$server/bin/ssh" <<'FAKE'
#!/bin/bash
printf '%s\n' "$@" > "$SSH_ARGS"
case "$SSH_MODE" in
  lab) HOME="$LAB_HOME" HOME_HUB_LAB_MARKER="$LAB_MARKER" HOME_HUB_LAB_USER_ID=1000 bash "$EXPORT" ;;
  file) cat "$SSH_FILE" ;;
  down) echo "ssh: connect to host example-lab port 22: No route to host" >&2; exit 255 ;;
  slow) sleep 10 ;;
  big) head -c 2097153 /dev/zero | tr '\0' 'x' ;;
  fail) echo "mission-export 1"; exit 1 ;;
esac
FAKE
chmod +x "$server/bin/ssh"

pull() {
  (cd "$server/docker" && PATH="$server/bin:$PATH" HOME="$server/home" HOME_HUB_MISSION_OUT="$out" HOME_HUB_MISSION_WAIT="${WAIT:-20}" SSH_ARGS="$work/ssh-args" LAB_HOME="$lab/home" LAB_MARKER="$lab/etc/marker" EXPORT="$here/mission-export.sh" SSH_MODE="${MODE:-lab}" SSH_FILE="$work/export.txt" bash "$here/mission-pull.sh" 2>&1)
}

printf 'API_TOKEN=x\nMISSION=off\n' > "$server/docker/api/.env"
said=$(MODE=lab pull)
check "with MISSION off it ends 0 at once" "0" "$?"
check "says nothing" "" "$said"
check "and writes nothing" "" "$(ls -A "$out")"
check "nor asks the lab" "no" "$([ -e "$work/ssh-args" ] && echo yes || echo no)"
printf "API_TOKEN=x\nexport MISSION='on'\r\n" > "$server/docker/api/.env"

said=$(MODE=lab pull)
check "with MISSION on, quotes and a Windows line ending and all, it copies the lab's reports" "0" "$?"
check_has "and says how many" "20 lab tries and 14 nights copied" "$said"
check "each lab try is a file named by its time" "20" "$(ls "$out/lab-try" | grep -cxE '[0-9]{8}T[0-9]{6}Z\.json')"
check "each night is a file named by its date" "14" "$(ls "$out/overnight" | grep -cxE '[0-9]{4}-[0-9]{2}-[0-9]{2}\.json')"
check "a file holds the report as the lab wrote it" "$(try_json 20261201T010000Z)" "$(cat "$out/lab-try/20261201T010000Z.json")"
check "files are readable only by the server's user" "600" "$(stat -c %a "$out/lab-try/20261201T010000Z.json")"
check "and so are the folders" "700" "$(stat -c %a "$out/overnight")"
pulled=$(cat "$out/pulled.json")
check_has "the pull writes its own result" '"ok":true,"tries":20,"nights":14}' "$pulled"
check "with the time" "1" "$(grep -cE '^\{"at":"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z","ok":true' <<< "$pulled")"
check "and leaves no part files behind" "" "$(ls -A "$out" | grep -E '^\.')"
args=$(cat "$work/ssh-args")
for option in "-F
/dev/null" "-T" "-n" "IdentitiesOnly=yes" "IdentityAgent=none" "BatchMode=yes" "StrictHostKeyChecking=yes" "UserKnownHostsFile=$server/home/.ssh/home-hub-mission.known_hosts" "GlobalKnownHostsFile=/dev/null" "UpdateHostKeys=no" "ForwardAgent=no" "ForwardX11=no" "ClearAllForwardings=yes" "PermitLocalCommand=no" "-i
$server/home/.ssh/home-hub-mission"; do check_has "ssh is asked with $option" "$option" "$args"; done
check "and sends no command: the lab's key decides what runs" "--
lab-user@example-lab" "$(tail -n 2 <<< "$args")"

rm -rf "$lab/home/overnight/reports/2026-10-"*
MODE=lab pull > /dev/null
check "a night the lab no longer has is gone from the copy" "2" "$(ls "$out/overnight" | wc -l)"

before=$(ls "$out/lab-try" | wc -l)
for mode in down slow big fail; do
  case "$mode" in
    down) why=unreachable ;;
    slow) why=timed-out ;;
    big) why=too-big ;;
    fail) why=bad-export ;;
  esac
  said=$(MODE=$mode WAIT=1 pull)
  check "when the lab is $mode the pull ends 1" "1" "$?"
  check_has "and says $why" "home-hub-mission-pull: $why" "$said"
  check_has "in its own result" "\"ok\":false,\"why\":\"$why\"}" "$(cat "$out/pulled.json")"
  check "keeping the last copy" "$before" "$(ls "$out/lab-try" | wc -l)"
done

(cd "$server/docker" && PATH="$server/bin:$PATH" HOME="$server/home" HOME_HUB_MISSION_OUT="$out" SSH_ARGS="$work/ssh-args" LAB_HOME="$lab/home" LAB_MARKER="$lab/etc/none" EXPORT="$here/mission-export.sh" SSH_MODE=lab bash "$here/mission-pull.sh" > /dev/null 2>&1)
check_has "when the lab refuses, the result says so" '"why":"lab-refused"}' "$(cat "$out/pulled.json")"

good="mission-export 1
lab-try 20261201T010000Z {\"ok\":true}
end 1"
printf '%s\n' "$good" > "$work/export.txt"
MODE=file pull > /dev/null
check "an export of one lab try is taken" '{"ok":true}' "$(cat "$out/lab-try/20261201T010000Z.json")"
check "and the nights' folder is emptied" "0" "$(ls "$out/overnight" | wc -l)"
while IFS= read -r bad; do
  printf '%b\n' "$bad" > "$work/export.txt"
  said=$(MODE=file pull)
  check_has "an export is refused whole: $bad" "home-hub-mission-pull: bad-export" "$said"
  check "and the last copy is kept" '{"ok":true}' "$(cat "$out/lab-try/20261201T010000Z.json")"
done <<'BAD'
mission-export 2\nend 0
lab-try 20261201T010000Z {"ok":true}\nend 1
mission-export 1\nlab-try 20261201T010000Z {"ok":true}
mission-export 1\nlab-try 20261201T010000Z {"ok":true}\nend 2
mission-export 1\nlab-try ../../etc/passwd {"ok":true}\nend 1
mission-export 1\nlab-try 20261201T010000Z/../x {"ok":true}\nend 1
mission-export 1\nlab-try 20261201T010000Z {"ok":"\x01"}\nend 1
mission-export 1\nlab-try 20261201T010000Z {"word":"caf\xc3\xa9"}\nend 1
mission-export 1\nlab-try 20261201T010000Z not json\nend 1
mission-export 1\nlab-try 20261201T010000Z {"ok":true}\nlab-try 20261201T010000Z {"ok":false}\nend 2
mission-export 1\nnight 2026-12-1 {"ok":true}\nend 1
mission-export 1\nend 0\nnight 2026-12-01 {"ok":true}
mission-export 1\nrm -rf /\nend 0
BAD
check "nothing escaped the copy's folder" "" "$(find "$server" -name passwd -o -name x | head -n 1)"

rm -f "$work/ssh-args"
mv "$server/home/.ssh/home-hub-mission" "$server/home/.ssh/kept"
check_has "with no key it says so and asks nothing" "home-hub-mission-pull: no-key" "$(MODE=lab pull)"
check "nor runs ssh" "no" "$([ -e "$work/ssh-args" ] && echo yes || echo no)"
mv "$server/home/.ssh/kept" "$server/home/.ssh/home-hub-mission"
mv "$server/home/.ssh/home-hub-mission.known_hosts" "$server/home/.ssh/kept"
check_has "with no known host key it says so" "home-hub-mission-pull: no-known-host" "$(MODE=lab pull)"
mv "$server/home/.ssh/kept" "$server/home/.ssh/home-hub-mission.known_hosts"
for setting in "" "MISSION_LAB=example-lab" "MISSION_LAB=lab-user@example-lab -oProxyCommand=x" "MISSION_LAB=-oProxyCommand=x@lab" "MISSION_LAB=lab user@lab"; do
  printf '%s\n' "$setting" > "$server/docker/host/mission.env"
  check_has "a settings line that isn't a plain user@host is refused: $setting" "home-hub-mission-pull: no-settings" "$(MODE=lab pull)"
done
rm "$server/docker/host/mission.env"
check_has "and so is no settings file" "home-hub-mission-pull: no-settings" "$(MODE=lab pull)"
rmdir "$out" 2> /dev/null || rm -rf "$out"
said=$(MODE=lab pull)
check "with no folder to copy into it ends 1" "1" "$?"
check_has "saying how to make it" "sudo install -d -o \"\$USER\" -g \"\$USER\" -m 700 $out" "$said"

for script in mission-export.sh mission-pull.sh; do
  check "$script has no comments" "" "$(sed 1d "$here/$script" | grep -E '^\s*#')"
  check_lacks "$script never uses an agent" "SSH_AUTH_SOCK" "$(cat "$here/$script")"
done

service=$(cat "$here/home-hub-mission-pull@.service")
check_has "the service runs once, as the user, from the repo" "Type=oneshot
User=%i
WorkingDirectory=~
ExecStart=/bin/bash -c 'cd docker && exec /usr/local/bin/home-hub-mission-pull'" "$service"
for line in "NoNewPrivileges=yes" "ProtectSystem=strict" "ProtectHome=tmpfs" "BindReadOnlyPaths=-/home/%i/docker/api/.env -/home/%i/docker/host/mission.env -/home/%i/.ssh/home-hub-mission -/home/%i/.ssh/home-hub-mission.known_hosts" "ReadWritePaths=-/var/lib/home-hub/mission" "InaccessiblePaths=-/run/docker.sock -/var/run/docker.sock" "CapabilityBoundingSet=" "IPAddressDeny=any" "IPAddressAllow=localhost 100.64.0.0/10 fd7a:115c:a1e0::/48" "MemoryMax=64M" "PrivateTmp=yes" "RestrictSUIDSGID=yes"; do
  check_has "the service has $line" "$line" "$service"
done
check_lacks "and never runs as root" "User=root" "$service"
timer=$(cat "$here/home-hub-mission-pull@.timer")
for line in "OnCalendar=*:17" "OnBootSec=5min" "Persistent=true" "WantedBy=timers.target"; do check_has "the timer has $line" "$line" "$timer"; done
plan_line=$(grep -o 'restrict,[^`]*home-hub-mission`' "$here/../docs/plans/lab-plan.md" | head -n 1)
check_has "the lab plan's key line is restricted" 'restrict,from="' "$plan_line"
check_has "to the server's tailnet address, running only the export" '",command="/usr/local/bin/home-hub-mission-export" ssh-ed25519' "$plan_line"
check_has "and the lab plan says its name must resolve through MagicDNS" "MagicDNS" "$(cat "$here/../docs/plans/lab-plan.md")"
check "the example settings are made up" "MISSION_LAB=lab-user@example-lab" "$(cat "$here/mission.example.env")"
check "and the real ones are git-ignored" "host/mission.env" "$(grep -x 'host/mission.env' "$here/../.gitignore")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
