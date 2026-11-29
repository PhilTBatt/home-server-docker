# 0107. A login per device

- Date: 2026-11-29
- Status: accepted

## Context
Since the start, logging in to the hub page puts the hub's token itself in the `hub_token` cookie for 60 days. Record 0083 made that cookie https-only and limited wrong tokens, and named what it left alone: the token is one key to everything, kept in every browser that ever logged in, and logging one device out means changing the token everywhere (the phone, Jarvis, the MCP server, the scripts). A lost or borrowed device has no answer short of that. On 28 Nov Phil chose a session per device (option B of batch 1b): "Yeah we can add a session per device too".

## Options considered
- A, the token in the cookie, as today: no new code or file, but every browser holds the master token, and one device can't be logged out alone.
- B, sessions kept on the server (chosen): a login gives the browser a random id, the server keeps a list of them, and any one can be ended from the phone. The token is typed once per device and never kept in a browser again.
- C, signed cookies with no state on the server: the browser holds a signed, dated ticket instead of the token. No file, but a ticket can't be ended before it runs out without changing the signing key, which logs every device out: it doesn't give the one thing asked for.

Claude's picks, not discussed:
- A switch, `LOGIN_SESSIONS`, off by default. Off, everything is exactly as before.
- The id is 32 random bytes (`randomBytes`), sent as base64url in the `hub_session` cookie with the old cookie's flags (HttpOnly, SameSite Strict, path `/`, 60 days, https-only as before and always with `LOGIN_GUARD=on`). The server keeps only its SHA-256, so the file can't be used to log in. The lookup is by that hash, so no secret is compared a byte at a time.
- With it on, the old `hub_token` cookie is refused (a 401 that counts as a wrong token), so the master token stops living in browsers. Bearer tokens (scripts, Jarvis, the MCP server) and the wall's token are unchanged.
- A login is shown and ended by the first 12 hex characters of its hash, never by the cookie's value. If two ever share them, ending one is refused (409) rather than guessed.
- Its label is made from fixed words only (a device and a browser, like "Android phone · Chrome"); the browser's own User-Agent text is never kept or logged, and no address is kept.
- At most 20 logins; a 21st drops the one seen longest ago, and a login that couldn't be saved puts back what it dropped, never past 20. One unseen for 60 days is dropped. When it was last seen is written at most every 5 minutes per login, tried no more often than that when the disk is failing, so a failing disk logs at most once every 5 minutes per login. Each time it's written, that reply also renews the cookie for another 60 days, so a device used within 60 days stays logged in. A missing file is an empty list; a broken one is treated as empty, so everyone logs in again rather than anything being let in.
- The file is written to a temporary file with a random name, made fresh (never an existing file or a link) with mode 600, then renamed over the old one; a temporary file is removed if saving fails. Ending a login is only kept once the file is saved: if it can't be saved, the login is put back and the route answers 500, so a device shown as logged out can't come back after a restart.
- The routes that list and end logins need the hub's token or a live login, never the wall's, and answer 404 while the switch is off. `POST /auth/sessions/others` sent with the hub's token as a Bearer header (no login of its own) logs out every device. `POST /auth/logout` needs no login: it ends a login only when its own `hub_session` cookie is a live one, and clears both cookies.
- With it on, a 401 from the auth hook for a request carrying a `hub_token` cookie, or a `hub_session` cookie that isn't a live login, also clears that cookie (same path and flags), so the master token leaves an old browser at its next request and a logged-out device stops sending a dead cookie. It still counts once as a wrong token.
- `LOGIN_SESSIONS` is a switch set by hand, like `LOGIN_GUARD`: the switches page shows it beside the login guard, and the switch chore never flips it.
- The phone page's Server tab lists them ("Devices logged in"), with Log out on each and "Log out the other devices". Ending this device's own goes back to the login form.
- No MCP or Jarvis tool: logins aren't a source of anything, and an AI that can list or end them isn't needed. Adding one needs its own decision.
- Logs hold the 12-hex id and counts only, never the cookie, the token or the hash.

## Decision
With `LOGIN_SESSIONS=on`, a login gives each device its own random id, kept on the server only as a hash in `api/data/sessions.json`, which the phone page lists and can end one at a time; the old token cookie stops working.

## Confidence and the case against
Fairly confident: it's the fix record 0083 pointed at, and the hub's token stays the same for everything that isn't a browser. The case against: it's a new file that holds login keys. They're hashes only, in a file of mode 600 that only the API reads, but anyone who could write it could add a login. A lost or broken `/data` logs every device out, and switching it on logs every browser out once (the old cookie stops working). It's more code in the auth hook every route goes through, which is where a mistake costs most. And it doesn't stop the token being typed into a device that's already compromised.

## Consequences
One lost or borrowed device can be logged out from the phone without changing the token. Browsers no longer hold the master token, so a cookie taken from one device opens only that login, until it's ended or unseen for 60 days. The phone, the laptop and the Xbox's browser (if it was ever logged in to the hub page) each type the token once more. Locked out: set `LOGIN_SESSIONS=off` and restart the API, or delete `api/data/sessions.json` and restart it. Switched off again, a device that logged in with it on types the token once more, since its `hub_token` cookie was cleared. If `api/data` can't be written, every login answers 500: set `LOGIN_SESSIONS=off` and restart the API. The backups carry `api/data`, so they carry the hashes too; a hash can't be used to log in.
