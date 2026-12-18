#!/bin/bash

set -u

env_file="${HUB_ENV_FILE:-api/.env}"
jellyfin="${JELLYFIN_LOCAL_URL:-http://127.0.0.1:8096}"

if [ ! -f "$env_file" ]; then
  echo "No api/.env here. Run this from ~/docker." >&2
  exit 1
fi

work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

nl=$'\n'

quoted() {
  local value=${1//\\/\\\\}
  printf '%s' "${value//\"/\\\"}"
}

read -r -p "The hub's own Jellyfin user (not an administrator): " name
read -r -s -p "Its password (not shown): " password
echo
if [ -z "$name" ]; then
  echo "No user name given, so nothing was saved." >&2
  exit 1
fi

status=$(printf '{"Username":"%s","Pw":"%s"}' "$(quoted "$name")" "$(quoted "$password")" | curl -sS -m 15 -o "$work/reply" -w '%{http_code}' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: MediaBrowser Client="Home Hub", Device="Home Hub", DeviceId="home-hub-library", Version="1.0"' \
  --data-binary @- "$jellyfin/Users/AuthenticateByName")
password=""
if [ -z "$status" ] || [ "$status" = 000 ]; then
  echo "Couldn't reach Jellyfin at $jellyfin, so nothing was saved."
  exit 1
fi
if [ "$status" = 401 ] || [ "$status" = 403 ]; then
  echo "Jellyfin refused that user name and password ($status), so nothing was saved."
  exit 1
fi
if [ "$status" != 200 ]; then
  echo "Jellyfin replied $status, so nothing was saved."
  exit 1
fi

python3 -I - "$work/reply" "$work/fields" <<'PY'
import json, re, sys
try:
    reply = json.load(open(sys.argv[1], encoding="utf-8"))
    user = reply["User"]
    policy = user.get("Policy") or {}
    token = reply["AccessToken"]
    user_id = user["Id"].replace("-", "").lower()
except Exception:
    sys.exit(2)
if not re.fullmatch(r"[A-Za-z0-9]{16,64}", token) or not re.fullmatch(r"[0-9a-f]{32}", user_id):
    sys.exit(2)
yes = lambda key: "yes" if policy.get(key) is True else "no"
with open(sys.argv[2], "w", encoding="utf-8") as out:
    out.write("\n".join([token, user_id, yes("IsAdministrator"), yes("EnableRemoteControlOfOtherUsers"), yes("EnableVideoPlaybackTranscoding")]) + "\n")
PY
if [ $? -ne 0 ]; then
  echo "Jellyfin's answer wasn't what the hub expected, so nothing was saved."
  exit 1
fi

token=$(sed -n 1p "$work/fields")
user=$(sed -n 2p "$work/fields")
admin=$(sed -n 3p "$work/fields")
others=$(sed -n 4p "$work/fields")
convert=$(sed -n 5p "$work/fields")

if [ "$admin" != no ]; then
  echo "That user is a Jellyfin administrator. Make a separate user without admin rights for the hub, so nothing was saved."
  exit 1
fi

kept=$(grep -v -e '^LIBRARY_JELLYFIN_TOKEN=' -e '^LIBRARY_JELLYFIN_USER=' "$env_file")
if [ $? -gt 1 ]; then
  echo "Couldn't read api/.env, so nothing was saved." >&2
  exit 1
fi
next="$env_file.jellyfin-new"
(umask 077 && printf '%s%sLIBRARY_JELLYFIN_USER=%s\nLIBRARY_JELLYFIN_TOKEN=%s\n' "$kept" "${kept:+$nl}" "$user" "$token" > "$next") && chmod --reference="$env_file" "$next" && mv "$next" "$env_file" || {
  rm -f "$next"
  echo "Couldn't write api/.env, so nothing was saved." >&2
  exit 1
}
token=""

echo "Saved LIBRARY_JELLYFIN_USER and LIBRARY_JELLYFIN_TOKEN in api/.env (the token isn't shown)."
echo "Administrator: no"
echo "Can control other users' apps: $others"
echo "Can play videos Jellyfin converts: $convert"
