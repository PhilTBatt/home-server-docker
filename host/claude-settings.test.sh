#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
settings=$(cat "$here/../.claude/settings.json")
passed=0
failed=0

check() {
  if [ "$2" = "$3" ]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected: $2"
    echo "  got: $3"
  fi
}

count() {
  grep -c -F -- "$1" <<< "$settings"
}

check "get_mail isn't allowed ahead, so Claude Code asks before reading email subjects" "0" "$(count '"mcp__hub__get_mail"')"
check "get_deliveries isn't allowed ahead either, so Claude Code asks before reading what the email subjects say is coming" "0" "$(count '"mcp__hub__get_deliveries"')"
check "get_calendar is still allowed" "1" "$(count '"mcp__hub__get_calendar"')"
check "play_library asks before a Jellyfin app is told to play" "1" "$(count '"mcp__hub__play_library"')"
check "search_youtube asks, since each search spends one of the hub's 50 a day" "1" "$(count '"mcp__hub__search_youtube"')"
check "the library's read tools are allowed ahead" "4" "$(grep -c -E '"mcp__hub__(get_library_shelves|search_library|get_library_title|get_youtube)"' <<< "$settings")"
check "show_library_title isn't allowed ahead, so Claude Code asks before putting a title on the wall" "0" "$(count '"mcp__hub__show_library_title"')"
check "get_connections is allowed, since it holds counts and times only" "1" "$(count '"mcp__hub__get_connections"')"
check "get_personal_data is allowed ahead: it only lists stores and counts" "1" "$(count '"mcp__hub__get_personal_data"')"
check "nothing that forgets is allowed ahead" "0" "$(count 'forget')"
check "set_deckbuilder_card is asked, never allowed ahead" "1" "$(count '"mcp__hub__set_deckbuilder_card"')"
check "watch_train sits in the ask list, so Claude Code asks before watching a train" "1" "$(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -F '"mcp__hub__watch_train"')"
check "set_leave_plan and clear_leave_plan sit in the ask list, so Claude Code asks before changing when Phil's phone buzzes" "2" "$(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -E '"mcp__hub__(set|clear)_leave_plan"')"
check "set_deckbuilder_card sits in the ask list" "1" "$(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -F '"mcp__hub__set_deckbuilder_card"')"
check "the deckbuilder's read tools are allowed" "2" "$(grep -c -E '"mcp__hub__get_deckbuilder(_run)?"' <<< "$settings")"
check "get_diagnostics is allowed, since it only reads and never starts a chore" "1" "$(count '"mcp__hub__get_diagnostics"')"
check "get_roadmap is allowed ahead: it only reads the build list, and sits in no ask list" "1" "$(count '"mcp__hub__get_roadmap"')"
check "Claude Code is still told not to read the Google tokens" "1" "$(count '"Read(./google/**)"')"

check "get_places isn't allowed ahead, so Claude Code asks before reading where Phil has been" "0" "$(count '"mcp__hub__get_places"')"
check "Claude Code is told not to read the location trail or the places file" "1" "$(count '"Read(./api/data/location/**)"')"
denied() {
  sed -n '/"deny": \[/,/\]/p' <<< "$settings" | grep -c -F "\"Read($1)\""
}
check "nor any settings file, nor a copy of one kept beside it, as a chore or a half-finished save leaves" "1|1" "$(denied '**/.env')|$(denied '**/.env.*')"
check "nor what Jarvis heard and said, in his logs, his chats or his own data" "1|1" "$(denied './jarvis-logs/**')|$(denied './jarvis/data/**')"
check "nor the hub's saved data: lists, reminders, the inbox and the rest, which its tools read with their own rules" "1" "$(denied './api/data/**')"
check "get_forecast_here isn't allowed ahead, so Claude Code asks before reading whether Phil is at home" "0" "$(count '"mcp__hub__get_forecast_here"')"
check "get_day_map isn't allowed ahead either, so Claude Code asks before reading his day" "0" "$(count '"mcp__hub__get_day_map"')"
check "get_recap isn't allowed ahead, so Claude Code asks before reading a recap that can name his places" "0" "$(count '"mcp__hub__get_recap"')"

check "get_app_opens is allowed ahead: it only reads how often each part of the phone app is opened" "1" "$(count '"mcp__hub__get_app_opens"')"
check "get_countdowns is allowed ahead: it only reads names and dates Phil set" "1" "$(count '"mcp__hub__get_countdowns"')"
check "set_countdown and cancel_countdown sit in the ask list" "2" "$(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -E '"mcp__hub__(set|cancel)_countdown"')"
check "get_lists isn't allowed ahead, so Claude Code asks before reading Phil's lists, and adding to one, taking one thing off and clearing one sit in the ask list and nowhere else" "0 3 3" "$(count '"mcp__hub__get_lists"') $(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -E '"mcp__hub__(add_to_list|remove_from_list|clear_list)"') $(grep -c -E '"mcp__hub__(add_to_list|remove_from_list|clear_list)"' <<< "$settings")"
check "get_print_list isn't allowed ahead, so Claude Code asks before reading Phil's print list, and adding to it sits in the ask list and nowhere else" "0 1 1" "$(count '"mcp__hub__get_print_list"') $(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -F '"mcp__hub__add_to_print_list"') $(count '"mcp__hub__add_to_print_list"')"
check "get_five_a_side isn't allowed ahead, and noting a score sits in the ask list and nowhere else" "0 1 1" "$(count '"mcp__hub__get_five_a_side"') $(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -F '"mcp__hub__note_score"') $(count '"mcp__hub__note_score"')"
check "the printer's reads aren't allowed ahead, and pausing, stopping and its light each sit in the ask list and nowhere else" "0 0 1 1 1 1 1 1" "$(count '"mcp__hub__get_printer"') $(count '"mcp__hub__get_prints"') $(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -F '"mcp__hub__pause_print"') $(count '"mcp__hub__pause_print"') $(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -F '"mcp__hub__stop_print"') $(count '"mcp__hub__stop_print"') $(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -F '"mcp__hub__set_printer_light"') $(count '"mcp__hub__set_printer_light"')"
check "no tool that starts or resumes a print or changes its speed is named in Claude Code's settings" "0" "$(grep -c -E 'mcp__hub__(start_print|resume_print|set_print_speed|print_file)' <<< "$settings")"
check "get_circuit isn't allowed ahead, so Claude Code asks before reading the open circuit and its code, and change_circuit sits in the ask list and nowhere else" "0 1 1" "$(count '"mcp__hub__get_circuit"') $(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -F '"mcp__hub__change_circuit"') $(count '"mcp__hub__change_circuit"')"
check "send_to_phone sits in the ask list and nowhere else, so Claude Code asks before anything goes to the phone" "1 1" "$(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c '"mcp__hub__send_to_phone"') $(count '"mcp__hub__send_to_phone"')"

check "get_wrapped isn't allowed ahead, so Claude Code asks before reading Phil's year, with its places when MCP_PLACES is on" "0" "$(count '"mcp__hub__get_wrapped"')"

check "update_container, save_room_layout, party_skip_vote, party_playing, show_on_map and clear_map sit in the ask list, so Claude Code asks every time, and nowhere else" "6 6" "$(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -E '"mcp__hub__(update_container|save_room_layout|party_skip_vote|party_playing|show_on_map|clear_map)"') $(grep -c -E '"mcp__hub__(update_container|save_room_layout|party_skip_vote|party_playing|show_on_map|clear_map)"' <<< "$settings")"

check "Claude Code is told not to run the deal report however it's started, since it prints listings whatever DEALS_AI says" "1" "$(sed -n '/"deny": \[/,/\]/p' <<< "$settings" | grep -c -F '"Bash(*deal-report.sh*)"')"
check "the same goes for the deal audit" "1" "$(sed -n '/"deny": \[/,/\]/p' <<< "$settings" | grep -c -F '"Bash(*deal-audit.sh*)"')"
check "neither is allowed ahead anywhere" "0" "$(sed -n '/"allow": \[/,/\]/p' <<< "$settings" | grep -c -E 'deal-(report|audit)')"

shell_denies=$(sed -n '/"deny": \[/,/\]/p' <<< "$settings" | sed -n 's/^ *"Bash(\(.*\))",\{0,1\}$/\1/p')

deny_kinds=()
deny_texts=()
while IFS= read -r rule; do
  stars=${rule//[^*]/}
  if [[ "$rule" == *":*" ]]; then
    deny_kinds+=(start)
    deny_texts+=("${rule%:\*}")
  elif [ -z "$stars" ]; then
    deny_kinds+=(whole)
    deny_texts+=("$rule")
  else
    pattern=$(sed -e 's/[].+?^${}()|\\[]/\\&/g' -e 's/\*/.*/g' <<< "$rule")
    [ "${#stars}" -eq 1 ] && [[ "$pattern" == *" .*" ]] && pattern="${pattern% .\*}( .*)?"
    deny_kinds+=(star)
    deny_texts+=("^${pattern}\$")
  fi
done <<< "$shell_denies"

refused() {
  local whole part text at
  whole=$(tr -s ' \t' ' ' <<< "$1")
  while IFS= read -r part; do
    part="${part#"${part%%[! ]*}"}"
    part="${part%"${part##*[! ]}"}"
    [ -n "$part" ] || continue
    for at in "${!deny_kinds[@]}"; do
      text=${deny_texts[$at]}
      case "${deny_kinds[$at]}" in
        start) [ "$part" = "$text" ] || [[ "$part" == "$text "* ]] ;;
        whole) [ "$part" = "$text" ] ;;
        *) [[ "$part" =~ $text ]] ;;
      esac && { echo yes; return; }
    done
  done <<< "$whole"$'\n'"$(sed -e 's/&&/\n/g' -e 's/||/\n/g' -e 's/[;|]/\n/g' <<< "$whole")"
  echo no
}

slipped() {
  local command
  for command in "$@"; do
    [ "$(refused "$command")" = yes ] || echo "$command"
  done
}

caught() {
  local command
  for command in "$@"; do
    [ "$(refused "$command")" = no ] || echo "$command"
  done
}

check "the deny rules are read as Claude Code reads them: a star is anything, a lone ' *' at the end also fits the bare command, and each part of a joined command is tried, so the deal report is refused however it's started and its test isn't" "" "$(slipped 'bash host/deal-report.sh' 'cd host && bash deal-report.sh 5' 'echo hi; sh ./host/deal-audit.sh | head')$(caught 'bash host/deal-report.test.sh' 'bash host/deal-audit.test.sh')"
check "Claude Code is refused docker inspect, however it's started, since it prints every value from a container's settings file and would otherwise run without asking" "" "$(slipped 'docker inspect api' 'docker  inspect   api' 'docker inspect --format "{{.Config.Env}}" api' 'docker inspect -f "{{json .Config.Env}}" home-hub-api-1' 'docker container inspect api' 'docker --context default inspect api' 'docker -H unix:///var/run/docker.sock inspect api' 'sudo docker inspect api' '/usr/bin/docker inspect api' 'cd /tmp && docker inspect api' 'docker ps -q | xargs docker inspect' 'docker compose ps -q api | xargs docker inspect | grep TOKEN' 'timeout 5 docker inspect api' 'echo hi; docker inspect api > /tmp/x')"
check "the same goes for docker compose config, which prints every settings file filled in, with or without flags, as docker-compose and under its other name" "" "$(slipped 'docker compose config' 'docker compose config --quiet' 'docker compose config api' 'docker compose -f docker-compose.yaml config' 'docker compose --profile ears config --format json' 'docker-compose config' 'docker-compose -f docker-compose.yaml config' 'docker compose convert' 'docker compose --profile tools convert' 'cd ~/docker && docker compose config | grep TOKEN')"
check "and for reading a container's environment through docker" "" "$(slipped 'docker exec api env' 'docker exec api env | grep TOKEN' 'docker exec -it api printenv' 'docker exec api printenv API_TOKEN' 'docker compose exec api env' 'docker compose exec -T api printenv' 'docker compose run --rm api env' 'docker exec api cat /proc/1/environ' 'docker compose exec api sh -c env' 'docker run --rm --env-file api/.env alpine env')"
check "and for env, printenv and set by themselves, and the environment of any running program" "" "$(slipped 'env' 'env | grep TOKEN' 'env > /tmp/e' 'env -0' 'cd /tmp && env' 'printenv' 'printenv API_TOKEN' '/usr/bin/printenv' '/usr/bin/env' '/usr/bin/env | sort' 'true; printenv | sort' 'set' 'cat /proc/self/environ' 'tr "\0" "\n" < /proc/1/environ' 'strings /proc/1234/environ' 'sudo cat /proc/1/task/1/environ')"
check "Claude Code is told not to read a program's environment with its file tools either" "1" "$(denied '//proc/**/environ')"
check "Claude Code is refused unmuting ears or starting a recording through host/ears.sh, however it's spelled" "" "$(slipped 'bash host/ears.sh unmute' 'bash host/ears.sh unmute now' 'bash ./host/ears.sh unmute' 'sh host/ears.sh unmute' 'cd host && bash ears.sh unmute' 'host/ears.sh unmute' 'bash "host/ears.sh" unmute' 'bash -x host/ears.sh unmute' 'bash host/ears.sh  unmute' 'bash host/ears.sh stop; bash host/ears.sh start && bash host/ears.sh unmute' 'bash host/ears.sh talk' 'bash host/ears.sh talk now' 'cd host && sh ./ears.sh talk' 'timeout 20 bash host/ears.sh talk' 'docker compose exec -T ears node dist/ask.js talk' 'docker exec ears node dist/ask.js start')"
check "and running the morning's microphone script, which opens the room mic when the hub says it's morning, however it's started, the installed copy included" "" "$(slipped 'bash host/morning-mic.sh' 'bash host/morning-mic.sh docker' 'bash ./host/morning-mic.sh' 'bash -x host/morning-mic.sh' 'cd host && bash morning-mic.sh docker' 'sh host/morning-mic.sh' 'cd host; sh ./morning-mic.sh' 'sudo sh host/morning-mic.sh' 'timeout 30 bash host/morning-mic.sh' 'source host/morning-mic.sh' 'cd host && source morning-mic.sh' 'true && source host/morning-mic.sh' '. host/morning-mic.sh' 'cd host && . ./morning-mic.sh' 'host/morning-mic.sh' 'host/morning-mic.sh docker' './host/morning-mic.sh' 'cd host && ./morning-mic.sh' 'cd host; morning-mic.sh' '/srv/docker/host/morning-mic.sh' '~/docker/host/morning-mic.sh docker' 'home-hub-morning-mic' 'home-hub-morning-mic docker' '/usr/local/bin/home-hub-morning-mic' '/usr/local/bin/home-hub-morning-mic docker' 'cd /tmp && home-hub-morning-mic' 'systemctl start home-hub-morning-mic@phil.service' 'sudo systemctl restart home-hub-morning-mic@phil.service')"
check "working on that script is still not refused: git, grep, cat, its test and the timer's state" "" "$(caught 'git add host/morning-mic.sh' 'git add host/morning-mic.sh host/morning-mic.test.sh' 'git diff -- host/morning-mic.sh' 'git log --oneline -- host/morning-mic.sh' 'git show HEAD:host/morning-mic.sh' 'git status && git diff host/morning-mic.sh' 'grep -n ask_hub host/morning-mic.sh' 'grep -rn morning-mic.sh README.md' 'cat host/morning-mic.sh' 'head -40 host/morning-mic.sh' 'wc -l host/morning-mic.sh' 'ls -l host/morning-mic.sh' 'shellcheck host/morning-mic.sh' 'bash host/morning-mic.test.sh' 'git add host/home-hub-morning-mic@.service host/home-hub-morning-mic@.timer' 'cat host/home-hub-morning-mic@.timer' 'grep -rn home-hub-morning-mic README.md' 'systemctl status home-hub-morning-mic@phil.timer' 'systemctl list-timers home-hub-morning-mic@*' 'journalctl -u home-hub-morning-mic@phil -n 30')"
check "and any command that names ears's switch, since writing it is what unmutes the microphone" "" "$(slipped 'echo unmuted > ears/switch/mute' 'printf "unmuted 1\n" > ./ears/switch/mute' 'echo unmuted | tee ears/switch/mute' 'cp /tmp/mute ears/switch/mute' 'mv /tmp/mute ears/switch/' 'cd ears/switch && echo unmuted > mute' 'cd ears && echo unmuted > switch/mute' 'sed -i s/muted/unmuted/ ears/switch/mute' 'touch ~/docker/ears/switch/mute')"
check "and turning on Claude's page on the internet, reading its key or its Tailscale login, or making a new key, which are only ever yours to do" "" "$(slipped 'bash host/look.sh on' 'cd host && bash look.sh on' 'bash host/look.sh key' 'touch look/on' 'cat look/new-key.txt' 'cat ~/docker/look/key/sha256' 'ls look/tunnel' 'docker compose up -d look look-tunnel' 'docker compose --profile look up -d' 'docker logs look-tunnel' 'docker start look-tunnel' 'bash host/look.sh notes on' 'cd host && bash look.sh notes key' 'bash host/look.sh picture on' 'touch look/picture-on' 'cat look/new-notes-key.txt' 'cp x.json look/notes/in/x.json' 'bash host/look.sh zips on' 'cd host && bash look.sh zips key' 'cat look/new-zips-key.txt' 'cp x.zip look/zips/in/x.zip')"
check "Claude Code isn't let read the lab's keys, what a server move packs up, or a file that holds a board's Wi-Fi password and token" "" "$(for file in './lab/anthropic.env' './lab/token.env' './move/**' '**/secrets.py' '**/gadget-setup.py' '**/camera_key.h'; do [ "$(denied "$file")" = 1 ] || echo "$file"; done)"
check "nor with its file tools" "1" "$(count '"Read(./look/**)"')"
check "but it can turn it off, ask how it is, and work on its files" "" "$(caught 'bash host/look.sh off' 'bash host/look.sh' 'bash host/look.sh status' 'bash host/look.sh notes' 'bash host/look.sh notes off' 'bash host/look.sh picture off' 'bash host/look.test.sh' 'git add host/look.sh mcp/src/look.ts' 'cat api/src/modules/look/asks.ts')"
check "the old, exact microphone rules are still there beside the wider ones" "1|1" "$(grep -c -F '"Bash(bash host/ears.sh unmute *)"' <<< "$settings")|$(grep -c -F '"Bash(bash host/ears.sh talk *)"' <<< "$settings")"
check "what Claude Code runs today is still not refused: CLAUDE.md's everyday commands, the server doctor's reads, the tests, and ears's start, stop, mute and wake report" "" "$(caught 'docker compose up --build --wait api' 'docker compose build mcp' 'docker compose logs --tail 20 api' 'docker compose logs --tail 20 ears' 'docker compose logs api | grep -i heartbeat' 'docker compose ps' 'docker compose ps api' 'docker compose ps --status running' 'docker system df' 'docker stats --no-stream' 'docker compose up -d' 'docker compose stop ears' 'docker compose --profile ears up -d ears' 'docker run --rm -u node -v "$PWD/api:/app" -w /app node:26-alpine npm install' 'docker run --rm -u node -v "$PWD/api:/app" -w /app node:26-alpine npm test' 'docker run --rm -u node -v "$PWD/mcp:/repo/mcp" -v "$PWD/.claude/settings.json:/repo/.claude/settings.json:ro" -w /repo/mcp node:26-alpine npm run build' 'git ls-files -z api | tar --null --no-recursion -T - -cf - | docker run --rm -i -u node --cap-drop ALL node:26-alpine sh -c "tar -xf - && npm test"' 'bash host/hub-build.sh' 'bash host/hub-update.sh' 'bash host/hub-update.sh --dry-run' 'bash host/patches.sh' 'bash host/settings-check.sh' 'bash host/hub-get.sh /system/features' 'bash host/ears.sh start' 'bash host/ears.sh stop' 'bash host/ears.sh mute' 'bash host/ears.sh wake-report' 'bash host/ears.sh wake-report 7' 'bash host/ears.sh voice-list' 'bash host/ears.sh stop && bash host/ears.sh start' 'bash host/ears.test.sh' 'bash host/morning-mic.test.sh' 'bash host/claude-settings.test.sh' 'home-hub-jarvis status' 'df -h /' 'free -h' 'systemctl status home-hub-backup.timer' 'journalctl -u home-hub-backup -n 30' 'ls -ld ~/hub-memory/inbox' 'git status' 'git diff docker-compose.yaml' 'grep -rn environment docker-compose.yaml' 'cat ears/.env.example' 'ls ears/src' 'NODE_ENV=test node --test' 'set -u' 'set -e; ls')"
everyday=$(sed -n '/^## Commands/,/^## How to work/p' "$here/../CLAUDE.md" | grep -o '`[^`]*`' | tr -d '`')
check "CLAUDE.md's Commands section is there to read, with the API's rebuild in it" "1" "$(grep -c -x -F 'docker compose up --build --wait api' <<< "$everyday")"
check "and none of the commands it names is refused" "" "$(while IFS= read -r command; do caught "$command"; done <<< "$everyday")"
check "none of the new rules is in the allow or ask list, where it would do nothing useful" "0" "$(sed -n '/"ask": \[/,/"deny": \[/p' <<< "$settings" | grep -c -E 'inspect|compose config|printenv|environ|ears/switch|morning-mic')"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
