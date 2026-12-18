#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

mkdir "$work/bin"
cat > "$work/bin/curl" <<'FAKE'
#!/bin/bash
echo "curl $*" >> "$CURL_LOG"
cat >> "$CURL_STDIN"
out=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift ;;
  esac
  shift
done
if [ "$STATUS" = 000 ]; then printf 000; exit 7; fi
printf '%s' "$BODY" > "$out"
printf '%s' "$STATUS"
FAKE
chmod +x "$work/bin/curl"
cat > "$work/bin/chmod" <<'FAKE'
#!/bin/bash
for last in "$@"; do :; done
[ "$(readlink -f "$last")" = /dev/full ] && exit 0
stat -c %a "$last" >> "$CHMOD_LOG"
exec /bin/chmod "$@"
FAKE
/bin/chmod +x "$work/bin/chmod"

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

user_id="0123456789abcdef0123456789abcdef"
token="abcdef0123456789abcdef0123456789"
plain='{"User":{"Name":"hub","Id":"01234567-89ab-cdef-0123-456789abcdef","Policy":{"IsAdministrator":false,"EnableRemoteControlOfOtherUsers":false,"EnableVideoPlaybackTranscoding":true}},"SessionInfo":{"Id":"ffffffffffffffffffffffffffffffff"},"AccessToken":"'"$token"'","ServerId":"eeee"}'
admin='{"User":{"Name":"root","Id":"'"$user_id"'","Policy":{"IsAdministrator":true}},"AccessToken":"'"$token"'"}'

run() {
  local status="$1" body="$2"
  rm -f "$work/.env"
  printf 'API_TOKEN=keep-me\nLIBRARY_JELLYFIN_TOKEN=old\nLIBRARY=on\n' > "$work/.env"
  chmod 600 "$work/.env"
  : > "$work/curl.log"
  : > "$work/stdin"
  : > "$work/chmod.log"
  printf 'hub\nsecret "pass\\word\n' | (umask 022 && PATH="$work/bin:$PATH" CHMOD_LOG="$work/chmod.log" HUB_ENV_FILE="$work/.env" CURL_LOG="$work/curl.log" CURL_STDIN="$work/stdin" STATUS="$status" BODY="$body" bash "$here/jellyfin-user.sh") 2>&1
}

out=$(run 200 "$plain")
check "a plain user's id and token are saved, the old lines replaced" "LIBRARY_JELLYFIN_USER=$user_id|LIBRARY_JELLYFIN_TOKEN=$token" "$(grep -E '^LIBRARY_JELLYFIN_(USER|TOKEN)=' "$work/.env" | paste -sd'|')"
check "every other line is kept" "API_TOKEN=keep-me|LIBRARY=on" "$(grep -v '^LIBRARY_JELLYFIN' "$work/.env" | paste -sd'|')"
check "api/.env stays readable by its owner only" "600" "$(stat -c %a "$work/.env")"
check "the token is never printed" "0" "$(grep -c "$token" <<< "$out")"
check "it says what it saved and what the user may do" "Saved LIBRARY_JELLYFIN_USER and LIBRARY_JELLYFIN_TOKEN in api/.env (the token isn't shown).|Administrator: no|Can control other users' apps: no|Can play videos Jellyfin converts: yes" "$(grep -E '^(Saved|Administrator|Can )' <<< "$out" | paste -sd'|')"
check "the password goes to curl on its input, never as an argument" "0" "$(grep -c 'secret' "$work/curl.log")"
check "the password is escaped into the JSON body" '{"Username":"hub","Pw":"secret \"pass\\word"}' "$(cat "$work/stdin")"
check "it asks Jellyfin on the server's own port, as the Home Hub device" "1" "$(grep -c 'http://127.0.0.1:8096/Users/AuthenticateByName' "$work/curl.log")"
check "no leftover file is beside api/.env" "0" "$(find "$work" -maxdepth 1 -name '.env.jellyfin-new' | wc -l)"
check "the new file, which holds every secret in api/.env, is readable by its owner only from the moment it's made, whatever the shell's umask" "600" "$(cat "$work/chmod.log")"
check "and a copy or half-written .env beside the real one (.env.something) is git-ignored wherever it is, so it can never be committed" "1|0" "$(grep -cx '\.env\.\*' "$here/../.gitignore")|$(git -C "$here/.." ls-files | grep -cE '(^|/)\.env(\.|$)')"

cat > "$work/bin/mktemp" <<'FAKE'
#!/bin/bash
made=$(/usr/bin/mktemp "$@") && ln -s /dev/full "$made/env" && echo "$made"
FAKE
/bin/chmod +x "$work/bin/mktemp"
out=$(run 200 "$plain")
check "with no room left in the temporary folder, nothing in api/.env is lost" "API_TOKEN=keep-me|LIBRARY=on|LIBRARY_JELLYFIN_USER=$user_id|LIBRARY_JELLYFIN_TOKEN=$token" "$(paste -sd'|' "$work/.env")"
rm "$work/bin/mktemp"
ln -s /dev/full "$work/.env.jellyfin-new"
out=$(run 200 "$plain")
check "with no room beside api/.env, it stops, says so, and leaves api/.env as it was with nothing beside it" "API_TOKEN=keep-me|LIBRARY_JELLYFIN_TOKEN=old|LIBRARY=on|Couldn't write api/.env, so nothing was saved.|gone" "$(head -c 2000 "$work/.env" | tr '\0' 0 | paste -sd'|')|$(tail -n 1 <<< "$out")|$([ -L "$work/.env.jellyfin-new" ] && echo there || echo gone)"
printf '#!/bin/bash\nexit 2\n' > "$work/bin/grep"
/bin/chmod +x "$work/bin/grep"
out=$(run 200 "$plain")
check "if api/.env can't be read, nothing is saved, rather than a file with only Jellyfin's two lines" "API_TOKEN=keep-me|LIBRARY_JELLYFIN_TOKEN=old|LIBRARY=on|Couldn't read api/.env, so nothing was saved." "$(paste -sd'|' "$work/.env")|$(tail -n 1 <<< "$out")"
rm "$work/bin/grep"

out=$(run 200 "$admin")
check "an administrator is refused and nothing is saved" "LIBRARY_JELLYFIN_TOKEN=old" "$(grep '^LIBRARY_JELLYFIN' "$work/.env")"
check "and it says why" "1" "$(grep -c 'is a Jellyfin administrator' <<< "$out")"

out=$(run 401 '{}')
check "a wrong password saves nothing" "LIBRARY_JELLYFIN_TOKEN=old" "$(grep '^LIBRARY_JELLYFIN' "$work/.env")"
check "and says Jellyfin refused it" "1" "$(grep -c 'refused that user name and password (401)' <<< "$out")"

out=$(run 000 '')
check "Jellyfin not answering saves nothing" "1" "$(grep -c "Couldn't reach Jellyfin" <<< "$out")"

out=$(run 200 '{"User":{"Id":"x","Policy":{}},"AccessToken":"short"}')
check "an odd answer saves nothing" "LIBRARY_JELLYFIN_TOKEN=old" "$(grep '^LIBRARY_JELLYFIN' "$work/.env")"
check "and says so" "1" "$(grep -c "wasn't what the hub expected" <<< "$out")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
