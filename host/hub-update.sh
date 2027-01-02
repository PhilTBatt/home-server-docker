#!/bin/bash

since=""
names_only=no
case "$1" in
  "") dry_run=no ;;
  --dry-run) dry_run=yes ;;
  --since)
    dry_run=no
    since="$2"
    if [ -z "$since" ] || [ $# -ne 2 ]; then
      echo "Usage: bash host/hub-update.sh [--dry-run | --since <commit>]" >&2
      exit 1
    fi
    ;;
  --steps)
    dry_run=yes
    names_only=yes
    ;;
  --still-up) ;;
  *)
    echo "Usage: bash host/hub-update.sh [--dry-run | --since <commit>]" >&2
    exit 1
    ;;
esac

cd "$(dirname "$0")/.." || exit 1

forget_early_keys() {
  local early
  [ ! -t 0 ] || IFS= read -r -s -t 0.2 -N 100000 early || true
}

apps_now() {
  local ids seen
  ids=$(docker ps -aq --no-trunc --filter "label=com.docker.compose.project.working_dir=$PWD" --filter label=com.docker.compose.oneoff=False 2> /dev/null) || return 1
  [ -n "$ids" ] || return 0
  seen=$(docker inspect --format '{{slice .Name 1}} {{.Id}} {{.State.Status}} {{.RestartCount}} {{.State.StartedAt}} {{index .Config.Labels "com.docker.compose.service"}}' $ids 2> /dev/null)
  [ -n "$seen" ] || return 1
  awk '
    FNR == NR { if (/^  [A-Za-z0-9][^ ]*:[ \t]*$/) name = substr($1, 1, length($1) - 1); if (/^    profiles:/) asked[name] = 1; next }
    !($6 in asked)
  ' docker-compose.yaml - <<< "$seen"
}

lately() {
  date -u -d "@$(($(date +%s) - 120))" +%Y-%m-%dT%H:%M:%S
}

apps_fine() {
  apps_now | awk -v lately="$(lately)" '$3 == "running" && !($4 > 0 && $5 >= lately) { print $1, $2, $4 }'
}

listed() {
  paste -sd ' ' <<< "$1" | sed 's/ /, /g'
}

still_up() {
  local now judged down still words="Everything that was running still is." stopped="Not running, and not because of this"
  sleep "${HUB_SETTLE_SECONDS:-15}"
  now=$(apps_now) || { echo "Docker couldn't be asked whether everything is still running." >&2; return 1; }
  [ -n "${HUB_WERE_UP+set}" ] || { words="Nothing keeps stopping."; stopped="Not running now, which may be your own doing"; }
  judged=$(awk -v before="${HUB_WERE_UP-by hand}" -v lately="$(lately)" '
    BEGIN {
      count = split(before, lines, "\n")
      for (at = 1; at <= count; at++) if (split(lines[at], one, " ") == 3) { id[one[1]] = one[2]; restarts[one[1]] = one[3] }
    }
    $1 !~ /^[A-Za-z0-9][A-Za-z0-9_.-]*$/ { next }
    before == "by hand" { if ($3 == "restarting" || $3 == "created" || $3 == "dead" || ($4 >= 2 && $5 >= lately)) print "down", $1; else if ($3 != "running") print "still", $1; next }
    $1 in id { if ($3 != "running" || $4 - (id[$1] == $2 && $4 >= restarts[$1] ? restarts[$1] : 0) >= 2) print "down", $1; next }
    $3 == "restarting" || $3 == "created" || $3 == "dead" { print "still", $1 }
  ' <<< "$now" | LC_ALL=C sort)
  down=$(sed -n 's/^down //p' <<< "$judged")
  still=$(sed -n 's/^still //p' <<< "$judged")
  [ -z "$still" ] || echo "$stopped: $(listed "$still")"
  [ -n "$down" ] || { echo "$words"; return 0; }
  echo "Not staying up: $(listed "$down"). See why with:" >&2
  sed 's/^/  docker logs --tail 20 /' <<< "$down" >&2
  return 1
}

hub_said() {
  { { echo; echo "What the hub said last (on this screen only, since it can hold addresses):"; docker logs --tail 20 api 2>&1; } > /dev/tty; } 2> /dev/null || true
}

if [ "${1:-}" = --still-up ]; then
  still_up
  exit
fi

if [ "$names_only" = no ] && [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "You have uncommitted changes. Commit them first, then run this again." >&2
  exit 1
fi

if [ "$names_only" = yes ]; then
  before=$(git rev-parse --verify --quiet "${2:-}^{commit}") && after=$(git rev-parse --verify --quiet "${3:-}^{commit}") || exit 1
elif [ -n "$since" ]; then
  before=$(git rev-parse --verify --quiet "$since^{commit}") || { echo "There's no commit called $since here, so nothing was rebuilt." >&2; exit 1; }
  after=$(git rev-parse HEAD)
  if [ "$before" = "$after" ]; then
    echo "Nothing has changed since ${before:0:7}."
    exit 0
  fi
  if ! git merge-base --is-ancestor "$before" "$after"; then
    echo "${before:0:7} isn't in this server's history, so what changed since it can't be worked out. Nothing was rebuilt." >&2
    exit 1
  fi
else
  git fetch --quiet || exit 1
  before=$(git rev-parse HEAD)
  after=$(git rev-parse '@{upstream}') || exit 1

  if [ "$before" = "$after" ]; then
    echo "Already up to date."
    exit 0
  fi

  if ! git merge-base --is-ancestor "$before" "$after"; then
    echo "This server has commits that aren't on GitHub. Push them first, then run this again." >&2
    exit 1
  fi
fi

unlisted() {
  echo "Stopped: nothing was changed. Git couldn't list what the update changes ($1), so it can't be checked." >&2
  exit 1
}

changed=$(git -c core.quotePath=false diff --name-only --no-renames "$before" "$after") || unlisted "the changed files"
if grep -q '^"' <<< "$changed" || LC_ALL=C grep -q '[^ -~]' <<< "$changed"; then
  echo "Stopped: nothing was changed. A changed file's name has something other than plain letters, digits, spaces and punctuation in it (a tab, a quote mark git has to escape, an accent or a control character), so it can't be shown safely:"
  LC_ALL=C grep -e '^"' -e '[^ -~]' <<< "$changed" | cat -v | sed 's/^/  /'
  exit 1
fi

npm_in() {
  local hidden=""
  [ ! -f "$1/.env" ] || hidden=" -v /dev/null:/app/.env:ro"
  echo "docker run --rm -e npm_config_ignore_scripts=true --cap-drop ALL --security-opt no-new-privileges -u node -v $PWD/$1:/app$hidden -w /app node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 npm $2"
}

mcp_test() {
  echo "docker run --rm -u node -v $PWD/mcp:/repo/mcp -v $PWD/.claude/settings.json:/repo/.claude/settings.json:ro -v $PWD/.claude/skills/wall:/repo/.claude/skills/wall:ro -v $PWD/api/src/built-in.ts:/repo/api/src/built-in.ts:ro -v $PWD/api/src/modules/gadgetstudio/format.ts:/repo/api/src/modules/gadgetstudio/format.ts:ro -v $PWD/api/src/config.ts:/repo/api/src/config.ts:ro -v $PWD/api/src/modules/system/shown.ts:/repo/api/src/modules/system/shown.ts:ro -v $PWD/api/src/app.ts:/repo/api/src/app.ts:ro -v $PWD/api/src/unseen.ts:/repo/api/src/unseen.ts:ro -v $PWD/api/src/modules/robots/goals.ts:/repo/api/src/modules/robots/goals.ts:ro -v $PWD/api/src/modules/robots/routes.ts:/repo/api/src/modules/robots/routes.ts:ro -w /repo/mcp node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 npm test"
}

ears_services() {
  git show "$1:docker-compose.yaml" 2> /dev/null | awk '/^[^ ]/ { on = 0 } /^  [^ ]/ { on = /^  (ears|whisper|openwakeword):/ } on'
}

jarvis_service() {
  git show "$1:docker-compose.yaml" 2> /dev/null | awk '/^[^ ]/ { on = 0 } /^  [^ ]/ { on = /^  jarvis:/ } on'
}

to_start_ears() {
  echo "Ears changed. With JARVIS_EARS on push or wake, home-hub-jarvis restart starts it again with the change, muted as always, so only the unmute is left: bash host/ears.sh unmute. Otherwise: bash host/ears.sh start, then bash host/ears.sh unmute"
}

app_images() {
  git show "$1:docker-compose.yaml" 2> /dev/null | awk '/^[^ ]/ { on = 0 } /^  [^ ]/ { on = /^  (seerr|homepage|kuma|byparr|prowlarr|sonarr|radarr|qbittorrent|adguard|caddy|jellyfin):/ } on && /^(  [^ ]|    image: )/'
}
hold_apps=()
move_apps=()
if grep -q '^docker-compose\.yaml$' <<< "$changed" && git cat-file -e "$after:host/hub-apps.sh" 2> /dev/null; then
  hold_apps=("bash host/hub-apps.sh hold $before")
  [ "$(app_images "$before")" = "$(app_images "$after")" ] || move_apps=("bash host/hub-apps.sh move --after-update")
fi

steps=()
if grep -q '^api/' <<< "$changed"; then steps+=("docker compose build api"); fi
if grep -q '^openscad/' <<< "$changed"; then steps+=("docker compose build openscad"); fi
if grep -q '^blender/' <<< "$changed"; then steps+=("docker compose build blender"); fi
if grep -q '^robots/' <<< "$changed"; then steps+=("docker compose build robots"); fi
if grep -q -e '^api/' -e '^docker-compose\.yaml$' <<< "$changed" && git cat-file -e "$after:host/settings-check.sh" 2> /dev/null && git cat-file -e "$after:api/src/check-settings.ts" 2> /dev/null; then steps+=("bash host/settings-check.sh hub"); fi
if grep -q '^docker-compose\.yaml$' <<< "$changed"; then steps+=("${hold_apps[@]}" "docker compose up -d"); fi
if grep -q '^openscad/' <<< "$changed"; then steps+=("docker compose up -d openscad"); fi
if grep -q '^blender/' <<< "$changed"; then steps+=("docker compose up -d blender"); fi
if grep -q '^robots/' <<< "$changed"; then steps+=("docker compose up -d robots"); fi
if grep -qE '^(api/|docker-compose\.yaml$)' <<< "$changed"; then steps+=("docker compose up -d --wait api"); fi
if grep -q '^caddy/Caddyfile$' <<< "$changed"; then steps+=("docker compose restart caddy"); fi
if grep -qE '^(docker-compose\.yaml|caddy/Caddyfile)$' <<< "$changed"; then steps+=("bash host/hub-update.sh --still-up"); fi
if grep -q '^mcp/' <<< "$changed"; then steps+=("$(npm_in mcp ci)" "$(mcp_test)" "docker compose build mcp"); fi
if grep -qE '^(mcp/|docker-compose\.yaml$|host/hub-mcp\.sh$)' <<< "$changed" && git show "$after:host/hub-mcp.sh" 2> /dev/null | grep -qx '  check)'; then steps+=("bash host/hub-mcp.sh check"); fi
if [ -f look/on ] && git cat-file -e "$after:host/look.sh" 2> /dev/null && grep -qE '^(mcp/|docker-compose\.yaml$|compose/docker-compose\.look-(notes|zips)\.yaml$)' <<< "$changed"; then steps+=("bash host/look.sh refresh"); fi
if grep -q '^jarvis/package-lock\.json$' <<< "$changed"; then steps+=("$(npm_in jarvis ci)" "$(npm_in jarvis "run engine-check")"); fi
if [ -f jarvis/.env ] && [ -d jarvis/node_modules ] && grep -q '^docker-compose\.yaml$' <<< "$changed" && [ "$(jarvis_service "$before")" != "$(jarvis_service "$after")" ] && git show "$after:host/jarvis.sh" 2> /dev/null | grep -q '"\$1" = start-check'; then steps+=("bash host/jarvis.sh start-check"); fi
if git cat-file -e "$after:hub/package.json" 2> /dev/null && { grep '^hub/' <<< "$changed" | grep -qv '\.test\.js$' || [ -z "$(ls -A hub/dist 2> /dev/null)" ]; }; then steps+=("bash host/hub-build.sh"); fi
steps+=("${move_apps[@]}")
part_of() {
  case "$1" in
    "docker compose build api") echo hub-image ;;
    "docker compose build openscad") echo designer-image ;;
    "docker compose build blender") echo blender-image ;;
    "docker compose build robots") echo robots-image ;;
    "docker compose build mcp") echo tools-image ;;
    "bash host/hub-mcp.sh check") echo tools-image ;;
    "bash host/settings-check.sh hub") echo hub-settings ;;
    "bash host/hub-apps.sh move"*) echo apps ;;
    "bash host/hub-apps.sh hold"* | "docker compose up "* | "docker compose restart "* | "bash host/hub-update.sh --still-up") echo start ;;
    *" npm run engine-check" | "bash host/jarvis.sh start-check") echo jarvis-check ;;
    *"/jarvis:/app "*) echo jarvis-packages ;;
    *"/mcp:/app "*) echo tools-packages ;;
    *" -w /repo/mcp "*) echo tools-build ;;
    "bash host/look.sh refresh") echo claudes-page ;;
    "bash host/hub-build.sh") echo pages ;;
    *) echo rebuild ;;
  esac
}

if [ "$names_only" = yes ]; then
  for step in "${steps[@]}"; do part_of "$step"; done | uniq
  exit 0
fi

ears_changed=no
if grep -vE '\.test\.ts$' <<< "$changed" | grep -qE '^(ears|whisper|openwakeword)/|^compose/docker-compose\.(mic|voice)\.yaml$' || { grep -qx 'docker-compose\.yaml' <<< "$changed" && [ "$(ears_services "$before")" != "$(ears_services "$after")" ]; }; then ears_changed=yes; fi
installs=$(grep '^host/' <<< "$changed" | grep -v '^host/hub-' | grep -v '\.test\.')
added=$(git -c core.quotePath=false diff --name-only --no-renames --diff-filter=A "$before" "$after") || unlisted "the added files"
ignored=()
if [ -n "$added" ]; then
  kept_out=$(sed 's|^|./|' <<< "$added" | git check-ignore --no-index --stdin)
  [ $? -le 1 ] || unlisted "the files .gitignore keeps out"
  [ -z "$kept_out" ] || mapfile -t ignored < <(sed 's|^\./||' <<< "$kept_out")
fi
raw=$(git -c core.quotePath=false diff --raw --no-renames --no-abbrev "$before" "$after") || unlisted "the links"
links=$(awk '$2 == "120000" { sub(/^[^\t]*\t/, ""); print }' <<< "$raw")
always_on=no
if tmux -L jarvis has-session -t jarvis 2> /dev/null; then always_on=yes; fi

destination() {
  case "$1" in
    host/wifi-watchdog.sh) echo /usr/local/sbin/wifi-watchdog ;;
    host/backup.sh) echo /usr/local/sbin/home-hub-backup ;;
    host/updates.sh) echo /usr/local/sbin/home-hub-updates ;;
    host/backup-drill.sh) echo /usr/local/sbin/home-hub-backup-drill ;;
    host/runner.sh) echo /usr/local/bin/home-hub-runner ;;
    host/digest.sh) echo /usr/local/bin/home-hub-digest ;;
    host/explain.sh) echo /usr/local/bin/home-hub-explain ;;
    host/jarvis-always.sh) echo /usr/local/bin/home-hub-jarvis ;;
    host/morning-mic.sh) echo /usr/local/bin/home-hub-morning-mic ;;
    host/devices-scout.sh) echo /usr/local/bin/home-hub-scout ;;
    host/explorer.py) echo /usr/local/bin/home-hub-explorer ;;
    host/pad.py) echo /usr/local/bin/home-hub-pad ;;
    host/*.service | host/*.timer | host/*.path) echo "/etc/systemd/system/${1#host/}" ;;
  esac
}

watched=()
shown=()
shown_host=()
claude_files=()
while IFS= read -r file; do
  [ -n "$file" ] || continue
  if [[ "$file" =~ (^|/)(\.claude/|(CLAUDE|AGENTS)(\.local)?\.md$) ]]; then
    watched+=("$file")
    claude_files+=("$file")
    continue
  fi
  if grep -qxF -- "$file" <<< "$links" || [[ "$file" =~ (^|/)\.gitattributes$ ]]; then
    watched+=("$file")
    shown+=("$file")
    continue
  fi
  if [[ "$file" =~ ^(api|mcp|jarvis|ears|hub)/ ]] && [[ ! "$file" =~ (^|/)(Dockerfile[^/]*|\.dockerignore)$ ]]; then continue; fi
  if [[ "$file" =~ ^(docs|lab|\.github)/ ]] || [ "$file" = .gitleaksignore ]; then continue; fi
  if [[ "$file" =~ \.md$ ]]; then continue; fi
  if [[ "$file" =~ ^host/ ]] && [ -n "$(destination "$file")" ]; then continue; fi
  watched+=("$file")
  if [[ "$file" =~ ^host/ ]]; then
    [[ "$file" =~ \.test\.|\.example\. ]] || shown_host+=("$file")
  elif [[ "$file" =~ (^|/)(([^/]*[-.])?compose([-.][^/]*)?\.ya?ml|Dockerfile[^/]*|\.dockerignore|Caddyfile|\.mcp\.json|\.gitignore)$ ]]; then
    shown+=("$file")
  fi
done <<< "$changed"

install_command() {
  case "$1" in
    host/*.service | host/*.timer | host/*.path) echo "sudo install -m 644 $1 $(destination "$1")" ;;
    *) echo "sudo install $1 $(destination "$1")" ;;
  esac
}

by_hand() {
  if [ "$1" = host/daemon.json ]; then
    echo "  $1: sudo install -m 644 $1 /etc/docker/daemon.json, then sudo systemctl restart docker (this restarts every container)"
  elif [ -n "$(destination "$1")" ]; then
    echo "  $1: $(install_command "$1")"
  elif [ "$1" = host/move.sh ]; then
    echo "  $1: nothing to install or do. You run it from this folder when the new server is here"
  elif [ "$1" = host/patches.sh ]; then
    echo "  $1: nothing to install or do. The next batch goes in with the new one"
  elif [ "$1" = host/phone-patches.sh ] || [ "$1" = host/phone-patches.py ]; then
    echo "  $1: nothing to install or do. The runner runs it from this folder, and bash host/phone-patches.sh pair lets your phone put patches in"
  elif [ "$1" = host/restore.sh ]; then
    echo "  $1: nothing to install or do. You run it from this folder to try a whole restore: sudo bash host/restore.sh try"
  elif [ "$1" = host/look.sh ]; then
    echo "  $1: nothing to install or do. You run it from this folder to turn Claude's page on or off: bash host/look.sh"
  elif [ "$1" = host/zip-drop.py ]; then
    echo "  $1: nothing to install or do. host/look.sh and host/patches.sh run it from this folder"
  elif [ "$1" = host/look-words.py ]; then
    echo "  $1: nothing to install or do. host/look.sh and host/patches.sh run it from this folder"
  elif [ "$1" = host/try-hub.sh ]; then
    echo "  $1: nothing to install or do. You run it from this folder to try the hub, or a waiting zip, in a browser: bash host/try-hub.sh"
  elif [ "$1" = host/old-builds.sh ]; then
    echo "  $1: nothing to install or do. You run it from this folder when the disk is filling up, and it only looks until you tell it to clear"
  elif [ "$1" = host/tv-check.sh ]; then
    echo "  $1: nothing to install or do. You run it from this folder to check an LG TV: bash host/tv-check.sh"
  elif [ "$1" = host/bluetooth-setup.sh ]; then
    echo "  $1: nothing to install. You run it once from this folder: sudo bash host/bluetooth-setup.sh"
  else
    echo "  $1: install it by hand, as its step says"
  fi
}

print_installs() {
  [ -z "$installs" ] && return
  echo
  echo "These files run outside Docker and changed. Install them yourself:"
  for file in $installs; do by_hand "$file"; done
}

show_change() {
  git --no-pager -c core.quotePath=false diff --text --no-color --no-renames "$before" "$after" -- "${@/#/:(literal)}" | cat -v
}

print_reload() {
  [ "$reload" = yes ] || return 0
  echo "What you installed counts once you've run: sudo systemctl daemon-reload"
  for timer in "${timers[@]}"; do echo "and then: sudo systemctl try-restart ${timer/@./@*.}"; done
}

offer_installs() {
  [ -z "$installs" ] && return
  local reload=no timers=()
  began=$(date +%s)
  trap 'echo; echo "Stopped asking. The update itself is in."; took asking; print_reload; print_installs; tell_pages; exit 0' INT
  for file in $installs; do
    if [ -z "$(destination "$file")" ] || [ "$file" = host/daemon.json ]; then
      echo
      echo "Changed: $file. This one isn't installed by the script:"
      show_change "$file"
      by_hand "$file"
      continue
    fi
    echo
    echo "Changed: $file"
    show_change "$file"
    began=$(date +%s)
    forget_early_keys
    read -r -p "Install it to $(destination "$file")? [y/N] " answer || answer=""
    took asking
    if [ "$answer" != y ] && [ "$answer" != Y ]; then
      echo "Skipped. To install it later: $(install_command "$file")"
      continue
    fi
    if ! $(install_command "$file"); then
      echo "That didn't install. To try again: $(install_command "$file")"
      continue
    fi
    if [ "$file" = host/pad.py ]; then
      echo "Installed. The old one runs until it's restarted: sudo systemctl restart home-hub-pad@\$USER.service"
    else
      echo "Installed."
    fi
    installs=$(grep -vxF -- "$file" <<< "$installs")
    case "$file" in
      *.service) reload=yes ;;
      *@.timer) reload=yes; timer=${file#host/}; timers+=("${timer%@.timer}@*.timer") ;;
      *.timer | *.path) reload=yes; timers+=("${file#host/}") ;;
    esac
  done
  if [ "$reload" = yes ]; then
    echo
    echo "Running: sudo systemctl daemon-reload"
    sudo systemctl daemon-reload
    for timer in "${timers[@]}"; do
      timer="${timer/@./@*.}"
      echo "Running: sudo systemctl try-restart $timer"
      sudo systemctl try-restart "$timer"
    done
  fi
}

tell_pages() {
  [ "$pages" = failed ] || return 0
  echo
  if [ -n "$(ls -A hub/dist 2> /dev/null)" ]; then
    echo "One thing didn't work: the pages built from hub/src (the circuit studio and the wall's newer pages) couldn't be rebuilt, so the ones from before are still up. Everything else is in."
  else
    echo "One thing didn't work: the pages built from hub/src (the circuit studio and the wall's newer pages) couldn't be built, so they won't open yet. Everything else is in."
  fi
  echo "What went wrong is above. Once it's fixed: bash host/hub-build.sh"
}

warn_strays() {
  local strays
  strays=$(git -c core.quotePath=false ls-files --others -- ':(glob)**/CLAUDE*.md' ':(glob)**/AGENTS*.md' ':(glob)**/.claude/**' | grep -vxE 'CLAUDE\.local\.md|\.claude/settings\.local\.json|\.claude/scheduled_tasks\.json|\.claude/worktrees/[^/]+/|.*node_modules/.*')
  if [ -n "$strays" ]; then
    echo
    echo "Warning: these Claude Code files aren't in git, so nothing from GitHub made them, and Claude Code reads them when it works in their folder. A container that can write there could have. Read them, and delete any you didn't make:"
    sed 's/^/  /' <<< "$strays" | cat -v
  fi
  warn_repos
}

planted_repos() {
  local where
  for where in . ../hub-memory/inbox; do
    [ -d "$where" ] || continue
    find "$where" -xdev -mindepth 2 -name .git -not -path './.git/*' -not -path './.claude/worktrees/*' -not -path './patches/.trial.*' -print 2> /dev/null
    find "$where" -xdev -mindepth 2 -type f -name HEAD -not -path './.git/*' -not -path '*/.git/*' -print 2> /dev/null | while IFS= read -r head; do
      [ -d "$(dirname "$head")/objects" ] && dirname "$head"
    done
  done | LC_ALL=C sort -u
}

warn_repos() {
  local repos
  repos=$(planted_repos)
  [ -n "$repos" ] || return 0
  echo
  echo "Warning: these look like git repos inside this one, and nothing here makes any. Running git in one, or opening it in VS Code, can run whatever its config says, as you. A container that can write there could have made it. Don't cd into them: look from here with ls -la, and delete any you didn't make:"
  sed 's/^/  /' <<< "$repos" | cat -v
}

if [ -n "$since" ]; then echo "Already here, since ${before:0:7}:"; else echo "New on GitHub:"; fi
git --no-pager log --oneline "$before..$after" | cat -v
echo
if [ ${#steps[@]} -eq 0 ]; then
  if [ "$ears_changed" = yes ]; then echo "Nothing else needs rebuilding."; else echo "Nothing needs rebuilding."; fi
else
  echo "Steps:"
  printf '  %s\n' "${steps[@]}"
fi
[ "$ears_changed" = yes ] && [ "$dry_run" = yes ] && to_start_ears
if [ -n "$installs" ]; then
  echo "Files outside Docker that changed (it asks before installing the ones it knows):"
  printf '  %s\n' $installs
fi

if [ "$always_on" = yes ] && grep -qE '^(jarvis/package-lock\.json$|mcp/)' <<< "$changed"; then
  echo
  echo "Jarvis is running always on, and his packages or the hub's tools he runs changed: rebuilding them would replace folders he's using. Stop him first with: home-hub-jarvis stop"
  echo "Then run this again, and start him with: home-hub-jarvis start"
  [ "$dry_run" = yes ] || exit 1
fi

if [ ${#ignored[@]} -gt 0 ]; then
  echo
  echo "Stopped: nothing was changed. GitHub's new commits add files your .gitignore keeps out, which would replace your own copies (settings like .env):"
  printf '  %s\n' "${ignored[@]}"
  exit 1
fi

warn_strays
if [ ${#watched[@]} -gt 0 ]; then
  echo
  echo "These aren't only code that runs inside the containers, so it shows you their changes and asks before updating:"
  printf '  %s\n' "${watched[@]}"
fi

if [ "$dry_run" = yes ]; then
  echo
  echo "Dry run: your files weren't changed and nothing was run."
  exit 0
fi

if [ ${#watched[@]} -gt 0 ] && [ -z "$since" ]; then
  echo
  git --no-pager diff --stat "$before" "$after"
  echo
  for file in "${watched[@]}"; do
    grep -qxF -- "$file" < <(printf '%s\n' "${shown[@]}" "${shown_host[@]}" "${claude_files[@]}") && continue
    echo "Named, not shown line by line, as nothing runs it by itself: $file (read it with: git diff ${before:0:7} ${after:0:7} -- '$file')"
  done
  if [ ${#claude_files[@]} -gt 0 ]; then
    echo
    echo "What Claude Code reads (instructions, skills, settings):"
    show_change "${claude_files[@]}"
  fi
  if [ ${#shown_host[@]} -gt 0 ]; then
    echo
    echo "Host scripts and settings (they run as you, or as root once installed):"
    show_change "${shown_host[@]}"
  fi
  if [ ${#shown[@]} -gt 0 ]; then
    echo
    echo "What decides what runs as root in effect (compose files, Dockerfiles, the Caddyfile, links, .mcp.json, .gitignore, .gitattributes):"
    show_change "${shown[@]}"
  fi
  forget_early_keys
  read -r -p "Update to this? [y/N] " answer || answer=""
  if [ "$answer" != y ] && [ "$answer" != Y ]; then
    echo "Stopped: nothing was changed. To read every change first: git diff ${before:0:7} ${after:0:7}"
    exit 1
  fi
fi

never_arrived='const { existsSync, readFileSync } = require("node:fs");
const here = { os: process.platform, cpu: process.arch, libc: process.report.getReport().header.glibcVersionRuntime ? "glibc" : "musl" };
for (const [path, one] of Object.entries(JSON.parse(readFileSync("package-lock.json", "utf8")).packages)) {
  if (one.optional && (one.os || one.cpu) && Object.keys(here).every((key) => !one[key] || one[key].includes(here[key])) && !existsSync(path)) console.log(path.split("node_modules/").at(-1));
}'

not_installed() {
  docker run --rm -u node --network none -v "$PWD/$1:/app:ro" -w /app node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 node -e "$never_arrived" 2> /dev/null | paste -sd' ' | cat -v
}

took() {
  [ -z "${PATCHES_STEPS:-}" ] || echo "$1 $(($(date +%s) - began))" >> "$PATCHES_STEPS.took"
  began=$(date +%s)
}

run_step() {
  local part lost try
  if [[ "$1" != *" npm ci" ]]; then
    $1
    return
  fi
  part=$(sed -n 's/.* -v .*\/\([a-z]*\):\/app .*/\1/p' <<< "$1")
  for try in 1 2; do
    lost=""
    if $1; then
      lost=$(not_installed "$part")
      [ "$try" = 1 ] || again=yes
      [ -n "$lost" ] || return 0
      echo "npm said that worked, but $lost never arrived, and $part won't run without it."
    fi
    [ "$stopped" = no ] || return 1
    [ "$try" = 2 ] || echo "Installing $part's packages once more..."
  done
  if [ -n "$lost" ]; then echo "A download failed twice: $lost. No test failed. Check the internet."
  else echo "$part's packages couldn't be installed, and that was tried twice. No test failed. What npm said is above: if it's about the network, check the internet."
  fi
  return 1
}

run_or_stop() {
  local went
  stopped=no
  [[ "$1" != *" npm ci" ]] || trap 'stopped=yes' INT
  run_step "$1" && [ "$stopped" = no ]
  went=$?
  trap - INT
  return "$went"
}

[ -n "$since" ] || git merge --ff-only --no-overwrite-ignore --quiet "$after" || exit 1
bash host/code-counts.sh 2> /dev/null || true
trap warn_strays EXIT
pages=built
last_part=""
HUB_WERE_UP=$(apps_fine)
export HUB_WERE_UP
going_back=no
if [[ "$(git log -1 --format=%s "$after")" == 'Revert "'* ]]; then going_back=yes; fi
for i in "${!steps[@]}"; do
  part=$(part_of "${steps[$i]}")
  echo
  if [ -n "${PATCHES_STEPS:-}" ] && [ "$part" != "$last_part" ]; then sed -n "s/^$part	//p" "$PATCHES_STEPS"; fi
  last_part="$part"
  again=no
  began=$(date +%s)
  echo "Running: ${steps[$i]}"
  if ! run_or_stop "${steps[$i]}"; then
    if [ "${steps[$i]}" = "bash host/hub-build.sh" ]; then
      pages=failed
      continue
    fi
    if [ "$going_back" = yes ] && [[ "${steps[$i]}" =~ ^bash\ host/(hub-mcp\.sh\ check|jarvis\.sh\ start-check)$ ]]; then
      echo "That didn't work, but this is the way back to a version that ran before, so the rest carries on. Once it's done, try it again: ${steps[$i]}"
      continue
    fi
    [ "${steps[$i]}" != "docker compose up -d --wait api" ] || hub_said
    echo
    echo "That step failed. Your files are already up to date, so running this script again won't redo it."
    echo "Once it's fixed, run these yourself:"
    printf '  %s\n' "${steps[@]:$i}"
    [ "$ears_changed" = yes ] && to_start_ears
    print_installs
    exit 1
  fi
  [ "$again" = yes ] || took "$part"
done

echo
echo "Up to date at $(git rev-parse --short HEAD)."
if [ "$always_on" = yes ] && grep -qE '^(jarvis/|mcp/|host/jarvis\.sh$|docker-compose|compose/)' <<< "$changed"; then
  echo "Jarvis is running always on, with what he had when he started. To use these changes, restart him: home-hub-jarvis restart"
fi
[ "$ears_changed" = yes ] && to_start_ears
offer_installs
tell_pages
