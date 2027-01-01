#!/bin/bash

set -u

repo="$(cd "$(dirname "$0")/.." && pwd)"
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

unpinned_allowed=""

image_files() {
  git -C "$1" ls-files --cached --others --exclude-standard 2> /dev/null | awk '
    { name = tolower($0); sub(/^.*\//, "", name) }
    name ~ /compose.*\.ya?ml$/ { print "compose\t" $0; next }
    name ~ /^(dockerfile|containerfile)/ || name ~ /\.(dockerfile|containerfile)$/ { print "dockerfile\t" $0 }
  ' | while IFS=$'\t' read -r type file; do
    [ -f "$1/$file" ] && printf '%s\t%s\n' "$type" "$file"
  done
}

image_key='(^|[{,[:space:]])["'"'"']?image["'"'"']?[[:space:]]*:'

compose_images() {
  awk -v image_key="$image_key" '
    function flush() {
      if (service != "" && image != "") print (own ? "own" : "pull") "\t" service "\t" image
      image = ""
      own = 0
    }
    function unchecked(what) { print "unchecked\tline " FNR "\t" what }
    /^[[:space:]]*#/ { next }
    /^services:[[:space:]]*$/ { flush(); inside = 1; service = ""; extends = 0; next }
    /^[^[:space:]]/ { flush(); inside = 0; service = ""; extends = 0 }
    inside && /^  [^[:space:]#][^:]*:[[:space:]]*$/ { flush(); service = $1; sub(/:$/, "", service); extends = 0; next }
    inside && /^    [^[:space:]]/ { extends = ($0 ~ /^    extends[[:space:]]*:/) }
    inside && service != "" && /^    image:/ { value = $0; sub(/^    image:[[:space:]]*/, "", value); sub(/[[:space:]]+#.*$/, "", value); gsub(/["\047]/, "", value); sub(/[[:space:]]+$/, "", value); image = value; next }
    inside && service != "" && /^    pull_policy:[[:space:]]*(never|build)[[:space:]]*$/ { own = 1; next }
    /^include[[:space:]]*:/ { unchecked("include") }
    extends && /(^|[{,[:space:]])file[[:space:]]*:/ { unchecked("extends-file") }
    /dockerfile_inline[[:space:]]*:/ { unchecked("dockerfile_inline") }
    /docker-image:\/\// { value = $0; sub(/^.*docker-image:\/\//, "", value); sub(/["\047,}[:space:]].*$/, "", value); print "pull\tline " FNR "\t" value }
    $0 ~ image_key { unchecked("image-line") }
    END { flush() }
  ' "$1"
}

dockerfile_images() {
  awk '
    function unquote(value) { gsub(/["\047]/, "", value); return value }
    function pulled(source, ref) {
      if (ref ~ /^[0-9]+$/ || tolower(ref) in stages) return
      print "pull\t" source " line " start "\t" ref
    }
    {
      if (joined == "") start = FNR
      if ($0 ~ /\\[[:space:]]*$/) { piece = $0; sub(/\\[[:space:]]*$/, " ", piece); joined = joined piece; next }
      text = joined $0
      joined = ""
    }
    text ~ /^[[:space:]]*#/ {
      if (tolower(text) ~ /^#[[:space:]]*syntax[[:space:]]*=/) { value = text; sub(/^#[^=]*=[[:space:]]*/, "", value); sub(/[[:space:]].*$/, "", value); print "pull\tsyntax line " start "\t" value }
      next
    }
    {
      sub(/^[[:space:]]+/, "", text)
      count = split(text, word, /[[:space:]]+/)
      instruction = toupper(word[1])
      i = 2
      if (instruction == "ONBUILD") { instruction = toupper(word[2]); i = 3 }
      if (instruction == "FROM") {
        while (i <= count && substr(word[i], 1, 2) == "--") i++
        ref = word[i]
        if (tolower(ref) == "scratch") print "scratch\tFROM line " start "\t" ref
        else if (tolower(ref) in stages) print "stage\tFROM line " start "\t" ref
        else print "pull\tFROM line " start "\t" ref
        if (i + 2 <= count && toupper(word[i + 1]) == "AS") stages[tolower(word[i + 2])] = 1
        next
      }
      for (j = i; j <= count && substr(word[j], 1, 2) == "--"; j++) {
        option = word[j]
        if ((instruction == "COPY" || instruction == "ADD") && tolower(option) ~ /^--from=/) pulled("COPY --from", unquote(substr(option, 8)))
        if (instruction == "RUN" && tolower(option) ~ /^--mount=/) {
          parts = split(substr(option, 9), part, ",")
          for (k = 1; k <= parts; k++) if (tolower(part[k]) ~ /^from=/) pulled("RUN --mount", unquote(substr(part[k], 6)))
        }
      }
    }
  ' "$1"
}

images_in() {
  local type file
  while IFS=$'\t' read -r type file; do
    if [ "$type" = compose ]; then
      compose_images "$1/$file"
    else
      dockerfile_images "$1/$file"
    fi | while IFS= read -r line; do printf '%s\t%s\t%s\n' "$type" "$file" "$line"; done
  done < <(image_files "$1")
}

pinned_form='^[^@[:space:]]+:[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}@sha256:[0-9a-f]{64}$'

findings() {
  local allowed="$2" type file kind where ref key digest pair
  local -A digests=()
  local -A used=()
  while IFS=$'\t' read -r type file kind where ref; do
    case "$kind" in
      unchecked)
        if [[ " $allowed " == *" $file $ref "* ]]; then
          used["$file $ref"]=1
        else
          echo "not checked here, so pin it another way or name it in the exceptions: $file $where $ref"
        fi
        ;;
      own) [[ "$ref" == home-hub-* ]] || echo "an image that's never pulled isn't one of the repo's own (home-hub-): $file $where $ref" ;;
      pull)
        if [[ "$ref" =~ $pinned_form ]]; then
          key="${ref%@*}"
          digest="${ref#*@}"
          if [ -n "${digests[$key]:-}" ] && [ "${digests[$key]}" != "$digest" ]; then echo "two digests for $key: ${digests[$key]} and $digest"; fi
          digests[$key]="$digest"
        elif [[ " $allowed " == *" $file $ref "* ]]; then
          used["$file $ref"]=1
        else
          echo "not pinned by tag and digest: $file $ref"
        fi
        ;;
    esac
  done < <(images_in "$1")
  set -- $allowed
  while [ "$#" -ge 2 ]; do
    pair="$1 $2"
    [ -n "${used[$pair]:-}" ] || echo "on the unpinned list but not found unpinned (pinned now? take it off the list): $pair"
    shift 2
  done
}

listed=$(image_files "$repo")
check "git lists the repo's files, so the test can read them" "yes" "$([ -n "$listed" ] && echo yes || echo no)"
for file in "$repo"/docker-compose.yaml "$repo"/compose/*.yaml "$repo"/*/Dockerfile; do
  file="${file#"$repo"/}"
  check_has "it reads $file" "$(printf '\t%s' "$file")" "$listed"
done

found=$(images_in "$repo")
lines_of() {
  awk -F '\t' -v type="$1" '$1 == type { print $2 }' <<< "$listed" | while IFS= read -r file; do grep -v -E '^[[:space:]]*#' "$repo/$file" | grep -c ${3:-} -E "$2"; done | awk '{ sum += $1 } END { print sum + 0 }'
}
check "every line with an image key in the compose files is read" "$(lines_of compose "$image_key")" "$(awk -F '\t' '$1 == "compose" && (($3 == "pull" || $3 == "own") && $4 !~ /^line / || $3 == "unchecked" && $5 == "image-line")' <<< "$found" | grep -c .)"
check "every FROM line in the Dockerfiles is read" "$(lines_of dockerfile '^[[:space:]]*FROM[[:space:]]' -i)" "$(awk -F '\t' '$1 == "dockerfile" && $4 ~ /^FROM line /' <<< "$found" | grep -c .)"
check "the compose files have 21 images from a registry and 3 of the repo's own, and the Dockerfiles 11 FROM lines from a registry" "21 3 11" "$(awk -F '\t' '$1 == "compose" && $3 == "pull" { p++ } $1 == "compose" && $3 == "own" { o++ } $1 == "dockerfile" && $3 == "pull" && $4 ~ /^FROM line / { d++ } END { print p + 0, o + 0, d + 0 }' <<< "$found")"
check "every image pulled from a registry is pinned as name:tag@sha256:<digest>, the tag kept so it reads, apart from the named exceptions, and the same name:tag has one digest everywhere" "" "$(findings "$repo" "$unpinned_allowed")"
node_pin=$(awk -F '\t' '$3 == "pull" && $5 ~ /^node:26-alpine@/ { sub(/^[^@]*@/, "", $5); print $5; exit }' <<< "$found")
check "the scripts that run node:26-alpine themselves pin it to the Dockerfiles' digest, so a test or a chore runs on the build the images do" "" "$(git -C "$repo" ls-files 'host/*.sh' | grep -v '\.test\.sh$' | while IFS= read -r file; do grep -oE 'node:26-[a-z]+[^[:space:]"'"'"']*' "$repo/$file" | grep -vxF "node:26-alpine@$node_pin" | sed "s#^#$file #"; done)"
check "nothing still names the two Node builds from before 26.15.1, which has a security fix, docs and tests included" "" "$(git -C "$repo" grep -l -e '8996bb''5821d6' -e '0266f6''c9d930')"
pinned_tags=$(awk -F '\t' '$3 == "pull" && $5 ~ /@sha256:/ { sub(/@.*$/, "", $5); print $5 }' <<< "$found" | sort -u)
check "README's own commands name Node and Caddy by tags the files pin, and by the tag alone, as its Pinned images section says, so no digest there goes stale when a pin moves" "" "$(grep -oE '(node|caddy):[0-9][A-Za-z0-9_.@:-]*' "$repo/README.md" | sed 's/[.:]*$//' | sort -u | grep -vxF "$pinned_tags")"
on_node=$(awk -F '\t' '$3 == "pull" && $5 ~ /^node:26-alpine@/ && $2 ~ /\/Dockerfile$/ { sub(/\/.*$/, "", $2); print $2 }' <<< "$found" | LC_ALL=C sort -u | paste -sd ' ')
check "README's steps for a new node:26-alpine name everything built on it: what to build again, and each folder's pull request" "$on_node|$on_node" "$(grep -m 1 '^For `node:26-alpine`, rebuild' "$repo/README.md" | sed "s/Jarvis's sound image/jarvis/" | grep -oE '\b(api|ears|jarvis|mcp|openscad|robots)\b' | LC_ALL=C sort -u | paste -sd ' ')|$(grep -oE 'when `node:26-alpine` moves [^.]* from the Dockerfile entry' "$repo/README.md" | grep -oE '`/[a-z]+`' | tr -d '`/' | LC_ALL=C sort -u | paste -sd ' ')"
check "the repo's own images are never pulled: the lab's build of the API and Jarvis's sound image" "compose/docker-compose.lab.yaml lab-standin home-hub-lab-api:lab|compose/docker-compose.lab.yaml api home-hub-lab-api:lab|compose/docker-compose.sound.yaml jarvis home-hub-jarvis" "$(awk -F '\t' '$3 == "own" { print $2 " " $4 " " $5 }' <<< "$found" | paste -sd '|')"
check "the services built here have no image line to pin" "api blender ears look mcp openscad robots" "$(awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /^    build: / { print name }' "$repo/docker-compose.yaml" | sort | paste -sd ' ')"

app_rows=$(sed -n '/^### Newer versions of the ready-made apps$/,/^### /p' "$repo/README.md" | sed -nE 's/^\| ([A-Z][A-Za-z ]+|qBittorrent) \| [0-9][0-9A-Za-z._]* \| `([0-9a-f]{12})` \|$/\1 \2/p' | sed 's/^Uptime Kuma/kuma/' | tr '[:upper:]' '[:lower:]')
app_pins=$(awk -F '\t' '$2 == "docker-compose.yaml" && $4 ~ /^(seerr|homepage|kuma|byparr|prowlarr|sonarr|radarr|qbittorrent|adguard|caddy|jellyfin)$/ { digest = $5; sub(/^.*@sha256:/, "", digest); print $4 " " substr(digest, 1, 12) }' <<< "$found")
check "README's table of the ready-made apps names a version for the digest each one is pinned to" "$(LC_ALL=C sort <<< "$app_pins")" "$(LC_ALL=C sort <<< "$app_rows")"
check "Seerr isn't back on 3.4.1, which lets anybody on the network fill the disk with no sign-in (GHSA-849x-56wc-5rrv)" "" "$(git -C "$repo" grep -l -e 'f4768d''e5f616')"
check "Homepage isn't back on 2.1.2, which lets anybody on the network send requests to the other apps with the keys it holds (GHSA-669x-4pg4-w24r)" "" "$(git -C "$repo" grep -l -e 'da9dca''9ec258')"
check "Uptime Kuma isn't back on 2.5.3, from before its autumn 2026 security fixes (GHSA-v2p3-6f5h-6hhf)" "" "$(git -C "$repo" grep -l -e '3e24e9''6c89ef')"
check "Byparr isn't back on 3.0.4, which opens other people's pages without its autumn 2026 fixes" "" "$(git -C "$repo" grep -l -e '874f71''9518f6')"
check "Prowlarr isn't back on 2.5.2.5491, which believes any address a request on the home network claims to come from" "" "$(git -C "$repo" grep -l -e '91844f''a2c927')"
check "Sonarr isn't back on 4.0.19.2979, which believes any address a request on the home network claims to come from" "" "$(git -C "$repo" grep -l -e '4d9df3''14875e')"
check "Radarr isn't back on 6.3.0.10514, which believes any address a request on the home network claims to come from" "" "$(git -C "$repo" grep -l -e '119aaa''4a4f73')"
check "qBittorrent isn't back on 5.2.3, from before titles were made safe in its page and only web links could be opened from a feed" "" "$(git -C "$repo" grep -l -e '8d48fa''8c619c')"
check "AdGuard isn't back on 0.107.79, from before its autumn 2026 security fixes (GHSA-m4q5-2f42-6fcx, GHSA-8xv2-p3c9-j63f)" "" "$(git -C "$repo" grep -l -e 'aba9e3''bf0613')"

work=$(mktemp -d) || exit 1
trap 'rm -rf "$work"' EXIT

d64=$(printf 'a%.0s' $(seq 1 64))
e64=$(printf 'e%.0s' $(seq 1 64))

fake() {
  rm -rf "$work/repo"
  mkdir -p "$work/repo/compose" "$work/repo/app"
  git -C "$work/repo" init -q
  printf 'services:\n  web:\n    image: caddy:2@sha256:%s\n    pull_policy: missing\n  own:\n    image: home-hub-thing\n    pull_policy: never\n  child:\n    extends:\n      service: web\n    environment:\n      IMAGE_NAME: plain\n\nnetworks:\n  inner:\n' "$d64" > "$work/repo/docker-compose.yaml"
  printf '# syntax=docker/dockerfile:1@sha256:%s\nFROM node:26-alpine@sha256:%s AS build\nRUN --mount=type=cache,target=/root/.npm true\nFROM build AS test\nCOPY --from=build /a /b\nCOPY --from=0 /a /c\nRUN --mount=type=bind,from=build,target=/x \\\n    true\nFROM scratch\nFROM node:26-alpine@sha256:%s\n' "$d64" "$d64" "$d64" > "$work/repo/app/Dockerfile"
}

scan() {
  findings "$work/repo" "${1:-}"
}

fake
check "a fake repo with every image pinned, build stages used by FROM, COPY --from (by name and number) and RUN --mount, scratch, a pinned syntax line and an extends within the file has nothing to say" "" "$(scan)"

fake
sed -i "s#caddy:2@sha256:$d64#caddy:2#" "$work/repo/docker-compose.yaml"
check "a compose image on a tag alone is caught" "not pinned by tag and digest: docker-compose.yaml caddy:2" "$(scan)"

fake
sed -i "s#caddy:2@sha256:$d64#caddy:latest#" "$work/repo/docker-compose.yaml"
check "and one on :latest" "not pinned by tag and digest: docker-compose.yaml caddy:latest" "$(scan)"

fake
sed -i "s#caddy:2@sha256:$d64#\"caddy:2@sha256:${d64:0:63}\"#" "$work/repo/docker-compose.yaml"
check "a digest one character short is caught, in quotes too" "not pinned by tag and digest: docker-compose.yaml caddy:2@sha256:${d64:0:63}" "$(scan)"

fake
sed -i "s#caddy:2@sha256:$d64#caddy@sha256:$d64#" "$work/repo/docker-compose.yaml"
check "a digest without its tag is caught, since the tag is what says which version it is" "not pinned by tag and digest: docker-compose.yaml caddy@sha256:$d64" "$(scan)"

fake
sed -i "s#caddy:2@sha256:$d64#caddy:2@sha512:$d64$d64#" "$work/repo/docker-compose.yaml"
check "only a sha256 digest counts" "not pinned by tag and digest: docker-compose.yaml caddy:2@sha512:$d64$d64" "$(scan)"

fake
sed -i 's#^FROM node:26-alpine@sha256:[0-9a-f]* AS build$#from --platform=$BUILDPLATFORM node:26-alpine AS build#' "$work/repo/app/Dockerfile"
check "an unpinned FROM is caught, in lower case and with --platform" "not pinned by tag and digest: app/Dockerfile node:26-alpine" "$(scan)"

fake
printf 'FROM ${BASE}\n' > "$work/repo/app/Dockerfile.dev"
check "a FROM from a build argument can't be checked, so it's caught" "not pinned by tag and digest: app/Dockerfile.dev \${BASE}" "$(scan)"

fake
printf 'services:\n  extra:\n    image: busybox\n' > "$work/repo/compose/docker-compose.extra.yml"
check "a new compose file in any folder is read, .yml too" "not pinned by tag and digest: compose/docker-compose.extra.yml busybox" "$(scan)"

fake
mkdir -p "$work/repo/tools"
printf 'FROM alpine:3\n' > "$work/repo/tools/Containerfile"
check "and a Containerfile" "not pinned by tag and digest: tools/Containerfile alpine:3" "$(scan)"

fake
printf 'services:\n  extra:\n    image: busybox\n' > "$work/repo/compose.override.yaml"
printf 'compose.override.yaml\n' > "$work/repo/.gitignore"
check "a git-ignored file isn't the repo's, so it isn't read" "" "$(scan)"

fake
sed -i 's#^    image: home-hub-thing$#    image: evil/thing#' "$work/repo/docker-compose.yaml"
check "an image with pull_policy never that isn't one of the repo's own is caught" "an image that's never pulled isn't one of the repo's own (home-hub-): docker-compose.yaml own evil/thing" "$(scan)"

fake
sed -i '/^    pull_policy: never$/d' "$work/repo/docker-compose.yaml"
check "one of the repo's own names that compose could pull is caught" "not pinned by tag and digest: docker-compose.yaml home-hub-thing" "$(scan)"

fake
printf 'x-base: &base\n    image: busybox\nservices:\n  web:\n    <<: *base\n' > "$work/repo/compose/docker-compose.anchor.yaml"
check "an image line outside a service's own place is caught" "not checked here, so pin it another way or name it in the exceptions: compose/docker-compose.anchor.yaml line 2 image-line" "$(scan)"

fake
printf 'services:\n  web: { image: nginx }\n  api:\n    image : nginx\n' > "$work/repo/compose/docker-compose.flow.yaml"
check "and so are an image in flow style and one with a space before its colon" "not checked here, so pin it another way or name it in the exceptions: compose/docker-compose.flow.yaml line 2 image-line
not checked here, so pin it another way or name it in the exceptions: compose/docker-compose.flow.yaml line 4 image-line" "$(scan)"

fake
printf 'services:\n  web:\n    build:\n      context: .\n      dockerfile_inline: |\n        FROM alpine:3\n' > "$work/repo/compose/docker-compose.inline.yaml"
check "a Dockerfile written inside a compose file isn't read, so it's caught" "not checked here, so pin it another way or name it in the exceptions: compose/docker-compose.inline.yaml line 5 dockerfile_inline" "$(scan)"

fake
printf 'include:\n  - other.yaml\nservices:\n  web:\n    extends:\n      file: base.yml\n      service: web\n  api:\n    extends: { file: base.yml, service: api }\n' > "$work/repo/compose/docker-compose.more.yaml"
check "include and extends from another file bring in services the test doesn't read, so they're caught" "not checked here, so pin it another way or name it in the exceptions: compose/docker-compose.more.yaml line 1 include
not checked here, so pin it another way or name it in the exceptions: compose/docker-compose.more.yaml line 6 extends-file
not checked here, so pin it another way or name it in the exceptions: compose/docker-compose.more.yaml line 9 extends-file" "$(scan)"
check "and one named in the exceptions is let through" "not checked here, so pin it another way or name it in the exceptions: compose/docker-compose.more.yaml line 1 include" "$(scan "compose/docker-compose.more.yaml extends-file")"

fake
printf 'services:\n  web:\n    build:\n      context: .\n      additional_contexts:\n        base: docker-image://alpine:3\n' > "$work/repo/compose/docker-compose.context.yaml"
check "an image a build takes as a context is caught" "not pinned by tag and digest: compose/docker-compose.context.yaml alpine:3" "$(scan)"

fake
sed -i "s|^# syntax=docker/dockerfile:1@sha256:$d64$|#Syntax = docker/dockerfile:1|" "$work/repo/app/Dockerfile"
check "the syntax line's image is pulled too, so an unpinned one is caught, whatever its case and spaces" "not pinned by tag and digest: app/Dockerfile docker/dockerfile:1" "$(scan)"

fake
printf 'FROM node:26-alpine@sha256:%s\nCOPY --from=nginx:latest /etc/nginx /etc/nginx\nRUN --mount=type=bind,from=alpine:3,target=/a true\nRUN \\\n  --mount=target=/b,from=busybox \\\n  true\nonbuild copy --from=redis:7 /x /y\n' "$d64" > "$work/repo/app/Dockerfile.copy"
check "an image COPY --from or RUN --mount takes from a registry is caught, after a line break and under ONBUILD too" "not pinned by tag and digest: app/Dockerfile.copy nginx:latest
not pinned by tag and digest: app/Dockerfile.copy alpine:3
not pinned by tag and digest: app/Dockerfile.copy busybox
not pinned by tag and digest: app/Dockerfile.copy redis:7" "$(scan)"

fake
mkdir -p "$work/repo/tools"
for name in Dockerfile-dev Dockerfile_prod Containerfile.web web.containerfile; do printf 'FROM alpine:3\n' > "$work/repo/tools/$name"; done
check "files named Dockerfile-, Dockerfile_, Containerfile. or .containerfile are read" "not pinned by tag and digest: tools/Containerfile.web alpine:3
not pinned by tag and digest: tools/Dockerfile-dev alpine:3
not pinned by tag and digest: tools/Dockerfile_prod alpine:3
not pinned by tag and digest: tools/web.containerfile alpine:3" "$(scan | sort)"

fake
sed -i "0,/node:26-alpine@sha256:$d64/s//node:26-alpine@sha256:$e64/" "$work/repo/app/Dockerfile"
check "the same name:tag with two digests is caught" "two digests for node:26-alpine: sha256:$e64 and sha256:$d64" "$(scan)"

fake
sed -i "s#caddy:2@sha256:$d64#caddy:2#" "$work/repo/docker-compose.yaml"
check "a named exception lets that one image through in that one file" "" "$(scan "docker-compose.yaml caddy:2")"
check "but not in another file" "not pinned by tag and digest: docker-compose.yaml caddy:2
on the unpinned list but not found unpinned (pinned now? take it off the list): app/Dockerfile caddy:2" "$(scan "app/Dockerfile caddy:2")"

fake
check "an exception that's pinned now has to come off the list" "on the unpinned list but not found unpinned (pinned now? take it off the list): docker-compose.yaml caddy:2" "$(scan "docker-compose.yaml caddy:2")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
