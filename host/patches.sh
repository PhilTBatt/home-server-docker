#!/bin/bash

set -u

cd "$(dirname "$0")/.." || exit 1
root=$PWD
store=${PATCHES_DIR:-$root/patches}
data=${PATCHES_DATA:-$root/api/data/patches}
min_disk_mb=${PATCHES_MIN_DISK_MB:-1024}
min_mem_mb=${PATCHES_MIN_MEM_MB:-300}
state="$store/.state"
log="$data/log.jsonl"
numbers="$data/numbers.tsv"

usage() {
  echo "Usage: bash host/patches.sh [list | apply [--yes] | undo [--yes] | note \"words\" | stats | fit]" >&2
  exit 2
}

say() {
  printf '%s\n' "$*"
}

stop() {
  printf '%s\n' "$*" >&2
  exit 1
}

now() {
  date -u +%Y-%m-%dT%H:%M:%SZ
}

read_zip() {
  python3 -I - "$1" "$2" << 'PY'
import json, os, re, stat, sys, zipfile

path, dest = sys.argv[1], sys.argv[2]

def refuse(why):
    print("refused\t" + why)
    sys.exit(0)

name_ok = re.compile(r"^[a-z0-9][a-z0-9-]{0,59}$")
file_ok = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.patch$")
hex_ok = re.compile(r"^[0-9a-f]{40}$")
setting_ok = re.compile(r"^[A-Z][A-Z0-9_]{1,59}$")
parts = {"api", "jarvis", "mcp", "hub", "ears", "host", "compose", "docs"}

try:
    archive = zipfile.ZipFile(path)
except Exception:
    refuse("it isn't a zip file")
infos = archive.infolist()
if len(infos) > 400:
    refuse("it holds more than 400 files")
seen = set()
total = 0
for info in infos:
    name = info.filename
    if name in seen:
        refuse("it holds the same file name twice")
    seen.add(name)
    if "/" in name or "\\" in name or name in (".", "..") or name.startswith("."):
        refuse("it holds a file that isn't at its top level")
    if stat.S_ISLNK(info.external_attr >> 16) or info.is_dir():
        refuse("it holds a link or a folder")
    if name != "batch.json" and not file_ok.match(name):
        refuse("it holds something that isn't batch.json or a .patch file")
    total += info.file_size
    if total > 60 * 1024 * 1024:
        refuse("it unpacks to more than 60 MB")
if "batch.json" not in seen:
    refuse("it has no batch.json")
try:
    batch = json.loads(archive.read("batch.json").decode("utf-8"))
except Exception:
    refuse("its batch.json can't be read")
if not isinstance(batch, dict) or batch.get("format") != 1:
    refuse("its batch.json isn't format 1")
name = batch.get("name")
if not isinstance(name, str) or not name_ok.match(name):
    refuse("its name isn't lowercase letters, digits and dashes")
chat = batch.get("chat", "")
if not isinstance(chat, str) or len(chat) > 80 or re.search(r"[^ -~]", chat):
    refuse("its chat line isn't short plain text")
base = batch.get("base")
if not isinstance(base, dict) or not hex_ok.match(str(base.get("commit", ""))) or not hex_ok.match(str(base.get("tree", ""))):
    refuse("its base isn't a commit and a tree")
needs = batch.get("needs", [])
if not isinstance(needs, list) or any(not isinstance(one, str) or not name_ok.match(one) for one in needs) or len(needs) > 20:
    refuse("its needs aren't batch names")
records = batch.get("records", [])
if not isinstance(records, list) or any(not isinstance(one, str) or not name_ok.match(one) for one in records) or len(records) > 40 or len(set(records)) != len(records):
    refuse("its records aren't names")
patches = batch.get("patches")
if not isinstance(patches, list) or len(patches) == 0 or len(patches) > 200:
    refuse("it has no patches")
lines = [("name", name), ("chat", chat), ("base", base["commit"], base["tree"])]
lines += [("need", one) for one in needs]
lines += [("record", one) for one in records]
names = set()
files = set()
for patch in patches:
    if not isinstance(patch, dict):
        refuse("a patch isn't a set of fields")
    pname, pfile, subject, tree = patch.get("name"), patch.get("file"), patch.get("subject"), patch.get("tree")
    if not isinstance(pname, str) or not name_ok.match(pname) or pname in names:
        refuse("a patch's name isn't lowercase letters, digits and dashes, or is used twice")
    if not isinstance(pfile, str) or not file_ok.match(pfile) or pfile not in seen or pfile in files:
        refuse("a patch's file isn't in the zip, or is used twice")
    if not isinstance(subject, str) or not (3 <= len(subject) <= 300) or re.search(r"[^ -~]", subject) or re.match(r"^[0-9]+:", subject) or "@@" in subject or subject != subject.strip() or "  " in subject:
        refuse("a patch's subject isn't one plain line without a number")
    if not isinstance(tree, str) or not hex_ok.match(tree):
        refuse("a patch has no tree")
    touches = patch.get("touches", [])
    if not isinstance(touches, list) or any(one not in parts for one in touches):
        refuse("a patch touches a part this script doesn't know")
    settings = patch.get("settings", [])
    if not isinstance(settings, list) or any(not isinstance(one, str) or not setting_ok.match(one) for one in settings):
        refuse("a patch's settings aren't names")
    names.add(pname)
    files.add(pfile)
    lines.append(("patch", pname, pfile, tree, "yes" if patch.get("data") is True else "no", subject))
    lines += [("setting", one) for one in settings]
if files | {"batch.json"} != seen:
    refuse("it holds a .patch file its batch.json doesn't name")
os.makedirs(dest, exist_ok=True)
for one in sorted(files):
    with open(os.path.join(dest, one), "wb") as out:
        out.write(archive.read(one))
for line in lines:
    print("\t".join(line))
PY
}

declare -A batch_zip batch_dir batch_chat batch_base batch_base_tree batch_needs batch_records batch_patches batch_settings batch_why
declare -A patch_file patch_tree patch_data patch_subject
batches=()

load_batches() {
  batches=()
  [ -d "$store" ] || return 0
  local zip work line kind a b c d e name
  rm -rf "$store/.unpacked"
  mkdir -p "$store/.unpacked"
  while IFS= read -r zip; do
    work=$(mktemp -d "$store/.unpacked/XXXXXX") || stop "Couldn't make a folder to unpack into."
    name=""
    local refused="" needs="" records="" patches="" settings="" chat="" base="" base_tree=""
    local -A got_file=() got_tree=() got_data=() got_subject=()
    while IFS=$'\t' read -r kind a b c d e; do
      case "$kind" in
        refused) refused="$a" ;;
        name) name="$a" ;;
        chat) chat="$a" ;;
        base) base="$a"; base_tree="$b" ;;
        need) needs+="$a " ;;
        record) records+="$a " ;;
        setting) settings+="$a " ;;
        patch)
          patches+="$a "
          got_file["$a"]="$work/$b"
          got_tree["$a"]="$c"
          got_data["$a"]="$d"
          got_subject["$a"]="$e"
          ;;
      esac
    done < <(read_zip "$zip" "$work")
    if [ -n "$refused" ] || [ -z "$name" ]; then
      say "Left out: $(basename "$zip" | cat -v) isn't a batch this script can use (${refused:-it could not be read})."
      continue
    fi
    if [ -n "${batch_zip[$name]:-}" ]; then
      say "Left out: $(basename "$zip" | cat -v) has the same name as $(basename "${batch_zip[$name]}" | cat -v), $name. Delete the one you don't want."
      continue
    fi
    local got
    for got in "${!got_file[@]}"; do
      patch_file["$name/$got"]="${got_file[$got]}"
      patch_tree["$name/$got"]="${got_tree[$got]}"
      patch_data["$name/$got"]="${got_data[$got]}"
      patch_subject["$name/$got"]="${got_subject[$got]}"
    done
    batch_zip[$name]="$zip"
    batch_dir[$name]="$work"
    batch_chat[$name]="$chat"
    batch_base[$name]="$base"
    batch_base_tree[$name]="$base_tree"
    batch_needs[$name]="$needs"
    batch_records[$name]="$records"
    batch_patches[$name]="$patches"
    batch_settings[$name]="$settings"
    batches+=("$name")
  done < <(find "$store" -maxdepth 1 -type f -name '*.zip' -printf '%T@ %p\n' 2> /dev/null | LC_ALL=C sort -n | cut -d' ' -f2-)
}

subjects=""
all_subjects=""
load_subjects() {
  subjects=$(git -C "${1:-$root}" log --format=%s | awk '
    { line[NR] = $0 }
    END {
      for (i = NR; i >= 1; i--) {
        text = line[i]
        if (text ~ /^Revert "/ && text ~ /"$/) {
          inner = substr(text, 9, length(text) - 9)
          if (live[inner] > 0) live[inner]--
          continue
        }
        if (text ~ /^Reapply "/) continue
        live[text]++
        order[++count] = text
      }
      for (i = count; i >= 1; i--) if (live[order[i]] > 0) { live[order[i]]--; print order[i] }
    }')
  all_subjects=$(git -C "${1:-$root}" log --format=%s)
}

number_of() {
  awk -v want="$1" '{ at = index($0, ": "); if (at > 1 && substr($0, 1, at - 1) ~ /^[0-9]+$/ && substr($0, at + 2) == want) { print substr($0, 1, at - 1); exit } }' <<< "$subjects"
}

next_number() {
  awk '{ sub(/^Revert "/, ""); at = index($0, ":"); if (at > 1 && substr($0, 1, at - 1) ~ /^[0-9]+$/ && substr($0, 1, at - 1) + 0 > most) most = substr($0, 1, at - 1) + 0 } END { print most + 1 }' <<< "$all_subjects"
}

next_record() {
  local most
  most=$(git -C "$1" ls-files docs/decisions | sed -n 's|^docs/decisions/\([0-9][0-9][0-9][0-9]\)-.*|\1|p' | LC_ALL=C sort -n | tail -n 1)
  echo $((10#${most:-0} + 1))
}

batch_state() {
  local name="$1" patch in=0 all=0
  for patch in ${batch_patches[$name]}; do
    all=$((all + 1))
    [ -n "$(number_of "${patch_subject[$name/$patch]}")" ] && in=$((in + 1))
  done
  if [ "$in" -eq "$all" ]; then echo applied; elif [ "$in" -eq 0 ]; then echo waiting; else echo part; fi
}

batch_numbers() {
  local name="$1" patch first="" last="" number
  for patch in ${batch_patches[$name]}; do
    number=$(number_of "${patch_subject[$name/$patch]}")
    [ -n "$number" ] || continue
    [ -n "$first" ] || first=$number
    last=$number
  done
  if [ "$first" = "$last" ]; then echo "$first"; else echo "$first to $last"; fi
}

ordered=()
order_batches() {
  ordered=()
  local left=("${batches[@]}") next placed name need ok
  while [ ${#left[@]} -gt 0 ]; do
    next=()
    placed=no
    for name in "${left[@]}"; do
      [ -n "$name" ] || continue
      ok=yes
      for need in ${batch_needs[$name]}; do
        [[ " ${ordered[*]:-} " == *" $need "* ]] && continue
        [ -n "${batch_zip[$need]:-}" ] && ok=no
      done
      if [ "$ok" = yes ]; then
        ordered+=("$name")
        placed=yes
      else
        next+=("$name")
      fi
    done
    if [ "$placed" = no ]; then
      for name in "${next[@]}"; do [ -n "$name" ] && batch_why[$name]="it and another batch each need the other first"; done
      break
    fi
    left=("${next[@]:-}")
    [ -n "${left[0]:-}" ] || break
  done
}

missing_need() {
  local name="$1" need
  for need in ${batch_needs[$name]}; do
    [ -n "${batch_zip[$need]:-}" ] && continue
    awk -F'\t' -v want="$need" '$1 == want && $2 == "batch" { found = 1 } END { exit found ? 0 : 1 }' "$numbers" 2> /dev/null && continue
    echo "$need"
    return
  done
}

clean_up() {
  local trial
  for trial in "$store"/.trial.*; do
    [ -d "$trial" ] || continue
    git worktree remove --force "$trial" 2> /dev/null || rm -rf "$trial"
  done
  git worktree prune 2> /dev/null
  rm -rf "$store/.unpacked"
}

list() {
  mkdir -p "$store" 2> /dev/null
  if [ -d "$store" ]; then
    exec 9> "$store/.lock"
    if ! flock -n 9; then
      say "A run of this script is going, so the list would get in its way. Try again when it's finished."
      return 0
    fi
  fi
  load_batches
  load_subjects
  order_batches
  if [ ${#batches[@]} -eq 0 ]; then
    say "No batches are waiting in patches/."
  fi
  local name status missing
  for name in "${ordered[@]:-}"; do
    [ -n "$name" ] || continue
    status=$(batch_state "$name")
    missing=$(missing_need "$name")
    local count
    count=$(wc -w <<< "${batch_patches[$name]}")
    case "$status" in
      applied) say "In: $name ($count patches${batch_chat[$name]:+, from ${batch_chat[$name]}}), as $(batch_numbers "$name"). Its zip can go." ;;
      part) say "Part in: $name ($count patches): some of it is in git's history and some isn't. That needs a chat to look at: don't apply it." ;;
      waiting)
        if [ -n "$missing" ]; then say "Waiting, and can't go in yet: $name ($count patches) needs $missing first, which isn't here and isn't in."
        elif [ "$(git rev-parse 'HEAD^{tree}')" = "${batch_base_tree[$name]}" ]; then say "Waiting: $name ($count patches${batch_chat[$name]:+, from ${batch_chat[$name]}}). It fits as it is."
        else say "Waiting: $name ($count patches${batch_chat[$name]:+, from ${batch_chat[$name]}}). Something else has gone in since it was made, so it'll be built on top."
        fi
        ;;
    esac
  done
  for name in "${batches[@]:-}"; do
    [ -n "$name" ] && [ -n "${batch_why[$name]:-}" ] && say "Can't be ordered: $name (${batch_why[$name]})."
  done
  say "Next patch number: $(next_number). Last one in: $(git log --format=%s -1 | cut -c1-80)"
  if [ -s "$data/asked.txt" ]; then
    say "Asked for by voice, waiting for a chat to pick up:"
    sed 's/^/  /' "$data/asked.txt" | cat -v | head -n 30
  fi
  clean_up
}

guards() {
  git rev-parse --git-dir > /dev/null 2>&1 || stop "This isn't a git repo."
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    stop "You have uncommitted changes, so nothing was done. Commit them or put them back first: git status"
  fi
  mkdir -p "$store" || stop "Couldn't make patches/."
  exec 9> "$store/.lock"
  flock -n 9 || stop "Another run of this script is going, so nothing was done."
  local free mem
  free=$(df -Pm "$root" | awk 'NR == 2 { print $4 }')
  [ "${PATCHES_FREE_MB:-$free}" -ge "$min_disk_mb" ] || stop "Only ${PATCHES_FREE_MB:-$free} MB of disk is free and this needs $min_disk_mb, so nothing was done."
  mem=$(awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo 2> /dev/null)
  [ "${PATCHES_MEM_MB:-${mem:-$min_mem_mb}}" -ge "$min_mem_mb" ] || stop "Only ${PATCHES_MEM_MB:-$mem} MB of memory is free and this needs $min_mem_mb, so nothing was done."
}

record_line() {
  mkdir -p "$data" 2> /dev/null || return 0
  printf '%s\n' "$1" >> "$log" 2> /dev/null || true
}

suite_command() {
  sed -n '/^### Running the tests on the server/,$p' "$1/README.md" | grep -m 1 "^git ls-files -z $2 " | sed "s|source=\$PWD/|source=$root/|g"
}

run_suites() {
  local where="$1" changed="$2" part command out failed=""
  [ "${PATCHES_TESTS:-yes}" = yes ] || { say "Tests were skipped (PATCHES_TESTS=no)."; return 0; }
  for part in api ears mcp jarvis hub; do
    grep -q "^$part/" <<< "$changed" || continue
    command=$(suite_command "$where" "$part")
    if [ -z "$command" ]; then
      say "  $part: README has no test command for it, so it wasn't tested."
      failed+="$part "
      continue
    fi
    say "  Testing $part..."
    out=$(cd "$where" && bash -c "$command" 2>&1)
    if grep -q '^ℹ fail 0$' <<< "$out" && grep -q '^ℹ tests [1-9]' <<< "$out"; then
      say "  $part: $(grep '^ℹ tests' <<< "$out" | head -n 1 | sed 's/^ℹ //'), none failed."
    else
      say "  $part: failed."
      grep '^ℹ' <<< "$out" | head -n 6 | sed 's/^/    /'
      failed+="$part "
    fi
  done
  local test
  while IFS= read -r test; do
    [ -n "$test" ] && [ -f "$where/$test" ] || continue
    say "  Testing $test..."
    out=$(cd "$where" && bash "$test" 2>&1 | tail -n 1)
    if [[ "$out" == *" passed, 0 failed" ]]; then say "  $test: $out."; else say "  $test: failed ($out)."; failed+="$test "; fi
  done < <(grep '^host/' <<< "$changed" | sed -n 's|^\(host/[A-Za-z0-9-]*\)\(\.test\)\{0,1\}\.sh$|\1.test.sh|p' | LC_ALL=C sort -u)
  [ -z "$failed" ]
}

went_in=()
left_out=()
built_on=()
unsafe_undo=()
declare -A left_why
update_script=${PATCHES_UPDATE:-host/hub-update.sh}

leave_out() {
  left_why[$1]="$1: $2"
}

apply_batch() {
  local trial="$1" name="$2" patch file start moved=no how number record at
  start=$(git -C "$trial" rev-parse HEAD)
  if [ "$(git -C "$trial" rev-parse 'HEAD^{tree}')" = "${batch_base_tree[$name]}" ]; then
    for patch in ${batch_patches[$name]}; do
      file="${patch_file[$name/$patch]}"
      if ! git -C "$trial" apply --index "$file" 2> /dev/null || [ "$(git -C "$trial" write-tree)" != "${patch_tree[$name/$patch]}" ]; then
        git -C "$trial" reset -q --hard "$start"
        git -C "$trial" clean -qfd
        leave_out "$name" "its patch $patch doesn't give the files the chat tested, so the zip is damaged or was changed. Ask the chat that made it to send it again."
        return 1
      fi
    done
    git -C "$trial" reset -q --hard "$start"
    git -C "$trial" clean -qfd
  else
    moved=yes
  fi
  load_subjects "$trial"
  local first_number first_record
  first_number=$(next_number)
  first_record=$(next_record "$trial")
  local -A token
  at=0
  for patch in ${batch_patches[$name]}; do
    token["@@PATCH:$patch@@"]=$((first_number + at))
    at=$((at + 1))
  done
  at=0
  for record in ${batch_records[$name]}; do
    token["@@RECORD:$record@@"]=$(printf '%04d' $((first_record + at)))
    at=$((at + 1))
  done
  local kind key value
  while IFS=$'\t' read -r key kind value; do
    [ -n "$key" ] || continue
    [ "$kind" = patch ] && [ -z "${token[@@PATCH:$key@@]:-}" ] && token["@@PATCH:$key@@"]="$value"
    [ "$kind" = record ] && [ -z "${token[@@RECORD:$key@@]:-}" ] && token["@@RECORD:$key@@"]="$value"
  done < <(cat "$numbers" 2> /dev/null)
  for patch in ${batch_patches[$name]}; do
    file="${patch_file[$name/$patch]}"
    how="as it is"
    if ! git -C "$trial" apply --index "$file" 2> /dev/null; then
      how="built on"
      if ! git -C "$trial" apply --index --3way "$file" > /dev/null 2>&1 || [ -n "$(git -C "$trial" diff --name-only --diff-filter=U)" ]; then
        local clashed
        clashed=$(git -C "$trial" diff --name-only --diff-filter=U | head -n 5 | tr '\n' ' ')
        git -C "$trial" reset -q --hard "$start"
        git -C "$trial" clean -qfd
        leave_out "$name" "its patch $patch clashes with what's gone in since it was made${clashed:+ (in ${clashed% })}. Paste this line into a chat to have it rebuilt on $(git rev-parse --short HEAD)."
        return 1
      fi
    fi
    local changed_file target sed_args=() found
    while IFS= read -r changed_file; do
      [ -n "$changed_file" ] || continue
      target="$changed_file"
      for key in "${!token[@]}"; do target="${target//$key/${token[$key]}}"; done
      if [ "$target" != "$changed_file" ]; then
        git -C "$trial" mv -- "$changed_file" "$target" || { leave_out "$name" "couldn't rename a file for its number."; git -C "$trial" reset -q --hard "$start"; git -C "$trial" clean -qfd; return 1; }
      fi
      grep -qI '@@\(PATCH\|RECORD\):' "$trial/$target" 2> /dev/null || continue
      sed_args=()
      for key in "${!token[@]}"; do sed_args+=(-e "s/$key/${token[$key]}/g"); done
      sed -i "${sed_args[@]}" "$trial/$target"
      found=$(grep -o '@@\(PATCH\|RECORD\):[a-z0-9-]*@@' "$trial/$target" | head -n 1)
      if [ -n "$found" ]; then
        git -C "$trial" reset -q --hard "$start"
        git -C "$trial" clean -qfd
        leave_out "$name" "its patch $patch mentions $found, and nothing with that name has a number here. It needs the batch that holds it first."
        return 1
      fi
      git -C "$trial" add -- "$target"
    done < <(git -C "$trial" diff --cached --name-only --diff-filter=AM)
    number=${token[@@PATCH:$patch@@]}
    if git -C "$trial" diff --cached --quiet; then
      git -C "$trial" reset -q --hard "$start"
      git -C "$trial" clean -qfd
      leave_out "$name" "its patch $patch changes nothing here, so it may already be in under another name."
      return 1
    fi
    if ! git -C "$trial" commit -q -m "$number: ${patch_subject[$name/$patch]}" > /dev/null 2>&1; then
      git -C "$trial" reset -q --hard "$start"
      git -C "$trial" clean -qfd
      leave_out "$name" "git wouldn't commit its patch $patch. A commit hook may have refused it: try git commit by hand to see why."
      return 1
    fi
    [ "$how" = "built on" ] && moved=yes
    [ "${patch_data[$name/$patch]}" = yes ] && unsafe_undo+=("$number")
    pending_numbers+="$patch	patch	$number"$'\n'
  done
  for record in ${batch_records[$name]}; do pending_numbers+="$record	record	${token[@@RECORD:$record@@]}"$'\n'; done
  pending_numbers+="$name	batch	$first_number"$'\n'
  if [ "$moved" = yes ]; then built_on+=("$name"); fi
  went_in+=("$name")
  return 0
}

finish_live() {
  local before="$1" tip="$2" changed
  changed=$(git diff --name-only "$before" "$tip")
  printf 'building %s %s\n' "$before" "$tip" > "$state"
  if [ "${PATCHES_PUSH:-yes}" = yes ]; then
    say "Pushing to GitHub..."
    git push --quiet || say "The push didn't work. The patches are in here; push them yourself later with: git push"
  fi
  [ "${PATCHES_STOP_AFTER:-}" = push ] && exit 99
  say "Rebuilding what changed..."
  local was_running=no
  if command -v home-hub-jarvis > /dev/null 2>&1 && home-hub-jarvis status 2> /dev/null 9>&- | grep -q '^Jarvis is running'; then was_running=yes; fi
  if [ "$was_running" = yes ] && grep -qE '^(jarvis/package-lock\.json$|mcp/)' <<< "$changed"; then
    say "Stopping Jarvis while his packages and tools are rebuilt..."
    home-hub-jarvis stop 9>&-
    jarvis_stopped=yes
  fi
  if ! bash "$update_script" --since "$before" 9>&-; then
    return 1
  fi
  rm -f "$state"
  if [ "$was_running" = yes ] && grep -qE '^(jarvis/|mcp/|host/jarvis\.sh$|docker-compose|compose/)' <<< "$changed"; then
    say "Restarting Jarvis so he has the changes..."
    if home-hub-jarvis status 2> /dev/null 9>&- | grep -q '^Jarvis is running'; then home-hub-jarvis restart 9>&- || return 2; else home-hub-jarvis start 9>&- || return 2; fi
    jarvis_stopped=no
    say "Ears starts muted. Only you unmute it: bash host/ears.sh unmute"
  fi
  return 0
}

put_back() {
  local before="$1" tip="$2" why="$3"
  say
  say "$why So the patches are being taken back out, and the old version rebuilt."
  if ! git revert --no-edit "$before..$tip" > /dev/null 2>&1; then
    git revert --abort 2> /dev/null
    say "Git couldn't take them back out by itself. The patches are still in: this needs you or a chat to look at it. Nothing more was changed."
    rm -f "$state"
    return 1
  fi
  rm -f "$state"
  forget_numbers "$(git log --reverse --format=%s "$before..$tip" | head -n 1 | cut -d: -f1)" "$(git log --format=%s -1 "$tip" | cut -d: -f1)"
  [ "${PATCHES_PUSH:-yes}" = yes ] && { git push --quiet || say "The push didn't work. Push later with: git push"; }
  if bash "$update_script" --since "$tip" 9>&-; then
    say "The old version is running again. The patches and what took them out are both in git's history."
  else
    say "Rebuilding the old version failed too. Run it again yourself: bash host/hub-update.sh --since ${tip:0:7}"
  fi
  if [ "$jarvis_stopped" = yes ]; then
    say "Starting Jarvis again, as he was stopped for the rebuild..."
    home-hub-jarvis start 9>&- || say "He didn't start: home-hub-jarvis start"
    jarvis_stopped=no
  fi
  return 0
}

resume() {
  [ -f "$state" ] || return 0
  local phase before tip
  read -r phase before tip < "$state"
  if [ "$(git rev-parse HEAD)" = "$before" ]; then
    rm -f "$state"
    return 0
  fi
  if [ "$(git rev-parse HEAD)" = "$tip" ]; then
    say "The last run stopped after its patches went in and before the rebuild finished. Carrying on from the rebuild."
    local started
    started=$(date +%s)
    local first last result=ok
    first=$(git log --reverse --format=%s "$before..$tip" | head -n 1 | cut -d: -f1)
    last=$(git log --format=%s -1 "$tip" | cut -d: -f1)
    if [ -f "$store/.pending-numbers" ]; then
      mkdir -p "$data" 2> /dev/null && cat "$store/.pending-numbers" >> "$numbers" 2> /dev/null
      rm -f "$store/.pending-numbers"
    fi
    finish_live "$before" "$tip"
    case $? in
      0) say "Done: the rebuild finished. $first to $last are in and running." ;;
      1) if put_back "$before" "$tip" "The rebuild failed."; then result="put back"; else result="rebuild failed"; fi ;;
      *) say "Jarvis didn't restart. The hub has the changes. See why with: home-hub-jarvis attach"; result=jarvis ;;
    esac
    if [ "$result" != "put back" ] && [ -f "$store/.pending-zips" ]; then
      mkdir -p "$store/done"
      local zip
      while IFS= read -r zip; do [ -f "$store/$zip" ] && mv -f "$store/$zip" "$store/done/"; done < "$store/.pending-zips"
    fi
    rm -f "$store/.pending-zips"
    if [[ "$first" =~ ^[0-9]+$ ]] && [[ "$last" =~ ^[0-9]+$ ]]; then
      record_line "{\"at\":\"$(now)\",\"did\":\"apply\",\"result\":\"$result\",\"first\":$first,\"last\":$last,\"before\":\"$before\",\"tip\":\"$tip\",\"batches\":0,\"builtOn\":0,\"leftOut\":0,\"dataChanged\":0,\"resumed\":true,\"seconds\":$(($(date +%s) - started))}"
    fi
    clean_up
    [ "$result" = ok ]
    exit
  fi
  say "A run was stopped part way, and the repo isn't where it left it (it expected ${tip:0:7} or ${before:0:7}). Nothing was done. Look with: git log --oneline -5, then delete patches/.state when it's right."
  exit 1
}

pending_numbers=""
jarvis_stopped=no

forget_numbers() {
  [ -f "$numbers" ] || return 0
  local first="$1" last="$2" kept
  kept=$(awk -F'\t' -v first="$first" -v last="$last" '!(($2 == "patch" || $2 == "batch") && $3 + 0 >= first + 0 && $3 + 0 <= last + 0)' "$numbers") || return 0
  printf '%s\n' "$kept" | sed '/^$/d' > "$numbers"
}

outside_containers() {
  grep -E '^(host/|compose/|caddy/|\.claude/|\.github/|docker-compose|\.gitattributes$|\.gitignore$|\.mcp\.json$|CLAUDE\.md$|AGENTS\.md$)|(^|/)(Dockerfile[^/]*|\.dockerignore)$' <<< "$1" | grep -v '\.test\.' | head -n 40
}

apply() {
  local yes=no
  [ "${1:-}" = --yes ] && yes=yes
  guards
  resume
  clean_up
  load_batches
  load_subjects
  order_batches
  local name todo=() missing
  for name in "${ordered[@]:-}"; do
    [ -n "$name" ] || continue
    case "$(batch_state "$name")" in
      applied) say "Already in: $name, as $(batch_numbers "$name")." ;;
      part) left_out+=("$name: some of it is already in git's history and some isn't, which needs a chat to look at.") ;;
      waiting) todo+=("$name") ;;
    esac
  done
  if [ ${#todo[@]} -eq 0 ] && [ ${#left_out[@]} -eq 0 ]; then
    say "Nothing is waiting."
    clean_up
    return 0
  fi
  local started before trial tip
  started=$(date +%s)
  before=$(git rev-parse HEAD)
  trial=$(mktemp -d "$store/.trial.XXXXXX") || stop "Couldn't make a folder to try the batch in."
  rmdir "$trial"
  git worktree add --quiet --detach "$trial" HEAD || stop "Couldn't make a copy to try the batch in."
  say "Trying it in a throwaway copy first..."
  local progress=yes need blocked
  while [ "$progress" = yes ]; do
    progress=no
    for name in "${todo[@]:-}"; do
      [ -n "$name" ] || continue
      [[ " ${went_in[*]:-} " == *" $name "* ]] && continue
      missing=$(missing_need "$name")
      if [ -n "$missing" ]; then
        leave_out "$name" "it needs $missing first, which isn't here and isn't in."
        continue
      fi
      blocked=""
      for need in ${batch_needs[$name]}; do
        [ -n "${batch_zip[$need]:-}" ] && [[ " ${went_in[*]:-} " != *" $need "* ]] && [ "$(batch_state "$need")" != applied ] && blocked="$need"
      done
      if [ -n "$blocked" ]; then
        leave_out "$name" "it needs $blocked first, and that one was left out."
        continue
      fi
      load_subjects "$trial"
      if apply_batch "$trial" "$name"; then
        unset "left_why[$name]"
        progress=yes
      fi
    done
  done
  for name in "${todo[@]:-}"; do
    [ -n "$name" ] && [ -n "${left_why[$name]:-}" ] && left_out+=("${left_why[$name]}")
  done
  tip=$(git -C "$trial" rev-parse HEAD)
  if [ "$tip" = "$before" ]; then
    say "Nothing can go in:"
    printf '  %s\n' "${left_out[@]}"
    record_line "{\"at\":\"$(now)\",\"did\":\"apply\",\"result\":\"nothing fitted\",\"leftOut\":${#left_out[@]},\"seconds\":$(($(date +%s) - started))}"
    clean_up
    return 1
  fi
  local changed kept_out
  changed=$(git diff --name-only "$before" "$tip")
  kept_out=$(git diff --name-only --no-renames --diff-filter=A "$before" "$tip" | sed 's|^|./|' | git check-ignore --no-index --stdin 2> /dev/null | head -n 5 | tr '\n' ' ')
  if [ -n "$kept_out" ]; then
    say "Nothing was changed: these patches add a file that .gitignore keeps out of git, which would write over your own copy of it: $(cat -v <<< "${kept_out% }")"
    record_line "{\"at\":\"$(now)\",\"did\":\"apply\",\"result\":\"adds an ignored file\",\"seconds\":$(($(date +%s) - started))}"
    clean_up
    return 1
  fi
  say
  say "What would go in:"
  git --no-pager log --reverse --format='  %s' "$before..$tip" | cat -v
  for name in "${built_on[@]:-}"; do [ -n "$name" ] && say "Built on top, because something else went in first: $name. Its files aren't the exact ones its chat tested, so the tests below decide."; done
  if [ ${#left_out[@]} -gt 0 ]; then
    say "Left out:"
    printf '  %s\n' "${left_out[@]}"
  fi
  local wanted setting
  for name in "${went_in[@]}"; do
    for setting in ${batch_settings[$name]}; do
      grep -qsE "^[[:space:]]*(export[[:space:]]+)?$setting[[:space:]]*[=:]" api/.env jarvis/.env ears/.env .env || wanted+="$setting "
    done
  done
  [ -z "${wanted:-}" ] || say "Settings these patches use that aren't in any settings file yet (each stays off until you add it): ${wanted% }"
  if [ -f "$trial/host/settings-check.sh" ]; then
    if ! bash "$trial/host/settings-check.sh" files "$root/api/.env" "$root/jarvis/.env" "$root/ears/.env"; then
      say "A settings file has a line that would stop the hub or Jarvis starting (above), so nothing was changed. Fix it, then run this again."
      record_line "{\"at\":\"$(now)\",\"did\":\"apply\",\"result\":\"bad setting\",\"seconds\":$(($(date +%s) - started))}"
      clean_up
      return 1
    fi
  fi
  say "Testing what changed, in the copy:"
  if ! run_suites "$trial" "$changed"; then
    say "A test failed, so nothing was changed. Paste the lines above into a chat."
    record_line "{\"at\":\"$(now)\",\"did\":\"apply\",\"result\":\"tests failed\",\"seconds\":$(($(date +%s) - started))}"
    clean_up
    return 1
  fi
  if [ ${#unsafe_undo[@]} -gt 0 ]; then say "These change how saved data is written, so undo can't put their data back: ${unsafe_undo[*]}"; fi
  local outside
  outside=$(outside_containers "$changed")
  if [ -n "$outside" ]; then
    say "These files run outside the containers, or decide what runs, and their changes aren't shown here line by line. To read them first: git diff ${before:0:7} ${tip:0:7} -- <file>"
    sed 's/^/  /' <<< "$outside" | cat -v
  fi
  if [ "$yes" != yes ]; then
    local answer
    read -r -p "Put these in, rebuild and restart what changed? [y/N] " answer || answer=""
    if [ "$answer" != y ] && [ "$answer" != Y ]; then
      say "Stopped: nothing was changed."
      clean_up
      return 1
    fi
  fi
  printf '%s' "$pending_numbers" > "$store/.pending-numbers"
  : > "$store/.pending-zips"
  for name in "${went_in[@]}"; do basename "${batch_zip[$name]}" >> "$store/.pending-zips"; done
  printf 'merging %s %s\n' "$before" "$tip" > "$state"
  git merge --ff-only --no-overwrite-ignore --quiet "$tip" || { rm -f "$state" "$store/.pending-numbers" "$store/.pending-zips"; clean_up; stop "Couldn't move this repo on to the tried copy. Nothing was changed."; }
  printf 'building %s %s\n' "$before" "$tip" > "$state"
  mkdir -p "$data" 2> /dev/null && printf '%s' "$pending_numbers" >> "$numbers" 2> /dev/null
  rm -f "$store/.pending-numbers"
  [ "${PATCHES_STOP_AFTER:-}" = merge ] && exit 99
  local first last result=ok
  first=$(git log --reverse --format=%s "$before..$tip" | head -n 1 | cut -d: -f1)
  last=$(git log --format=%s -1 "$tip" | cut -d: -f1)
  finish_live "$before" "$tip"
  case $? in
    0) ;;
    1) if put_back "$before" "$tip" "The rebuild failed, or the hub didn't come back."; then result="put back"; else result="rebuild failed"; fi ;;
    *) say "Jarvis didn't restart. The hub has the changes. See why with: home-hub-jarvis attach. To take the batch back out: bash host/patches.sh undo"; result="jarvis" ;;
  esac
  mkdir -p "$store/done"
  for name in "${went_in[@]}"; do [ "$result" = "put back" ] || mv -f "${batch_zip[$name]}" "$store/done/" 2> /dev/null; done
  rm -f "$store/.pending-zips"
  record_line "{\"at\":\"$(now)\",\"did\":\"apply\",\"result\":\"$result\",\"first\":$first,\"last\":$last,\"before\":\"$before\",\"tip\":\"$tip\",\"batches\":${#went_in[@]},\"builtOn\":${#built_on[@]},\"leftOut\":${#left_out[@]},\"dataChanged\":${#unsafe_undo[@]},\"seconds\":$(($(date +%s) - started))}"
  clean_up
  if [ "$result" = ok ]; then
    say
    say "Done: $first to $last are in and running. To take them back out: bash host/patches.sh undo"
  fi
  [ "$result" = ok ]
}

last_apply() {
  [ -f "$log" ] || return 1
  python3 -I - "$log" << 'PY'
import json, sys
last = None
undone = set()
for line in open(sys.argv[1], encoding="utf-8", errors="replace"):
    try:
        entry = json.loads(line)
    except Exception:
        continue
    if not isinstance(entry, dict):
        continue
    if entry.get("did") == "undo" and isinstance(entry.get("tip"), str):
        undone.add(entry["tip"])
    if entry.get("did") == "apply" and entry.get("result") in ("ok", "jarvis") and isinstance(entry.get("before"), str) and isinstance(entry.get("tip"), str):
        last = entry
import re
if last is None or last["tip"] in undone or not re.match(r"^[0-9a-f]{40}$", last["before"]) or not re.match(r"^[0-9a-f]{40}$", last["tip"]):
    sys.exit(1)
print(last["before"], last["tip"], int(last.get("first", 0)), int(last.get("last", 0)), int(last.get("dataChanged", 0)))
PY
}

undo() {
  local yes=no
  [ "${1:-}" = --yes ] && yes=yes
  guards
  resume
  local before tip first last data_changed
  read -r before tip first last data_changed < <(last_apply) || true
  if [ -z "${tip:-}" ]; then
    stop "There's no batch this script put in that hasn't been taken out already, so nothing was done."
  fi
  if ! git merge-base --is-ancestor "$tip" HEAD; then
    stop "The last batch ($first to $last) isn't in this repo's history any more, so nothing was done."
  fi
  say "This takes $first to $last back out with new commits that reverse them. History isn't rewritten."
  [ "$data_changed" -gt 0 ] && say "$data_changed of them changed how saved data is written. The code goes back, but data they already rewrote stays as it is."
  if [ "$yes" != yes ]; then
    local answer
    read -r -p "Take them out, rebuild and restart what changed? [y/N] " answer || answer=""
    if [ "$answer" != y ] && [ "$answer" != Y ]; then
      say "Stopped: nothing was changed."
      return 1
    fi
  fi
  local started here
  started=$(date +%s)
  here=$(git rev-parse HEAD)
  if ! git revert --no-edit "$before..$tip" > /dev/null 2>&1; then
    git revert --abort 2> /dev/null
    stop "Something that went in after this batch changes the same lines, so git couldn't take it out by itself. Nothing was changed."
  fi
  local now_at
  now_at=$(git rev-parse HEAD)
  forget_numbers "$first" "$last"
  finish_live "$here" "$now_at"
  local went=$?
  rm -f "$state"
  if [ "$went" -ne 1 ]; then
    [ "$went" -eq 0 ] || say "Jarvis didn't restart. See why with: home-hub-jarvis attach"
    record_line "{\"at\":\"$(now)\",\"did\":\"undo\",\"result\":\"ok\",\"first\":$first,\"last\":$last,\"tip\":\"$tip\",\"seconds\":$(($(date +%s) - started))}"
    say "Done: $first to $last are out."
  else
    record_line "{\"at\":\"$(now)\",\"did\":\"undo\",\"result\":\"rebuild failed\",\"first\":$first,\"last\":$last,\"tip\":\"$tip\",\"seconds\":$(($(date +%s) - started))}"
    stop "The code is back as it was, but the rebuild failed. Run it again: bash host/hub-update.sh --since ${here:0:7}"
  fi
}

note() {
  local words="$1"
  [ -n "$words" ] || usage
  [ -f "$log" ] || stop "Nothing has been applied by this script yet, so there's nothing to put a note on."
  python3 -I - "$log" "$words" "$(now)" << 'PY' >> "$log"
import json, sys
print(json.dumps({"at": sys.argv[3], "did": "note", "words": " ".join(sys.argv[2].split())[:500]}))
PY
  say "Noted on the last batch."
}

stats() {
  [ -f "$log" ] || { say "Nothing has been applied by this script yet."; return 0; }
  python3 -I - "$log" << 'PY'
import json, sys
applies = []
undos = 0
notes = []
for line in open(sys.argv[1], encoding="utf-8", errors="replace"):
    try:
        entry = json.loads(line)
    except Exception:
        continue
    if not isinstance(entry, dict):
        continue
    if entry.get("did") == "apply":
        applies.append(entry)
    elif entry.get("did") == "undo" and entry.get("result") == "ok":
        undos += 1
    elif entry.get("did") == "note" and isinstance(entry.get("words"), str):
        notes.append(entry["words"])
ok = [one for one in applies if one.get("result") == "ok"]
stopped = {}
for one in applies:
    if one.get("result") != "ok":
        stopped[str(one.get("result"))] = stopped.get(str(one.get("result")), 0) + 1
print(f"Runs: {len(applies)}. Went in first time: {len(ok)}. Taken back out: {undos}.")
if ok:
    seconds = sorted(int(one.get("seconds", 0)) for one in ok)
    print(f"Minutes for a run that went in: middle {seconds[len(seconds) // 2] / 60:.1f}, longest {seconds[-1] / 60:.1f}.")
    print(f"Batches built on top of something else by themselves: {sum(int(one.get('builtOn', 0)) for one in ok)}. Left out for a chat: {sum(int(one.get('leftOut', 0)) for one in applies)}.")
for why, count in sorted(stopped.items()):
    print(f"Stopped by {why}: {count}.")
print("December before this script, for comparison: four batches redone by hand and two outages in under three weeks.")
for words in notes[-10:]:
    print("Note: " + "".join(ch for ch in words if " " <= ch <= "~"))
PY
}

fit() {
  local found=0 file line
  for file in jarvis/whats-new.md .claude/rules/*.md; do
    [ -f "$file" ] || continue
    while IFS= read -r line; do
      [ -n "$line" ] || continue
      say "$file has the same line twice (two batches may each have added it): $(cut -c1-90 <<< "$line" | cat -v)"
      found=$((found + 1))
    done < <(grep -E '^- ' "$file" | LC_ALL=C sort | uniq -d | head -n 20)
  done
  local tokens
  tokens=$(git grep -lI -e '@@PATCH:[a-z0-9-]*@@' -e '@@RECORD:[a-z0-9-]*@@' -- . ':!host/patches.sh' ':!host/patches.test.sh' ':!docs/patches.md' ':!.claude/skills/hub-patches' ':!docs/decisions' ':!README.md' ':!.claude/rules' 2> /dev/null)
  if [ -n "$tokens" ]; then
    say "These files still hold a name where a number should be:"
    sed 's/^/  /' <<< "$tokens" | cat -v
    found=$((found + 1))
  fi
  local doubled
  doubled=$(git log --format=%s | sed -n 's/^\([0-9][0-9]*\): .*/\1/p' | LC_ALL=C sort -n | uniq -d | tr '\n' ' ')
  if [ -n "$doubled" ]; then
    say "These patch numbers are on more than one commit: ${doubled% }"
    found=$((found + 1))
  fi
  doubled=$(git ls-files docs/decisions | sed -n 's|^docs/decisions/\([0-9][0-9][0-9][0-9]\)-.*|\1|p' | LC_ALL=C sort | uniq -d | tr '\n' ' ')
  if [ -n "$doubled" ]; then
    say "These decision record numbers are on more than one file: ${doubled% }"
    found=$((found + 1))
  fi
  if [ -f host/settings-check.sh ]; then
    bash host/settings-check.sh files || found=$((found + 1))
  fi
  if [ "$found" -eq 0 ]; then
    say "Nothing out of line: no doubled lines, no name left where a number should be, no number used twice, and the settings files read cleanly."
    say "This is the first part of the fit check. Pages, phrases and tools lining up are still checked by the test suites."
    return 0
  fi
  return 1
}

case "${1:-list}" in
  list) [ $# -le 1 ] || usage; list ;;
  apply) [ $# -le 2 ] || usage; apply "${2:-}" ;;
  undo) [ $# -le 2 ] || usage; undo "${2:-}" ;;
  note) [ $# -eq 2 ] || usage; note "$2" ;;
  stats) [ $# -eq 1 ] || usage; stats ;;
  fit) [ $# -eq 1 ] || usage; fit ;;
  *) usage ;;
esac
