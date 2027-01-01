#!/bin/bash

set -u

usage() {
  echo "Usage: bash host/old-builds.sh [clear]" >&2
  exit 2
}

[ $# -le 1 ] || usage
case "${1:-}" in
  "") clear=no ;;
  clear) clear=yes ;;
  *) usage ;;
esac

cd "$(dirname "$0")/.." || exit 1

stop() {
  echo "$1" >&2
  exit 1
}

unread() {
  stop "Docker couldn't be asked about $1, so nothing was cleared. See if it's running with: docker ps"
}

if [ "$clear" = yes ] && [ -d patches ]; then
  exec 9> patches/.lock || stop "patches/.lock couldn't be opened, so nothing was cleared."
  flock -n 9 || stop "bash host/patches.sh is going, and it may need what this would clear. Nothing was cleared. Run this again once it's done."
  [ ! -e patches/.state ] || stop "The last run of bash host/patches.sh stopped part way, and finishing it may need what this would clear. Nothing was cleared. Run bash host/patches.sh to see where it got to."
fi

parts="api mcp ears jarvis openscad blender robots"

undo_goes_to() {
  local from to words after
  while read -r from to; do
    words=$(git log --format=%s "$from..$to" 2> /dev/null) && [ -n "$words" ] || continue
    ! grep -qv '^[0-9][0-9]*: ' <<< "$words" || continue
    after=$(git log --format=%s "$to..HEAD" 2> /dev/null) || continue
    ! grep -qxF -- "Revert \"$(head -n 1 <<< "$words")\"" <<< "$after" || continue
    echo "$from $to"
    return 0
  done < <(tac "$(git rev-parse --git-path logs/HEAD)" 2> /dev/null | awk -F '\t' '$2 ~ /^merge [0-9a-f]+: Fast-forward$/ { split($1, one, " "); split($2, two, /[ :]/); if (one[2] == two[2]) print one[1], one[2] }')
  return 1
}

read -r before tip < <(undo_goes_to) || true
[ -n "${tip:-}" ] || stop "This repo's own history doesn't say which version undo would go back to, so what it needs can't be told from what's old. Nothing was cleared."

needed_since=$(git log -1 --format=%ct "$tip")
for part in $parts; do
  git diff --quiet "$before" "$tip" -- "$part" 2> /dev/null && continue
  made=$(git log -1 --format=%ct "$before" -- "$part")
  if [ -n "$made" ] && [ "$made" -lt "$needed_since" ]; then needed_since=$made; fi
done

work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

dockerfiles() {
  local part commit
  for part in $parts; do
    git log --format=%H HEAD -- "$part/Dockerfile" | while IFS= read -r commit; do
      printf '\n\001%s\n' "$part"
      git show "$commit:$part/Dockerfile" 2> /dev/null
    done
  done
}
dockerfiles > "$work/dockerfiles"

look() {
  local ids
  docker system df -v --format json > "$work/df" 2> /dev/null && [ -s "$work/df" ] || unread "what it's keeping"
  docker image ls -a --no-trunc --format '{{.ID}}' > "$work/ids" 2> /dev/null || unread "its images"
  mapfile -t ids < <(LC_ALL=C sort -u "$work/ids")
  echo '[]' > "$work/images"
  if [ ${#ids[@]} -gt 0 ]; then docker image inspect "${ids[@]}" > "$work/images" 2> /dev/null || unread "its images"; fi
  docker ps -aq --no-trunc > "$work/containers" 2> /dev/null || unread "its containers"
  mapfile -t ids < "$work/containers"
  : > "$work/used"
  if [ ${#ids[@]} -gt 0 ]; then docker inspect --format '{{.Image}}' "${ids[@]}" > "$work/used" 2> /dev/null || unread "its containers"; fi
  : > "$work/histories"
  docker image ls --no-trunc --filter dangling=true --format '{{.ID}}' > "$work/untagged" 2> /dev/null || unread "its images"
  while IFS= read -r id; do
    printf '\001%s\n' "$id" >> "$work/histories"
    docker image history --no-trunc --format '{{.CreatedBy}}' "$id" >> "$work/histories" 2> /dev/null || unread "its images"
  done < <(LC_ALL=C sort -u "$work/untagged")
}

project=$(docker compose images -q api 2> /dev/null | head -n 1)
[ -z "$project" ] || project=$(docker image inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' "$project" 2> /dev/null)
[[ "$project" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || stop "The hub's own image isn't there to tell this repo's builds by, so nothing was cleared. Start the hub with: docker compose up --build --wait api"

judge() {
  python3 -I - "$work" "$project" "$needed_since" << 'PY'
import datetime, json, os, re, sys

work, project, needed = sys.argv[1], sys.argv[2], int(sys.argv[3])
hour = 3600
units = {"B": 1, "kB": 1e3, "KB": 1e3, "MB": 1e6, "GB": 1e9, "TB": 1e12}
by_hand = ("ears", "jarvis")


def read(name):
    with open(os.path.join(work, name), encoding="utf-8", errors="replace") as file:
        return file.read()


def size(text):
    found = re.fullmatch(r"([0-9.]+)([kKMGT]?B)", str(text).strip())
    return int(float(found[1]) * units[found[2]]) if found else 0


def when(text):
    found = re.match(r"(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(?:\.\d+)? ?(Z|[+-]\d\d:?\d\d)", str(text))
    if not found or found[1].startswith("0001"):
        return None
    zone = "+0000" if found[3] == "Z" else found[3].replace(":", "")
    return datetime.datetime.strptime(f"{found[1]} {found[2]} {zone}", "%Y-%m-%d %H:%M:%S %z").timestamp()


def flat(text):
    return re.sub(r"\s+", " ", text).strip()


steps, bases, stages = set(), set(), {}
for one in read("dockerfiles").split("\001")[1:]:
    part, _, text = one.partition("\n")
    final = []
    for line in re.sub(r"\\[ \t]*\n", " ", text).splitlines():
        words = flat(line)
        if words.startswith("FROM "):
            bases.add(words.split()[1])
            final = []
        elif words.startswith("RUN "):
            steps.add("/bin/sh -c " + words[4:])
            final.append("RUN /bin/sh -c " + words[4:])
        elif words.startswith(("COPY ", "WORKDIR ")):
            steps.add(words)
            if words.startswith("COPY "):
                final.append(re.sub(r"^COPY (--\S+ )*", "COPY ", words))
    if final:
        stages.setdefault(part, set()).add(tuple(final))


def base_of(text):
    found = re.fullmatch(r"pulled from (?:docker\.io/library/)?((\S+?)@sha256:[0-9a-f]{64})", text)
    return found is not None and (found[1] in bases or found[2] in bases)


def our_step(text):
    text = flat(text)
    ran = re.fullmatch(r"mount / from exec (.+)", text)
    if ran:
        return ran[1] in steps
    placed = re.fullmatch(r"\[[^\]]*\] (.+)", text)
    if placed:
        return placed[1] in steps or (placed[1].startswith("RUN ") and "/bin/sh -c " + placed[1][4:] in steps)
    return base_of(text)


histories = {}
for one in read("histories").split("\001")[1:]:
    id, _, text = one.partition("\n")
    lines = [re.sub(r" # buildkit$", "", flat(line)) for line in text.splitlines()]
    histories[id] = [line for line in lines if line.startswith(("RUN ", "COPY "))]

listing = json.loads(read("df"))
own_size = {one["ID"]: size(one.get("UniqueSize", "")) for one in listing.get("Images") or []}
used = set(read("used").split())
untagged = set(read("untagged").split())
images = []
for one in json.loads(read("images")):
    labels = (one.get("Config") or {}).get("Labels") or {}
    names = [name for name in one.get("RepoTags") or [] if name != "<none>:<none>"]
    part = labels.get("com.docker.compose.service", "") if labels.get("com.docker.compose.project") == project else ""
    if not part and not labels.get("com.docker.compose.project"):
        for own in by_hand:
            made = [list(reversed(final)) for final in stages.get(own, ())]
            if f"home-hub-{own}:latest" in names or any(histories.get(one["Id"], [])[: len(final)] == final for final in made):
                part = own
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", part):
        continue
    times = [when(one.get("Created")), when((one.get("Metadata") or {}).get("LastTagTime"))]
    if times[0] is None:
        continue
    images.append({"id": one["Id"], "part": part, "made": times[0], "last": max(time for time in times if time is not None), "old": one["Id"] in untagged and not names and one["Id"] not in used})

newest = {}
for one in images:
    if one["old"] and (one["part"] not in newest or one["last"] > newest[one["part"]]["last"]):
        newest[one["part"]] = one
going = [one for one in images if one["old"] and one["last"] < needed and newest[one["part"]] is not one]
gone = {one["id"] for one in going}
running = [one["last"] for one in images if one["id"] not in gone]

records = {one["ID"].rstrip("*"): one for one in listing.get("BuildCache") or []}
kept = set()
for id, one in records.items():
    last = when(one.get("LastUsedAt")) or when(one.get("CreatedAt"))
    if one.get("InUse") != "false" or one.get("Shared") != "false" or not our_step(one.get("Description", "")) or last is None or last >= needed or any(abs(last - time) <= hour for time in running):
        kept.add(id)


def parents(id):
    return [parent for parent in re.split(r"[,\s]+", records[id].get("Parent") or "") if parent in records]


ahead = list(kept)
while ahead:
    for parent in parents(ahead.pop()):
        if parent not in kept:
            kept.add(parent)
            ahead.append(parent)
left = {id for id in records if id not in kept and re.fullmatch(r"[a-z0-9]+", id)}
order = []
while left:
    held = {parent for id in left for parent in parents(id)}
    top = sorted(left - held)
    if not top:
        break
    order.extend(top)
    left -= set(top)

for one in sorted(going, key=lambda one: (one["part"], one["last"])):
    if re.fullmatch(r"sha256:[0-9a-f]{64}", one["id"]):
        print("image", one["id"], own_size.get(one["id"], 0), one["part"])
for id in order:
    print("step", id, size(records[id].get("Size")))
print("done")
PY
}

find_old() {
  look
  judge > "$work/old" 2> "$work/why" && [ "$(tail -n 1 "$work/old")" = done ] || stop "What Docker said couldn't be read, so nothing more was cleared: $(tail -n 1 "$work/why" | cut -c1-200 | cat -v)"
}

human() {
  awk -v bytes="$1" 'BEGIN { if (bytes >= 1e9) printf "%.1f GB", bytes / 1e9; else if (bytes >= 1e6) printf "%d MB", bytes / 1e6; else if (bytes > 0) printf "under 1 MB"; else printf "nothing" }'
}

adding() {
  awk '{ sum += $1 } END { printf "%d", sum }'
}

count() {
  if [ "$1" -eq 1 ]; then echo "1 $2"; else echo "$1 $2s"; fi
}

both() {
  if [ "$1" -eq 0 ]; then count "$2" "old build step"
  elif [ "$2" -eq 0 ]; then count "$1" "old image"
  else echo "$(count "$1" "old image") and $(count "$2" "old build step")"
  fi
}

room() {
  df -B1 --output=avail,size . 2> /dev/null | awk 'NR == 2 { printf "%d of %d GB", $1 / 1e9, $2 / 1e9 }'
}

which_parts() {
  awk '$1 == "image" { print $4 }' "$work/old" | LC_ALL=C sort | uniq -c | awk '{ printf "%s%s %d", (NR > 1 ? ", " : ""), $2, $1 }'
}

kept_words() {
  local first
  first=$(git log -1 --format=%s "$before" | grep -oE '^[0-9]+' || git rev-parse --short "$before")
  echo "Kept: anything in use or with a name, everything built since $(TZ=Europe/London date -d "@$needed_since" '+%-d %b, %H:%M') (undo may need it to go back to $first), and the last old build of each part. It never touches a volume or a container."
}

find_old
images=$(grep -c '^image ' "$work/old")
steps=$(grep -c '^step ' "$work/old")
bytes=$(awk '$1 != "done" { print $3 }' "$work/old" | adding)
free=$(room)

if [ "$images" -eq 0 ] && [ "$steps" -eq 0 ]; then
  echo "There's nothing old to clear from building this repo.${free:+ The disk has $free free.}"
  kept_words
  exit 0
fi

if [ "$clear" = no ]; then
  echo "Old builds of this repo that nothing uses:"
  [ "$images" -eq 0 ] || echo "  $(count "$images" "old image") ($(which_parts))"
  [ "$steps" -eq 0 ] || echo "  $(count "$steps" "old build step") in Docker's build cache"
  echo "Clearing them frees about $(human "$bytes").${free:+ The disk has $free free.}"
  kept_words
  echo "Nothing was cleared. To clear them: bash host/old-builds.sh clear"
  exit 0
fi

echo "Clearing $(both "$images" "$steps"), about $(human "$bytes")..."
freed=0
cleared_images=0
cleared_steps=0
left=0
while read -r kind id amount part; do
  [ "$kind" = image ] || continue
  if docker image ls --no-trunc --filter dangling=true --format '{{.ID}}' 2> /dev/null | grep -qxF -- "$id" && docker image rm --no-prune "$id" > /dev/null 2>&1; then
    cleared_images=$((cleared_images + 1))
    freed=$((freed + amount))
  else
    left=$((left + 1))
  fi
done < "$work/old"

find_old
before_steps=$(awk '$1 == "step" { print $2 }' "$work/old")
awk '$1 == "step" { print $2, $3 }' "$work/old" > "$work/asked"
while IFS= read -r id; do
  [ -n "$id" ] || continue
  docker builder prune --all --force --filter "id=$id" > /dev/null 2>&1 || true
done <<< "$before_steps"
look
still=$(python3 -I -c 'import json, sys; print("\n".join(one["ID"].rstrip("*") for one in json.load(open(sys.argv[1])).get("BuildCache") or []))' "$work/df") || unread "what's left"
while read -r id amount; do
  if grep -qxF -- "$id" <<< "$still"; then left=$((left + 1)); else cleared_steps=$((cleared_steps + 1)); freed=$((freed + amount)); fi
done < "$work/asked"

free=$(room)
echo "Cleared $(both "$cleared_images" "$cleared_steps"), about $(human "$freed").${free:+ The disk has $free free now.}"
[ "$left" -eq 0 ] || echo "$(count "$left" "thing") couldn't be cleared, because Docker says something still uses it or it's gone already. That's safe: they were left as they are."
kept_words
