#!/bin/bash

set -u

repo="$(cd "$(dirname "$0")/.." && pwd)"
caddyfile="$repo/caddy/Caddyfile"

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

site() {
  awk -v start="$1 {" '$0 == start { on = 1 } on { print } on && $0 == "}" { exit }' "$caddyfile"
}

sites_naming() {
  awk -v name="$1" '/^[^#[:space:]].* \{$/ { line = substr($0, 1, length($0) - 2); n = split(line, names, /, */); for (i = 1; i <= n; i++) if (names[i] == name) count++ } END { print count + 0 }' "$caddyfile"
}

try_site=$(site "https://try.home")
try_plain=$(site "http://try.home")
check "the hub to try has one https site and one plain http one, and no other site names it" "1|1|0" "$(sites_naming 'https://try.home')|$(sites_naming 'http://try.home')|$(sites_naming 'try.home')"
check "the plain one only sends everything to https" "	redir https://try.home{uri}" "$(grep -E '^	[^}]' <<< "$try_plain")"
try_expected=$(cat << 'CADDY'
https://try.home {
	tls internal
	root * /srv/try/site
	encode zstd gzip
	header {
		X-Content-Type-Options "nosniff"
		X-Frame-Options "SAMEORIGIN"
		Referrer-Policy "no-referrer"
		Cache-Control "no-cache"
	}
	header /tiny/* Access-Control-Allow-Origin *
	@pages not path_regexp ^/p/[0-9a-f]{24}$
	header @pages Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; media-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'; frame-src 'self'"
	@kept path_regexp ^/p/[0-9a-f]{24}$
	header @kept {
		Content-Type "text/html; charset=utf-8"
		Content-Security-Policy "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'; frame-ancestors 'self'; sandbox allow-scripts"
		Cross-Origin-Resource-Policy "same-site"
	}
	file_server {
		hide _headers
	}
}
CADDY
)
check "the https one is exactly this: Caddy's own certificate, files from a folder of its own and nothing else that's running, pages that can load from and talk to nothing but their own site, and the pages kept in it in a box that loads nothing" "$try_expected" "$try_site"
check "compose lends Caddy that folder read-only" "1" "$(grep -cx '      - ./try:/srv/try:ro' "$repo/docker-compose.yaml")"

rest=$(mktemp)
trap 'rm -f "$rest"' EXIT
awk '$0 == "https://try.home {" || $0 == "http://try.home {" { off = 1 } !off { print } off && $0 == "}" { off = 0 }' "$caddyfile" > "$rest"
check "everything below is about the rest of the file, which is all of it but those two sites" "$(grep -c . "$caddyfile")" "$(($(grep -c . "$rest") + $(grep -c . <<< "$try_site") + $(grep -c . <<< "$try_plain")))"
caddyfile=$rest

unset_name="hub-hostname-unset.invalid"
named="{\$HUB_HOSTNAME:$unset_name}"
plain=$(site "http://hub.home")
secure=$(site "https://hub.home, https://$named")
plain_named=$(site "http://$named")

check "hub.home has a plain http site of its own" "1" "$(grep -cx 'http://hub.home {' "$caddyfile")"
check "and an https site, shared only with the server's own name" "1" "$(grep -cxF "https://hub.home, https://$named {" "$caddyfile")"
check "no other site names http://hub.home" "1" "$(sites_naming 'http://hub.home')"
check "no other site names https://hub.home" "1" "$(sites_naming 'https://hub.home')"
check "no site names hub.home without a scheme" "0" "$(sites_naming 'hub.home')"

check "the server's own name comes only from HUB_HOSTNAME, with a .invalid name that resolves nowhere when it isn't set, and the only other placeholders are ADMIN_REACH's, Caddy's own version, HANDS's, HUB_COMPRESS's, HUB_FRESH's and LOCATION_LAN's" "{\$ADMIN_REACH:lan}|{\$CADDY_VERSION}|{\$HANDS:off}|{\$HUB_COMPRESS:off}|{\$HUB_FRESH:on}|{\$HUB_HOSTNAME:$unset_name}|{\$LOCATION_LAN:100.64.0.0/10}" "$(grep -oE '\{\$[^}]*\}' "$caddyfile" | sort -u | paste -sd '|')"
check "and it's named in three places only: its plain http site, that site's redirect and the hub's https site" "3" "$(grep -cF "$named" "$caddyfile")"
check "the server's name has a plain http site of its own" "1" "$(grep -cxF "http://$named {" "$caddyfile")"
check "no other site names it over http" "1" "$(sites_naming "http://$named")"
check "no other site names it over https, so it gets the hub's policy, proxy and positions rule and nothing else" "1" "$(sites_naming "https://$named")"
check "no site names it without a scheme" "0" "$(sites_naming "$named")"
check "its plain http site sends everything to https on the same name, with the same path, and does nothing else" "	redir https://$named{uri}" "$(grep -E '^	[^}]' <<< "$plain_named")"
check "with Caddy's temporary redirect, not a permanent one" "0" "$(grep -cE 'redir .* (permanent|301|308)' <<< "$plain_named")"
check "and it never serves files, reaches the API or takes positions" "0" "$(grep -cE 'file_server|caddy-root|reverse_proxy|location' <<< "$plain_named")"

compose="$repo/docker-compose.yaml"
check "compose gives the name to Caddy alone, from the top-level .env, with the same .invalid name when it's unset or empty" "      HUB_HOSTNAME: \${HUB_HOSTNAME:-$unset_name}" "$(grep -F 'HUB_HOSTNAME' "$compose")"
check "in Caddy's own environment" "caddy" "$(awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /HUB_HOSTNAME/ { print name }' "$compose")"

if [ -z "${CADDYFILE_TEST_COPY:-}" ] && docker compose version > /dev/null 2>&1; then
  try=$(mktemp -d)
  cp -r "$compose" "$repo/compose" "$try/"
  for dir in homepage beszel api jarvis ears; do mkdir -p "$try/$dir" && : > "$try/$dir/.env"; done
  given() {
    printf 'HUB_HOME=/srv/someone\n%s' "$1" > "$try/.env"
    (cd "$try" && env -u HUB_HOME -u HUB_HOSTNAME docker compose config --format json 2> /dev/null) | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["services"]["caddy"]["environment"].get("HUB_HOSTNAME"))'
  }
  check "with HUB_HOSTNAME not in the top-level .env, Caddy gets the .invalid name" "$unset_name" "$(given '')"
  check "with it empty, the same" "$unset_name" "$(given $'HUB_HOSTNAME=\n')"
  check "with it set, Caddy gets that name" "myserver" "$(given $'HUB_HOSTNAME=myserver\n')"
  rm -rf "$try"
fi

check "the plain http site sends everything to https, with the same path, and does nothing else" "	redir https://hub.home{uri}" "$(grep -E '^	[^}]' <<< "$plain")"
check "with Caddy's temporary redirect, not a permanent one" "0" "$(grep -cE 'redir .* (permanent|301|308)' <<< "$plain")"
check "the plain http site serves no files, not even the root certificate" "0" "$(grep -cE 'file_server|caddy-root' <<< "$plain")"
check "the plain http site never reaches the API" "0" "$(grep -c 'reverse_proxy' <<< "$plain")"
check "the https site never serves a copy of the root certificate left in the hub folder" "1" "$(grep -A2 -x '	handle /caddy-root.crt {' <<< "$secure" | grep -cx '		respond 404')"

check "the https site uses Caddy's own certificate authority" "1" "$(grep -cx '	tls internal' <<< "$secure")"
check "and passes /api/ to the API" "1" "$(grep -cx '		reverse_proxy api:3000' <<< "$secure")"
check "and serves the hub folder" "1" "$(grep -cx '		root \* /srv/hub' <<< "$secure")"
check "with any file called caddy-root.crt hidden, whatever path asks for it, and the hub's packages, page sources, build settings and a sensor board's secrets.py too, so only what's built is served" "1" "$(grep -A2 -x '		file_server {' <<< "$secure" | grep -cx '			hide caddy-root.crt node_modules src package.json package-lock.json tsconfig.json secrets.py')"

check "a built part an older page asks for by a name that's gone is sent to the script that gets the page again, and nothing but a part that isn't there is" "			path_regexp ^/dist/chunk-[A-Z0-9]+\\.js\$
			not file|		redir @part_gone /old-page.js|1" "$(grep -A2 -x '		@part_gone {' <<< "$secure" | tail -n 2)|$(grep -x '		redir @part_gone .*' <<< "$secure")|$(grep -c 'redir @part_gone' "$caddyfile")"

policy="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; media-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; frame-src https://sandbox.home"
check "the https site sends the content security policy" "1" "$(grep -cxF "		Content-Security-Policy \"$policy\"" <<< "$secure")"
check "and nosniff" "1" "$(grep -cx '		X-Content-Type-Options "nosniff"' <<< "$secure")"
check "and refuses being shown in a frame" "1" "$(grep -cx '		X-Frame-Options "DENY"' <<< "$secure")"
check "and sends no referrer" "1" "$(grep -cx '		Referrer-Policy "no-referrer"' <<< "$secure")"
check "the headers are in one header block, applying to the whole site" "1" "$(grep -cx '	header {' <<< "$secure")"
hands_line="	header @hands Content-Security-Policy \"script-src 'self'\" \"script-src 'self' 'wasm-unsafe-eval'\""
door_address="ws://127.0.0.1:8787"
door_line="	header @hands_page Content-Security-Policy \"connect-src 'self'\" \"connect-src 'self' $door_address\""
forge_line="	header @forge_engine Content-Security-Policy \"script-src 'self'\" \"script-src 'self' 'wasm-unsafe-eval'\""
robots_line="	header @robots Content-Security-Policy \"script-src 'self'\" \"script-src 'self' 'wasm-unsafe-eval'\""
robots_wall_line="	header @robots_wall Content-Security-Policy \"script-src 'self'\" \"script-src 'self' 'wasm-unsafe-eval'\""
bench_line="	header @benchcam Content-Security-Policy \"script-src 'self'\" \"script-src 'self' 'wasm-unsafe-eval'\""
check "no policy allows inline code or eval, apart from the five lines that let the hand page's tracker, the Design studio's shape engine, the robotics studio's physics, on its own page and in the wall's frame, and the bench camera's tracker compile WebAssembly, which is still not eval" "0|5" "$(grep -E "unsafe-inline|unsafe-eval|unsafe-hashes|'strict-dynamic'" "$caddyfile" | grep -vxF "$hands_line" | grep -vxF "$forge_line" | grep -vxF "$robots_line" | grep -vxF "$robots_wall_line" | grep -cvxF "$bench_line")|$(grep -c 'unsafe' "$caddyfile")"
check "no policy lets the page load from anywhere but itself, apart from framing the sandbox's pages" "0" "$(grep -E '^		Content-Security-Policy' "$caddyfile" | sed 's/; frame-src https:\/\/sandbox\.home"$/"/' | grep -cE 'https?:|wss?:|\*|data:|blob:')"
check "and no line that touches a policy anywhere in the file names another place, apart from the one that lets the hand page reach a sensor program on the same computer" "0" "$(grep 'Content-Security-Policy' "$caddyfile" | grep -vxF "$door_line" | sed 's/; frame-src https:\/\/sandbox\.home"$/"/' | grep -cE '[a-z]+://|wss?:|\*|data:|blob:')"
check "the only frame from another site the hub may hold is the sandbox's, named once" "1" "$(grep -oE 'frame-src [^;"]*' "$caddyfile" | grep -cx 'frame-src https://sandbox.home')"
check "and no other site's policy names a frame source: it's named only in the hub's own header and the one line that lets the tiny AI's two holders frame the hub's own files" "2|2" "$(grep -c 'frame-src' "$caddyfile")|$(grep -c 'frame-src' <<< "$secure")"

hub="$repo/hub"
check "the hub's pages have no script written inside them, which the policy would block" "0" "$(grep -hiE '<script' "$hub"/*.html | grep -civ ' src=')"
check "no style written inside them" "0" "$(cat "$hub"/*.html | grep -ciE '<style|style=')"
check "no on... handlers written in them" "0" "$(cat "$hub"/*.html | grep -ciE '\son[a-z]+=')"
safe_link='s/<a href="https:\/\/[^"]+" target="_blank" rel="noopener noreferrer">//g'
check "nothing loaded from another site: the only outside addresses are links to tap, which open apart and say nothing about where they came from" "0" "$(cat "$hub"/*.html | sed -E "$safe_link" | grep -ciE '(src|href)="(https?:)?//')"
check "and a picture, a style sheet or a link without those is still caught" "3" "$(printf '%s\n' '<img src="https://example.com/a.png">' '<link rel="stylesheet" href="//example.com/a.css">' '<a href="https://example.com/">out</a>' '<a href="https://example.com/" target="_blank" rel="noopener noreferrer">out</a>' | sed -E "$safe_link" | grep -ciE '(src|href)="(https?:)?//')"
check "no javascript: addresses" "0" "$(cat "$hub"/*.html $(ls "$hub"/*.js | grep -v '\.test\.js$') | grep -ci 'javascript:')"
check "the hub's code never builds code from text" "0" "$(cat $(ls "$hub"/*.js | grep -v '\.test\.js$') | grep -cE '\beval\(|new Function\(|setTimeout\("|setInterval\("')"
check "and never sets a style or handler attribute, which the policy would block" "0" "$(cat "$hub"/*.js | grep -ciE 'setAttribute\("(style|on[a-z]+)"')"

api=$(site "http://api.home, https://api.home")
tailnet='		not remote_ip 100.64.0.0/10 fd7a:115c:a1e0::/48 {$LOCATION_LAN:100.64.0.0/10}'
check "api.home refuses positions from anywhere but Tailscale's addresses, by the address Caddy itself sees" "1" "$(grep -A3 -x '	@positions_off_tailnet {' <<< "$api" | grep -cxF "$tailnet")"
check "on both of the positions route's paths" "1" "$(grep -A1 -x '	@positions_off_tailnet {' <<< "$api" | grep -cx '		path /location/positions /location/positions/\*')"
check "with a 403, before anything reaches the API" "1" "$(grep -cx '	respond @positions_off_tailnet 403' <<< "$api")"
check "api.home refuses positions over plain http, so the token is never taken in the clear" "1" "$(grep -A3 -x '	@positions_plain {' <<< "$api" | grep -cx '		protocol http')"
check "on both paths, with a 403" "1" "$(grep -A1 -x '	@positions_plain {' <<< "$api" | grep -cx '		path /location/positions /location/positions/\*')"
check "answered before the API" "1" "$(grep -cx '	respond @positions_plain 403' <<< "$api")"
check "the https hub refuses positions from anywhere but Tailscale's addresses too" "1" "$(grep -A3 -x '	@positions_off_tailnet {' <<< "$secure" | grep -cxF "$tailnet")"
check "on the API's paths under /api/" "1" "$(grep -A1 -x '	@positions_off_tailnet {' <<< "$secure" | grep -cx '		path /api/location/positions /api/location/positions/\*')"
check "in a handle of its own that answers 403" "1" "$(grep -A2 -x '	handle @positions_off_tailnet {' <<< "$secure" | grep -cx '		respond 403')"
check "no site trusts a proxy's forwarded address, so Caddy writes the real one for the API" "0" "$(grep -c 'trusted_proxies' "$caddyfile")"
check "the plain http hub never takes positions either: it only redirects" "0" "$(grep -c 'location' <<< "$plain")"

check "the home network's /24 from LOCATION_LAN is added only to the two positions rules, never anywhere else" "2" "$(grep -c 'LOCATION_LAN' "$caddyfile")"
check "and only as one more address the positions rules let through, with Tailscale's own range when it's unset, so nothing changes" "2" "$(grep -cxF "$tailnet" "$caddyfile")"
compose="$repo/docker-compose.yaml"
check "compose hands Caddy LOCATION_LAN from the top-level .env, with Tailscale's own range when it's unset or empty" "1" "$(grep -cxF '      LOCATION_LAN: ${LOCATION_LAN:-100.64.0.0/10}' "$compose")"
check "and hands the API the same value, empty when unset, so the API checks it too" "1" "$(grep -cxF '      LOCATION_LAN: ${LOCATION_LAN:-}' "$compose")"
check "and no other service is given it" "2" "$(grep -c 'LOCATION_LAN' "$compose")"
expand() {
  local value="$1"
  if [ -n "$value" ]; then sed "s|{\$LOCATION_LAN:[^}]*}|$value|" "$caddyfile"; else sed 's|{\$LOCATION_LAN:\([^}]*\)}|\1|' "$caddyfile"; fi
}
check "with LOCATION_LAN unset, Caddy reads the positions rules as before, Tailscale only" "2" "$(expand "" | grep -cxF '		not remote_ip 100.64.0.0/10 fd7a:115c:a1e0::/48 100.64.0.0/10')"
check "with it set, they also let the home /24 through, and nothing else changes" "2|$(grep -vc 'LOCATION_LAN' "$caddyfile")" "$(expand 192.168.1.0/24 | grep -cxF '		not remote_ip 100.64.0.0/10 fd7a:115c:a1e0::/48 192.168.1.0/24')|$(expand 192.168.1.0/24 | grep -vc '192.168.1.0/24')"
if [ -z "${CADDYFILE_TEST_NO_COMPOSE:-}" ] && docker compose version > /dev/null 2>&1; then
  try=$(mktemp -d)
  cp -r "$compose" "$repo/compose" "$try/"
  for dir in homepage beszel api jarvis ears; do mkdir -p "$try/$dir" && : > "$try/$dir/.env"; done
  given() {
    (cd "$try" && env -u LOCATION_LAN HUB_HOME=/srv/someone docker compose config --format json 2> /dev/null) | python3 -I -c '
import json, sys
services = json.load(sys.stdin)["services"]
print(services["caddy"]["environment"].get("LOCATION_LAN"), repr(services["api"]["environment"].get("LOCATION_LAN")))'
  }
  check "compose, with LOCATION_LAN unset: Caddy gets Tailscale's range, the API an empty value" "100.64.0.0/10 ''" "$(given)"
  printf 'LOCATION_LAN=\n' > "$try/.env"
  check "and with it empty, the same" "100.64.0.0/10 ''" "$(given)"
  printf 'LOCATION_LAN=192.168.1.0/24\n' > "$try/.env"
  check "with LOCATION_LAN=192.168.1.0/24 in the top-level .env, both get it" "192.168.1.0/24 '192.168.1.0/24'" "$(given)"
  rm -rf "$try"
fi

check "the hub's https site never compresses by itself: no encode is written in it" "0" "$(grep -cE '^[[:space:]]*encode' <<< "$secure")"
snippet() {
  awk -v start="($1) {" '$0 == start { on = 1; next } on && $0 == "}" { exit } on' "$caddyfile"
}
check "HUB_COMPRESS=off, the default, imports a snippet with nothing in it, so the hub is served exactly as before" "1|" "$(grep -cx '(hub_compress_off) {' "$caddyfile")|$(snippet hub_compress_off)"
check "HUB_COMPRESS=on imports one that compresses with zstd or gzip, only what isn't the map's file, which is read in exact byte ranges" "	@hub_compress not path /map/tiles/* *.pmtiles
	encode @hub_compress zstd gzip" "$(snippet hub_compress_on)"
check "the only encode in the whole file is that one" "1" "$(grep -cE '^[[:space:]]*encode' "$caddyfile")"
check "the hub's https site imports it once, off unless HUB_COMPRESS is set, as the first line of the handle that serves the hub's files" "		import hub_compress_{\$HUB_COMPRESS:off}|1" "$(grep -A1 -x '	handle {' <<< "$secure" | sed -n 2p)|$(grep -cF 'hub_compress_' <<< "$secure")"
check "and nothing else in the file imports it, so /api, the API's sites, the sandbox and the admin pages are never compressed" "1" "$(grep -cE '^[[:space:]]*import hub_compress_' "$caddyfile")"
check "the handle it's in is the file server's, apart from /api, which its own handle_path sends to the API" "1|		file_server {" "$(awk '$0 == "\thandle {" { on = 1 } on { print } on && $0 == "\t}" { exit }' <<< "$secure" | grep -c 'import hub_compress_')|$(awk '$0 == "\thandle {" { on = 1 } on { print } on && $0 == "\t}" { exit }' <<< "$secure" | grep -x '		file_server {')"
check "and /api/ is in a handle of its own before it, which never imports it" "0" "$(grep -A2 -x '	handle_path /api/\* {' <<< "$secure" | grep -c 'hub_compress')"
for value in off on; do
  check "with HUB_COMPRESS=$value, the import names a snippet the file has" "1" "$(grep -cx "($(sed -n 's/^[[:space:]]*import hub_compress_{\$HUB_COMPRESS:off}$/hub_compress_/p' "$caddyfile")$value) {" "$caddyfile")"
done
check "Caddy gets HUB_COMPRESS from the top-level .env, off unless it's set" "1" "$(grep -cxF '      HUB_COMPRESS: ${HUB_COMPRESS:-off}' "$repo/docker-compose.yaml")"
check "and no other service is given it" "caddy" "$(awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /HUB_COMPRESS/ { print name }' "$repo/docker-compose.yaml")"
check "the hub's https site never sets Cache-Control by itself: no header line names it there" "0" "$(grep -ci 'cache-control' <<< "$secure")"
check "HUB_FRESH=off imports a snippet with nothing in it, so a browser guesses how long its copies are good for" "1|" "$(grep -cx '(hub_fresh_off) {' "$caddyfile")|$(snippet hub_fresh_off)"
check "HUB_FRESH=on, the default, imports one that tells the browser to ask whether a page, script, style sheet or the manifest has changed before using its copy, and says nothing about pictures, fonts or the map's file" "	@hub_fresh path / *.html *.js *.mjs *.css *.webmanifest
	header @hub_fresh Cache-Control no-cache" "$(snippet hub_fresh_on)"
check "the only Cache-Control in the whole file is that one" "1" "$(grep -ci 'cache-control' "$caddyfile")"
check "the hub's https site imports it once, on unless HUB_FRESH is off, straight after the compression one in the handle that serves the hub's files" "		import hub_fresh_{\$HUB_FRESH:on}|1" "$(grep -A2 -x '	handle {' <<< "$secure" | sed -n 3p)|$(grep -cF 'hub_fresh_' <<< "$secure")"
check "and nothing else in the file imports it, so /api's replies, the API's sites, the sandbox and the admin pages keep their own headers" "1|0" "$(grep -cE '^[[:space:]]*import hub_fresh_' "$caddyfile")|$(grep -A2 -x '	handle_path /api/\* {' <<< "$secure" | grep -c 'hub_fresh')"
for value in off on; do
  check "with HUB_FRESH=$value, the import names a snippet the file has" "1" "$(grep -cx "($(sed -n 's/^[[:space:]]*import hub_fresh_{\$HUB_FRESH:on}$/hub_fresh_/p' "$caddyfile")$value) {" "$caddyfile")"
done
check "Caddy gets HUB_FRESH from the top-level .env, on unless it's off" "1" "$(grep -cxF '      HUB_FRESH: ${HUB_FRESH:-on}' "$repo/docker-compose.yaml")"
check "and no other service is given it" "caddy" "$(awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /HUB_FRESH/ { print name }' "$repo/docker-compose.yaml")"
if [ -z "${CADDYFILE_TEST_NO_COMPOSE:-}" ] && docker compose version > /dev/null 2>&1; then
  try=$(mktemp -d)
  cp -r "$repo/docker-compose.yaml" "$repo/compose" "$try/"
  for dir in homepage beszel api jarvis ears; do mkdir -p "$try/$dir" && : > "$try/$dir/.env"; done
  squeeze() {
    printf 'HUB_HOME=/srv/someone\n%s' "$1" > "$try/.env"
    (cd "$try" && env -u HUB_HOME -u HUB_COMPRESS -u HUB_FRESH docker compose config --format json 2> /dev/null) | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["services"]["caddy"]["environment"].get("HUB_COMPRESS"))'
  }
  check "compose, with HUB_COMPRESS not in the top-level .env: Caddy gets off" "off" "$(squeeze '')"
  check "with it empty, the same" "off" "$(squeeze $'HUB_COMPRESS=\n')"
  check "with it set to on, Caddy gets on" "on" "$(squeeze $'HUB_COMPRESS=on\n')"
  fresh() {
    printf 'HUB_HOME=/srv/someone\n%s' "$1" > "$try/.env"
    (cd "$try" && env -u HUB_HOME -u HUB_COMPRESS -u HUB_FRESH docker compose config --format json 2> /dev/null) | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["services"]["caddy"]["environment"].get("HUB_FRESH"))'
  }
  check "compose, with HUB_FRESH not in the top-level .env: Caddy gets on" "on" "$(fresh '')"
  check "with it empty, the same" "on" "$(fresh $'HUB_FRESH=\n')"
  check "with it set to off, Caddy gets off" "off" "$(fresh $'HUB_FRESH=off\n')"
  rm -rf "$try"
fi
hands_policy="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self'; connect-src 'self'; media-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; frame-src https://sandbox.home"
hands_services=2
check "HANDS=off, the default, imports a snippet with nothing in it, so every page keeps the policy it has" "1|" "$(grep -cx '(hands_off) {' "$caddyfile")|$(snippet hands_off)"
check "HANDS=on imports one that lets WebAssembly be compiled on the hand page and in its tracker's worker, those two addresses and no others, by rewriting the script rule of the policy the site already sent, and lets the hand page alone reach a sensor program on the same computer" "	@hands path /hands.html /dist/hands-worker.js
$hands_line
	@hands_page path /hands.html
$door_line" "$(snippet hands_on)"
door_policy="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self'; connect-src 'self' $door_address; media-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; frame-src https://sandbox.home"
check "the connect rule it rewrites is in the site's policy exactly once too, so the hand page gets the hub's own policy with the WebAssembly word and the sensor's address added and nothing else changed" "1|$door_policy" "$(grep -o "connect-src 'self'" <<< "$policy" | grep -c .)|$(sed -e "s/script-src 'self'/script-src 'self' 'wasm-unsafe-eval'/g" -e "s|connect-src 'self'|connect-src 'self' $door_address|g" <<< "$policy")"
check "the sensor's address is this computer's own loopback address and one port, written once in the whole file, in that snippet, never in the site's own header" "1|1|0" "$(grep -c '127\.0\.0\.1:8787' "$caddyfile")|$(grep -c 'ws:' "$caddyfile")|$(grep -cE 'ws:|8787' <<< "$secure")"
check "only the page is given it, never the worker or anything else: its matcher names /hands.html alone" "1|1" "$(grep -c '@hands_page' <<< "$(snippet hands_on | grep 'path')")|$(grep -cx '	@hands_page path /hands.html' "$caddyfile")"
check "and the page's script is told the same address" "1" "$(grep -cxF "export const doorAddress = \"$door_address\";" "$hub/hands-door.js")"
check "the rule it rewrites is in the site's policy exactly once, so the rewrite gives the hub's own policy with that one word added and nothing else changed" "1|$hands_policy" "$(grep -o "script-src 'self'" <<< "$policy" | grep -c .)|$(sed "s/script-src 'self'/script-src 'self' 'wasm-unsafe-eval'/g" <<< "$policy")"
check "that word is written five times in the whole file, in that snippet, the Design studio's, the robotics studio's two and the bench camera's, never in the site's own header" "5|0" "$(grep -c "'wasm-unsafe-eval'" "$caddyfile")|$(grep -c 'wasm' <<< "$secure")"
check "the robotics studio's snippet gives the word to its page and its evolving worker and nothing else, with the same rewrite and no other line" "	@robots path /robots.html /dist/robots-worker.js|$robots_line" "$(snippet robots_page | paste -sd '|')"
check "it's imported once, in the hub's own site after the hand page's and the Design studio's, with no switch since the studio has none" "1|		import robots_page" "$(grep -c 'import robots_page' "$caddyfile")|$(grep -A2 -x '		import hands_{$HANDS:off}' "$caddyfile" | tail -n 1)"
robots_wall_frame="	header @robots_wall Content-Security-Policy \"frame-ancestors 'none'\" \"frame-ancestors 'self'\""
robots_wall_quiet="	header @robots_wall Content-Security-Policy \"connect-src 'self'\" \"connect-src 'none'\""
robots_wall_policy="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self'; connect-src 'none'; media-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'; frame-src https://sandbox.home"
check "the page that moves the robots on the wall is the one file its snippet names: it may compile WebAssembly, reach nothing at all, and be framed by the hub's own pages only, with X-Frame-Options to match; the wall may hold it by the tiny AI's holder line below" "	@robots_wall path /robots-wall.html|$robots_wall_line|$robots_wall_quiet|$robots_wall_frame|	header @robots_wall X-Frame-Options SAMEORIGIN" "$(snippet robots_wall | paste -sd '|')"
check "it's imported once, straight after the studio's own" "1|		import robots_wall" "$(grep -c 'import robots_wall' "$caddyfile")|$(grep -A1 -x '		import robots_page' "$caddyfile" | tail -n 1)"
check "so that page gets the hub's own policy with those three words changed and nothing else, and the wall's own page is never allowed WebAssembly" "$robots_wall_policy|0" "$(sed -e "s/script-src 'self'/script-src 'self' 'wasm-unsafe-eval'/" -e "s/connect-src 'self'/connect-src 'none'/" -e "s/frame-ancestors 'none'/frame-ancestors 'self'/" <<< "$policy")|$(snippet robots_wall | grep '@robots_holder' | grep -c wasm)"
check "both addresses are files the hub has: the page, and the worker the build makes from hub/src" "2" "$(ls "$hub/hands.html" "$hub/src/hands-worker.tsx" 2> /dev/null | grep -c .)"
check "the hand snippet's two lines, the Design studio's one, the robotics studio's one and its wall frame's three, the bench camera's one and the tiny AI's two below are the only places a policy is touched outside the site's header block" "11|2|1|1|3|1|2" "$(grep -c 'Content-Security-Policy' "$caddyfile")|$(snippet hands_on | grep -c 'Content-Security-Policy')|$(snippet forge_engine | grep -c 'Content-Security-Policy')|$(snippet robots_page | grep -c 'Content-Security-Policy')|$(snippet robots_wall | grep -c 'Content-Security-Policy')|$(snippet benchcam | grep -c 'Content-Security-Policy')|$(grep -c '^		header @tiny\(_holder\)\{0,1\} Content-Security-Policy ' <<< "$secure")"
check "the Design studio's snippet lets WebAssembly be compiled in its shape engine's worker, that one address and no other, by the same rewrite of the script rule, so forge.html itself keeps the hub's own policy" "	@forge_engine path /dist/forge-worker.js
$forge_line" "$(snippet forge_engine)"
check "the hub's https site imports it once, with no switch, straight after the hand page's, and nothing else in the file does" "		import forge_engine|1|1" "$(grep -A4 -x '	handle {' <<< "$secure" | sed -n 5p)|$(grep -cF 'forge_engine' <<< "$secure")|$(grep -cE '^[[:space:]]*import forge_engine' "$caddyfile")"
check "its address is a file the build makes from hub/src, and the page that starts it is the hub's own" "2" "$(ls "$hub/forge.html" "$hub/src/forge-worker.tsx" 2> /dev/null | grep -c .)"
check "the hub's https site imports it once, off unless HANDS is set, straight after the freshness one in the handle that serves the hub's files" "		import hands_{\$HANDS:off}|1" "$(grep -A3 -x '	handle {' <<< "$secure" | sed -n 4p)|$(grep -cF 'hands_' <<< "$secure")"
check "and nothing else in the file imports it, so /api's replies, the API's sites, the sandbox and the admin pages keep their own headers" "1|0" "$(grep -cE '^[[:space:]]*import hands_' "$caddyfile")|$(grep -A2 -x '	handle_path /api/\* {' <<< "$secure" | grep -c 'hands_')"
check "no handle names the hand page, which the lab's rehearsal would read as a hidden file" "0" "$(grep -cE '^[[:space:]]*handle(_path)? /(hands|dist)' "$caddyfile")"
for value in off on; do
  check "with HANDS=$value, the import names a snippet the file has" "1" "$(grep -cx "($(sed -n 's/^[[:space:]]*import hands_{\$HANDS:off}$/hands_/p' "$caddyfile")$value) {" "$caddyfile")"
done
check "the bench camera's worker gets the same one word, that one address and no other, by the same rewrite, so benchcam.html itself keeps the hub's own policy" "	@benchcam path /dist/benchcam-worker.js
$bench_line" "$(snippet benchcam)"
check "its import takes no setting, straight after the robotics studio's, once, and nowhere else in the file" "		import benchcam|1|1" "$(grep -A8 -x '	handle {' <<< "$secure" | sed -n 8p)|$(grep -cE '^[[:space:]]*import benchcam$' <<< "$secure")|$(grep -cE '^[[:space:]]*import benchcam' "$caddyfile")"
check "its address is a file the build makes from hub/src, and the page that starts it is the hub's own" "2" "$(ls "$hub/benchcam.html" "$hub/src/benchcam-worker.tsx" 2> /dev/null | grep -c .)"
check "and it isn't given the hand page's way to a sensor program, or any other place to reach" "0" "$(snippet benchcam | grep -cE 'connect-src|ws:|https?:')"
check "no line sends a Permissions-Policy, which would have to allow the camera on the bench camera's page by name" "0" "$(grep -ci 'permissions-policy' "$caddyfile")"
policy_of() {
  local hands="$1" path="$2" now="$policy" matcher="" line words from to paths
  while IFS= read -r line; do
    line="${line#"${line%%[![:space:]]*}"}"
    case "$line" in
      "@"*" path "*) words=($line); eval "paths_${words[0]#@}=\"\${words[*]:2}\"" ;;
      "header @"*" Content-Security-Policy "*)
        matcher="${line#header @}"; matcher="${matcher%% *}"
        from="$(cut -d'"' -f2 <<< "$line")"; to="$(cut -d'"' -f4 <<< "$line")"
        paths="paths_$matcher"
        [[ " ${!paths} " == *" $path "* ]] && now="${now//"$from"/$to}" ;;
    esac
  done < <(snippet "hands_$hands"; snippet forge_engine; snippet robots_page; snippet benchcam)
  printf '%s' "$now"
}
others=0
for file in "$hub"/*.html "$hub"/src/*.tsx; do
  case "$file" in
    *.html) path="/${file##*/}" ;;
    *) path="/dist/$(basename "$file" .tsx).js" ;;
  esac
  for value in off on; do
    case "$value $path" in
      *" /dist/benchcam-worker.js"|*" /dist/forge-worker.js"|*" /robots.html"|*" /dist/robots-worker.js") check "$path with HANDS=$value: the hub's policy and that one word" "$hands_policy" "$(policy_of "$value" "$path")" ;;
      "on /hands.html"|"on /dist/hands-worker.js") ;;
      *) [ "$(policy_of "$value" "$path")" = "$policy" ] || { others=$((others + 1)); echo "  $path with HANDS=$value has another policy"; } ;;
    esac
  done
done
check "no snippet changes the hub's own policy for any other page or script, with HANDS on and off" "0" "$others"
check "and the hand page and its worker get only what they had" "$door_policy|$hands_policy" "$(policy_of on /hands.html)|$(policy_of on /dist/hands-worker.js)"
check "Caddy gets HANDS from the top-level .env, off unless it's set" "caddy" "$(awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } $0 == "      HANDS: ${HANDS:-off}" { print name }' "$repo/docker-compose.yaml" | grep -x 'caddy')"
check "and no other service is given it" "$hands_services|$hands_services" "$(grep -cxF '      HANDS: ${HANDS:-off}' "$repo/docker-compose.yaml")|$(grep -c 'HANDS' "$repo/docker-compose.yaml")"
if [ -z "${CADDYFILE_TEST_NO_COMPOSE:-}" ] && docker compose version > /dev/null 2>&1; then
  try=$(mktemp -d)
  cp -r "$repo/docker-compose.yaml" "$repo/compose" "$try/"
  for dir in homepage beszel api jarvis ears; do mkdir -p "$try/$dir" && : > "$try/$dir/.env"; done
  hands() {
    printf 'HUB_HOME=/srv/someone\n%s' "$1" > "$try/.env"
    (cd "$try" && env -u HUB_HOME -u HANDS docker compose config --format json 2> /dev/null) | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["services"]["caddy"]["environment"].get("HANDS"))'
  }
  check "compose, with HANDS not in the top-level .env: Caddy gets off" "off" "$(hands '')"
  check "with it empty, the same" "off" "$(hands $'HANDS=\n')"
  check "with it set to on, Caddy gets on" "on" "$(hands $'HANDS=on\n')"
  rm -rf "$try"
fi
tiny_frame_line="		header @tiny Content-Security-Policy \"frame-ancestors 'none'\" \"frame-ancestors 'self'\""
tiny_read_line="		header @tiny Access-Control-Allow-Origin *"
tiny_holder_line="		header @tiny_holder Content-Security-Policy \"frame-src \" \"frame-src 'self' \""
tiny_policy="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; media-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'; frame-src https://sandbox.home"
holder_policy="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; media-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; frame-src 'self' https://sandbox.home"
handle_block=$(awk '$0 == "\thandle {" { on = 1 } on { print } on && $0 == "\t}" { exit }' <<< "$secure")
check "the tiny AI's folder may be shown in a frame by the hub's own pages and nothing else: its matcher names /tiny/* alone, one line rewrites the site's frame-ancestors from 'none' to 'self', one sets X-Frame-Options to match, and one lets the framed page, which has an origin of its own, read the folder's fonts and weights" "		@tiny path /tiny/*|$tiny_frame_line|		header @tiny X-Frame-Options SAMEORIGIN|$tiny_read_line" "$(grep -A3 -x '		@tiny path /tiny/\*' <<< "$secure" | paste -sd '|')"
check "that last line is the only place in the file that lets another site's page read a reply, so the API's, the phone page's and every other file's never do" "1|0" "$(grep -cxF "$tiny_read_line" "$caddyfile")|$(grep -vxF "$tiny_read_line" "$caddyfile" | grep -ciE 'access-control|cross-origin')"
check "the rule it rewrites is in the site's policy exactly once, so the folder gets the hub's own policy with that one word changed and nothing else, inline code and outside addresses still refused" "1|$tiny_policy" "$(grep -o "frame-ancestors 'none'" <<< "$policy" | grep -c .)|$(sed "s/frame-ancestors 'none'/frame-ancestors 'self'/" <<< "$policy")"
check "only the phone's page for it and the wall may frame the hub's own files: its matcher names /tiny.html and /wall.html alone, and its line adds 'self' to the site's frame rule, keeping the sandbox" "		@tiny_holder path /tiny.html /wall.html|$tiny_holder_line" "$(grep -A1 -x '		@tiny_holder path /tiny.html /wall.html' <<< "$secure" | paste -sd '|')"
check "the frame rule it rewrites is in the site's policy exactly once, so that page gets the hub's own policy with 'self' added to what it may frame and nothing else changed" "1|$holder_policy" "$(grep -o 'frame-src ' <<< "$policy" | grep -c .)|$(sed "s/frame-src /frame-src 'self' /" <<< "$policy")"
check "both are in the handle that serves the hub's files, after its seven imports, and the two matchers are used nowhere else in the file" "		import hands_{\$HANDS:off}|		@tiny path /tiny/*|4|2|4|2" "$(grep -A8 -x '	handle {' <<< "$secure" | sed -n '4p;9p' | paste -sd '|')|$(grep -c '@tiny ' "$caddyfile")|$(grep -c '@tiny_holder' "$caddyfile")|$(grep -c '@tiny ' <<< "$handle_block")|$(grep -c '@tiny_holder' <<< "$handle_block")"
check "and the site's own header still refuses frames everywhere but there and the page that moves the robots" "		X-Frame-Options \"DENY\"|0" "$(grep -x '		X-Frame-Options "DENY"' <<< "$secure")|$(grep -c 'X-Frame-Options' <<< "$(grep -v -e '^		X-Frame-Options "DENY"$' -e '^		header @tiny X-Frame-Options SAMEORIGIN$' -e '^	header @robots_wall X-Frame-Options SAMEORIGIN$' "$caddyfile")")"
check "the folder and the two pages are files the hub has" "3" "$(ls -d "$hub/tiny/index.html" "$hub/tiny.html" "$hub/wall.html" 2> /dev/null | grep -c .)"
check "and the map's own folder isn't hidden, so the file and its fonts are served" "0" "$(grep -A2 -x '		file_server {' <<< "$secure" | grep -cE ' map( |$)| tiles( |$)| fonts( |$)')"
check "api.home still answers on plain http for the server's own scripts" "1" "$(grep -cx 'http://api.home, https://api.home {' "$caddyfile")"

sandbox=$(site "https://sandbox.home")
check "the sandbox for pages from Claude has an https site of its own" "1" "$(grep -cx 'https://sandbox.home {' "$caddyfile")"
check "and no other site names it, with or without a scheme" "1|0|0" "$(sites_naming 'https://sandbox.home')|$(sites_naming 'http://sandbox.home')|$(sites_naming 'sandbox.home')"
check "it uses Caddy's own certificate authority, like the hub" "1" "$(grep -cx '	tls internal' <<< "$sandbox")"
check "only its page path reaches the API" "1|1" "$(grep -A1 -x '	handle @page {' <<< "$sandbox" | grep -cx '		reverse_proxy api:3000')|$(grep -c 'reverse_proxy' <<< "$sandbox")"
check "and only a GET for a 24-hex key, so nothing else that names a key reaches the API's log" "	@page {|		method GET|		path_regexp ^/p/[0-9a-f]{24}\$|	}" "$(grep -A3 -x '	@page {' <<< "$sandbox" | paste -sd '|')"
check "with that one matcher and no other" "1|0" "$(grep -c '^	@' <<< "$sandbox")|$(grep -cE '^	handle /' <<< "$sandbox")"
check "and everything else is a 404" "1" "$(grep -A1 -x '	handle {' <<< "$sandbox" | grep -cx '		respond 404')"
check "it never sends the hub's headers, whose frame-ancestors 'none' and X-Frame-Options DENY would stop the frame: the API sends the page's own" "0" "$(grep -cE 'header|X-Frame-Options|frame-ancestors|Content-Security-Policy' <<< "$sandbox")"
check "and it serves no files of its own" "0" "$(grep -cE 'file_server|root ' <<< "$sandbox")"

check "the admin pages' guard for ADMIN_REACH=lan lets every address through" "	@outside_admin not remote_ip 0.0.0.0/0 ::/0
	respond @outside_admin 403" "$(awk '$0 == "(admin_lan) {" { on = 1; next } on && $0 == "}" { exit } on' "$caddyfile")"
check "and the one for ADMIN_REACH=tailnet only Tailscale's addresses, by the address Caddy itself sees" "	@outside_admin not remote_ip 100.64.0.0/10 fd7a:115c:a1e0::/48
	respond @outside_admin \"Open this over Tailscale\" 403" "$(awk '$0 == "(admin_tailnet) {" { on = 1; next } on && $0 == "}" { exit } on' "$caddyfile")"
for name in home dns uptime sonarr radarr prowlarr qbit metrics; do
  check "$name.home starts with the admin guard ADMIN_REACH picks, lan unless it's set" "	import admin_{\$ADMIN_REACH:lan}" "$(site "http://$name.home" | sed -n 2p)"
done
check "only those eight sites import it, so the TV keeps Jellyfin and Seerr and the hub and API are unchanged" "8" "$(grep -cxF '	import admin_{$ADMIN_REACH:lan}' "$caddyfile")"
for name in jellyfin requests; do
  check "$name.home has no admin guard" "0" "$(site "http://$name.home" | grep -c 'admin_')"
done
check "Caddy gets ADMIN_REACH from the top-level .env, lan unless it's set, and the API is told the same" "2" "$(grep -cxF '      ADMIN_REACH: ${ADMIN_REACH:-lan}' "$repo/docker-compose.yaml")"
check "and no other service is given it" "caddy api" "$(awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /ADMIN_REACH/ { print name }' "$repo/docker-compose.yaml" | paste -sd ' ')"
if [ -z "${CADDYFILE_TEST_NO_COMPOSE:-}" ] && docker compose version > /dev/null 2>&1; then
  try=$(mktemp -d)
  cp -r "$repo/docker-compose.yaml" "$repo/compose" "$try/"
  for dir in homepage beszel api jarvis ears; do mkdir -p "$try/$dir" && : > "$try/$dir/.env"; done
  reach() {
    printf 'HUB_HOME=/srv/someone\n%s' "$1" > "$try/.env"
    (cd "$try" && env -u HUB_HOME -u ADMIN_REACH docker compose config --format json 2> /dev/null) | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["services"]["caddy"]["environment"].get("ADMIN_REACH"))'
  }
  check "compose, with ADMIN_REACH not in the top-level .env: Caddy gets lan" "lan" "$(reach '')"
  check "with it empty, the same" "lan" "$(reach $'ADMIN_REACH=\n')"
  check "with it set to tailnet, Caddy gets tailnet" "tailnet" "$(reach $'ADMIN_REACH=tailnet\n')"
  rm -rf "$try"
fi

idle_of() {
  awk -v start="(idle_v$1) {" '$0 == start { on = 1 } on { print } on && $0 == "}" { exit }' "$caddyfile" | tr -d '\t' | paste -sd ' '
}
runs=$(sed -nE 's/^\| Caddy \| ([0-9.]+) \| .*/\1/p' "$repo/README.md")
check "the Caddy that README says runs has its own idle lines, which let a film be paused for a day; without them it refuses the file" "(idle_v$runs) { servers { timeouts { read_body_idle 24h write_idle 24h } } }" "$(idle_of "$runs")"
check "2.11.9 keeps its own by name when a newer one gets some, since Caddy restarts on the version it's leaving with the new file before it moves" "(idle_v2.11.9) { servers { timeouts { read_body_idle 24h write_idle 24h } } }" "$(idle_of 2.11.9)"
check "the Caddy before it has empty ones, since it would refuse those settings and has to start if the new one goes back" "(idle_v2.11.4) { }" "$(idle_of 2.11.4)"
check "and the one options block picks by the version each image says it is" "{ import idle_{\$CADDY_VERSION} }" "$(awk '$0 == "{" { on = 1 } on { print } on && $0 == "}" { exit }' "$caddyfile" | tr -d '\t' | paste -sd ' ')"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
