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
failures="$store/.failures"
last_run="$store/.last-run.txt"
last_report="$store/.last-report.txt"
outcome=""
resumed=no
pushed=yes
zips_out=()
run_began=0
run_before=""
writer=""
finished=no
on_terminal=no
[ -t 1 ] && on_terminal=yes
data_most=16777216
node_image=node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
doubled_long_ago=0020
most_fix_tries=3
fix_seconds=${PATCHES_FIX_SECONDS:-900}
most_fixes=${PATCHES_FIX_MOST:-9}
usual_of=5
first_still=${PATCHES_STILL_FIRST:-180}
then_still=${PATCHES_STILL_THEN:-120}

usage() {
  echo "Usage: bash host/patches.sh [list | apply [--yes] [--fix | --no-fix] | undo [--yes] | note \"words\" | stats | fit | asked [done] | check <zip>]" >&2
  exit 2
}

say() {
  printf '%s\n' "$*"
}

stop() {
  [ -n "$outcome" ] || outcome=refused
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
if archive.getinfo("batch.json").file_size > 1024 * 1024:
    refuse("its batch.json is over 1 MB")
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

check_zip() {
  local work got kind what
  work=$(mktemp -d) || stop "Couldn't make a folder to unpack into."
  got=$(read_zip "$1" "$work")
  rm -rf "${work:?}"
  IFS=$'\t' read -r kind what <<< "${got%%$'\n'*}"
  [ "$kind" = name ] || { say "${what:-it could not be read}"; return 1; }
  say "$what"
}

sent_by() {
  local who=""
  [ ! -s "$store/.delivered.tsv" ] || who=$(python3 -I "$root/host/zip-drop.py" sent "$store" "$1" 2> /dev/null)
  [ -z "$who" ] || say "  Claude sent its zip here by itself. Who it says it's from: $who"
}

declare -A batch_zip batch_dir batch_chat batch_base batch_base_tree batch_needs batch_records batch_patches batch_settings batch_why
declare -A patch_file patch_tree patch_data patch_subject
batches=()

zip_out() {
  local one
  say "Left out: $1"
  for one in "${zips_out[@]}"; do [ "$one" != "$1" ] || return 0; done
  zips_out+=("$1")
}

load_batches() {
  batches=()
  batch_zip=()
  [ -d "$store" ] || return 0
  local zip work line kind a b c d e name
  rm -rf "$store/.unpacked"
  mkdir -p "$store/.unpacked"
  while IFS= read -r zip; do
    if [ -n "${PATCHES_ZIPS:-}" ] && ! grep -qxF -- "$(sha256sum < "$zip" | cut -d' ' -f1) $(basename "$zip")" <<< "$PATCHES_ZIPS"; then
      zip_out "$(basename "$zip" | cat -v) came after you said yes on the phone, so it waits for the next time."
      continue
    fi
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
      zip_out "$(basename "$zip" | cat -v) isn't a batch this script can use (${refused:-it could not be read})."
      continue
    fi
    if [ -n "${batch_zip[$name]:-}" ]; then
      zip_out "$(basename "$zip" | cat -v) has the same name as $(basename "${batch_zip[$name]}" | cat -v), $name. Delete the one you don't want."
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
    plain_file read "$numbers" "$data_most" 2> /dev/null | awk -F'\t' -v want="$need" '$1 == want && $2 == "batch" { found = 1 } END { exit found ? 0 : 1 }' && continue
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
  rm -rf "$store/.unpacked" "$state.new" "$store/.steps" "$store/.steps.took"
}

unsaved() {
  git status --porcelain --untracked-files=no
}

jarvis_runs() {
  command -v home-hub-jarvis > /dev/null 2>&1 && home-hub-jarvis status 2> /dev/null 7>&- 8>&- 9>&- | grep -q '^Jarvis is running'
}

span() {
  git log --format=%s "$1..$2" 2> /dev/null | sed -n 's/^\(Revert "\)*\([0-9][0-9]*\): .*/\2/p' | LC_ALL=C sort -n | sed -n '1p;$p' | paste -sd' ' | grep . || echo 0 0
}

cut_here() {
  case "${PATCHES_STOP_AFTER:-}" in "$1" | "$job_did-$1") exit 99 ;; esac
}

save_job() {
  local text zip
  printf -v text '%s %s %s\ndid %s\nbatch %s %s %s %s %s\njarvis %s\n' "$job_phase" "$job_from" "$job_to" "$job_did" "$job_before" "$job_tip" "${job_first:-0}" "${job_last:-0}" "${job_data:-0}" "$job_jarvis"
  for zip in "${job_zips[@]}"; do text+="zip $zip"$'\n'; done
  [ -z "$job_numbers" ] || text+="$(sed '/^$/d; s/^/number /' <<< "$job_numbers")"$'\n'
  printf '%s' "$text" > "$state.new" && mv -f "$state.new" "$state"
}

read_job() {
  local key rest
  job_did=""
  job_jarvis=""
  job_zips=()
  job_numbers=""
  if [ ! -f "$state" ]; then
    read_old_job
    return
  fi
  {
    read -r job_phase job_from job_to
    while read -r key rest; do
      case "$key" in
        did) job_did=$rest ;;
        batch) read -r job_before job_tip job_first job_last job_data <<< "$rest" ;;
        jarvis) job_jarvis=$rest ;;
        zip) job_zips+=("$rest") ;;
        number) job_numbers+="$rest"$'\n' ;;
      esac
    done
  } < "$state"
  [ -n "$job_did" ] || read_old_job
}

read_old_job() {
  local name patch found=no pending="$store/.pending-zips" since="$state"
  [ -f "$state" ] || [ -s "$pending" ] || return 1
  if [ -f "$pending" ]; then
    since="$pending"
    mapfile -t job_zips < "$pending"
  fi
  job_data=0
  load_batches > /dev/null
  load_subjects
  for name in "${batches[@]:-}"; do
    [ -n "$name" ] && grep -qxF -- "$(basename "${batch_zip[$name]}")" "$pending" 2> /dev/null || continue
    [ "$(batch_state "$name")" != applied ] || found=yes
    for patch in ${batch_patches[$name]}; do
      [ "${patch_data[$name/$patch]}" != yes ] || job_data=$((job_data + 1))
    done
  done
  if [ ! -f "$state" ]; then
    [ "$found" = yes ] && git reflog -1 --format=%gs | grep -qE '^merge [0-9a-f]{40}: Fast-forward$' || return 1
    job_phase=building
    job_from=$(git rev-parse 'HEAD@{1}')
    job_to=$(git rev-parse HEAD)
  fi
  job_did=apply
  ! git log --format=%s -1 "$job_to" 2> /dev/null | grep -q '^Revert "' || job_did=back
  job_before="$job_from"
  job_tip="$job_to"
  read -r job_first job_last < <(span "$job_from" "$job_to")
  job_numbers=$(cat "$store/.pending-numbers" 2> /dev/null)
  [ ! "$HOME/.local/state/home-hub/jarvis-stop" -nt "$since" ] || job_jarvis=stopped
}

forget_job() {
  rm -f "$store/.pending-numbers" "$store/.pending-zips" "$state"
}

job_place() {
  if git merge-base --is-ancestor "$job_to" HEAD 2> /dev/null && ! git log --format=%s "$job_to..HEAD" | grep -q '^Revert "'; then echo moved
  elif [ "$job_phase" = merging ] && git merge-base --is-ancestor "$job_from" HEAD 2> /dev/null; then echo waiting
  else echo lost
  fi
}

job_names() {
  if [ "$job_first" = "$job_last" ]; then echo "Patch $job_first is"; else echo "$job_first to $job_last are"; fi
}

job_words() {
  if [ "$job_did" = apply ]; then say "$(job_names) in git, but what's running may still be what was there before that, or some of each."
  else say "$(job_names) out of git again, but what's running may still be what was there before that, or some of each."
  fi
}

lost_words() {
  say "A run was stopped part way, and the repo isn't where it left it (it expected ${job_to:0:7} in its history, with nothing reversed since). Look with: git log --oneline -5, then delete patches/.state when it's right."
}

unfinished() {
  local place
  read_job || return 1
  place=$(job_place)
  if [ "$place" = lost ]; then lost_words; return 0; fi
  if [ "$place" = waiting ]; then
    if [ -n "$(unsaved)" ]; then
      say "The last run stopped while it was moving the repo on, so some of the files git says are changed may be its doing, not yours. To set them all aside, yours too, where git keeps them: git stash -u. Then run this again."
      return 0
    fi
    [ "$job_did" = back ] || return 1
    job_did=apply
  fi
  say "The last run stopped before it had finished. $(job_words)"
  [ "$job_jarvis" != stopped ] || jarvis_runs || say "Jarvis is stopped until then."
  say "To carry on from where it got to: bash host/patches.sh apply"
}

refuse() {
  unfinished >&2
  stop "$1"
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
  local zip_words="Its zip can go."
  if unfinished; then zip_words="Leave its zip until that's finished."; fi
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
      applied) say "In: $name ($count patches${batch_chat[$name]:+, from ${batch_chat[$name]}}), as $(batch_numbers "$name"). $zip_words" ;;
      part) say "Part in: $name ($count patches): some of it is in git's history and some isn't. That needs a chat to look at: don't apply it." ;;
      waiting)
        if [ -n "$missing" ]; then say "Waiting, and can't go in yet: $name ($count patches) needs $missing first, which isn't here and isn't in."
        elif [ "$(git rev-parse 'HEAD^{tree}')" = "${batch_base_tree[$name]}" ]; then say "Waiting: $name ($count patches${batch_chat[$name]:+, from ${batch_chat[$name]}}). It fits as it is."
        else say "Waiting: $name ($count patches${batch_chat[$name]:+, from ${batch_chat[$name]}}). Something else has gone in since it was made, so it'll be built on top."
        fi
        sent_by "${batch_zip[$name]}"
        ;;
    esac
  done
  for name in "${batches[@]:-}"; do
    [ -n "$name" ] && [ -n "${batch_why[$name]:-}" ] && say "Can't be ordered: $name (${batch_why[$name]})."
  done
  say "Next patch number: $(next_number). Last one in: $(git log --format=%s -1 | cut -c1-80)"
  if [ -s "$data/asked.txt" ]; then asked; fi
  tell_hub
  clean_up
}

asked() {
  if [ "${1:-}" = done ]; then
    if [ ! -s "$data/asked.txt" ]; then say "Nothing has been asked for."; return 0; fi
    plain_file move "$data/asked.txt" asked-done.txt 2> /dev/null
    told "$data/asked.txt" && say "Cleared. The last lot is kept in api/data/patches/asked-done.txt until the next time."
    return
  fi
  if [ ! -s "$data/asked.txt" ]; then say "Nothing has been asked for."; return 0; fi
  plain_file read "$data/asked.txt" 0 2> /dev/null
  told "$data/asked.txt" || return 0
  say "Asked for by voice, waiting for a chat to pick up (once one has: bash host/patches.sh asked done):"
  plain_file read "$data/asked.txt" 16384 2> /dev/null | sed 's/^/  /' | cat -v | head -n 30
}

keep_run() {
  [ -f "$root/look/on" ] || return 0
  rm -f "$last_run.new" "$last_report.new"
  run_began=$(date +%s)
  run_before=$(git rev-parse HEAD 2> /dev/null)
  (umask 077 && printf 'patches.sh %s, started %s\n\n' "$doing" "$(now)" > "$last_run.new") 2> /dev/null || return 0
  exec 7>&1 8>&2
  exec > >(trap '' INT HUP TERM; exec tee -a "$last_run.new" 7>&- 8>&- 9>&-) 2>&1
  writer=$!
  trap run_kept EXIT
}

run_facts() {
  local name number one
  printf '%s\t%s\n' did "$doing" exit "$1" finished "$finished" how "$outcome" resumed "$resumed" began "$run_began" ended "$(date +%s)" waited "$waited" before "$run_before" after "$(git rev-parse HEAD 2> /dev/null)" first "$job_first" last "$job_last" data "$job_data" pushed "$pushed"
  [ ! -f "$state" ] || printf 'unfinished\tyes\n'
  for name in "${!took[@]}"; do
    number=${took[$name]}
    printf 'step\t%s\t%s\t%s\n' "$name" "$number" "$(step_words "$name")"
  done
  for one in "${went_in[@]}"; do printf 'in\t%s\n' "$one"; done
  [ "$doing" != apply ] || for one in "${zips_out[@]}"; do printf 'left\t%s\n' "$one"; done
  for one in "${left_out[@]}"; do printf 'left\t%s\n' "${one//$'\n'/ }"; done
  for one in "${built_on[@]}"; do printf 'built\t%s\n' "$one"; done
  for one in "${fixed[@]}"; do printf 'fixed\tyes\n'; done
}

keep_report() {
  local left older
  rm -f "$last_report.new"
  if [ -f "$root/host/look-words.py" ]; then
    (umask 077 && { head -n 1 "$last_run.new"; run_facts "$1" | timeout 30 python3 -I "$root/host/look-words.py" report "$last_run.new" "$failures"; } > "$last_report.new") 2> /dev/null || rm -f "$last_report.new"
  fi
  for ((left = 4; left >= 1; left--)); do
    if [ "$left" -eq 1 ]; then older=$last_report; else older="${last_report%.txt}-$left.txt"; fi
    [ ! -f "$older" ] || mv -f "$older" "${last_report%.txt}-$((left + 1)).txt"
  done
  [ ! -f "$last_report.new" ] || mv -f "$last_report.new" "$last_report"
}

run_kept() {
  local went=$? left=50 ending older
  ending="Ended $(now) with exit $went."
  [ "$finished" = yes ] || [ "$went" -ne 0 ] || ending="Cut off $(now), before it had finished."
  trap - EXIT
  exec 1>&7 2>&8 7>&- 8>&-
  while [ "$left" -gt 0 ] && kill -0 "$writer" 2> /dev/null; do
    sleep 0.1
    left=$((left - 1))
  done
  keep_report "$went"
  printf '\n%s\n' "$ending" >> "$last_run.new"
  for ((left = 4; left >= 1; left--)); do
    if [ "$left" -eq 1 ]; then older=$last_run; else older="${last_run%.txt}-$left.txt"; fi
    [ ! -f "$older" ] || mv -f "$older" "${last_run%.txt}-$((left + 1)).txt"
  done
  mv -f "$last_run.new" "$last_run"
  if [ -f "$root/host/look.sh" ]; then
    bash "$root/host/look.sh" gather run > /dev/null 2>&1 9>&- || printf '%s\n' "Claude's page couldn't be given this run, so it still shows the one before."
  elif [ -f "$root/look/on" ]; then
    rm -f "$root/look/on"
    if docker rm -f look-tunnel look > /dev/null 2>&1; then say "The script for Claude's page went with those patches, so the page is off now."
    else say "The script for Claude's page went with those patches, but the page couldn't be stopped, so it may still be on the internet. Stop it with: docker rm -f look-tunnel look"
    fi
  fi
  exit "$went"
}

guards() {
  git rev-parse --git-dir > /dev/null 2>&1 || stop "This isn't a git repo."
  mkdir -p "$store" || stop "Couldn't make patches/."
  exec 9> "$store/.lock"
  flock -n 9 || stop "Another run of this script is going, so nothing was done."
  keep_run
  [ -z "$(unsaved)" ] || refuse "You have uncommitted changes, so nothing was done. Commit them or put them back first: git status"
  local free mem
  free=$(df -Pm "$root" | awk 'NR == 2 { print $4 }')
  [ "${PATCHES_FREE_MB:-$free}" -ge "$min_disk_mb" ] || refuse "Only ${PATCHES_FREE_MB:-$free} MB of disk is free and this needs $min_disk_mb, so nothing was done."
  mem=$(awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo 2> /dev/null)
  [ "${PATCHES_MEM_MB:-${mem:-$min_mem_mb}}" -ge "$min_mem_mb" ] || refuse "Only ${PATCHES_MEM_MB:-$mem} MB of memory is free and this needs $min_mem_mb, so nothing was done."
}

plain_file() {
  python3 -I - "$@" << 'PY'
import errno, os, stat, sys
how, path = sys.argv[1], sys.argv[2]
folder, name = os.path.split(path)
try:
    where = os.open(folder or ".", os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
except OSError as error:
    sys.exit(4 if error.errno in (errno.ELOOP, errno.ENOTDIR) else 1)
def opened(file, flags):
    try:
        fd = os.open(file, flags | os.O_NOFOLLOW | os.O_NONBLOCK, 0o666, dir_fd=where)
    except OSError as error:
        sys.exit(3 if error.errno in (errno.ELOOP, errno.ENXIO, errno.EISDIR) else 1)
    if not stat.S_ISREG(os.fstat(fd).st_mode):
        os.close(fd)
        sys.exit(3)
    return fd
try:
    if how == "read":
        fd = opened(name, os.O_RDONLY)
        sys.stdout.buffer.write(os.read(fd, int(sys.argv[3])))
    elif how == "add":
        fd = opened(name, os.O_WRONLY | os.O_APPEND | os.O_CREAT)
        os.write(fd, os.fsencode(sys.argv[3]) + b"\n")
    elif how == "move":
        opened(name, os.O_RDONLY)
        os.rename(name, sys.argv[3], src_dir_fd=where, dst_dir_fd=where)
    else:
        spare = f".{name}.new"
        try:
            os.unlink(spare, dir_fd=where)
        except FileNotFoundError:
            pass
        fd = opened(spare, os.O_WRONLY | os.O_CREAT | os.O_EXCL)
        os.write(fd, os.fsencode(sys.argv[3]) + (b"\n" if sys.argv[3] else b""))
        os.rename(spare, name, src_dir_fd=where, dst_dir_fd=where)
except OSError:
    sys.exit(1)
PY
}

not_plain() {
  if [ "${2:-3}" = 4 ]; then
    say "${data#"$root"/} is a link, so nothing was read from it or written to it. Something other than this script put it there: look with ls -l $(dirname "${data#"$root"/}"), and put the folder back once you know why."
    return
  fi
  say "${1#"$root"/} is a link or something other than a plain file, so it was left alone. Something other than this script put it there: look with ls -l ${data#"$root"/}, and delete it once you know why."
}

told() {
  local status=$?
  [ "$status" -lt 3 ] || not_plain "$1" "$status"
  return "$status"
}

record_line() {
  mkdir -p "$data" 2> /dev/null || return 0
  plain_file add "$log" "$1" 2> /dev/null
  told "$log"
  return 0
}

declare -A usual longest took
plan=()
plan_at=0
step=""
step_began=0
waited=0
watcher=""

step_times() {
  python3 -I - "$usual_of" "$1" /dev/fd/3 3< <(plain_file read "$log" "$data_most" 2> /dev/null) << 'PY'
import json, re, sys

most, kind, names_kept = int(sys.argv[1]), sys.argv[2], 200
name_ok = re.compile(r"[a-z][A-Za-z0-9-]{1,79}")
times = {"apply": {}, "undo": {}}
for line in open(sys.argv[3], encoding="utf-8", errors="replace"):
    try:
        entry = json.loads(line)
    except Exception:
        continue
    steps = entry.get("steps") if isinstance(entry, dict) else None
    did = entry.get("did") if isinstance(entry, dict) else None
    if not isinstance(steps, dict) or did not in ("apply", "undo") or len(steps) > 100:
        continue
    for name, seconds in steps.items():
        if name_ok.fullmatch(name) and type(seconds) is int and 0 <= seconds <= 86400 and (name in times[did] or len(times[did]) < names_kept):
            times[did].setdefault(name, []).append(seconds)
other = "undo" if kind == "apply" else "apply"
for name in sorted(set(times["apply"]) | set(times["undo"])):
    kept = times[kind].get(name) or times[other][name]
    last = sorted(kept[-most:])
    print(name, last[len(last) // 2], max(kept), sep="\t")
PY
}

load_times() {
  local name middle most
  usual=()
  longest=()
  while IFS=$'\t' read -r name middle most; do
    [[ "$name" =~ ^[a-z][A-Za-z0-9-]+$ && "$middle" =~ ^[0-9]+$ && "$most" =~ ^[0-9]+$ ]] || continue
    usual[$name]=$middle
    longest[$name]=$most
  done < <([ ! -f "$log" ] || step_times "$1")
}

about() {
  if [ "$1" -lt 45 ]; then echo "under a minute"
  elif [ "$1" -lt 90 ]; then echo "about a minute"
  else echo "about $((($1 + 30) / 60)) minutes"
  fi
}

step_words() {
  case "$1" in
    copy) echo "trying it in a throwaway copy" ;;
    api-tests) echo "the API's tests" ;;
    ears-tests) echo "ears's tests" ;;
    mcp-tests) echo "the hub tools' tests" ;;
    jarvis-tests) echo "Jarvis's tests" ;;
    hub-tests) echo "the pages' tests" ;;
    host-*) echo "host/${1#host-}.test.sh" ;;
    fit) echo "whether everything still lines up" ;;
    push) echo "moving the repo on and pushing to GitHub" ;;
    rebuild) echo "rebuilding what changed" ;;
    hub-image) echo "building the hub" ;;
    designer-image) echo "building the designer" ;;
    blender-image) echo "building Blender" ;;
    robots-image) echo "building the robots' evolver" ;;
    hub-settings) echo "checking the settings in the new hub" ;;
    start) echo "starting what changed" ;;
    tools-packages) echo "the hub tools' packages" ;;
    tools-build) echo "building the hub tools Jarvis uses, and testing them" ;;
    claudes-page) echo "bringing Claude's page up to date" ;;
    tools-image) echo "building the hub tools for Claude Code" ;;
    jarvis-packages) echo "Jarvis's packages" ;;
    jarvis-check) echo "checking Jarvis's engine" ;;
    pages) echo "building the pages" ;;
    apps) echo "moving the ready-made apps to their new versions" ;;
    jarvis-start) echo "starting Jarvis" ;;
  esac
}

time_left() {
  local at sum=0 unknown=0 text
  for ((at = $1; at < ${#plan[@]}; at++)); do
    if [ -n "${usual[${plan[$at]}]:-}" ]; then sum=$((sum + usual[${plan[$at]}])); else unknown=$((unknown + 1)); fi
  done
  [ "$sum" -ge 45 ] || [ "$unknown" -eq 0 ] || return 0
  text=$(about "$sum")
  text=" ${text^}${2:-}"
  case "$unknown" in
    0) ;;
    1) text+=", not counting 1 step that hasn't been timed" ;;
    *) text+=", not counting $unknown steps that haven't been timed" ;;
  esac
  echo "$text."
}

step_line() {
  local at="$1" name="${plan[$1]}" next=$(($1 + 1)) text
  text="Step $next of ${#plan[@]}: $(step_words "$name")"
  if [ -n "${usual[$name]:-}" ]; then
    text+=", usually $(about "${usual[$name]}")."
    [ "$next" -eq ${#plan[@]} ] || text+=$(time_left "$at" " left")
  else
    text+=", not timed before."
    [ "$next" -eq ${#plan[@]} ] || text+=$(time_left "$next" " left after it")
  fi
  say "$text"
}

start_step() {
  local at
  step="$1"
  step_began=$(date +%s)
  for ((at = plan_at; at < ${#plan[@]}; at++)); do
    [ "${plan[$at]}" = "$1" ] || continue
    plan_at=$((at + 1))
    step_line "$at"
    return
  done
  [ -z "${2:-}" ] || say "$2"
}

end_step() {
  [ -z "$step" ] || [ "$job_did" = back ] || took[$step]=$(($(date +%s) - step_began))
  step=""
}

times_taken() {
  local name text=""
  for name in "${!took[@]}"; do text+="${text:+,}\"$name\":${took[$name]}"; done
  [ -z "$text" ] || printf '"steps":{%s},' "$text"
}

forget_early_keys() {
  local early
  [ ! -t 0 ] || IFS= read -r -s -t 0.2 -N 100000 early || true
}

still_going() {
  local parent=$$ nap="" at left usually="${usual[$step]:-}" words=""
  [ "$on_terminal" = yes ] || return 0
  at=$first_still
  if [ -n "$usually" ]; then
    words=", usually $(about "$usually")"
    [ "$at" -ge $((usually * 5 / 4 + 60)) ] || at=$((usually * 5 / 4 + 60))
  fi
  (
    trap 'kill $nap 2> /dev/null; exit' TERM INT HUP
    while :; do
      while left=$((step_began + at - $(date +%s))); [ "$left" -gt 0 ]; do
        sleep $((left < 5 ? left : 5)) &
        nap=$!
        wait "$nap"
        kill -0 "$parent" 2> /dev/null || exit
      done
      say "  Still going: $(about "$at") so far$words."
      at=$((at + then_still))
    done
  ) 9>&- &
  watcher=$!
}

settled() {
  [ -n "$watcher" ] || return 0
  { kill "$watcher" && wait "$watcher"; } 2> /dev/null
  watcher=""
}

host_tests() {
  local test
  while IFS= read -r test; do
    [ -n "$test" ] && [ -f "$1/$test" ] && echo "$test"
  done < <(grep '^host/' <<< "$2" | sed -n -E 's#^(host/[A-Za-z0-9-]+)(\.test)?\.(sh|mjs|py)$#\1.test.sh#p' | LC_ALL=C sort -u)
}

plan_tests() {
  local part test command same
  [ "${PATCHES_TESTS:-yes}" = yes ] || return 0
  for part in api ears mcp jarvis hub; do
    grep -q "^$part/" <<< "$2" || continue
    command=$(suite_command "$1" "$part")
    same=$(tests_get "$1" "$command") || same=""
    passed_already "$part" "$same" > /dev/null || plan+=("$part-tests")
  done
  while IFS= read -r test; do
    [ -z "$test" ] || plan+=("$(basename "$test" .test.sh | sed 's/^/host-/')")
  done < <(host_tests "$1" "$2")
  if [ -f "$1/host/fit.mjs" ]; then plan+=("fit"); fi
}

jarvis_changed() {
  grep -qE '^(jarvis/|mcp/|host/jarvis\.sh$|docker-compose|compose/)' <<< "$1"
}

plan_live() {
  local from="$1" to="$2" did="$3" name names changed
  changed=$(git diff --name-only --no-renames "$from" "$to")
  plan+=("push")
  if git show "$to:host/hub-update.sh" 2> /dev/null | grep -q '^  --steps)$' && names=$(bash "$update_script" --steps "$from" "$to" 2> /dev/null 9>&-); then
    while IFS= read -r name; do
      [ -z "$name" ] || [ -z "$(step_words "$name")" ] || plan+=("$name")
    done <<< "$names"
  else
    plan+=("rebuild")
  fi
  if jarvis_changed "$changed" && [ "$job_jarvis" != no ] && [ "$job_jarvis-$did" != yes-back ] && { [ "$job_jarvis" = stopped ] || jarvis_runs; }; then plan+=("jarvis-start"); fi
}

hand_over_steps() {
  rm -f "$store/.steps.took"
  while [ "$plan_at" -lt ${#plan[@]} ] && [ "${plan[$plan_at]}" != jarvis-start ]; do
    printf '%s\t%s\n' "${plan[$plan_at]}" "$(step_line "$plan_at")"
    plan_at=$((plan_at + 1))
  done > "$store/.steps"
  echo "$store/.steps"
}

keep_handed_over() {
  local name seconds
  while read -r name seconds; do
    [[ "$name" =~ ^[a-z][a-z-]+$ && "$seconds" =~ ^[0-9]+$ ]] || continue
    if [ "$name" = asking ]; then waited=$((waited + seconds))
    elif [ "$job_did" != back ]; then took[$name]=$((${took[$name]:-0} + seconds))
    fi
  done < <(cat "$store/.steps.took" 2> /dev/null)
}

none_timed() {
  local name
  for name in "${plan[@]}"; do [ -z "${usual[$name]:-}" ] || return 1; done
}

rest_words() {
  local count=$((${#plan[@]} - plan_at)) left
  left=$(time_left "$plan_at")
  if [ -z "$left" ]; then left=" Not enough of that has been timed to say how long."; fi
  say "Once you say yes there $([ "$count" -eq 1 ] && echo "is 1 step" || echo "are $count steps") to go.$left"
}

suite_command() {
  local line
  line=$(sed -n '/^### Running the tests on the server/,$p' "$1/README.md" | grep -m 1 "^git ls-files -z $2 " | sed "s|source=\$PWD/|source=$root/|g")
  line=${line//docker run --rm /docker run --rm --init }
  if [ ${#fixed[@]} -gt 0 ] && [[ "$line" != *"npm ci"* ]]; then line=${line//docker run --rm /docker run --rm --network none }; fi
  printf '%s' "$line"
}

whole_output() {
  sed -E "s/(npm ci[^&|>]*) > \/dev\/null 2>&1 &&/\1 2>\&1 \&\&/; s/ 2>&1 \| grep -E \"\^ℹ \([a-z|]+\)\"('?)$/ 2>\&1\1/" <<< "$1"
}

keep_failure() {
  (umask 077 && mkdir -p "$failures" && grep -v '^✔' <<< "$2" | tail -n 400 | tail -c 60000 > "$failures/${1//\//-}.txt")
}

where_failures() {
  local file
  [ -n "$(find "$1" -maxdepth 1 -name '*.txt' -print -quit 2> /dev/null)" ] || return 0
  say "What was printed is kept until the next apply. To read the end of it:"
  for file in "$1"/*.txt; do say "  tail -n 40 ${file#"$root"/}"; done
}

tests_get() {
  local where="$1" command="$2" image made folder given
  [[ "$command" == "git ls-files -z "*" | tar --null --no-recursion -T - -cf - | docker run "* ]] || return 1
  [[ ! "$command" =~ \ (-v|--volume|--volumes-from|--env-file|--tmpfs)|[,\"\'=]src= ]] || return 1
  [ "$(grep -o -e ' --mount' <<< "$command" | wc -l)" -eq "$(grep -oE 'source=[^,"]+' <<< "$command" | wc -l)" ] || return 1
  image=$(grep -oE ' node:[A-Za-z0-9.@:-]+ ' <<< "$command" | tr -d ' ')
  [[ -n "$image" && "$image" != *$'\n'* ]] || return 1
  made=$(docker image inspect -f '{{.Id}}' "$image" 2> /dev/null) && [ -n "$made" ] || return 1
  given=$(set -o pipefail; cd "$where" && bash -c "${command%%" | tar --null "*}" | tar --null --no-recursion -T - --mtime=@0 --owner=0 --group=0 --numeric-owner -cf - 2> /dev/null | sha256sum) || return 1
  while IFS= read -r folder; do
    [ -n "$folder" ] || continue
    [ -d "$folder" ] || return 1
    given+=$(set -o pipefail; find -H "$folder" -printf '%P %y %m %s %T@ %l\0' 2> /dev/null | LC_ALL=C sort -z | sha256sum) || return 1
  done < <(grep -oE 'source=[^,"]+' <<< "$command" | cut -d= -f2-)
  given+=$(sha256sum < "$root/host/patches.sh") || return 1
  printf '%s\n' "$command" "$made" "$given" | sha256sum | cut -d' ' -f1
}

passed_already() {
  local part="$1" same="$2" at name kept tests age
  [ -n "$same" ] || return 1
  while read -r at name kept tests; do
    [[ "$at" =~ ^[0-9]{1,12}$ && "$tests" =~ ^[0-9]{1,9}$ && "$name" = "$part" && "$kept" = "$same" ]] || continue
    age=$(($(date +%s) - at))
    [ "$age" -ge 0 ] && [ "$age" -lt 86400 ] || continue
    if [ "$age" -lt 5400 ]; then echo "$tests tests passed $(about "$age") ago"
    else echo "$tests tests passed about $(((age + 1800) / 3600)) hours ago"
    fi
    return
  done <<< "$earlier_passes"
  return 1
}

keep_pass() {
  local part="$1" same="$2" tests
  tests=$(sed -nE 's/^ℹ tests ([0-9]+)$/\1/p' <<< "$3" | head -n 1)
  [ -n "$same" ] && [ -n "$tests" ] && ! grep -q '^ℹ cancelled [1-9]' <<< "$3" || return 0
  {
    awk -v now="$(date +%s)" '$1 <= now && now - $1 < 86400' "$store/.passed" 2> /dev/null
    echo "$(date +%s) $part $same $tests"
  } > "$store/.passed.new" && mv -f "$store/.passed.new" "$store/.passed"
}

counted() {
  grep -q '^ℹ tests ' <<< "$1"
}

never_arrived() {
  local package
  package=$(sed -nE 's/.*Unable to resolve (@[a-z0-9-]+\/[a-z0-9-]+)\. .*/\1/p' <<< "$1" | head -n 1)
  if [ -n "$package" ]; then echo "$package"
  elif grep -qE '^npm error (network |code (E(CONN[A-Z]+|TIMEDOUT|SOCKETTIMEDOUT|NOTFOUND|AI_AGAIN|NETUNREACH|HOSTUNREACH|PIPE|INTEGRITY|429|5[0-9][0-9])|ERR_[A-Z_]+)$)' <<< "$1"; then
    package=$(sed -nE 's#^npm error .*https?://[^/ ]+/((@[a-z0-9._-]+/)?[a-z0-9._-]+)(/-/[^ ]*)?( .*)?$#\1#p' <<< "$1" | head -n 1)
    echo "${package:-one of the packages}"
  fi
}

run_suites() {
  local where="$1" changed="$2" part command out failed="" lost same already
  undelivered=""
  missing_here=""
  [ "${PATCHES_TESTS:-yes}" = yes ] || { say "Tests were skipped (PATCHES_TESTS=no)."; return 0; }
  trap 'trap - INT; settled; clean_up; echo; say "Stopped while the tests were running: nothing was changed."; exit 130' INT
  for part in api ears mcp jarvis hub; do
    grep -q "^$part/" <<< "$changed" || continue
    command=$(suite_command "$where" "$part")
    if [ -z "$command" ]; then
      say "  $part: README has no test command for it, so it wasn't tested."
      failed+="$part "
      continue
    fi
    same=$(tests_get "$where" "$command") || same=""
    if already=$(passed_already "$part" "$same"); then
      say "  $part: $already on exactly the same files and packages, so they aren't run again."
      continue
    fi
    start_step "$part-tests" "  Testing $part..."
    still_going
    out=$(cd "$where" && bash -c "$(whole_output "$command")" 2>&1 9>&-)
    if ! counted "$out" && ! grep -qE '^ *✖ |error TS[0-9]' <<< "$out"; then
      lost=$(never_arrived "$out")
      step=""
      say "  $part: it stopped $(grep -qE '^ *✔ ' <<< "$out" && echo "part way" || echo "before its tests began")${lost:+ ($lost never arrived)}, so that's being run once more..."
      out=$(cd "$where" && bash -c "$(whole_output "$command")" 2>&1 9>&-)
    fi
    settled
    lost=""
    counted "$out" || lost=$(never_arrived "$out")
    if grep -q '^ℹ fail 0$' <<< "$out" && grep -q '^ℹ tests [1-9]' <<< "$out" && ! grep -q '^ℹ cancelled [1-9]' <<< "$out"; then
      end_step
      say "  $part: $(grep '^ℹ tests' <<< "$out" | head -n 1 | sed 's/^ℹ //'), none failed."
      [ "$(tests_get "$where" "$command")" != "$same" ] || keep_pass "$part" "$same" "$out"
    elif [ -n "$lost" ] && [[ "$command" == *"npm ci "* ]]; then
      say "  $part: a download failed twice ($lost never arrived), so its tests didn't run."
      keep_failure "$part" "$out"
      [[ ", $undelivered, " == *", $lost, "* ]] || undelivered+="${undelivered:+, }$lost"
    elif [ -n "$lost" ]; then
      say "  $part: $lost is missing from $part/node_modules, where an earlier install left it out, so its tests couldn't start. Put it back with: docker run --rm -u node -v \"\$PWD/$part:/app\" -w /app $node_image npm ci"
      keep_failure "$part" "$out"
      missing_here+="$part "
    else
      say "  $part: failed$(counted "$out" || echo " before its tests were counted")."
      grep -E '^ℹ (tests|pass|fail|cancelled)' <<< "$out" | head -n 6 | sed 's/^/    /'
      grep -E '^ *✖ |error TS[0-9]' <<< "$out" | grep -vE '^✖ failing tests' | sed -E 's/^ *(✖ )?//' | LC_ALL=C sort -u | head -n 8 | cut -c1-200 | cat -v | sed 's/^/    failed: /'
      keep_failure "$part" "$out"
      failed+="$part "
    fi
  done
  local test
  while IFS= read -r test; do
    [ -n "$test" ] || continue
    start_step "host-$(basename "$test" .test.sh)" "  Testing $test..."
    still_going
    out=$(cd "$where" && unset "${!PATCHES_@}" && bash "$test" 2>&1 9>&- < /dev/null)
    settled
    if [[ "$(tail -n 1 <<< "$out")" == *" passed, 0 failed" ]]; then
      end_step
      say "  $test: $(tail -n 1 <<< "$out")."
    else
      say "  $test: failed ($(tail -n 1 <<< "$out"))."
      grep '^FAIL' <<< "$out" | head -n 8 | cut -c1-200 | cat -v | sed 's/^/    /'
      keep_failure "$test" "$out"
      failed+="$test "
    fi
  done < <(host_tests "$where" "$changed")
  if [ -f "$where/host/fit.mjs" ]; then
    local faults
    start_step fit
    still_going
    faults=$(new_faults "$where" 9>&-)
    settled
    if [ -z "$faults" ]; then
      end_step
      say "  Pages, phrases, settings and docs line up as well as they did before."
    else
      say "  These don't line up any more:"
      head -n 12 <<< "$faults" | cat -v | sed 's/^/    /'
      keep_failure "fit" "$faults"
      failed+="fit "
    fi
  fi
  trap - INT
  [ -z "$failed" ] || return 1
  [ -z "$undelivered$missing_here" ] || return 2
}

earlier_passes=""
went_in=()
part_in=()
left_out=()
built_on=()
unsafe_undo=()
fixed=()
fixing=no
fix_tries=0
fix_why=""
fix_changed=""
fix_answer=""
claude=""
undelivered=""
missing_here=""
interrupted=no
job_phase=""
job_did=""
job_from=""
job_to=""
job_before=""
job_tip=""
job_first=0
job_last=0
job_data=0
job_jarvis=""
job_zips=()
job_numbers=""
declare -A left_why left_kind set_aside
update_script=${PATCHES_UPDATE:-host/hub-update.sh}

not_for_claude() {
  grep -E '^(host/|compose/|caddy/|lab/|chores/|\.claude/|\.github/|docker-compose|\.git|\.mcp\.json$|CLAUDE\.md$|AGENTS\.md$)|(^|/)(Dockerfile[^/]*|\.dockerignore|\.npmrc|\.env[^/]*|package(-lock)?\.json|tsconfig[^/]*\.json)$' <<< "$1"
}

fix_ready() {
  [ "$fixing" = yes ] || return 1
  if [ "$fix_tries" -ge "$most_fixes" ]; then
    fixing=no
    say "Claude Code has had $fix_tries tries in this run, the most it gets, so what's left is for a chat."
    return 1
  fi
  [ -z "$claude" ] || return 0
  if ! claude=$(PATH="$HOME/.local/bin:$PATH" command -v claude) || [ -z "$claude" ]; then
    claude=""
    fixing=no
    say "Claude Code isn't installed for this user, so a clash is left for a chat."
    return 1
  fi
  if ! "$claude" --help 2> /dev/null 9>&- | grep -- '--restricted' > /dev/null; then
    claude=""
    fixing=no
    say "Claude Code here is too old to be kept inside one folder (it has no --restricted), so a clash is left for a chat. Update it with: claude update"
    return 1
  fi
}

ask_claude() {
  (cd "$1" && env -i HOME="$HOME" PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin" LANG=C.UTF-8 ${CLAUDE_CONFIG_DIR:+CLAUDE_CONFIG_DIR="$CLAUDE_CONFIG_DIR"} DISABLE_TELEMETRY=1 DISABLE_ERROR_REPORTING=1 DISABLE_AUTOUPDATER=1 ENABLE_CLAUDEAI_MCP_SERVERS=false timeout --foreground --kill-after=10 "$fix_seconds" "$claude" -p --restricted --tools "Read,Edit,Grep,Glob" --disallowedTools "mcp__*" --strict-mcp-config --setting-sources "" --settings '{"disableAllHooks":true,"permissions":{"blockReadsOutsideWorkingDirectories":true,"blockWritesOutsideWorkingDirectories":true}}' --disable-slash-commands --permission-mode acceptEdits --max-turns 80 --no-session-persistence --output-format text --system-prompt "$(cat "$root/host/patches-fix.md")" < "$2" > "$3" 2> /dev/null 9>&-)
}

listing() {
  (cd "$1" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum)
}

plain_values() {
  tr -d '\r' | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

holds_secret() {
  local secrets one
  secrets=$(sed -nE 's/^[[:space:]]*(export[[:space:]]+)?[A-Z0-9_]*(TOKEN|KEY|SECRET|PASSWORD|PASS|URL|TOPIC)[A-Z0-9_]*[[:space:]]*[=:][[:space:]]*//p' api/.env jarvis/.env ears/.env .env 2> /dev/null | plain_values | awk 'length > 12' | while IFS= read -r one; do grep -qF -- "$one" "$1" || printf '%s\n' "$one"; done)
  [ -n "$secrets" ] || return 1
  ! cmp -s "$1" "$2" && diff "$1" "$2" 2> /dev/null | sed -n 's/^> //p' | grep -qF -f <(printf '%s\n' "$secrets")
}

own_test_commands() {
  local line
  while IFS= read -r line; do
    grep -qxF -- "$line" README.md || { [ -n "${2:-}" ] && grep -qxF -- "+$line" "$2"; } || return 1
  done < <(grep '^git ls-files -z ' "$1")
}

let_claude_fix() {
  local trial="$1" allowed="$2" message="$3" patch_text="${4:-}" desk changed strange file
  fix_why=""
  desk=$(mktemp -d) || { fix_why="there was nowhere to work"; return 1; }
  mkdir "$desk/repo"
  git -C "$trial" ls-files -z | LC_ALL=C sort -zu | (cd "$trial" && tar --null --no-recursion --ignore-failed-read -T - -cf - 2> /dev/null) | tar -C "$desk/repo" -xf - 2> /dev/null
  rm -rf "$desk/repo/.claude/settings.json" "$desk/repo/.claude/skills" "$desk/repo/.mcp.json"
  find "$desk/repo" -type l -delete
  listing "$desk/repo" > "$desk/before"
  fix_tries=$((fix_tries + 1))
  trap 'rm -rf "$desk" "$message"; clean_up; echo; say "Stopped while Claude Code was working: nothing was changed."; exit 130' INT TERM HUP
  ask_claude "$desk/repo" "$message" "$desk/answer"
  local went=$?
  trap - INT TERM HUP
  if [ "$went" != 0 ]; then
    fix_why="Claude Code stopped before it had finished"
    rm -rf "$desk"
    return 1
  fi
  listing "$desk/repo" > "$desk/after"
  changed=$(LC_ALL=C comm -3 <(LC_ALL=C sort "$desk/before") <(LC_ALL=C sort "$desk/after") | sed -E 's/^\t?[0-9a-f]{64}  \.\///' | LC_ALL=C sort -u)
  fix_answer=$(head -c 4000 "$desk/answer" | tr '\n\t\r' '   ' | LC_ALL=C tr -cd ' -~' | sed -E 's/ +/ /g; s/^ //; s/ $//' | cut -c1-400)
  if [ -z "$changed" ]; then
    fix_why="it changed nothing${fix_answer:+ and said: $fix_answer}"
  elif strange=$(grep -vxF -f <(printf '%s\n' "$allowed") <<< "$changed") || [ -n "$(find "$desk/repo" ! -type f ! -type d -print -quit)" ]; then
    fix_why="it changed something it wasn't asked to${strange:+ ($(head -n 3 <<< "$strange" | tr '\n' ' ' | cat -v))}"
  fi
  while [ -z "$fix_why" ] && IFS= read -r file; do
    if [ ! -f "$desk/repo/$file" ] || [ "$(stat -c %s -- "$desk/repo/$file")" -gt 4194304 ]; then fix_why="$file was taken away or is far too big now"
    elif grep -qE '^(<<<<<<< |>>>>>>> |\|\|\|\|\|\|\| )' "$desk/repo/$file"; then fix_why="a conflict is still marked in $file"
    elif [ "$file" = README.md ] && ! own_test_commands "$desk/repo/README.md" "$patch_text"; then fix_why="it changed a test command in README.md"
    elif holds_secret "$trial/$file" "$desk/repo/$file"; then fix_why="something from a settings file turned up in $file"
    fi
  done <<< "$changed"
  if [ -z "$fix_why" ]; then
    while IFS= read -r file; do cp --no-preserve=mode -- "$desk/repo/$file" "$trial/$file"; done <<< "$changed"
    fix_changed="$changed"
  fi
  rm -rf "$desk"
  [ -z "$fix_why" ]
}

fix_clash() {
  local trial="$1" name="$2" patch="$3" file="$4" clashed="$5" one at message
  [ "$fix_now" = yes ] && fix_ready || return 1
  if [ -n "$(not_for_claude "$clashed")" ]; then
    say "  $name: the clash is in a file that runs outside the containers or decides what runs, so Claude Code isn't given it."
    return 1
  fi
  while IFS= read -r one; do
    grep -q '^<<<<<<< ' "$trial/$one" 2> /dev/null || return 1
  done <<< "$clashed"
  message=$(mktemp) || return 1
  for ((at = 1; at <= most_fix_tries; at++)); do
    fix_ready || break
    say "  $name: its patch $patch clashes in $(tr '\n' ' ' <<< "$clashed")- Claude Code is fitting them together in a copy, on your plan (try $at of $most_fix_tries, up to $((fix_seconds / 60)) minutes)..."
    {
      printf 'Two batches clash. The new patch is called "%s", and its one-line description is in the description tags. Git marked the conflicts in these files, and these are the only files you may change:\n' "$patch"
      sed 's/^/- /' <<< "$clashed"
      [ -z "$fix_why" ] || [ "$at" -eq 1 ] || printf '\nThe last try was thrown away because %s. Start again from the files as they are.\n' "$fix_why"
      printf '\n<description>\n%s\n</description>\n\n<patch>\n' "${patch_subject[$name/$patch]}"
      head -c 200000 "$file"
      printf '\n</patch>\n'
    } > "$message"
    if let_claude_fix "$trial" "$clashed" "$message" "$file"; then
      local left=no
      while IFS= read -r one; do grep -q '^<<<<<<< ' "$trial/$one" && left=yes; done <<< "$clashed"
      if [ "$left" = no ]; then
        rm -f "$message"
        while IFS= read -r one; do git -C "$trial" add -- "$one"; done <<< "$clashed"
        return 0
      fi
      fix_why="a conflict is still marked in one of them"
    fi
    say "  That try was thrown away: $fix_why."
  done
  rm -f "$message"
  return 1
}

fix_tests() {
  local trial="$1" before="$2" allowed message number
  fix_ready || return 1
  allowed=$(git -C "$trial" diff --name-only --diff-filter=AM "$before" HEAD)
  allowed=$(grep -vxF -f <(not_for_claude "$allowed"; echo README.md) <<< "$allowed")
  [ -n "$allowed" ] || return 1
  message=$(mktemp) || return 1
  {
    printf 'These patches went on one after another without a clash, but a test fails now that they are together. These are the only files you may change:\n'
    sed 's/^/- /' <<< "$allowed"
    [ -z "$fix_why" ] || printf '\nThe last try was thrown away because %s.\n' "$fix_why"
    printf '\nWhat went in, oldest first:\n<patches>\n'
    git -C "$trial" log --reverse --format=%s "$before..HEAD"
    printf '</patches>\n\nWhat the failing tests printed:\n<output>\n'
    cat "$failures"/*.txt 2> /dev/null | head -c 150000
    printf '\n</output>\n'
  } > "$message"
  if ! let_claude_fix "$trial" "$allowed" "$message"; then
    rm -f "$message"
    say "  That try was thrown away: $fix_why."
    return 1
  fi
  rm -f "$message"
  load_subjects "$trial"
  number=$(next_number)
  git -C "$trial" add -A
  git -C "$trial" commit -q -m "$number: Claude Code fits the new patches to what went in before them" > /dev/null 2>&1 || return 1
  fixed+=("$(git -C "$trial" rev-parse --short HEAD)|the failing tests|$(tr '\n' ' ' <<< "$fix_changed")|$fix_answer")
}

leave_out() {
  left_why[$1]="$1: $2"
  left_kind[$1]="$3"
}

tell_hub() {
  local name why before patch lines="" about=""
  mkdir -p "$data" 2> /dev/null || return 0
  load_subjects
  before=$(plain_file read "$data/waiting.json" 65536 2> /dev/null)
  [ "$(sed -n 's/.*"head":"\([0-9a-f]*\)".*/\1/p' <<< "$before")" = "$(git rev-parse HEAD)" ] || before=""
  for name in "${batches[@]:-}"; do
    [ -n "$name" ] && [ -f "${batch_zip[$name]:-}" ] || continue
    case "$(batch_state "$name")" in
      applied) continue ;;
      part) why="part in" ;;
      *)
        why=$(sed -n "s/.*{\"name\":\"$name\",\"patches\":[0-9]*,\"why\":\"\(clashes\|fails a test\)\"}.*/\1/p" <<< "$before")
        if [ -n "${left_kind[$name]:-}" ]; then why="${left_kind[$name]}"
        elif [ -n "$why" ] && ! [ "${batch_zip[$name]}" -nt "$data/waiting.json" ]; then :
        elif [ -n "$(missing_need "$name")" ] || [ -n "${batch_why[$name]:-}" ]; then why="needs another"
        elif [ "$(git rev-parse 'HEAD^{tree}')" = "${batch_base_tree[$name]}" ]; then why="ready"
        else why="builds on"
        fi
        ;;
    esac
    lines+="${lines:+,}{\"name\":\"$name\",\"patches\":$(wc -w <<< "${batch_patches[$name]}"),\"why\":\"$why\"}"
    for patch in ${batch_patches[$name]}; do about+="$name"$'\t'"${patch_subject[$name/$patch]}"$'\n'; done
  done
  plain_file whole "$data/waiting.json" "$(printf '{"at":"%s","head":"%s","next":%s,"waiting":[%s]}' "$(now)" "$(git rev-parse HEAD)" "$(next_number)" "$lines")" 2> /dev/null
  told "$data/waiting.json" || true
  plain_file whole "$data/subjects.tsv" "${about%$'\n'}" 2> /dev/null
  told "$data/subjects.tsv" || true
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
        leave_out "$name" "its patch $patch doesn't give the files the chat tested, so the zip is damaged or was changed. Ask the chat that made it to send it again." "damaged"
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
  local kind key value given="" saves=() mended=()
  while IFS=$'\t' read -r key kind value; do
    [[ "$key" =~ ^[a-z0-9][a-z0-9-]*$ ]] && [[ "$value" =~ ^[0-9]+$ ]] || continue
    [ "$kind" = patch ] && [ -z "${token[@@PATCH:$key@@]:-}" ] && token["@@PATCH:$key@@"]="$value"
    [ "$kind" = record ] && [ -z "${token[@@RECORD:$key@@]:-}" ] && token["@@RECORD:$key@@"]="$value"
  done < <({ plain_file read "$numbers" "$data_most" 2> /dev/null; echo; } | tac)
  local sed_args=()
  for key in "${!token[@]}"; do sed_args+=(-e "s/$key/${token[$key]}/g"); done
  for patch in ${batch_patches[$name]}; do
    file="${patch_file[$name/$patch]}"
    how="as it is"
    if ! git -C "$trial" apply --index "$file" 2> /dev/null && ! sed "${sed_args[@]}" "$file" | git -C "$trial" apply --index - 2> /dev/null; then
      how="built on"
      if ! git -C "$trial" apply --index --3way "$file" > /dev/null 2>&1 || [ -n "$(git -C "$trial" diff --name-only --diff-filter=U)" ]; then
        local clashed
        clashed=$(git -C "$trial" diff --name-only --diff-filter=U)
        if [ -n "$clashed" ] && fix_clash "$trial" "$name" "$patch" "$file" "$clashed"; then
          how="fixed"
        else
          clashed=$(head -n 5 <<< "$clashed" | tr '\n' ' ')
          git -C "$trial" reset -q --hard "$start"
          git -C "$trial" clean -qfd
          leave_out "$name" "its patch $patch clashes with what's gone in since it was made${clashed:+ (in ${clashed% })}. Paste this line into a chat to have it rebuilt on $(git rev-parse --short HEAD)." "clashes"
          return 1
        fi
      fi
    fi
    local was changed_file target found
    while IFS=$'\t' read -r _ was changed_file; do
      [ -n "$was" ] || continue
      changed_file="${changed_file:-$was}"
      target="$changed_file"
      for key in "${!token[@]}"; do target="${target//$key/${token[$key]}}"; done
      if [ "$target" != "$changed_file" ]; then
        git -C "$trial" mv -- "$changed_file" "$target" || { leave_out "$name" "couldn't rename a file for its number." "damaged"; git -C "$trial" reset -q --hard "$start"; git -C "$trial" clean -qfd; return 1; }
      fi
      grep -qI '@@\(PATCH\|RECORD\):' "$trial/$target" 2> /dev/null || continue
      sed -i "${sed_args[@]}" "$trial/$target"
      found=$(grep -o '@@\(PATCH\|RECORD\):[a-z0-9-]*@@' "$trial/$target" | grep -vxF -f <(git -C "$trial" show "HEAD:$was" 2> /dev/null | grep -o '@@\(PATCH\|RECORD\):[a-z0-9-]*@@') | head -n 1)
      if [ -n "$found" ]; then
        git -C "$trial" reset -q --hard "$start"
        git -C "$trial" clean -qfd
        leave_out "$name" "its patch $patch mentions $found, and nothing with that name has a number here. It needs the batch that holds it first." "needs another"
        return 1
      fi
      git -C "$trial" add -- "$target"
    done < <(git -C "$trial" diff --cached --name-status -M --diff-filter=AMR)
    number=${token[@@PATCH:$patch@@]}
    if git -C "$trial" diff --cached --quiet; then
      git -C "$trial" reset -q --hard "$start"
      git -C "$trial" clean -qfd
      leave_out "$name" "its patch $patch changes nothing here, so it may already be in under another name." "damaged"
      return 1
    fi
    if ! git -C "$trial" commit -q -m "$number: ${patch_subject[$name/$patch]}" > /dev/null 2>&1; then
      git -C "$trial" reset -q --hard "$start"
      git -C "$trial" clean -qfd
      leave_out "$name" "git wouldn't commit its patch $patch. A commit hook may have refused it: try git commit by hand to see why." "damaged"
      return 1
    fi
    [ "$how" = "as it is" ] || moved=yes
    [ "$how" != fixed ] || mended+=("$(git -C "$trial" rev-parse --short HEAD)|$name, patch $patch|$(tr '\n' ' ' <<< "$fix_changed")|$fix_answer")
    [ "${patch_data[$name/$patch]}" = yes ] && saves+=("$number")
    given+="$patch	patch	$number"$'\n'
  done
  for record in ${batch_records[$name]}; do given+="$record	record	${token[@@RECORD:$record@@]}"$'\n'; done
  pending_numbers+="$given$name	batch	$first_number"$'\n'
  unsafe_undo+=("${saves[@]}")
  fixed+=("${mended[@]}")
  if [ "$moved" = yes ]; then built_on+=("$name"); fi
  went_in+=("$name")
  return 0
}

reversed() {
  local at one tree
  at=$(git rev-parse HEAD)
  for one in $(git rev-list "$1..$2"); do
    tree=$(git merge-tree --write-tree --no-messages --merge-base="$one" "$at" "$one^" 2> /dev/null) || return 1
    at=$(git commit-tree "$tree" -p "$at" -m "Revert \"$(git log --format=%s -1 "$one")\"" -m "This reverts commit $one.") || return 1
  done
  printf '%s\n' "$at"
}

move_on() {
  job_phase=merging
  job_did="$1"
  job_from="$2"
  job_to="$3"
  save_job || return 1
  cut_here state
  setsid --wait git merge --ff-only --no-overwrite-ignore --quiet "$job_to" < /dev/null || return 1
  cut_here merge
}

keep_numbers() {
  local line
  mkdir -p "$data" 2> /dev/null || return 0
  while IFS= read -r line; do
    [ -n "$line" ] && [ "$(plain_file read "$numbers" "$data_most" 2> /dev/null | grep -F -- "${line%$'\t'*}"$'\t' | awk -F'\t' -v name="${line%%$'\t'*}" '$1 == name' | tail -n 1)" != "$line" ] && { plain_file add "$numbers" "$line" 2> /dev/null; told "$numbers" || return 0; }
  done <<< "$job_numbers"
}

forget_numbers() {
  local kept gone number='s|^docs/decisions/\([0-9][0-9][0-9][0-9]\)-.*|\1|p'
  gone=$(git diff --name-only --no-renames --diff-filter=D "$job_from" HEAD -- docs/decisions | sed -n "$number" | grep -vxF -f <(git ls-files docs/decisions | sed -n "$number") | tr '\n' ' ')
  kept=$(plain_file read "$numbers" "$data_most" 2> /dev/null)
  told "$numbers" || return 0
  kept=$(awk -F'\t' -v first="$job_first" -v last="$job_last" -v gone=" $gone" '$0 != "" && !($2 == "record" && index(gone, " " $3 " ")) && !(($2 == "patch" || $2 == "batch") && $3 + 0 >= first + 0 && $3 + 0 <= last + 0)' <<< "$kept") || return 0
  plain_file whole "$numbers" "$kept" 2> /dev/null
  told "$numbers" || true
}

finish_live() {
  local changed lines=""
  changed=$(git diff --name-only --no-renames "$job_from" HEAD)
  if [ -z "$job_jarvis" ]; then
    job_jarvis=no
    if jarvis_runs; then job_jarvis=yes; fi
  elif [ "$job_jarvis" = no ] && jarvis_runs; then
    job_jarvis=again
  fi
  job_phase=building
  save_job
  if [ "$job_did" = apply ]; then keep_numbers; else forget_numbers; fi
  cut_here numbers
  [ "$interrupted" = no ] || return 1
  if [ "${PATCHES_PUSH:-yes}" = yes ]; then
    say "Pushing to GitHub..."
    pushed=yes
    git push --quiet || { step=""; pushed=no; say "The push didn't work. What's in here is right; push it yourself later with: git push"; }
  fi
  end_step
  cut_here push
  [ "$interrupted" = no ] || return 1
  [ -z "$(unsaved)" ] || return 3
  say "Rebuilding what changed..."
  if [ "$job_jarvis" != no ] && grep -qE '^(jarvis/package-lock\.json$|mcp/)' <<< "$changed" && jarvis_runs; then
    say "Stopping Jarvis while his packages and tools are rebuilt..."
    job_jarvis=stopped
    save_job
    home-hub-jarvis stop 7>&- 8>&- 9>&-
  fi
  cut_here stop
  [ "$interrupted" = no ] || return 1
  if [ "${plan[$plan_at]:-}" = rebuild ]; then start_step rebuild; else lines=$(hand_over_steps); fi
  if ! PATCHES_STEPS="$lines" bash "$update_script" --since "$job_from" 7>&- 8>&- 9>&-; then
    [ -z "$(unsaved)" ] || return 3
    return 1
  fi
  end_step
  keep_handed_over
  cut_here rebuild
  if [ "$job_jarvis" != no ] && [ "$job_jarvis-$job_did" != yes-back ] && jarvis_changed "$changed"; then
    while [ "$plan_at" -lt ${#plan[@]} ] && [ "${plan[$plan_at]}" != jarvis-start ]; do plan_at=$((plan_at + 1)); done
    start_step jarvis-start
    if jarvis_runs; then
      say "Restarting Jarvis so he has the changes..."
      home-hub-jarvis restart 7>&- 8>&- 9>&- || return 2
    else
      say "Starting Jarvis again..."
      home-hub-jarvis start 7>&- 8>&- 9>&- || return 2
    fi
    end_step
    job_jarvis=again
    save_job
    say "Ears starts muted. Only you unmute it: bash host/ears.sh unmute"
  fi
  cut_here jarvis
  return 0
}

plan_again() {
  plan=()
  plan_at=0
  plan_live "$@"
  start_step push
}

older_script_words() {
  [ -n "$(git diff --name-only --no-renames "$1" "$2" -- host/patches.sh)" ] && ! git show "$1:host/patches.sh" 2> /dev/null | grep -q '^read_job() {' || return 0
  say "This puts the older version of this script back too, and if this is cut off, the older one tells you wrong: its list says nothing about it. Run bash host/patches.sh apply to finish the rebuild, then home-hub-jarvis start. If that rebuild fails, it puts the patches back in. Otherwise it'll say patches called Revert are in and running, which means they're out. If its undo then offers the same patches again, say no."
}

put_back() {
  local why="The rebuild failed, or the hub didn't come back." out
  trap '' INT
  [ "$interrupted" = no ] || why="You stopped it."
  interrupted=no
  say
  say "$why So the patches are being taken back out, and the old version rebuilt."
  older_script_words "$job_before" "$job_tip"
  step=""
  if out=$(reversed "$job_before" "$job_tip") && { plan_again "$(git rev-parse HEAD)" "$out" back; true; } && move_on back "$(git rev-parse HEAD)" "$out"; then
    trap 'interrupted=yes' INT
    return 0
  fi
  job_phase=building
  job_did=apply
  job_from="$job_before"
  job_to="$job_tip"
  save_job
  trap 'interrupted=yes' INT
  say "Git couldn't take them back out by itself, so nothing more was changed. $(job_words) This needs you or a chat to look at it. Running this script's apply or undo again tries the rebuild again with them still in, without asking."
  return 1
}

finish_job() {
  local started="$1" more="$2" went result=ok finished=yes did=apply seconds
  finish_live
  went=$?
  if [ "$went" -eq 1 ] && [ "$job_did" = apply ]; then
    if put_back; then
      finish_live
      went=$?
    else
      went=4
    fi
  fi
  if [ "$job_jarvis" = stopped ] && [ "$went" -ne 0 ] && [ "$went" -ne 2 ] && ! jarvis_runs; then
    say "Starting Jarvis again, as he was stopped for the rebuild..."
    home-hub-jarvis start 7>&- 8>&- 9>&- || say "He didn't start: home-hub-jarvis start"
  fi
  if [ "$went" -eq 3 ]; then
    outcome=saved
    say "Stopped there: these have changes that aren't committed, and the rebuild won't run over them. They're as you left them:"
    unsaved | head -n 10 | cut -c4- | sed 's/^/  /' | cat -v
    say "$(job_words) Commit them or put them back, then carry on from the rebuild: bash host/patches.sh apply"
    return 1
  fi
  case "$job_did/$went" in
    apply/0) outcome=in ;;
    undo/0) outcome=out ;;
    back/0) outcome="put back" ;;
    back/2) outcome="back without jarvis" ;;
    */2) outcome=jarvis ;;
    *) outcome=half ;;
  esac
  phone_ended
  case "$job_did/$went" in
    apply/2) say "Jarvis didn't restart. The hub has the changes. See why with: home-hub-jarvis attach. To take the batch back out: bash host/patches.sh undo"; result=jarvis ;;
    apply/4) result="rebuild failed"; finished=no ;;
    back/1) result="put back"; finished=no ;;
    back/*) result="put back" ;;
    undo/1) result="rebuild failed"; finished=no ;;
  esac
  seconds=$(($(date +%s) - started - waited))
  [ "$job_did" != undo ] || did=undo
  if ! plain_file read "$log" "$data_most" 2> /dev/null | tail -n 1 | grep -q "\"did\":\"$did\",\"result\":\"$result\".*\"tip\":\"$job_tip\""; then
    if [ "$did" = undo ]; then record_line "{\"at\":\"$(now)\",\"did\":\"undo\",\"result\":\"$result\",\"first\":$job_first,\"last\":$job_last,\"tip\":\"$job_tip\",$(times_taken)\"seconds\":$seconds}"
    else record_line "{\"at\":\"$(now)\",\"did\":\"apply\",\"result\":\"$result\",\"first\":$job_first,\"last\":$job_last,\"before\":\"$job_before\",\"tip\":\"$job_tip\",$more\"dataChanged\":$job_data,$(times_taken)\"seconds\":$seconds}"
    fi
  fi
  cut_here log
  if [ "$finished" = no ]; then
    [ "$went" -ne 1 ] || say "$([ "$interrupted" = yes ] && echo "You stopped the rebuild." || echo "The rebuild failed.") $(job_words) Once what's above is put right, carry on from the rebuild: bash host/patches.sh apply"
    [ "$went" -ne 1 ] || say "Until then no other batch can go in. If it takes a new batch to put it right: rm patches/.state, then bash host/patches.sh apply, then bash host/hub-update.sh --since ${job_from:0:7} for whatever this one left half done."
    return 1
  fi
  if [ "$job_did" = apply ]; then
    local zip
    mkdir -p "$store/done"
    for zip in "${job_zips[@]}"; do [ -f "$store/$zip" ] && mv -f "$store/$zip" "$store/done/"; done
  fi
  forget_job
  case "$job_did/$went" in
    apply/0) say; say "Done: $(job_names) in and running. To take them back out: bash host/patches.sh undo" ;;
    back/*) say "The old version is running again. The patches and what took them out are both in git's history." ;;
    undo/*) say "Done: $(job_names) out." ;;
  esac
  [ "$went" -ne 2 ] || [ "$job_did" = apply ] || say "Jarvis didn't start, though. See why with: home-hub-jarvis attach"
  [ "$result" = ok ]
}

phone_line() {
  printf '%s\t%s\n' "$1" "${2//[$'\t\n']/ }"
}

phone_ended() {
  [ -z "${PATCHES_ASK:-}" ] || { phone_line outcome "$outcome"; phone_line did "$job_did"; phone_line first "$job_first"; phone_line last "$job_last"; } > "$PATCHES_ASK/ended"
}

phone_answer() {
  local before="$1" tip="$2" first="$3" last="$4" data_changed="$5" outside="${6:-}" one most="${PATCHES_ASK_MOST:-3600}" from=$SECONDS got=""
  rm -f "$PATCHES_ASK/answer" "$PATCHES_ASK/asking" "$PATCHES_ASK/.asking"
  {
    phone_line before "$before"
    phone_line tip "$tip"
    phone_line first "$first"
    phone_line last "$last"
    phone_line data "$data_changed"
    for one in "${went_in[@]}"; do phone_line in "$one"; done
    for one in "${left_out[@]}" "${zips_out[@]}"; do phone_line left "$one"; done
    for one in "${built_on[@]}"; do phone_line built "$one"; done
    while IFS= read -r one; do [ -z "$one" ] || phone_line outside "$one"; done <<< "$outside"
  } > "$PATCHES_ASK/.asking" && mv -f "$PATCHES_ASK/.asking" "$PATCHES_ASK/asking" || return 0
  while [ $((SECONDS - from)) -lt "$most" ] && [ -z "$got" ]; do
    [ ! -f "$PATCHES_ASK/answer" ] || got=$(head -c 100 "$PATCHES_ASK/answer")
    [ -n "$got" ] || sleep 1
  done
  rm -f "$PATCHES_ASK/asking"
  [ "$got" != "yes $tip" ] || echo y
}

resume() {
  local place
  read_job || { forget_job; return 0; }
  place=$(job_place)
  if [ "$place" = lost ]; then
    say "$(lost_words) Nothing was done."
    outcome=refused
    exit 1
  fi
  if [ "$place" = waiting ] && [ "$job_did" != back ]; then
    forget_job
    say "The last run stopped before it had changed anything."
    [ "${PATCHES_FINISH:-}" = yes ] || return 0
    outcome=nothing
    phone_ended
    clean_up
    exit 0
  fi
  if [ "$place" = waiting ]; then
    job_did=apply
    job_from="$job_before"
    job_to="$job_tip"
  fi
  [ -z "${PATCHES_ASK:-}" ] || [ "${PATCHES_FINISH:-}" = yes ] || stop "The last run never finished, and the phone wasn't asked about that, so nothing was done."
  trap 'interrupted=yes' INT
  resumed=yes
  say "The last run stopped before it had finished. $(job_words) Carrying on from the rebuild."
  if [ "$job_did" = undo ]; then load_times undo; else load_times apply; fi
  plan_again "$job_from" HEAD "$job_did"
  finish_job "$(date +%s)" '"batches":0,"builtOn":0,"leftOut":0,"resumed":true,'
  local went=$?
  load_batches > /dev/null
  order_batches
  tell_hub
  clean_up
  finished=yes
  exit "$went"
}

pending_numbers=""

outside_containers() {
  grep -E '^"?(host/|compose/|caddy/|chores/|\.github/|docker-compose)|^"?(.*/)?(\.claude/|(CLAUDE|AGENTS)(\.local)?\.md"?$|(Dockerfile[^/]*|\.dockerignore|\.gitattributes|\.gitignore|\.mcp\.json|([^/]*[-.])?compose([-.][^/]*)?\.ya?ml)"?$)' <<< "$1" | grep -vE '^host/[^/]*\.test\.(sh|mjs)$'
}

try_waiting() {
  local before="$1" started="$2"
  went_in=()
  built_on=()
  unsafe_undo=()
  fixed=()
  left_why=()
  left_kind=()
  left_out=("${part_in[@]}")
  pending_numbers=""
  trial=$(mktemp -d "$store/.trial.XXXXXX") || stop "Couldn't make a folder to try the batch in."
  rmdir "$trial"
  git worktree add --quiet --detach "$trial" HEAD || stop "Couldn't make a copy to try the batch in."
  plan=("copy")
  plan_at=1
  step=copy
  step_began=$(date +%s)
  say "Step 1: trying it in a throwaway copy, $([ -n "${usual[copy]:-}" ] && echo "usually $(about "${usual[copy]}")" || echo "not timed before"). How many steps come after it depends on what fits."
  local tries="$fix_tries" progress need blocked name missing fix_now=no
  local -A gave_up=()
  while :; do
    progress=no
    for name in "${todo[@]:-}"; do
      [ -n "$name" ] || continue
      if [ -n "${set_aside[$name]:-}" ]; then
        leave_out "$name" "${set_aside[$name]}" "fails a test"
        continue
      fi
      [[ " ${went_in[*]:-} " == *" $name "* ]] && continue
      missing=$(missing_need "$name")
      if [ -n "$missing" ]; then
        leave_out "$name" "it needs $missing first, which isn't here and isn't in." "needs another"
        continue
      fi
      blocked=""
      for need in ${batch_needs[$name]}; do
        [ -n "${batch_zip[$need]:-}" ] && [[ " ${went_in[*]:-} " != *" $need "* ]] && [ "$(batch_state "$need")" != applied ] && blocked="$need"
      done
      if [ -n "$blocked" ]; then
        leave_out "$name" "it needs $blocked first, and that one was left out." "needs another"
        continue
      fi
      [ -z "${gave_up[$name]:-}" ] || continue
      load_subjects "$trial"
      if apply_batch "$trial" "$name"; then
        unset "left_why[$name]"
        progress=yes
        [ "$fix_now" = no ] || break
      elif [ "$fix_now" = yes ]; then
        gave_up[$name]=yes
      fi
    done
    if [ "$progress" = yes ]; then
      fix_now=no
    elif [ "$fix_now" = no ] && [ "$fixing" = yes ]; then
      fix_now=yes
    else
      break
    fi
  done
  for name in "${todo[@]:-}"; do
    [ -n "$name" ] && [ -n "${left_why[$name]:-}" ] && left_out+=("${left_why[$name]}")
  done
  tip=$(git -C "$trial" rev-parse HEAD)
  if [ "$tip" = "$before" ]; then
    outcome="nothing fits"
    say "Nothing can go in:"
    printf '  %s\n' "${left_out[@]}"
    record_line "{\"at\":\"$(now)\",\"did\":\"apply\",\"result\":\"nothing fitted\",\"leftOut\":${#left_out[@]},\"seconds\":$(($(date +%s) - started))}"
    clean_up
    return 1
  fi
  local kept_out
  changed=$(git diff --name-only --no-renames "$before" "$tip")
  kept_out=$(git diff --name-only --no-renames --diff-filter=A "$before" "$tip" | sed 's|^|./|' | git check-ignore --no-index --stdin 2> /dev/null | head -n 5 | tr '\n' ' ')
  if [ -n "$kept_out" ]; then
    outcome=ignored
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
      outcome=setting
      say "A settings file has a line that would stop the hub or Jarvis starting (above), so nothing was changed. Fix it, then run this again."
      record_line "{\"at\":\"$(now)\",\"did\":\"apply\",\"result\":\"bad setting\",\"seconds\":$(($(date +%s) - started))}"
      clean_up
      return 1
    fi
  fi
  [ "$fix_tries" -eq "$tries" ] || step=""
  end_step
}

mend_tests() {
  local trial="$1" before="$2" at failed_parts again went
  [ ${#built_on[@]} -gt 0 ] || return 1
  fix_why=""
  for ((at = 1; at <= most_fix_tries; at++)); do
    fix_ready || return 1
    failed_parts=$(find "$failures" -maxdepth 1 -name '*.txt' -printf '%f\n' 2> /dev/null | sed 's/\.txt$//')
    say "  Claude Code is looking at what failed, in a copy, on your plan (try $at of $most_fix_tries, up to $((fix_seconds / 60)) minutes)..."
    fix_tests "$trial" "$before" || continue
    again=$(printf '%s\n' "$fix_changed"; sed -n 's|^\([a-z]*\)$|\1/again|p; s|^host-\(.*\)\.test\.sh$|host/\1.sh|p' <<< "$failed_parts")
    rm -f "$failures"/*.txt
    say "  Testing that:"
    run_suites "$trial" "$again"
    went=$?
    if [ "$went" -eq 0 ]; then
      say "  That passes. Testing everything that changed once more, now that it's in:"
      run_suites "$trial" "$(git -C "$trial" diff --name-only --no-renames "$before" HEAD)"
      went=$?
    fi
    [ "$went" -eq 1 ] || return "$went"
    fix_why="a test still failed after it"
  done
  return 1
}

warn_of_a_drop() {
  [ "${PATCHES_TESTS:-yes}" = yes ] && [ -n "${SSH_CONNECTION:-}" ] && [ -z "${TMUX:-}${STY:-}" ] || return 0
  say "This can take a while, and it stops if your connection to the server drops. To be safe from that, press Ctrl+C now, run tmux new -A -s patches, and start it again in there. The same line brings you back to it if you're cut off."
}

apply() {
  local yes=no option
  [ -t 0 ] && fixing=yes
  for option in "$@"; do
    case "$option" in
      --yes) yes=yes; fixing=no ;;
    esac
  done
  for option in "$@"; do
    case "$option" in
      --yes) ;;
      --fix) fixing=yes ;;
      --no-fix) fixing=no ;;
      *) usage ;;
    esac
  done
  guards
  resume
  clean_up
  rm -rf "$failures"
  load_batches
  load_subjects
  order_batches
  local name todo=() missing went
  for name in "${ordered[@]:-}"; do
    [ -n "$name" ] || continue
    case "$(batch_state "$name")" in
      applied) say "Already in: $name, as $(batch_numbers "$name")." ;;
      part) part_in+=("$name: some of it is already in git's history and some isn't, which needs a chat to look at.") ;;
      waiting) todo+=("$name") ;;
    esac
  done
  for name in "${batches[@]:-}"; do
    [ -n "$name" ] && [ -n "${batch_why[$name]:-}" ] && [ "$(batch_state "$name")" != applied ] && part_in+=("$name: ${batch_why[$name]}.")
  done
  if [ ${#todo[@]} -eq 0 ] && [ ${#part_in[@]} -eq 0 ]; then
    outcome=nothing
    phone_ended
    say "Nothing is waiting."
    clean_up
    return 0
  fi
  warn_of_a_drop
  local started before trial tip changed
  local kept asked_at
  started=$(date +%s)
  before=$(git rev-parse HEAD)
  load_times apply
  earlier_passes=$(cat "$store/.passed" 2> /dev/null)
  while :; do
    try_waiting "$before" "$started" || return 1
    plan_tests "$trial" "$changed"
    plan_live "$before" "$tip" apply
    ! none_timed || say "None of the ${#plan[@]} steps has been timed before, so there's no saying how long this takes. The next run will know."
    say "Testing what changed, in the copy:"
    run_suites "$trial" "$changed"
    went=$?
    [ "$went" -ne 0 ] || break
    if [ "$went" -eq 1 ]; then
      kept=("${plan[@]}")
      plan=()
      mend_tests "$trial" "$before"
      went=$?
      plan=("${kept[@]}")
    fi
    if [ "$went" -eq 0 ]; then
      tip=$(git -C "$trial" rev-parse HEAD)
      changed=$(git diff --name-only --no-renames "$before" "$tip")
      break
    fi
    if [ "$went" -eq 2 ]; then
      if [ -n "$undelivered" ]; then outcome=download; else outcome=missing; fi
      if [ -n "$undelivered" ]; then say "A download failed twice: $undelivered never arrived, so not every test could run. No test failed. Nothing was changed. Check the internet and run it again."
      else say "No test failed, but not every test could run, since a package they need isn't here (above). Nothing was changed. Put it back, then run it again."
      fi
      where_failures "$failures"
      record_line "{\"at\":\"$(now)\",\"did\":\"apply\",\"result\":\"download failed\",$(times_taken)\"seconds\":$(($(date +%s) - started))}"
      clean_up
      return 1
    fi
    local last_built=""
    for name in "${built_on[@]}"; do last_built="$name"; done
    if [ -z "$last_built" ] || [ ${#went_in[@]} -eq 1 ]; then
      for name in "${went_in[@]}"; do left_kind[$name]="fails a test"; done
      outcome=tests
      say "A test failed, so nothing was changed. Paste the lines above into a chat."
      where_failures "$failures"
      record_line "{\"at\":\"$(now)\",\"did\":\"apply\",\"result\":\"tests failed\",\"fixTries\":$fix_tries,$(times_taken)\"seconds\":$(($(date +%s) - started))}"
      clean_up
      return 1
    fi
    set_aside[$last_built]="its patches go on, but a test fails once they're built on what went in since it was made (the lines above say which). Paste them into a chat to have it rebuilt on $(git rev-parse --short HEAD)."
    say "Trying again without $last_built, since it had to be built on top and a test fails with it in."
    (umask 077 && mkdir -p "$failures/$last_built" && mv "$failures"/*.txt "$failures/$last_built/") 2> /dev/null
    where_failures "$failures/$last_built"
    clean_up
    load_batches > /dev/null
  done
  rmdir "$failures" 2> /dev/null
  if [ ${#unsafe_undo[@]} -gt 0 ]; then say "These change how saved data is written, so undo can't put their data back: ${unsafe_undo[*]}"; fi
  local outside
  outside=$(outside_containers "$(git -c core.quotePath=false diff --name-only --no-renames "$before" "$tip")")
  if [ -n "$outside" ]; then
    say "These files run outside the containers, or decide what runs, and their changes aren't shown here line by line. To read them first: git diff ${before:0:7} ${tip:0:7} -- <file>"
    sed 's/^/  /' <<< "$outside" | cat -v
  fi
  local mend sha where files what
  for mend in "${fixed[@]}"; do
    IFS='|' read -r sha where files what <<< "$mend"
    say "Claude Code made this fit ($where), in: ${files% }"
    [ -z "$what" ] || say "  It says: $what"
    [[ "$files" != *.test.* ]] || say "  It changed a test as well, so read that closely: a test that's changed to pass checks nothing."
    say "  Read what it did before you answer: git show $sha -- ${files% }"
  done
  if [ "$yes" != yes ]; then
    local answer
    rest_words
    asked_at=$(date +%s)
    forget_early_keys
    if [ -z "${PATCHES_ASK:-}" ]; then
      read -r -p "Put these in, rebuild and restart what changed? [y/N] " answer || answer=""
    else
      say "Waiting for your phone to say yes."
      answer=$(phone_answer "$before" "$tip" $(span "$before" "$tip") "${#unsafe_undo[@]}" "$outside")
    fi
    waited=$((waited + $(date +%s) - asked_at))
    if [ "$answer" != y ] && [ "$answer" != Y ]; then
      outcome=no
      say "Stopped: nothing was changed."
      clean_up
      return 1
    fi
  fi
  if [ -n "$(unsaved)" ]; then
    outcome=meanwhile
    say "These changed while this was going and aren't committed, so nothing was put in. They're as you left them:"
    unsaved | head -n 10 | cut -c4- | sed 's/^/  /' | cat -v
    say "Commit them or put them back, then run this again."
    clean_up
    return 1
  fi
  trap 'interrupted=yes' INT
  job_before="$before"
  job_tip="$tip"
  read -r job_first job_last < <(span "$before" "$tip")
  job_data=${#unsafe_undo[@]}
  job_jarvis=""
  job_numbers="$pending_numbers"
  job_zips=()
  for name in "${went_in[@]}"; do job_zips+=("$(basename "${batch_zip[$name]}")"); done
  start_step push
  move_on apply "$before" "$tip" || { forget_job; clean_up; stop "Couldn't move this repo on to the tried copy. Nothing was changed."; }
  finish_job "$started" "\"batches\":${#went_in[@]},\"builtOn\":${#built_on[@]},\"leftOut\":${#left_out[@]},\"fixed\":${#fixed[@]},\"fixTries\":$fix_tries,"
  went=$?
  clean_up
  return "$went"
}

last_apply() {
  [ -f "$log" ] || return 1
  python3 -I - /dev/fd/3 3< <(plain_file read "$log" "$data_most" 2> /dev/null) << 'PY'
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

git_agrees() {
  local top
  [ "$((10#$3))" -gt 0 ] && git rev-parse --verify --quiet "$1^{commit}" > /dev/null && git merge-base --is-ancestor "$1" "$2" 2> /dev/null || return 1
  grep -q "^$1 $2 .*	merge $2: Fast-forward\$" "$(git rev-parse --git-path logs/HEAD)" 2> /dev/null || return 1
  ! git log --format=%s "$1..$2" | grep -qv '^[0-9][0-9]*: ' || return 1
  load_subjects
  top=$(sed -n 's/^\([0-9][0-9]*\): .*/\1/p' <<< "$subjects" | LC_ALL=C sort -n | tail -n 1)
  [ "$((10#${top:-0}))" -eq "$((10#$3))" ]
}

undo() {
  local yes=no
  case "${1:-}" in
    "") ;;
    --yes) yes=yes ;;
    *) stop "undo takes out everything the last apply put in and can't pick out one batch, so nothing was done. For all of it: bash host/patches.sh undo" ;;
  esac
  guards
  resume
  local before tip first last data_changed
  plain_file read "$log" 0 2> /dev/null
  local seen=$?
  [ "$seen" -lt 3 ] || stop "$(not_plain "$log" "$seen")"
  read -r before tip first last data_changed < <(last_apply) || true
  if [ -z "${tip:-}" ]; then
    stop "There's no batch this script put in that hasn't been taken out already, so nothing was done."
  fi
  read -r first last < <(span "$before" "$tip")
  if ! git merge-base --is-ancestor "$tip" HEAD; then
    stop "The last batch ($first to $last) isn't in this repo's history any more, so nothing was done."
  fi
  git_agrees "$before" "$tip" "$last" || stop "The last batch in ${log#"$root"/} ($first to $last, ${before:0:7} to ${tip:0:7}) isn't what git says this script last put in: git has no note of the repo being moved on over just those commits, or a newer patch is still in on top. Something other than this script may have written that line, so nothing was done. Look with: git log --oneline -5 and git reflog -5"
  say "This takes $first to $last back out with new commits that reverse them. History isn't rewritten."
  older_script_words "$before" "$tip"
  [ "$data_changed" -gt 0 ] && say "$data_changed of them changed how saved data is written. The code goes back, but data they already rewrote stays as it is."
  load_times undo
  plan_live "$tip" "$before" undo
  if [ "$yes" != yes ]; then
    local answer
    rest_words
    forget_early_keys
    if [ -z "${PATCHES_ASK:-}" ]; then
      read -r -p "Take them out, rebuild and restart what changed? [y/N] " answer || answer=""
    else
      say "Waiting for your phone to say yes."
      answer=$(phone_answer "$before" "$tip" "$first" "$last" "$data_changed")
    fi
    if [ "$answer" != y ] && [ "$answer" != Y ]; then
      outcome=no
      say "Stopped: nothing was changed."
      return 1
    fi
  fi
  local started out
  started=$(date +%s)
  [ -z "$(unsaved)" ] || stop "You have uncommitted changes, so nothing was done. Commit them or put them back first: git status"
  out=$(reversed "$before" "$tip") || stop "Something that went in after this batch changes the same lines, so git couldn't take it out by itself. Nothing was changed."
  trap 'interrupted=yes' INT
  job_before="$before"
  job_tip="$tip"
  job_first="$first"
  job_last="$last"
  job_data="$data_changed"
  job_jarvis=""
  job_numbers=""
  job_zips=()
  start_step push
  move_on undo "$(git rev-parse HEAD)" "$out" || { forget_job; stop "Couldn't move this repo on to the version without them. Nothing was changed."; }
  finish_job "$started" ""
  local went=$?
  load_batches > /dev/null
  order_batches
  tell_hub
  clean_up
  return "$went"
}

note() {
  local words="$1"
  [ -n "$words" ] || usage
  [ -f "$log" ] || stop "Nothing has been applied by this script yet, so there's nothing to put a note on."
  local line
  line=$(python3 -I - "$words" "$(now)" << 'PY'
import json, sys
print(json.dumps({"at": sys.argv[2], "did": "note", "words": " ".join(sys.argv[1].split())[:500]}))
PY
)
  plain_file add "$log" "$line" 2> /dev/null
  case $? in
    0) say "Noted on the last batch." ;;
    3) not_plain "$log"; exit 1 ;;
    4) not_plain "$log" 4; exit 1 ;;
    *) stop "The note couldn't be added to ${log#"$root"/}." ;;
  esac
}

stats() {
  [ -f "$log" ] || { say "Nothing has been applied by this script yet."; return 0; }
  python3 -I - /dev/fd/3 3< <(plain_file read "$log" "$data_most" 2> /dev/null) << 'PY'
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
    mended = sum(int(one.get("fixed", 0)) for one in ok)
    if mended:
        print(f"Clashes Claude Code fitted together: {mended}, in {sum(int(one.get('fixTries', 0)) for one in applies)} tries.")
    print(f"Batches built on top of something else by themselves: {sum(int(one.get('builtOn', 0)) for one in ok)}. Left out for a chat: {sum(int(one.get('leftOut', 0)) for one in applies)}.")
for why, count in sorted(stopped.items()):
    print("".join(ch for ch in f"Stopped by {why}: {count}." if " " <= ch <= "~"))
print("December before this script, for comparison: four batches redone by hand and two outages in under three weeks.")
for words in notes[-10:]:
    print("Note: " + "".join(ch for ch in words if " " <= ch <= "~"))
PY
  step_stats
}

step_stats() {
  local name order=()
  load_times apply
  while read -r _ name; do
    [ -z "$(step_words "$name")" ] || order+=("$name")
  done < <(for name in "${!usual[@]}"; do echo "${usual[$name]} $name"; done | LC_ALL=C sort -k1,1nr -k2)
  [ ${#order[@]} -gt 0 ] || return 0
  say "The slowest step is usually $(step_words "${order[0]}"), $(about "${usual[${order[0]}]}")."
  say "What each step takes, by the middle one of its last $usual_of times:"
  for name in "${order[@]}"; do
    say "  $(step_words "$name"): $(about "${usual[$name]}")$([ "$(about "${longest[$name]}")" = "$(about "${usual[$name]}")" ] || echo ", $(about "${longest[$name]}") at its longest")"
  done
}

switch_states() {
  sed '' "$root/api/.env" "$root/jarvis/.env" 2> /dev/null | awk '
    { sub(/\r$/, "") }
    match($0, /^[ \t]*(export[ \t]+)?[A-Z][A-Z0-9_]*[ \t]*=/) {
      name = substr($0, RSTART, RLENGTH)
      value = substr($0, RSTART + RLENGTH)
      gsub(/^[ \t]*(export[ \t]+)?|[ \t]*=$/, "", name)
      sub(/^[ \t]+/, "", value)
      if (value ~ /^"[^"]*"/) { sub(/^"/, "", value); sub(/".*$/, "", value) }
      else if (value ~ /^\047[^\047]*\047/) { sub(/^\047/, "", value); sub(/\047.*$/, "", value) }
      else { sub(/ #.*$/, "", value); sub(/[ \t]+$/, "", value) }
      if (value != "") state[name] = value == "on" || value == "off" ? value : "set"
      else delete state[name]
    }
    END { for (name in state) printf "%s=%s ", name, state[name] }'
}

lines_up() {
  local where="$1" states="$2"
  [ -f "$where/host/fit.mjs" ] || return 0
  if [ "${PATCHES_NODE:-docker}" = docker ]; then
    command -v docker > /dev/null 2>&1 || { echo "look fit: docker isn't here, so the pages, phrases and settings weren't checked"; return 0; }
    git -C "$where" ls-files -z -- ':!hub/map' ':!*.wasm' ':!*.task' ':!*.pmtiles' ':!*.uf2' ':!*.woff2' ':!*.png' | tar -C "$where" --null --no-recursion --ignore-failed-read -T - -cf - 2> /dev/null |
      docker run --rm --init -i --network none -u node --cap-drop ALL --security-opt no-new-privileges:true -e FIT_SWITCHES="$states" "$node_image" sh -c 'mkdir /tmp/r && tar -C /tmp/r -xf - && cd /tmp/r && node host/fit.mjs /tmp/r' 2> /dev/null
  else
    FIT_SWITCHES="$states" "$PATCHES_NODE" "$where/host/fit.mjs" "$where" 2> /dev/null
  fi | LC_ALL=C grep -E '^(wrong|look|checked) ' | head -n 200
}

new_faults() {
  local trial="$1" was now_said
  was=$(lines_up "$root" "")
  now_said=$(lines_up "$trial" "")
  grep -q '^look fit: ' <<< "$now_said" && return
  if ! grep -q '^checked ' <<< "$now_said"; then echo "the fit check itself didn't finish"; return; fi
  grep '^wrong ' <<< "$now_said" | grep -vxF -f <(grep '^wrong ' <<< "$was"; echo "nothing") | sed 's/^wrong //'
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
  doubled=$(git ls-files docs/decisions | sed -n 's|^docs/decisions/\([0-9][0-9][0-9][0-9]\)-.*|\1|p' | LC_ALL=C sort | uniq -d | grep -vx "$doubled_long_ago" | tr '\n' ' ')
  if [ -n "$doubled" ]; then
    say "These decision record numbers are on more than one file: ${doubled% }"
    found=$((found + 1))
  fi
  if [ -f host/settings-check.sh ]; then
    if [ -f docker-compose.yaml ] && [ -f api/.env ] && command -v docker > /dev/null 2>&1; then
      bash host/settings-check.sh hub || found=$((found + 1))
      bash host/settings-check.sh files jarvis/.env ears/.env || found=$((found + 1))
    else
      bash host/settings-check.sh files || found=$((found + 1))
    fi
  fi
  local lined
  lined=$(lines_up "$root" "$(switch_states)")
  if [ -f host/fit.mjs ] && ! grep -qE '^(checked|look fit:)' <<< "$lined"; then
    say "The pages, phrases and settings couldn't be read, so they weren't checked."
    found=$((found + 1))
  fi
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    say "Out of line: $line" | cat -v
    found=$((found + 1))
  done < <(sed -n 's/^wrong //p' <<< "$lined")
  if grep -q '^look ' <<< "$lined"; then
    say "Worth a look, though nothing is broken:"
    sed -n 's/^look /  /p' <<< "$lined" | cat -v
  fi
  if [ "$found" -eq 0 ]; then
    say "Nothing out of line: the phone's pages can all be opened and go back where they came from, every wall page has a folder, words and a drawing, README knows every setting, no doc names a file that's gone, and no line, name or number is doubled."
    return 0
  fi
  return 1
}

if [ -L "$data" ]; then
  printf '%s\n' "${data#"$root"/} is a link, so nothing was done. Something other than this script put it there: look with ls -l $(dirname "${data#"$root"/}"), and put the folder back once you know why." >&2
  exit 1
fi

doing="${1:-list}"
case "$doing" in
  list) [ $# -le 1 ] || usage; list ;;
  apply) [ $# -le 3 ] || usage; shift; apply "$@"; went=$?; tell_hub; finished=yes; exit "$went" ;;
  undo) [ $# -le 2 ] || usage; undo "${2:-}"; went=$?; finished=yes; exit "$went" ;;
  note) [ $# -eq 2 ] || usage; note "$2" ;;
  stats) [ $# -eq 1 ] || usage; stats ;;
  fit) [ $# -eq 1 ] || usage; fit ;;
  check) [ $# -eq 2 ] || usage; check_zip "$2" ;;
  asked) [ $# -eq 1 ] || { [ $# -eq 2 ] && [ "$2" = done ]; } || usage; asked "${2:-}" ;;
  *) usage ;;
esac
