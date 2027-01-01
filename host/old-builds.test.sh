#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
real="$(cd "$here/.." && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com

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

mkdir "$work/bin"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
echo "docker $*" >> "$DOCKER_LOG"
if [ -n "${DOCKER_FAIL:-}" ] && [[ "$*" == $DOCKER_FAIL ]]; then exit 1; fi
exec python3 -I - "$STATE" "$@" << 'PY'
import json, os, sys

path, args = sys.argv[1], sys.argv[2:]
state = json.load(open(path))
said = " ".join(args)


def save():
    json.dump(state, open(path, "w"))


if said == "compose images -q api":
    print(next((one["id"] for one in state["images"] if "docker-api:latest" in one["tags"]), "").removeprefix("sha256:"))
elif said.startswith("image inspect --format {{index .Config.Labels"):
    print(next((one["labels"].get("com.docker.compose.project", "") for one in state["images"] if one["id"].endswith(args[-1])), ""))
elif said == "system df -v --format json":
    if os.environ.get("GARBAGE"):
        print("<html>")
    else:
        print(json.dumps({"Images": [{"ID": one["id"], "UniqueSize": one["size"]} for one in state["images"]], "BuildCache": state["cache"]}))
elif said == "image ls -a --no-trunc --format {{.ID}}":
    print("\n".join(one["id"] for one in state["images"]))
elif said == "image ls --no-trunc --filter dangling=true --format {{.ID}}":
    state["asked"] = state.get("asked", 0) + 1
    late = os.environ.get("TAGGED_LATE")
    if late and state["asked"] > 1:
        for one in state["images"]:
            if one["id"] == late:
                one["tags"] = ["mine:now"]
    save()
    print("\n".join(one["id"] for one in state["images"] if not one["tags"]))
elif args[:2] == ["image", "inspect"]:
    print(json.dumps([{"Id": one["id"], "RepoTags": one["tags"], "Created": one["made"], "Config": {"Labels": one["labels"]} if one["labels"] else {}, "Metadata": {"LastTagTime": one.get("tagged", "0001-01-01T00:00:00Z")}} for one in state["images"] if one["id"] in args[2:]]))
elif said == "ps -aq --no-trunc":
    print("\n".join(state["containers"]))
elif args[0] == "inspect":
    print("\n".join(state["containers"][id] for id in args[3:]))
elif args[:2] == ["image", "history"]:
    print("\n".join(next(one["history"] for one in state["images"] if one["id"] == args[-1])))
elif args[:3] == ["image", "rm", "--no-prune"]:
    if args[3] in os.environ.get("REFUSES", ""):
        sys.exit("conflict: made up")
    state["images"] = [one for one in state["images"] if one["id"] != args[3]]
    for step in state["cache"]:
        if step.get("SharedWith") == args[3]:
            step["Shared"] = "false"
    save()
elif args[:4] == ["builder", "prune", "--all", "--force"] and args[4] == "--filter" and args[5].startswith("id="):
    id = args[5][3:]
    if any(id in one["Parent"] for one in state["cache"]):
        print("Total:\t0B")
    else:
        state["cache"] = [one for one in state["cache"] if one["ID"] != id]
        save()
else:
    sys.exit("this pretend docker doesn't know: " + said)
PY
FAKE
chmod +x "$work/bin/docker"
export STATE="$work/state.json" DOCKER_LOG="$work/docker.log"

repo="$work/home/docker"
base="node:26-alpine@sha256:$(printf 'b%.0s' {1..64})"

commit() {
  git -C "$repo" add -A
  GIT_COMMITTER_DATE="$1" GIT_AUTHOR_DATE="$1" git -C "$repo" commit -q -m "$2"
}

goes_in() {
  local before="$1" tip
  tip=$(git -C "$repo" rev-parse HEAD)
  git -C "$repo" reset -q --hard "$before"
  git -C "$repo" merge -q --ff-only "$tip"
}

batch() {
  local before
  before=$(git -C "$repo" rev-parse HEAD)
  while [ $# -gt 0 ]; do
    mkdir -p "$repo/$(dirname "$3")"
    echo "$2" >> "$repo/$3"
    commit "$1" "$2"
    shift 3
  done
  goes_in "$before"
}

take_out() {
  local before
  before=$(git -C "$repo" rev-parse HEAD)
  GIT_COMMITTER_DATE="$1" git -C "$repo" revert --no-edit HEAD > /dev/null
  GIT_COMMITTER_DATE="$1" git -C "$repo" revert --no-edit HEAD~2 > /dev/null
  goes_in "$before"
}

fresh_repo() {
  rm -rf "${work:?}/home"
  mkdir -p "$repo/host" "$repo/api/src" "$repo/robots" "$repo/ears"
  git init -q -b main "$repo"
  cp "$here/old-builds.sh" "$repo/host/"
  printf 'FROM node:26-alpine@sha256:%s\nWORKDIR /app\nCOPY package.json ./\nRUN npm ci\n' "$(printf 'a%.0s' {1..64})" > "$repo/api/Dockerfile"
  printf 'patches/\n' > "$repo/.gitignore"
  commit 2026-11-01T10:00:00Z "880: the first"
  cat > "$repo/api/Dockerfile" <<END
FROM $base AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && npx tsc --version || (npm ci && npx tsc --version)
COPY tsconfig.json ./
COPY src ./src
RUN npx tsc

FROM $base
WORKDIR /app
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/server.js"]
END
  cat > "$repo/robots/Dockerfile" <<END
FROM $base AS build
WORKDIR /app
COPY src ./src
RUN npm run build

FROM $base
COPY --from=build /app/dist ./dist
END
  cat > "$repo/ears/Dockerfile" <<END
FROM $base
RUN apt-get update && \\
    apt-get install -y alsa-utils
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/main.js"]
END
  echo one > "$repo/api/src/server.ts"
  commit 2026-11-01T11:00:00Z "881: the parts"
  batch 2026-12-10T10:00:00Z "890: older" api/src/server.ts
  batch 2026-12-20T10:00:00Z "891: before the last" api/src/server.ts
  batch 2026-12-26T10:00:00Z "892: the last" api/src/server.ts 2026-12-26T10:00:01Z "893: its other half" docs/notes.md
}

fresh_state() {
  : > "$DOCKER_LOG"
  python3 -I - "$STATE" << 'PY'
import json, sys


def image(letter, made, part="api", tags=(), project="docker", history=(), size="7.7MB", **more):
    labels = {"com.docker.compose.project": project, "com.docker.compose.service": part} if part else {}
    return {"id": "sha256:" + letter * 64, "made": made + "T12:00:00.5Z", "labels": labels, "tags": list(tags), "history": list(history), "size": size, **more}


def step(id, day, words, parent="", size="8.7MB", shared="false", use="false", **more):
    return {"ID": id, "LastUsedAt": f"{day} 12:00:00.123456789 +0000 UTC", "CreatedAt": f"{day} 11:59:00 +0000 UTC", "Description": words, "Parent": parent, "Size": size, "Shared": shared, "InUse": use, **more}


ears = ['CMD ["node" "dist/main.js"]', "USER node", "COPY /app/dist ./dist # buildkit", "RUN /bin/sh -c apt-get update &&     apt-get install -y alsa-utils # buildkit", '/bin/sh -c #(nop)  CMD ["node"]']
images = [
    image("0", "2026-12-26", tags=["docker-api:latest"]),
    image("1", "2026-12-03"),
    image("2", "2026-12-10"),
    image("3", "2026-12-20"),
    image("4", "2026-12-04"),
    image("5", "2026-11-01", "robots", tags=["docker-robots:latest"]),
    image("6", "2026-12-01", "mcp"),
    image("7", "2026-12-01", "", history=ears, size="300MB"),
    image("8", "2026-12-02", "", history=ears),
    image("9", "2026-11-02", "shop", project="game"),
    image("d", "2026-10-01", "robots", tags=["docker-robots:mine"]),
    image("e", "2026-11-01", "shop", project="game"),
    image("a", "2026-11-02", "", history=["COPY /app/dist ./dist # buildkit", "RUN /bin/sh -c make # buildkit"]),
    image("b", "2026-11-02", "", tags=["node:26-alpine"]),
    image("c", "2026-11-03", tagged="2026-12-20T13:00:00Z"),
]
ran = "mount / from exec /bin/sh -c "
cache = [
    step("src1", "2026-12-10", "[build 6/7] COPY src ./src", "conf"),
    step("tsc1", "2026-12-10", ran + "npx tsc", "src1", "7.7MB"),
    step("conf", "2026-12-26", "[build 5/7] COPY tsconfig.json ./", "npm1", "219B"),
    step("npm1", "2026-11-05", ran + "npm ci && npx tsc --version || (npm ci && npx tsc --version)", "pkg1", "63.9MB"),
    step("pkg1", "2026-11-05", "[build 3/7] COPY package.json package-lock.json ./", "", "43kB"),
    step("npm0", "2026-11-04", ran + "npm ci", "pkg0", "60MB"),
    step("pkg0", "2026-11-04", "[build 3/4] COPY package.json ./", "bas0", "40kB"),
    step("bas0", "2026-11-04", "pulled from docker.io/library/node:26-alpine@sha256:" + "a" * 64, "", "1.2GB"),
    step("bas9", "2026-11-04", "pulled from docker.io/library/postgres:18@sha256:" + "a" * 64),
    step("src3", "2026-12-20", "[build 6/7] COPY src ./src", "conf"),
    step("src4", "2026-12-23", "[build 6/7] COPY src ./src", "conf"),
    step("busy", "2026-11-04", ran + "npx tsc", "", use="true"),
    step("shar", "2026-11-04", "[stage-1 3/3] COPY --from=build /app/dist ./dist", "", shared="true"),
    step("shr1", "2026-12-03", "[stage-1 3/3] COPY --from=build /app/dist ./dist", "", "7.7MB", shared="true", SharedWith="sha256:" + "1" * 64),
    step("game", "2026-11-04", "[2/3] COPY . /game"),
    step("make", "2026-11-04", ran + "make"),
    step("ctxt", "2026-11-04", "local source for context"),
    step("odd1", "2026-11-04", "[build 6/7] COPY src ./src and more"),
    step("robo", "2026-11-01", ran + "npm run build", "", "3MB"),
    step("rob0", "2026-10-02", ran + "npm run build", "", "3MB"),
]
json.dump({"images": images, "cache": cache, "containers": {"f" * 64: "sha256:" + "4" * 64, "e" * 64: "sha256:" + "0" * 64}}, open(sys.argv[1], "w"))
PY
}

run() {
  (PATH="$work/bin:$PATH" bash "$repo/host/old-builds.sh" "$@" 2>&1)
}

images_left() { python3 -I -c 'import json, sys; print("".join(one["id"][7] for one in json.load(open(sys.argv[1]))["images"]))' "$STATE"; }
steps_left() { python3 -I -c 'import json, sys; print(" ".join(one["ID"] for one in json.load(open(sys.argv[1]))["cache"]))' "$STATE"; }
changes() { grep -cE ' (rm|prune|rmi|stop|kill|down|tag|build|up) ' "$DOCKER_LOG"; }
cleared_order() { sed -n 's/.*--filter id=//p' "$DOCKER_LOG" | grep -xE "$1" | paste -sd ' '; }

fresh_repo
fresh_state
cp "$STATE" "$work/before.json"
output=$(run)
check "with nothing after it, it says what it would clear" "0|Old builds of this repo that nothing uses:|  3 old images (api 2, ears 1)|  6 old build steps in Docker's build cache|Clearing them frees about 1.6 GB." "$?|$(head -n 4 <<< "$output" | paste -sd '|' | sed 's/ The disk has [0-9]* of [0-9]* GB free\.$//')"
check "says it did nothing, and the word that does" "Nothing was cleared. To clear them: bash host/old-builds.sh clear" "$(tail -n 1 <<< "$output")"
check "and asks Docker for no change at all" "0|same" "$(changes)|$(python3 -I -c 'import json, sys; one, two = (json.load(open(path)) for path in sys.argv[1:]); two.pop("asked", 0); print("same" if one == two else "changed")' "$work/before.json" "$STATE")"
check "it says how far back undo goes, and since when it keeps everything for that" "1" "$(grep -c '^Kept: .* built since 20 Dec, 10:00 (undo may need it to go back to 891)' <<< "$output")"

fresh_state
output=$(run clear)
check "clear works" "0" "$?"
left=$(images_left)
check "it leaves every image with a name, one a stopped container uses, what the version undo goes back to was built as, and the last old one of a part" "03456" "$(grep -o '[0-6]' <<< "$left" | paste -sd '' | tr -d '\n')"
check "one I gave a name, however old, and every one of another project's are never even counted" "de" "$(grep -o '[de]' <<< "$left" | tr -d '\n')"
check "one built by docker build, which has no label, is known by the steps in its history: only the older of ears's two goes, and one from elsewhere and one it can't place are left" "89ab" "$(grep -o '[7-9ab]' <<< "$left" | tr -d '\n')"
check "one tagged again since, by a build that came whole from the cache, counts from then and not from when it was first made" "1" "$(grep -c c <<< "$left")"
check "of the build steps it leaves what the version undo goes back to needs, whatever those are built on however old, what's in use or part of an image, what was built with what's running, and anything it can't place" "conf npm1 pkg1 bas9 src3 src4 busy shar game make ctxt odd1 robo" "$(steps_left)"
check "a step on top of another goes first, since Docker keeps one that something is built on" "tsc1 src1|npm0 pkg0 bas0" "$(cleared_order 'tsc1|src1')|$(cleared_order 'npm0|pkg0|bas0')"
check "it says what went, with the step only an image it cleared was keeping" "1" "$(grep -cE '^Cleared 3 old images and 7 old build steps, about 1\.6 GB\.' <<< "$output")"
check "each thing is cleared by its own id: Docker is never told to clear whatever it likes" "3|7|0" "$(grep -cE '^docker image rm --no-prune sha256:[0-9a-f]{64}$' "$DOCKER_LOG")|$(grep -cE '^docker builder prune --all --force --filter id=[a-z0-9]+$' "$DOCKER_LOG")|$(grep -E ' (rm|prune|rmi) ' "$DOCKER_LOG" | grep -vcE '^docker (image rm --no-prune sha256:[0-9a-f]{64}|builder prune --all --force --filter id=[a-z0-9]+)$')"
check "an image is never forced, so Docker's own refusal stands" "0" "$(grep 'image rm' "$DOCKER_LOG" | grep -cE -- ' (-f|--force)')"
check "nothing it says to Docker changes a volume, a network or a container" "0" "$(grep -cE 'docker (volume|network|container|system prune|rm |compose (down|rm|stop|up))' "$DOCKER_LOG")"
output=$(run)
check "and a second look finds nothing" "0|1" "$?|$(grep -c "^There's nothing old to clear from building this repo\." <<< "$output")"

fresh_state
output=$(REFUSES="sha256:$(printf '1%.0s' {1..64})" run clear)
check "if Docker won't let one go, the rest still go and it says so" "0|1|1" "$?|$(images_left | grep -c 1)|$(grep -c "^1 thing couldn't be cleared, because Docker says something still uses it or it's gone already" <<< "$output")"

fresh_state
TAGGED_LATE="sha256:$(printf '2%.0s' {1..64})" run clear > /dev/null
check "an image given a name between looking and clearing is left" "1" "$(images_left | grep -c 2)"

fresh_repo
take_out 2026-12-27T09:00:00Z
fresh_state
output=$(run)
check "once the last batch is taken back out its commits don't count, and undo would go back past the one before" "1" "$(grep -c 'built since 10 Dec, 10:00 (undo may need it to go back to 890)' <<< "$output")"

fresh_repo
batch 2026-12-27T08:00:00Z "894: robots" robots/one.ts
fresh_state
output=$(run)
check "a part that hadn't changed for weeks before the last batch is kept back to then, or undo couldn't rebuild it from what's there" "1" "$(grep -c 'built since 1 Nov, 11:00 (undo may need it to go back to 893)' <<< "$output")"

fresh_repo
rm "$repo/.git/logs/HEAD"
fresh_state
output=$(run clear)
check "with no history to say where undo goes, it clears nothing" "1|1|0" "$?|$(grep -c "doesn't say which version undo would go back to" <<< "$output")|$(changes)"

fresh_repo
mkdir "$repo/patches"
fresh_state
exec 8> "$repo/patches/.lock"
flock 8
output=$(run clear 8>&-)
check "while host/patches.sh is going it clears nothing, and asks Docker nothing" "1|1|" "$?|$(grep -c '^bash host/patches.sh is going' <<< "$output")|$(cat "$DOCKER_LOG")"
run 8>&- > /dev/null
check "but it can still say what's there" "0" "$?"
exec 8>&-
fresh_state
touch "$repo/patches/.state"
output=$(run clear)
check "nor while a run of it that stopped part way is waiting to be finished" "1|1|" "$?|$(grep -c 'stopped part way' <<< "$output")|$(cat "$DOCKER_LOG")"
rm "$repo/patches/.state"

for broken in 'system df*' 'image ls -a*' 'image inspect sha*' 'ps -aq*' 'inspect --format*' 'image ls --no-trunc*' 'image history*' 'compose images*'; do
  fresh_state
  DOCKER_FAIL="$broken" run clear > /dev/null
  check "if Docker doesn't answer, nothing is cleared: $broken" "1|0" "$?|$(changes)"
done
fresh_state
output=$(GARBAGE=yes run clear)
check "nor if what it says makes no sense" "1|0|1" "$?|$(changes)|$(grep -c "^What Docker said couldn't be read" <<< "$output")"

fresh_state
for words in "clear everything" "all" "--force" "prune"; do
  output=$(run $words)
  check "any other word is refused: $words" "2|Usage: bash host/old-builds.sh [clear]" "$?|$output"
done
check "before Docker is asked for anything" "" "$(cat "$DOCKER_LOG")"

check "nothing runs it by itself: no unit, no compose file, no chore, nothing Jarvis or the hub can start, and no other script" "" "$(cd "$real" && git grep -lF 'old-builds' -- host compose docker-compose.yaml chores api/src hub mcp/src jarvis/src ears/src .github .claude/settings.json ':!host/old-builds.sh' ':!host/old-builds.test.sh' ':!host/hub-update.sh' ':!host/look-words.py')"
check "and the words for Claude's page only say it's there to run" "1|1" "$(cd "$real" && grep -c 'old-builds' host/look-words.py)|$(cd "$real" && grep -cE '^ +said\.append\(f"[^"]* bash host/old-builds\.sh on the server says what would go, and only clears it when told to\."\)$' host/look-words.py)"
check "and the update script only says there's nothing to do for it" "1|1" "$(cd "$real" && grep -c 'old-builds' host/hub-update.sh)|$(cd "$real" && grep -cF '[ "$1" = host/old-builds.sh ]; then' host/hub-update.sh)"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
