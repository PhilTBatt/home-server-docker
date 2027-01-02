#!/bin/bash

set -u
umask 077

cd "$(dirname "$0")/.." || exit 1
root=$PWD
look="$root/look"
shown="$look/shown"
kept="$look/history"
use="$look/use"
notes="$look/notes"
words="$root/host/look-words.py"
notes_file=compose/docker-compose.look-notes.yaml
notes_a_day=20
zips="$look/zips"
zip_drop="$root/host/zip-drop.py"
zips_file=compose/docker-compose.look-zips.yaml
zips_a_day=20
units=${LOOK_UNITS:-/etc/systemd/system}
disk_every=21600
off_waits=60
heat_from=${LOOK_SYS:-/sys}
backup_status=${LOOK_BACKUP:-/var/lib/home-hub}
brain="$(dirname "$root")/hub-memory"
merge_lock="$(dirname "$root")/merge-log/.lock"
docker_seconds=30
login_seconds=${LOOK_LOGIN_SECONDS:-60}
timer="home-hub-look@$(id -un).timer"
errors_of=" api beszel beszel-agent blender byparr caddy homepage jellyfin kuma openscad prowlarr qbittorrent radarr robots seerr sonarr "

usage() {
  echo "Usage: bash host/look.sh [status | on | off | key | gather [run] | refresh | notes [on | off | key] | zips [on | off | key] | picture [on | off]]" >&2
  exit 2
}

say() {
  printf '%s\n' "$*"
}

stop() {
  printf '%s\n' "$*" >&2
  exit 1
}

is_on() {
  [ -f "$look/on" ]
}

publish() {
  python3 -I - "$root" "$1" "$shown" /dev/fd/3 3<&0 << 'PY'
import glob, json, os, re, stat, sys, tempfile, urllib.parse

root, name, shown, source = sys.argv[1:5]
most = 60000
with open(source, "rb") as given:
    raw = given.read(4 * 1024 * 1024 + 1)

secret_name = re.compile(r"TOKEN|KEY|SECRET|PASS|TOPIC|CREDENTIAL|WEBHOOK|ACCESS_CODE")
personal_name = re.compile(r"^(?!FIND_PHONE_).*(?:EMAIL|PHONE|ADDRESS|POSTCODE|LATITUDE|LONGITUDE|PREMISES)")
url_name = re.compile(r"URL|URI")
not_the_value = re.compile(r"_(?:KIND|HEADER|TTL|DAYS|HOURS|MINUTES|SECONDS)$")
line_of = re.compile(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*[=:]\s*(.*)$")
known = re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-ant-[A-Za-z0-9_-]{8}|\btskey-[A-Za-z0-9-]{8}|\bgh[pousr]_[A-Za-z0-9]{20}|\bgithub_pat_[A-Za-z0-9_]{20}")

def write(text):
    handle, path = tempfile.mkstemp(dir=shown, prefix=".new-")
    with os.fdopen(handle, "w", encoding="utf-8") as out:
        out.write(text)
    os.replace(path, os.path.join(shown, name + ".txt"))

def held(why):
    write(f"Held back: {why}. Nothing from it is shown here. It can be read on the server itself.\n")
    sys.exit(0)

def forms(value):
    value = value.rstrip("\r\n")
    if value[:1] in ("'", '"'):
        closed = re.match(r"(['\"])((?:\\.|(?!\1).)*)\1", value)
        if not closed:
            return None
        value = closed.group(2)
    else:
        value = re.sub(r"(^|\s)#.*$", "", value).strip()
    bare = re.sub(r"\\(.)", r"\1", value)
    return {value, bare, value.replace("$$", "$"), bare.replace("$$", "$")}

def small(path):
    handle = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(handle, encoding="utf-8", errors="replace") as file:
        facts = os.fstat(handle)
        if not stat.S_ISREG(facts.st_mode) or facts.st_size > 1024 * 1024:
            raise ValueError
        return file.read()

def strings(value):
    if isinstance(value, dict):
        for inside in value.values():
            yield from strings(inside)
    elif isinstance(value, list):
        for inside in value:
            yield from strings(inside)
    elif isinstance(value, str):
        yield value

secrets, personal, switched = {}, {}, {}

def note(value, label, least):
    if len(value) >= least:
        secrets.setdefault(value, label)

def worded(part):
    return all(re.fullmatch(r"[A-Za-z]{1,14}|[0-9]{1,6}", bit) for bit in re.split(r"[-_.]", part) if bit)

def from_url(value, label):
    after = value.split("://", 1)[-1].lstrip("/")
    if "@" in after:
        for login in (after.split("@", 1)[0], after.rsplit("@", 1)[0]):
            note(login.split(":", 1)[-1], label, 6)
    for part in re.split(r"[/?&=#]", after)[1:]:
        if not worded(part):
            note(part, label, 16)

def setting(label, value):
    if value.lower() in ("", "on", "off", "true", "false") or value in words.get(label, ()):
        return
    upper = label.upper()
    if value.startswith(("http://", "https://")) or url_name.search(upper):
        from_url(value, label)
    elif secret_name.search(upper) and not not_the_value.search(upper):
        note(value, label, 6)
    elif personal_name.search(upper) and len(value) >= 5:
        personal.setdefault(value, label)

words, unset = {}, {}
for path, shape in (("api/src/modules/settings/registry.ts", r'\{ key: "([A-Z][A-Z0-9_]+)"(.*)'), ("jarvis/src/switches.ts", r"^\s+(JARVIS_[A-Z0-9_]+):()")):
    try:
        code = small(os.path.join(root, path))
    except Exception:
        continue
    for key, rest in re.findall(shape, code, re.M):
        listed = re.search(r"\bwords: \[([^\]]*)\]", rest)
        words[key] = set(re.findall(r'"([A-Za-z0-9-]+)"', listed.group(1))) if listed else set()
        start = re.search(r'\bunset: "([a-z0-9-]+)"', rest)
        unset[key] = f"{key} ({start.group(1)})" if start else key

settings = set()
for pattern in (".env", ".env.*", "*/.env", "*/.env.*", "host/*.env", "lab/token.env", "lab/anthropic.env"):
    settings.update(glob.glob(os.path.join(root, pattern)))
for path in sorted(settings):
    if "example" in os.path.basename(path) or os.path.isdir(path):
        continue
    where = os.path.relpath(path, root)
    try:
        lines = small(path).split("\n")
    except Exception:
        held(f"{where} couldn't be read, so this couldn't be checked for secrets")
    for number, line in enumerate(lines, 1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        found = line_of.match(line)
        read = found and forms(found.group(2))
        if not read:
            held(f"line {number} of {where} isn't a setting on one line, so this couldn't be checked for secrets")
        for value in read:
            setting(found.group(1), value)
        if os.path.basename(path) == ".env":
            switched.setdefault(where, {})[found.group(1)] = read

for folder in ("google", "spotify", "projector"):
    for path in sorted(glob.glob(os.path.join(root, folder, "**", "*.json"), recursive=True)):
        try:
            kept = json.loads(small(path))
        except Exception:
            held(f"a sign-in kept in {folder}/ couldn't be read, so this couldn't be checked for secrets")
        for value in strings(kept):
            for line in value.split("\n"):
                if " " not in line and not line.startswith(("http://", "https://")):
                    note(line, f"a sign-in kept in {folder}/", 16)

def switches():
    lines = ["What the settings files say. A container only picks up a change when it's made again, so one just changed may not be running yet."]
    for where, given in sorted(switched.items()):
        said, other = {}, []
        for key, read in given.items():
            unset.pop(key, None)
            found = [value for value in read if value in {"on", "off"} | words.get(key, set())]
            if found and re.fullmatch(r"[A-Z][A-Z0-9_]*", key):
                said.setdefault(found[0], []).append(key)
            elif key in words:
                other.append(key)
        lines += [f"{where}, {word}: {', '.join(sorted(keys))}" for word, keys in sorted(said.items(), key=lambda one: (one[0] != "on", one[0] != "off", one[0]))]
        if other:
            lines.append(f"{where}, set to something that isn't shown here: {', '.join(sorted(other))}")
    if unset:
        lines.append(f"In no settings file, so however they start (most start off): {', '.join(sorted(unset.values()))}")
    return "\n".join(lines) + "\n"

def plainer(line):
    line = line[:2000]
    line = re.sub(r"(?<=[\w/%&.=-])\?[^\s\"'<>\\]+", "?[left out]", line)
    line = re.sub(r"(?i)\b(bearer|basic)\s+[\w.~+/=-]{8,}", r"\1 [left out]", line)
    line = re.sub(r"(?i)((?:authorization|cookie)(?:\\?[\"'])?\s*[:=]\s*\[?\s*(?:\\?[\"'])?)[^\"'\\\]}]+", r"\1[left out]", line)
    line = re.sub(r"(?i)((?:api_?-?key|token|passw(?:or)?d|secret|passkey)(?:\\?[\"'])?\s*[:=]\s*\[?\s*)(\\\"[^\"\\]*\\\"|\"[^\"]*\"|'[^']*'|[^\s\"',;&\]}]+)", r"\1[left out]", line)
    line = re.sub(r"[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63})+", "[email]", line)
    start = r"(?:(?<=\\[nrt])|(?<![\w.:]))"
    line = re.sub(start + r"\d{1,3}(?:\.\d{1,3}){3}(?![\w.]*\d)", "[address]", line)
    line = re.sub(r"(?i)" + start + r"(?:(?:[0-9a-f]{1,4}[:-]){5,7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,7}(?::[0-9a-f]{1,4}){1,7}|(?:[0-9a-f]{1,4}:){1,7}:|::[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)(?![\w:])", "[address]", line)
    line = re.sub(r"[A-Za-z0-9_+=-]{24,}", lambda found: "[code]" if re.search("[0-9]", found.group()) else found.group(), line)
    return line if len(line) <= 600 else line[:600] + " (cut)"

if name == "switches":
    raw = switches().encode()

for fresh in ("new-key.txt", "new-notes-key.txt", "new-zips-key.txt"):
    fresh = os.path.join(root, "look", fresh)
    if os.path.exists(fresh):
        note(small(fresh).strip(), "Claude's own new key", 6)

text = raw.decode("utf-8", errors="replace")
text = re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", text)
text = re.sub(r"\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)", "", text)
text = re.sub(r"[\x00-\x08\x0b-\x1f\x7f-\x9f]", "", text.replace("\r\n", "\n").replace("\r", "\n"))
if len(raw) > 4 * 1024 * 1024:
    held("it's over 4 MB, too much to check for secrets")
together = re.sub(r"\n\s*", "", text)
for value, label in secrets.items():
    if value in text or value in together:
        held(f"it holds the value of {label}, which is a secret")
if known.search(text):
    held("it holds something that looks like a key")
for value, label in sorted(personal.items(), key=lambda one: -len(one[0])):
    for written in (value, urllib.parse.quote(value, safe=""), urllib.parse.quote_plus(value)):
        text = text.replace(written, f"[{label}]")
text = re.sub(r"://[^/\s@]+@", "://[login]@", text)
text = text.replace(os.path.expanduser("~"), "~")
if name.startswith(("errors-", "week-", "fault-")):
    text = "\n".join(plainer(line) for line in text.split("\n"))
if name.startswith("last-report"):
    text = "\n".join(line if len(line) <= 400 else line[:400] + " (cut)" for line in text.split("\n"))
sized = text.encode("utf-8")
if len(sized) > most and name.startswith("last-run"):
    text = sized[:most // 4].decode("utf-8", errors="ignore").rsplit("\n", 1)[0] + "\n(The middle was cut out.)\n" + sized[-(most - most // 4):].decode("utf-8", errors="ignore").split("\n", 1)[-1]
elif len(sized) > most and name.startswith(("last-report", "week-", "history-")):
    text = sized[:most].decode("utf-8", errors="ignore").rsplit("\n", 1)[0] + "\n(The end was cut off.)\n"
elif len(sized) > most:
    text = "(The start was cut off.)\n" + sized[-most:].decode("utf-8", errors="ignore").split("\n", 1)[-1]
write(text)
PY
}

whole_lines() {
  if [ "$(stat -c %s -- "$1")" -ge 60000 ]; then tail -n +2 -- "$1"; else cat -- "$1"; fi
}

gather_run() {
  local file name report kept_ones=" "
  for name in last-run last-run-2 last-run-3 last-run-4 last-run-5; do
    report=${name/run/report}
    if [ -f "patches/.$name.txt" ] && [ ! -L "patches/.$name.txt" ]; then
      python3 -I "$words" plain "patches/.$name.txt" | publish "$name" || return 1
      touch -r "patches/.$name.txt" "$shown/$name.txt"
    else
      rm -f "${shown:?}/${name:?}.txt"
    fi
    if [ -f "$shown/$name.txt" ] && [ -f "patches/.$report.txt" ] && [ ! -L "patches/.$report.txt" ] && [ "$(head -n 1 "patches/.$report.txt")" = "$(head -n 1 "patches/.$name.txt")" ]; then
      if [[ "$(head -c 11 "$shown/$name.txt")" == "Held back: " ]]; then cp "$shown/$name.txt" "$shown/.new-$report" && mv -f "$shown/.new-$report" "$shown/$report.txt" || return 1
      else tail -n +2 "patches/.$report.txt" | publish "$report" || return 1
      fi
      touch -r "patches/.$name.txt" "$shown/$report.txt"
    else
      rm -f "${shown:?}/${report:?}.txt"
    fi
  done
  while IFS= read -r file; do
    name=${file#patches/.failures/}
    name=$(tr '[:upper:]/.' '[:lower:]--' <<< "${name%.txt}" | tr -cd 'a-z0-9-' | cut -c1-60)
    [[ "$name" =~ ^[a-z0-9] ]] || continue
    whole_lines "$file" | publish "failed-$name" || return 1
    kept_ones+="failed-$name.txt "
  done < <(find patches/.failures -maxdepth 2 -type f -name '*.txt' 2> /dev/null | LC_ALL=C sort | head -n 20)
  for file in "$shown"/failed-*.txt; do
    [ ! -f "$file" ] || [[ "$kept_ones" == *" ${file##*/} "* ]] || rm -f "$file"
  done
}

repo_state() {
  local ahead behind changed new zip subject fetched
  say "On: $(git log --format='%h %s' -1 | cut -c1-300)"
  read -r behind ahead < <(git rev-list --left-right --count origin/main...HEAD 2> /dev/null) || true
  if [ -z "${ahead:-}" ]; then
    say "How that compares with GitHub: couldn't tell."
  else
    fetched=$({ stat -c %Y "$(git rev-parse --git-path FETCH_HEAD)"; git log -g -1 --date=unix --format=%gd refs/remotes/origin/main -- | grep -oE '[0-9]{9,}'; } 2> /dev/null | sort -n | tail -n 1)
    say "Commits here that GitHub's main hasn't got: $ahead. Commits there that aren't here: $behind. (By what this copy last knew of GitHub${fetched:+; it last pushed or fetched $(date -u -d "@$fetched" +%Y-%m-%dT%H:%M:%SZ)}.)"
    [ "$ahead" -eq 0 ] || git log --format='  %h %s' -n 20 origin/main..HEAD | cut -c1-300
  fi
  changed=$(git --no-optional-locks status --porcelain --untracked-files=no 2> /dev/null)
  if [ -n "$changed" ]; then
    say "Tracked files with changes that aren't committed:"
    head -n 40 <<< "$changed" | sed 's/^/  /'
  else
    say "No tracked file has changes that aren't committed."
  fi
  new=$(git --no-optional-locks ls-files --others --exclude-standard 2> /dev/null | wc -l)
  say "Files git doesn't know, besides the ignored ones: $new."
  if [ -f patches/.state ]; then say "The last patch run stopped before it had finished."; fi
  say "Zips in patches/ (the last run says which are in):"
  while IFS= read -r zip; do
    [ -n "$zip" ] || continue
    say "  $zip"
  done < <(find patches -maxdepth 1 -type f -name '*.zip' -printf '%TY-%Tm-%Td %f\n' 2> /dev/null | LC_ALL=C sort -r | head -n 40)
}

log_lines() {
  { timeout --kill-after=5 "$docker_seconds" docker logs --timestamps --since "$2" -- "$1" 2>&1 || printf '\036%s\n' failed; } | LC_ALL=C awk -v hour="$3" -v from="$4" -v till="$5" '
    /\036failed$/ { if (last ~ /^Error response from daemon: / && inhour) { n--; e--; k-- } exit }
    {
      at = ""; line = $0
      if (match(line, /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9:.]+Z /)) { at = substr(line, 1, RLENGTH - 1); line = substr(line, RLENGTH + 1) }
      last = line; inhour = (at == "" || at >= hour); isnew = (at != "" && at >= from && at < till); l = tolower(line); hit = 0
      if (inhour) n++
    }
    l ~ /"level":(50|60)/ || l ~ /(^|[^a-z0-9_])(error|fatal|panic|critical|exception|traceback)([^a-z0-9_]|$)/ { more = 8; hit = 1; if (inhour) e++; if (isnew) fresh++ }
    !hit { if (line ~ /^[ \t]/ && more > 0) { more--; hit = 1 } else more = 0 }
    hit && inhour { kept[++k] = line; delete kept[k - 41] }
    hit && isnew { news[++w] = at " " line; delete news[w - 1000] }
    END {
      printf "%d %d %d\n", e, n, fresh
      for (i = (k > 40 ? k - 39 : 1); i <= k; i++) print kept[i]
      print "\035"
      for (i = (w > 1000 ? w - 999 : 1); i <= w; i++) print news[i]
    }'
}

heat() {
  local zone found="" file
  for zone in "$heat_from"/class/thermal/thermal_zone*; do
    [ "$(cat "$zone/type" 2> /dev/null)" != x86_pkg_temp ] || found=$(cat "$zone/temp" 2> /dev/null)
  done
  if [ -z "$found" ]; then
    for file in "$heat_from"/class/hwmon/hwmon*; do
      [[ "$(cat "$file/name" 2> /dev/null)" =~ ^(coretemp|k10temp)$ ]] || continue
      found=$(cat "$file"/temp*_input 2> /dev/null | sort -n | tail -n 1)
    done
  fi
  [[ "$found" =~ ^[0-9]{4,6}$ ]] && echo $((found / 1000)) || echo -
}

app_states() {
  local names
  names=$(cut -d'|' -f5 <<< "$1" | grep -E '^[a-zA-Z0-9][a-zA-Z0-9_.-]*$')
  [ -n "$names" ] || return 1
  timeout --kill-after=5 "$docker_seconds" docker inspect --type container --format '{{slice .Name 1}}|{{.Id}}|{{.RestartCount}}|{{.State.StartedAt}}|{{.State.Status}}|{{.State.ExitCode}}|{{.State.OOMKilled}}' $names 2> /dev/null
}

remember() {
  APPS="$3" ERRORS="$2" python3 -I -c '
import json, os, re, sys
at, heat, load, disk, boot, listed = sys.argv[1:7]
memory = {}
for line in open("/proc/meminfo"):
    name, rest = line.split(":")
    memory[name] = int(rest.split()[0]) // 1024
apps = {}
for line in os.environ["APPS"].split("\n"):
    one = line.split("|")
    if len(one) == 7 and re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}", one[0]) and one[2].isdigit() and re.fullmatch(r"[0-9TZ:.+-]{1,40}", one[3]) and re.fullmatch(r"[a-z]{1,12}", one[4]) and one[5].lstrip("-").isdigit():
        apps[one[0]] = {"id": one[1][:12], "restarts": int(one[2]), "started": one[3], "state": one[4], "exit": int(one[5]), "oom": one[6] == "true"}
errors = {name: int(count) for name, count in (one.split("=") for one in os.environ["ERRORS"].split())}
print(json.dumps({"at": int(at), "sample": [heat, memory["MemAvailable"], memory["SwapTotal"] - memory["SwapFree"], disk, load], "errors": errors, "boot": int(boot), "apps": apps if listed == "yes" and apps else None}))
' "$1" "$(heat)" "$(cut -d' ' -f1 /proc/loadavg)" "$(df -Pm "$root" | awk 'NR == 2 { print $4 }')" "$(awk '$1 == "btime" { print $2 }' /proc/stat)" "$4" | python3 -I "$words" remember "$kept"
}

show_history() {
  local at="$1" file service
  python3 -I "$words" history "$kept" "$at" 24 1 | publish history-day || return 1
  python3 -I "$words" history "$kept" "$at" 168 6 | publish history-week || return 1
  for service in $errors_of; do
    file="$kept/kinds-$service.json"
    if [ -s "$file" ] && python3 -I "$words" errors "$kept" "$service" "$at" > "$kept/.week" && [ -s "$kept/.week" ]; then publish "week-$service" < "$kept/.week" || return 1
    else rm -f "${shown:?}/week-${service:?}.txt"
    fi
  done
  rm -f "${kept:?}/.week"
}

ago() {
  local then
  then=$(date -d "$1" +%s 2> /dev/null) || { echo "at a time that couldn't be read"; return; }
  echo "$(date -u -d "@$then" '+%Y-%m-%d %H:%M') UTC, $((($(date +%s) - then) / 3600)) hours ago"
}

backup_words() {
  local time result good
  read -r time result < <(head -n 1 "$backup_status/backup-last-run" 2> /dev/null) || true
  good=$(head -n 1 "$backup_status/backup-last-success" 2> /dev/null)
  if [ -z "${time:-}" ]; then say "Last backup: none has been recorded."
  elif [ "$result" = ok ]; then say "Last backup: worked ($(ago "$time"))."
  else say "Last backup: didn't work ($(ago "$time")): $(cut -c1-200 <<< "${result:-no result recorded}"). The last that worked: $([ -n "$good" ] && ago "$good" || echo "none recorded")."
  fi
}

merging() {
  local one
  for one in /proc/[0-9]*/fd/9; do
    [ "$(readlink "$one" 2> /dev/null)" != "$merge_lock" ] || return 0
  done
  return 1
}

merge_words() {
  local left commits=0 first="" last="" line subject
  [ -d "$brain/inbox" ] && [ -d "$brain/.git" ] || return 0
  left=$(find "$brain/inbox" -maxdepth 1 -type f -name '*.md' ! -name README.md 2> /dev/null | wc -l)
  while read -r line subject; do
    [[ "$subject" == "Merge note: "* ]] || break
    commits=$((commits + 1))
    first=$line
    [ -n "$last" ] || last=$line
  done < <(git --no-optional-locks -C "$brain" log -n 500 --format='%ct %s' 2> /dev/null)
  say "The brain's inbox: $left waiting to be merged. $(if merging; then echo "A merge is running"; else echo "No merge is running"; fi).$([ "$commits" -eq 0 ] || echo " Merged in a row up to now: $commits, from $(ago "@$first") to $(ago "@$last").")$(merging || [ ! -d "$(dirname "$root")/trial-brain" ] || echo " The last one it tried didn't finish.")"
}

health_state() {
  local service state health code name errors lines fresh count=0 ps got kept_ones=" " file at from since hour counted=""
  at=$(date +%s)
  mkdir -p "$kept"
  from=$(cat "$kept/until" 2> /dev/null)
  [[ "$from" =~ ^[0-9]{9,11}$ ]] && [ "$from" -le "$at" ] && [ "$from" -ge $((at - 86400)) ] || from=$((at - 3600))
  hour=$(date -u -d "@$((at - 3600))" +%Y-%m-%dT%H:%M:%S)
  since=$((from < at - 3600 ? from : at - 3600))
  say "Up: $(uptime -p 2> /dev/null | sed 's/^up //'). Load: $(cut -d' ' -f1-3 /proc/loadavg), on $(nproc) processors. Heat: $(heat | sed 's/^-$/not known/; s/[0-9]$/& C/')."
  awk '/^MemTotal:/ { all = $2 } /^MemAvailable:/ { free = $2 } /^SwapTotal:/ { swap = $2 } /^SwapFree:/ { left = $2 } END { printf "Memory: %d MB free of %d. Swap used: %d MB of %d.\n", free / 1024, all / 1024, (swap - left) / 1024, swap / 1024 }' /proc/meminfo
  df -Pm "$root" | awk 'NR == 2 { printf "Disk: %d MB free of %d (%s used).\n", $4, $2, $5 }'
  notes_words
  zips_words
  picture_words
  backup_words
  merge_words
  if ! ps=$(timeout --kill-after=5 "$docker_seconds" docker compose --ansi never ps -a --format '{{.Service}}|{{.State}}|{{.Health}}|{{.ExitCode}}|{{.Name}}' 2> /dev/null); then
    say "Containers: docker compose couldn't list them."
    rm -f "${shown:?}"/errors-*.txt
    remember "$at" "" "" no
    return 0
  fi
  echo "$at" > "$kept/until"
  say "Containers (state, health, last exit code, lines that look like errors in the last hour, all lines in the last hour):"
  while IFS='|' read -r service state health code name; do
    [[ "$service" =~ ^[a-z0-9][a-z0-9_.-]{0,40}$ ]] || continue
    [[ "$state" =~ ^(created|running|paused|restarting|removing|exited|dead)$ ]] || state=unknown
    [[ "$health" =~ ^(healthy|unhealthy|starting)$ ]] || health="no check"
    [[ "$code" =~ ^[0-9]{1,3}$ ]] || code=unknown
    count=$((count + 1))
    [ "$count" -le 60 ] || break
    got=$(log_lines "$name" "$since" "$hour" "$(date -u -d "@$from" +%Y-%m-%dT%H:%M:%S)" "$(date -u -d "@$at" +%Y-%m-%dT%H:%M:%S)" | tr -d '\000')
    read -r errors lines fresh <<< "${got%%$'\n'*}"
    if [[ "$errors_of" == *" $service "* ]]; then
      if [ "${errors:-0}" -gt 0 ]; then
        awk 'NR > 1 { if ($0 == "\035") exit; print }' <<< "$got" | publish "errors-$service" && kept_ones+="errors-$service.txt "
      fi
      [ "${fresh:-0}" -eq 0 ] || awk 'on; $0 == "\035" { on = 1 }' <<< "$got" | python3 -I "$words" keep-lines "$kept" "$service"
    fi
    counted+="$service=${fresh:-0} "
    say "  $service: $state, $health, exit $code, ${errors:-0} errors, ${lines:-0} lines"
  done <<< "$ps"
  for file in "$shown"/errors-*.txt; do
    [ ! -f "$file" ] || [[ "$kept_ones" == *" ${file##*/} "* ]] || rm -f "${file:?}"
  done
  remember "$at" "$counted" "$(app_states "$ps")" yes
}

gadget_state() {
  timeout --kill-after=5 "$docker_seconds" docker exec api node -e '
const say = (it) => process.stdout.write(JSON.stringify(it));
fetch("http://127.0.0.1:3000/gadgets", { headers: { authorization: "Bearer " + process.env.API_TOKEN }, signal: AbortSignal.timeout(10000) }).then(async (r) => {
  if (r.status === 423) return say({ why: "locked" });
  if (r.status === 404) return say({ why: "off" });
  if (!r.ok) return say({});
  const got = await r.json();
  if (got.guest) return say({ why: "guest" });
  const later = (a, b) => [a, b].filter((at) => typeof at === "string").sort().at(-1) ?? null;
  say({ gadgets: got.gadgets.map((one) => ({ id: one.id, kind: one.kind, heardAt: later(one.heardAt, one.update?.heardAt), plugged: one.plugged > 0, runs: one.update?.runs ?? null, wants: one.version ?? null, board: one.update?.board ?? null, last: one.update?.last?.what ?? null })) });
}).catch(() => say({}));' 2> /dev/null | python3 -I "$words" gadgets "$kept" "$(date +%s)"
}

speed_state() {
  timeout --kill-after=5 "$docker_seconds" docker exec api node -e '
const get = (path) => fetch("http://127.0.0.1:3000/diagnostics/" + path, { headers: { authorization: "Bearer " + process.env.API_TOKEN }, signal: AbortSignal.timeout(10000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
Promise.all([get("speed"), get("answers")]).then(([speed, answers]) => process.stdout.write(JSON.stringify({ runs: speed?.runs, answers })));' 2> /dev/null | python3 -I "$words" speed "$kept" "$(date +%s)"
}

picture_on() {
  [ -f "$look/picture-on" ]
}

picture_words() {
  if picture_on; then say "The wall's picture: switched on, so Claude can see what the wall shows."
  else say "The wall's picture: Claude can't see it (switched off)."
  fi
}

picture_state() {
  timeout --kill-after=5 "$docker_seconds" docker exec api node -e '
const say = (facts, picture = "") => process.stdout.write(JSON.stringify(facts) + "\n" + picture);
fetch("http://127.0.0.1:3000/wall/picture", { method: "POST", headers: { authorization: "Bearer " + process.env.API_TOKEN }, signal: AbortSignal.timeout(20000) }).then(async (r) => {
  if (r.ok) return say({ page: r.headers.get("x-wall-page") }, Buffer.from(await r.arrayBuffer()).toString("base64"));
  say({ why: (await r.json()).why ?? "silent" });
}).catch(() => say({ why: "silent" }));' 2> /dev/null | python3 -I "$words" picture "$shown"
}

show_picture() {
  if ! picture_on; then
    rm -f "${shown:?}/picture.jpg" "${shown:?}/picture.jpg.new" "${shown:?}/picture.txt"
    return 0
  fi
  picture_state | publish picture
}

stop_pictures() {
  timeout --kill-after=2 10 docker exec api node -e '
fetch("http://127.0.0.1:3000/wall/picture/stop", { method: "POST", headers: { authorization: "Bearer " + process.env.API_TOKEN }, signal: AbortSignal.timeout(5000) }).catch(() => undefined);' > /dev/null 2>&1 || true
}

faults_state() {
  timeout --kill-after=5 "$docker_seconds" docker exec api node -e '
const say = (it) => process.stdout.write(JSON.stringify(it));
fetch("http://127.0.0.1:3000/faults/claude", { headers: { authorization: "Bearer " + process.env.API_TOKEN }, signal: AbortSignal.timeout(10000) }).then(async (r) => {
  if (r.status === 404) return say({ why: "off" });
  if (r.status === 423) return say({ why: "locked" });
  if (!r.ok) return say({});
  const got = await r.json();
  say(got.guest ? { why: "guest" } : got);
}).catch(() => say({}));' 2> /dev/null
}

fault_picture() {
  timeout --kill-after=5 "$docker_seconds" docker exec api node -e '
fetch("http://127.0.0.1:3000/faults/" + process.argv[1] + "/picture", { headers: { authorization: "Bearer " + process.env.API_TOKEN }, signal: AbortSignal.timeout(10000) }).then(async (r) => {
  if (r.ok) process.stdout.write(Buffer.from(await r.arrayBuffer()).toString("base64"));
}).catch(() => undefined);' "$1" 2> /dev/null | python3 -I "$words" fault-picture "$shown" "$1"
}

show_faults() {
  local given listed state mark at picture file kept_ones=" " until=$((SECONDS + 60))
  given=$(faults_state | tr -d '\000')
  listed=$(python3 -I "$words" fault-list <<< "$given")
  state=${listed%%$'\n'*}
  picture_on || rm -f "${shown:?}"/fault-*.jpg "${shown:?}"/fault-*.jpg.new
  case "$state" in
    told) publish faults <<< "Saved by the hub, for 7 days each." || return 1 ;;
    off) publish faults <<< "Fault reports are switched off on the hub (FAULT_REPORTS), so none are saved." || return 1 ;;
    guest) publish faults <<< "The hub is in guest mode, so fault reports are hidden and none are saved." || return 1 ;;
    locked) publish faults <<< "The hub is locked down, so fault reports are hidden and none are saved." || return 1 ;;
    *)
      find "$shown" -maxdepth 1 -name 'fault-*' -mmin +10080 -delete 2> /dev/null
      publish faults <<< "The hub couldn't be asked just now, so there may be newer reports than these."
      return
      ;;
  esac
  while read -r mark at picture; do
    [[ "$mark" =~ ^[0-9a-f]{8}$ ]] && [[ "$at" =~ ^[0-9]{9,11}$ ]] || continue
    file="$shown/fault-$mark"
    python3 -I "$words" fault-words "$mark" <<< "$given" | publish "fault-$mark" || return 1
    touch -d "@$at" "$file.txt"
    kept_ones+="fault-$mark.txt "
    [[ "$(head -c 11 "$file.txt")" != "Held back: " ]] || { rm -f "${file:?}.jpg"; continue; }
    picture_on && [ "$picture" = yes ] || continue
    [ -f "$file.jpg" ] || { [ "$SECONDS" -lt "$until" ] && fault_picture "$mark"; } || continue
    touch -d "@$at" "$file.jpg"
    kept_ones+="fault-$mark.jpg "
  done < <(tail -n +2 <<< "$listed")
  for file in "$shown"/fault-*; do
    [ ! -e "$file" ] || [[ "$kept_ones" == *" ${file##*/} "* ]] || rm -f "${file:?}"
  done
}

picture_command() {
  case "$1" in
    "") picture_words ;;
    on)
      [ "$(id -u)" -ne 0 ] || stop "Run this as yourself, not with sudo."
      is_on || stop "Claude's page is off, and the picture is shown on it. Turn it on first: bash host/look.sh on"
      touch "$look/picture-on" || stop "Couldn't write in look/."
      gather || say "It's on, but the first picture couldn't be taken. It's tried again every 5 minutes."
      say "On. Every 5 minutes, a screen with the wall open sends the hub a picture of it, and Claude can look at the newest one. It shows whatever the wall shows, your calendar too. A fault report saved while it's on can come with one too. It's never taken with a camera's picture, the Wi-Fi code or your words to Jarvis on it, in guest mode or in a lockdown."
      [ ! -f "$shown/picture.txt" ] || head -n 1 "$shown/picture.txt"
      ;;
    off)
      [ "$(id -u)" -ne 0 ] || stop "Run this as yourself, not with sudo."
      rm -f "${look:?}/picture-on"
      ! is_on || { exec 8> "$look/.lock" && flock -w "$off_waits" 8; }
      rm -f "${shown:?}/picture.jpg" "${shown:?}/picture.jpg.new" "${shown:?}/picture.txt" "${shown:?}"/fault-*.jpg "${shown:?}"/fault-*.jpg.new
      exec 8>&-
      stop_pictures
      say "Off. The last picture is deleted, and no more are taken."
      ;;
    *) usage ;;
  esac
}

changes_asked() {
  local new
  new=$(timeout 10 docker logs look 2>&1 | grep -aoE 'last get_changes at [0-9TZ:-]{20}' | tail -n 1)
  [ -z "$new" ] || date -d "${new##* }" +%s > "$kept/changes-asked" 2> /dev/null
  grep -xE '[0-9]{9,11}' "$kept/changes-asked" 2> /dev/null || echo 0
}

show_changes() {
  git log --since="8 days ago" --format='%ct%x09%s' 2> /dev/null | python3 -I "$words" changes "$kept" "$shown" "$(changes_asked)" "$1" "$(backup_words)" | publish changes
}

newest_of() {
  local file newest="" made=0 at
  for file in "$use/$1" "chores/results/$1"; do
    [ -f "$file" ] && [ ! -L "$file" ] || continue
    at=$(stat -c %Y -- "$file")
    if [ "$at" -gt "$made" ]; then newest=$file made=$at; fi
  done
  [ -z "$newest" ] || echo "$made $newest"
}

measure() {
  local made=0 tried
  mkdir -p "$use" || return 1
  exec 6> "$use/.lock"
  flock -n 6 || return 0
  HOME_HUB_DIR="$root" bash host/runner.sh measure memory-use "$use" > /dev/null 2>&1 6>&-
  read -r made _ < <(newest_of disk-use.json) || true
  tried=$(stat -c %Y "$use/.disk-tried" 2> /dev/null)
  [ "${tried:-0}" -le "${made:-0}" ] || made=$tried
  if [ $(($(date +%s) - ${made:-0})) -ge "$disk_every" ]; then
    touch "$use/.disk-tried"
    HOME_HUB_DIR="$root" bash host/runner.sh measure disk-use "$use" > /dev/null 2>&1 6>&-
  fi
  exec 6>&-
}

show_space() {
  local memory disk made
  read -r made memory < <(newest_of memory-use.json) || true
  read -r made disk < <(newest_of disk-use.json) || true
  [ -z "${disk:-}" ] || python3 -I "$words" keep-space "$kept" "$disk"
  python3 -I "$words" space "${memory:-none}" "${disk:-none}" $(awk '/^MemTotal:/ { all = $2 } /^MemAvailable:/ { free = $2 } END { printf "%.0f %.0f", all * 1024, free * 1024 }' /proc/meminfo) $(df -PB1 "$root" | awk 'NR == 2 { print $2, $4 }') | publish space
}

notes_on() {
  [ -s "$look/key/notes-sha256" ]
}

filed_today() {
  awk -v from="$(($(date +%s) - 86400))" '$1 >= from && $2 == "filed"' "$notes/log.txt" 2> /dev/null | wc -l
}

waiting_notes() {
  find "$notes/in" -maxdepth 1 -type f -name '*.json' 2> /dev/null | wc -l
}

notes_words() {
  local refused why
  if ! notes_on; then
    say "Brain notes: Claude can't leave any (switched off)."
    return
  fi
  why=$(head -n 1 "$notes/stuck.txt" 2> /dev/null)
  [ -z "$why" ] || why=" They're waiting because $why."
  refused=$(awk -v from="$(($(date +%s) - 86400))" '$1 >= from && $2 == "refused" { $1 = $2 = ""; print }' "$notes/log.txt" 2> /dev/null | sort | uniq -c | sed 's/^ *\([0-9]*\) */\1 /' | paste -sd';')
  [ -z "$refused" ] || refused=" Turned away in the last day: $refused."
  say "Brain notes: switched on. $(waiting_notes) waiting to go into the inbox, $(filed_today) put there in the last day.$why$refused"
}

note_log() {
  printf '%s %s\n' "$(date +%s)" "$*" >> "$notes/log.txt"
  awk -v from="$(($(date +%s) - 172800))" '$1 >= from' "$notes/log.txt" > "$notes/.log.new" && mv -f "$notes/.log.new" "$notes/log.txt"
}

note_safe() {
  local shown="$notes/.check" out
  mkdir -p "$shown" || return 2
  publish note <<< "$1" || return 2
  out=$(head -n 1 "$shown/note.txt")
  rm -f "${shown:?}/note.txt"
  [[ "$out" != "Held back: "*"couldn't be checked for secrets"* ]] || return 2
  [[ "$out" != "Held back: "* ]]
}

file_notes() {
  local file note status safe
  notes_on && [ -d "$notes/in" ] || return 0
  rm -f "${notes:?}/stuck.txt"
  while IFS= read -r file; do
    [ "$(filed_today)" -lt "$notes_a_day" ] || { echo "$notes_a_day have gone in within a day, which is the most" > "$notes/stuck.txt"; break; }
    if ! note=$(python3 -I "$words" note "$file" 2> /dev/null); then
      rm -f -- "${file:?}"
      note_log refused "wasn't a note"
      continue
    fi
    note_safe "$(python3 -I "$words" note-words <<< "$note")"
    safe=$?
    [ "$safe" -ne 2 ] || { echo "a settings file or a saved sign-in couldn't be read, so they can't be checked for secrets" > "$notes/stuck.txt"; break; }
    if [ "$safe" -ne 0 ]; then
      rm -f -- "${file:?}"
      note_log refused "it held something that looks like a secret"
      continue
    fi
    status=$(timeout --kill-after=5 "$docker_seconds" docker exec -i api node -e '
const parts = [], key = process.argv[1];
process.stdin.on("data", (part) => parts.push(part)).on("end", async () => {
  const headers = { authorization: "Bearer " + process.env.API_TOKEN, "content-type": "application/json" };
  const ask = (path, more) => fetch("http://127.0.0.1:3000" + path, { headers, signal: AbortSignal.timeout(10000), ...more });
  try {
    const lock = await ask("/lockdown");
    if (lock.ok && (await lock.json()).locked !== false) return console.log("locked");
    if (!lock.ok && lock.status !== 404) return console.log("unsure");
    console.log((await ask("/memory/inbox", { method: "POST", headers: { ...headers, "save-key": key }, body: Buffer.concat(parts) })).status);
  } catch {
    console.log("no answer");
  }
});' "$(basename "$file" .json)" <<< "$note" 2> /dev/null)
    case "$status" in
      201) rm -f -- "${file:?}"; note_log filed ;;
      400 | 413) rm -f -- "${file:?}"; note_log refused "the hub wouldn't take it" ;;
      locked) echo "the hub is locked down" > "$notes/stuck.txt"; break ;;
      404) echo "note uploads are switched off on the hub (MEMORY_UPLOAD)" > "$notes/stuck.txt"; break ;;
      *) echo "the hub didn't take them" > "$notes/stuck.txt"; break ;;
    esac
  done < <(find "$notes/in" -maxdepth 1 -type f -regextype posix-extended -regex '.*/[0-9a-f]{32}\.json' -printf '%T@ %p\n' 2> /dev/null | LC_ALL=C sort -n | cut -d' ' -f2- | head -n 10)
}

zips_on() {
  [ -s "$look/key/zips-sha256" ]
}

zips_lately() {
  awk -F'\t' -v from="$(($(date +%s) - 86400))" -v what="$1" '$1 >= from && (what == "" || $2 == what)' "$zips/log.txt" 2> /dev/null
}

waiting_zips() {
  find "$zips/in" -maxdepth 1 -type f -name '*.zip' 2> /dev/null | wc -l
}

zips_words() {
  local why refused
  if ! zips_on; then
    say "Zips: Claude can't send any (switched off)."
    return
  fi
  why=$(head -n 1 "$zips/stuck.txt" 2> /dev/null)
  [ -z "$why" ] || why=" They're waiting because $why."
  refused=$(zips_lately refused | tail -n 5 | awk -F'\t' '{ printf "%s%s (%s)", (NR > 1 ? "; " : ""), $3, $4 }')
  [ -z "$refused" ] || refused=" Turned away in the last day: $refused."
  say "Zips: switched on. $(waiting_zips) waiting to be checked, $(zips_lately placed | wc -l) put in patches/ in the last day.$why$refused"
}

zip_log() {
  printf '%s\t%s\t%s\t%s\n' "$(date +%s)" "$1" "$2" "$3" >> "$zips/log.txt"
  awk -F'\t' -v from="$(($(date +%s) - 172800))" '$1 >= from' "$zips/log.txt" > "$zips/.log.new" && mv -f "$zips/.log.new" "$zips/log.txt"
}

hub_lock() {
  timeout --kill-after=5 "$docker_seconds" docker exec api node -e '
fetch("http://127.0.0.1:3000/lockdown", { headers: { authorization: "Bearer " + process.env.API_TOKEN }, signal: AbortSignal.timeout(10000) }).then(async (r) => {
  console.log(r.status === 404 || (r.ok && (await r.json()).locked === false) ? "open" : r.ok ? "locked" : "unsure");
}).catch(() => console.log("unsure"));' 2> /dev/null
}

tell_phone() {
  local what file about said
  [ -s "$zips/untold.txt" ] || return 0
  while IFS=$'\t' read -r what file about; do
    said=$(timeout --kill-after=5 "$docker_seconds" docker exec api node -e '
const [what, file, about] = process.argv.slice(1);
fetch("http://127.0.0.1:3000/zips/told", { method: "POST", headers: { authorization: "Bearer " + process.env.API_TOKEN, "content-type": "application/json" }, body: JSON.stringify({ what, file, about }), signal: AbortSignal.timeout(20000) }).then((r) => console.log(r.status)).catch(() => console.log("unsure"));' "$what" "$file" "$about" 2> /dev/null)
    case "$said" in
      200 | 400 | 404) sed -i 1d "$zips/untold.txt" ;;
      *) return 0 ;;
    esac
  done < <(cat "$zips/untold.txt")
}

take_zips() {
  local file sha how name chat rest work="$zips/.check" batch
  zip_came=""
  zips_on && [ -d "$zips/in" ] || return 0
  rm -f "${zips:?}/stuck.txt"
  while IFS= read -r file; do
    [ -e "${file%.json}.zip" ] || rm -f -- "$file"
  done < <(find "$zips/in" -maxdepth 1 -type f ! -name '*.zip' -mmin +60 2> /dev/null)
  [ "$(waiting_zips)" -gt 0 ] || [ -s "$zips/untold.txt" ] || return 0
  case "$(hub_lock)" in
    open) ;;
    locked) echo "the hub is locked down" > "$zips/stuck.txt"; return 0 ;;
    *) echo "the hub didn't say whether it's locked down" > "$zips/stuck.txt"; return 0 ;;
  esac
  while IFS= read -r file; do
    [ "$(zips_lately "" | wc -l)" -lt "$zips_a_day" ] || { echo "$zips_a_day have come within a day, which is the most" > "$zips/stuck.txt"; break; }
    sha=$(basename "$file" .zip)
    rm -rf "${work:?}"
    mkdir -p "$work" || break
    IFS=$'\t' read -r how name chat rest < <(python3 -I "$zip_drop" fetch "$zips/in" "$sha" "$work")
    if [ "$how" = fetched ]; then
      if batch=$(timeout 60 bash host/patches.sh check "$work/zip" 2> /dev/null); then
        IFS=$'\t' read -r how rest < <(python3 -I "$zip_drop" place "$work" patches "$zips/untold.txt" "$sha" "$name" "$chat" "$batch")
      elif [ -n "$batch" ]; then
        how=refused
        rest=$batch
      else
        how=stuck
        rest="the patch script couldn't check one of them"
      fi
    elif [ "$how" = nameless ]; then
      how=refused
      rest=$name
      name="a zip with no name"
      chat=""
    fi
    case "$how" in
      placed | same)
        zip_log placed "$name" "$chat"
        zip_came=yes
        ;;
      refused)
        zip_log refused "$name" "$rest"
        [ -z "$chat" ] || python3 -I "$zip_drop" add "$zips/untold.txt" "refused"$'\t'"$name"$'\t'"$rest"
        ;;
      *) echo "${rest:-one of them could not be checked}" > "$zips/stuck.txt"; break ;;
    esac
    rm -f -- "${file:?}" "${file%.zip}.json"
  done < <(find "$zips/in" -maxdepth 1 -type f -regextype posix-extended -regex '.*/[0-9a-f]{64}\.zip' -printf '%T@ %p\n' 2> /dev/null | LC_ALL=C sort -n | cut -d' ' -f2- | head -n 5)
  rm -rf "${work:?}"
  tell_phone
}

keep_visits() {
  local new="$look/.visits.$BASHPID"
  [ "$(id -u)" -ne 0 ] || return 0
  [ ! -e "$look/visits.txt" ] || [ -r "$look/visits.txt" ] || return 0
  { cat "$look/visits.txt"; timeout 10 docker logs look 2>&1 | grep -aE '^Since [0-9TZ:-]{20}: asked [0-9]+, last (never|[a-z_]+ at [0-9TZ:-]{20}), refused [0-9]+ by address, [0-9]+ by key, [0-9]+ for another path\.$'; } 2> /dev/null |
    awk '
      { all = $4; for (i = 7; i <= NF; i++) if ($i == "refused") all += $(i + 1) + $(i + 4) + $(i + 7) }
      !($2 in line) { order[++n] = $2; most[$2] = -1 }
      all >= most[$2] { most[$2] = all; line[$2] = $0 }
      END { for (i = 1; i <= n; i++) if (i == 1 || i == n || most[order[i]] > 0) print line[order[i]] }' > "$new" && mv -f "$new" "$look/visits.txt"
}

visits() {
  [ ! -e "$look/visits.txt" ] || [ -r "$look/visits.txt" ] || { say "What Claude has asked couldn't be read from look/visits.txt."; return 0; }
  [ -s "$look/visits.txt" ] || { say "Claude hasn't asked anything yet."; return 0; }
  awk '
    { sub(/:$/, "", $2); if (since == "" || $2 < since) since = $2; asked += $4 + 0
      if ($6 != "never,") { sub(/,$/, "", $8); if ($8 >= at) { at = $8; tool = $6 } at_refused = 10 } else at_refused = 8
      address += $at_refused; key += $(at_refused + 3); path += $(at_refused + 6) }
    END {
      if (asked) printf "Claude last asked at %s (%s), and has asked %d in all since %s.\n", at, tool, asked, since
      else printf "Claude has asked nothing since %s.\n", since
      printf "Turned away since then: %d from an address that isn%st Claude%ss, %d with no key or a wrong one, %d for a page that isn%st there.\n", address, q, q, key, path, q
    }' q="'" "$look/visits.txt"
}

gather() {
  is_on || return 0
  mkdir -p "$shown" || return 1
  if [ "${1:-all}" != run ]; then measure; fi
  exec 8> "$look/.lock"
  flock -w 60 8 || return 1
  is_on || return 0
  find "$shown" -maxdepth 1 -name '.new-*' -delete 2> /dev/null
  gather_run 8>&- || return 1
  repo_state 8>&- 2>&1 | publish repo || return 1
  [ "${1:-all}" != run ] || return 0
  publish switches < /dev/null || return 1
  keep_visits 8>&-
  file_notes 8>&-
  take_zips 8>&-
  is_on || return 0
  if [ -n "$zip_came" ]; then repo_state 8>&- 2>&1 | publish repo || return 1; fi
  health_state 8>&- | publish health || return 1
  show_history "$(date +%s)" 8>&- || return 1
  show_space 8>&- || return 1
  gadget_state 8>&- | publish gadgets || return 1
  speed_state 8>&- | publish speed || return 1
  show_changes "$(date +%s)" 8>&- || return 1
  show_faults 8>&- || return 1
  show_picture 8>&-
}

new_key() {
  mkdir -p "$look/key" || return 1
  python3 -I - "$look" "${1:-}" << 'PY'
import hashlib, os, secrets, sys
look, which = sys.argv[1:3]
key = secrets.token_urlsafe(32)
def put(path, text):
    new = path + ".new"
    handle = os.open(new, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(handle, "w") as out:
        out.write(text)
    os.replace(new, path)
put(os.path.join(look, f"new-{which}key.txt"), key + "\n")
put(os.path.join(look, "key", f"{which}sha256"), hashlib.sha256(key.encode()).hexdigest() + "\n")
PY
}

key_words() {
  say "The key Claude needs is in look/new-key.txt. Open it in VS Code and paste it straight into Claude's connector box, never into a chat. Then delete the file: rm look/new-key.txt"
}

tunnel_state() {
  timeout 10 docker exec look-tunnel tailscale --socket=/tmp/tailscaled.sock status --json --peers=false 2> /dev/null | python3 -I -c '
import json, sys
try:
    got = json.load(sys.stdin)
except Exception:
    sys.exit(0)
caps = (got.get("Self") or {}).get("CapMap") or {}
print(got.get("BackendState") or "unknown", (got.get("CertDomains") or ["-"])[0], got.get("AuthURL") or "-", "open" if "funnel" in caps else "shut")'
}

page_answers() {
  local tries=5
  while [ "$tries" -gt 0 ]; do
    timeout 10 docker exec look node -e 'fetch("http://127.0.0.1:8080/").then((r) => process.exit(r.status === 404 ? 0 : 1), () => process.exit(1))' > /dev/null 2>&1 && return 0
    tries=$((tries - 1))
    [ "$tries" -eq 0 ] || sleep 1
  done
  return 1
}

start_both() {
  local files=()
  mkdir -p "$shown" "$look/tunnel" || return 1
  if notes_on; then
    mkdir -p "$notes/in" || return 1
    files=(-f docker-compose.yaml -f "$notes_file")
  fi
  if zips_on; then
    mkdir -p "$zips/in" || return 1
    [ ${#files[@]} -gt 0 ] || files=(-f docker-compose.yaml)
    files+=(-f "$zips_file")
  fi
  docker compose build look || return 1
  is_on || return 1
  keep_visits
  docker compose "${files[@]}" up -d "$@" look look-tunnel || return 1
  if ! is_on; then
    docker rm -f look-tunnel look > /dev/null 2>&1
    return 1
  fi
}

on() {
  [ "$(id -u)" -ne 0 ] || stop "Run this as yourself, not with sudo."
  [ "$(id -u)" -eq 1000 ] || stop "Its containers run as user 1000 and you're $(id -u), so they couldn't read its files. Nothing was started."
  local state address link door end
  [ -s "$look/key/sha256" ] || new_key || stop "Couldn't make the key."
  touch "$look/on" || stop "Couldn't write in look/."
  if ! gather || ! start_both; then
    off failed > /dev/null
    stop "It didn't start, so it's off again. What went wrong is above."
  fi
  page_answers || say "The page itself isn't answering, so Claude would get nothing. See why with: docker logs --tail 20 look"
  end=$(($(date +%s) + login_seconds))
  while :; do
    read -r state address link door < <(tunnel_state) || true
    [ "${state:-}" = Running ] && [ "${address:--}" != - ] && break
    [ "${state:-}" = NeedsLogin ] && [ "${link:--}" != - ] && break
    [ "$(date +%s)" -lt "$end" ] || break
    sleep 2
  done
  if [ "${state:-}" = Running ] && [ "${address:--}" != - ] && [ "$door" != open ]; then
    say "Started and on your Tailscale, but Tailscale's rules don't let it be public yet. In Tailscale, under Access controls, Definitions, Node attributes, give tag:look the funnel attribute (README, \"Claude's page\"). Then run this again: bash host/look.sh on"
  elif [ "${state:-}" = Running ] && [ "${address:--}" != - ]; then
    say "On. Claude's address is https://$address/mcp"
    [ ! -f "$look/new-key.txt" ] || key_words
    ! notes_on || notes_words
    ! zips_on || zips_words
  elif [ "${state:-}" = NeedsLogin ] && [ "${link:--}" != - ]; then
    say "Started, but it isn't on your Tailscale yet. Open this link and approve it (it lasts half an hour at most): $link"
    say "Then run this again: bash host/look.sh on"
  elif [ "${state:-}" = Running ]; then
    say "Started and on your Tailscale, but it has no https name yet. In Tailscale's admin page, under DNS, turn on MagicDNS and HTTPS Certificates. Then run this again: bash host/look.sh on"
  else
    say "Started, but Tailscale hasn't answered yet. See what it says with: docker logs --tail 20 look-tunnel"
  fi
  systemctl is-active --quiet "$timer" 2> /dev/null || say "The timer that refreshes health every 5 minutes isn't running, so that part will go stale. Put it in place and start it with: sudo install -m 644 host/home-hub-look@.service host/home-hub-look@.timer /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now $timer"
}

off() {
  local left
  local pictured=""
  ! picture_on || pictured=yes
  rm -f "$look/on"
  docker rm -f look-tunnel > /dev/null 2>&1
  [ ! -d "$look" ] || keep_visits
  docker rm -f look-tunnel look > /dev/null 2>&1
  if [ -d "$look" ]; then exec 8> "$look/.lock" && flock -w "$off_waits" 8; fi
  rm -rf "${shown:?}" "${use:?}"
  [ -z "$pictured" ] || stop_pictures
  [ "${1:-}" = failed ] || rm -rf "${kept:?}" "${look:?}/picture-on"
  left=$(docker ps -a --filter name='^look(-tunnel)?$' --format '{{.Names}}' 2> /dev/null) || stop "Couldn't ask Docker whether it stopped, so it may still be open to the internet. Check with: docker ps"
  [ -z "$left" ] || stop "Still there: $left. It may still be open to the internet. Try again: bash host/look.sh off"
  say "Off. Nothing of it is running, and what it was showing and had kept is deleted."
}

status() {
  local state address left
  if ! is_on; then
    if ! left=$(docker ps -a --filter name='^look(-tunnel)?$' --format '{{.Names}}' 2> /dev/null); then
      say "It should be off, but Docker couldn't be asked, so check with: docker ps"
      return 1
    fi
    if [ -n "$left" ]; then
      say "It should be off, but one of its containers is still there. Run: bash host/look.sh off"
      return 1
    fi
    say "Off. Nothing is open to the internet."
    return 0
  fi
  read -r state address _ < <(tunnel_state) || true
  if ! page_answers; then say "On, but the page itself isn't answering, so Claude gets nothing. See why with: docker logs --tail 20 look"
  elif [ "${state:-}" = Running ] && [ "${address:--}" != - ]; then say "On, at https://$address/mcp"
  else say "On, but Tailscale isn't connected (${state:-no answer}), so Claude can't reach it."
  fi
  keep_visits
  visits
  notes_words
  zips_words
  picture_words
  say "What Claude can read, and when each was written:"
  find "$shown" -maxdepth 1 -name '*.txt' -printf '  %f, %TY-%Tm-%Td %TH:%TM\n' 2> /dev/null | LC_ALL=C sort
  [ ! -f "$look/new-key.txt" ] || say "The key is still written in look/new-key.txt. Once it's in Claude, delete it: rm look/new-key.txt"
}

forget_notes_key() {
  rm -f "${look:?}/key/notes-sha256" "${look:?}/new-notes-key.txt"
}

notes_command() {
  local address
  case "$1" in
    "")
      notes_words
      [ ! -f "$look/new-notes-key.txt" ] || say "The notes key is still written in look/new-notes-key.txt. Once it's in Claude, delete it: rm look/new-notes-key.txt"
      ;;
    on)
      [ "$(id -u)" -ne 0 ] || stop "Run this as yourself, not with sudo."
      is_on || stop "Claude's page is off, and notes come in through it. Turn it on first: bash host/look.sh on"
      notes_on || new_key notes- || stop "Couldn't make the notes key."
      if ! start_both --force-recreate || ! gather; then
        forget_notes_key
        start_both --force-recreate > /dev/null 2>&1
        stop "It didn't start, so notes are off again. What went wrong is above."
      fi
      read -r _ address _ < <(tunnel_state) || true
      [ "${address:--}" != - ] || address="(run bash host/look.sh for the name)"
      say "On. Claude can now leave a note for your brain's inbox, and do nothing else there. Its address is https://$address/notes"
      [ ! -f "$look/new-notes-key.txt" ] || say "Its own key is in look/new-notes-key.txt. In Claude, add a second connector with that address and that key, and never paste the key into a chat. Then delete the file: rm look/new-notes-key.txt"
      ;;
    off)
      [ "$(id -u)" -ne 0 ] || stop "Run this as yourself, not with sudo."
      mkdir -p "$look" && exec 8> "$look/.lock" && flock -w 60 8 && file_notes 8>&-
      exec 8>&-
      forget_notes_key
      if is_on && ! start_both --force-recreate; then stop "Its key is gone, so no note can come in, but the page didn't start again. Try: bash host/look.sh on"; fi
      if [ "$(waiting_notes)" -gt 0 ]; then say "Off. $(waiting_notes) of its notes hadn't gone into the inbox yet. They're in look/notes/in, and go in if you turn it on again."
      else say "Off. Claude can't leave notes any more, and its notes key has stopped working."
      fi
      ;;
    key)
      [ "$(id -u)" -ne 0 ] || stop "Run this as yourself, not with sudo."
      notes_on || stop "Notes are off, so there's no key to change. Turn them on with: bash host/look.sh notes on"
      new_key notes- || stop "Couldn't make a new key."
      say "A new notes key is made, and the old one has stopped working. It's in look/new-notes-key.txt. Paste it into the notes connector in Claude, then delete the file: rm look/new-notes-key.txt"
      ;;
    *) usage ;;
  esac
}

unit_words() {
  local unit=home-hub-look@.service
  cmp -s "host/$unit" "$units/$unit" || say "One more thing: the timer isn't allowed to put zips in patches/ until you install its new file, so until then they'd wait. Do that with: sudo install -m 644 host/$unit $units/ && sudo systemctl daemon-reload"
}

forget_zips() {
  rm -f "${zips:?}/stuck.txt"
  [ ! -d "$zips/in" ] || find "$zips/in" -mindepth 1 -maxdepth 1 -type f -delete
}

zips_command() {
  local address made=no
  case "$1" in
    "")
      zips_words
      [ ! -f "$look/new-zips-key.txt" ] || say "The zips key is still written in look/new-zips-key.txt. Once it's in Claude, delete it: rm look/new-zips-key.txt"
      ;;
    on)
      [ "$(id -u)" -ne 0 ] || stop "Run this as yourself, not with sudo."
      is_on || stop "Claude's page is off, and zips come in through it. Turn it on first: bash host/look.sh on"
      mkdir -p patches || stop "Couldn't make patches/."
      if ! zips_on; then
        forget_zips
        new_key zips- || stop "Couldn't make the zips key."
        made=yes
      fi
      if ! start_both --force-recreate || ! gather; then
        [ "$made" = yes ] || stop "The page couldn't be made again. Zips are still on, as they were. What went wrong is above."
        rm -f "${look:?}/key/zips-sha256" "${look:?}/new-zips-key.txt"
        start_both --force-recreate > /dev/null 2>&1
        stop "It didn't start, so zips are off again. What went wrong is above."
      fi
      read -r _ address _ < <(tunnel_state) || true
      [ "${address:--}" != - ] || address="(run bash host/look.sh for the name)"
      say "On. Claude can now put a finished zip in patches/, and do nothing else there. You still start every apply. Its address is https://$address/zips"
      [ ! -f "$look/new-zips-key.txt" ] || say "Its own key is in look/new-zips-key.txt. In Claude, add another connector with that address and that key, and never paste the key into a chat. Then delete the file: rm look/new-zips-key.txt"
      say "Chats in the cloud also have to be allowed to reach $address: README, \"Zips from Claude\"."
      unit_words
      ;;
    off)
      [ "$(id -u)" -ne 0 ] || stop "Run this as yourself, not with sudo."
      rm -f "${look:?}/key/zips-sha256" "${look:?}/new-zips-key.txt"
      if [ -d "$look" ]; then exec 8> "$look/.lock" && flock -w "$off_waits" 8; fi
      forget_zips
      exec 8>&-
      if is_on && ! start_both --force-recreate; then stop "Its key is gone, so no zip can come in, but the page didn't start again. Try: bash host/look.sh on"; fi
      say "Off. Its key has stopped working, and any zip still waiting to be checked is deleted. Zips already in patches/ are left alone: bash host/patches.sh list says which came this way."
      ;;
    key)
      [ "$(id -u)" -ne 0 ] || stop "Run this as yourself, not with sudo."
      zips_on || stop "Zips are off, so there's no key to change. Turn them on with: bash host/look.sh zips on"
      new_key zips- || stop "Couldn't make a new key."
      exec 8> "$look/.lock" && flock -w "$off_waits" 8
      forget_zips
      exec 8>&-
      say "A new zips key is made, the old one has stopped working, and any zip still waiting to be checked is deleted. It's in look/new-zips-key.txt. Paste it into the zips connector in Claude, then delete the file: rm look/new-zips-key.txt"
      ;;
    *) usage ;;
  esac
}

[ $# -le 2 ] || usage
case "${1:-status}" in
  status) [ $# -le 1 ] || usage; status ;;
  on) [ $# -eq 1 ] || usage; on ;;
  off) [ $# -eq 1 ] || usage; off ;;
  key) [ $# -eq 1 ] || usage; new_key || stop "Couldn't make a new key."; say "A new key is made, and the old one has stopped working."; key_words ;;
  gather) [ $# -eq 1 ] || [ "$2" = run ] || usage; gather "${2:-all}" ;;
  refresh) [ $# -eq 1 ] || usage; is_on || exit 0; start_both --force-recreate && gather || say "Claude's page couldn't be brought up to date, so it may be the one from before, or down. Everything else carries on. Try: bash host/look.sh on" ;;
  notes) notes_command "${2:-}" ;;
  zips) zips_command "${2:-}" ;;
  picture) picture_command "${2:-}" ;;
  *) usage ;;
esac
