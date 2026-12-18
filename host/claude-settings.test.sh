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
check "get_circuit isn't allowed ahead, so Claude Code asks before reading the open circuit and its code, and change_circuit sits in the ask list and nowhere else" "0 1 1" "$(count '"mcp__hub__get_circuit"') $(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -F '"mcp__hub__change_circuit"') $(count '"mcp__hub__change_circuit"')"
check "send_to_phone sits in the ask list and nowhere else, so Claude Code asks before anything goes to the phone" "1 1" "$(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c '"mcp__hub__send_to_phone"') $(count '"mcp__hub__send_to_phone"')"

check "get_wrapped isn't allowed ahead, so Claude Code asks before reading Phil's year, with its places when MCP_PLACES is on" "0" "$(count '"mcp__hub__get_wrapped"')"

check "update_container, save_room_layout, party_skip_vote, party_playing, show_on_map and clear_map sit in the ask list, so Claude Code asks every time, and nowhere else" "6 6" "$(sed -n '/"ask": \[/,/\]/p' <<< "$settings" | grep -c -E '"mcp__hub__(update_container|save_room_layout|party_skip_vote|party_playing|show_on_map|clear_map)"') $(grep -c -E '"mcp__hub__(update_container|save_room_layout|party_skip_vote|party_playing|show_on_map|clear_map)"' <<< "$settings")"

check "Claude Code is told not to run the deal report however it's started, since it prints listings whatever DEALS_AI says" "1" "$(sed -n '/"deny": \[/,/\]/p' <<< "$settings" | grep -c -F '"Bash(*deal-report.sh*)"')"
check "the same goes for the deal audit" "1" "$(sed -n '/"deny": \[/,/\]/p' <<< "$settings" | grep -c -F '"Bash(*deal-audit.sh*)"')"
check "neither is allowed ahead anywhere" "0" "$(sed -n '/"allow": \[/,/\]/p' <<< "$settings" | grep -c -E 'deal-(report|audit)')"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
