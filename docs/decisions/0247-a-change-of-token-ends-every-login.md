# 0247. A change of token ends every login

- Date: 2026-12-14
- Status: proposed

## Context
With `LOGIN_SESSIONS=on` (record 0107) a device that logs in gets a random id in its `hub_session` cookie, and the API keeps that id's SHA-256 in `api/data/sessions.json`. Nothing tied those logins to the token they were made with. So if the hub's token leaked and someone logged in with it, changing `API_TOKEN` in `api/.env` and restarting the API left their login working for up to 60 days, and longer if they kept using it. Changing the token is the thing Phil would do after a leak, and it didn't do what he'd expect.

I checked it in the real app before changing anything: log in, build the app again over the same file with another token, and the old cookie still opened `/health`. That's now a test, and it fails without the fix.

`LOGIN_SESSIONS` is off on the server today, so nothing changes for Phil until he switches it on.

## Options considered
What to keep in the file so a change can be seen:

- **The token itself:** no. The file exists so that the token isn't kept anywhere but `api/.env`.
- **A plain SHA-256 of the token:** not chosen. It would do the job, since the config refuses a token under 32 characters and nobody guesses their way through that. But a plain hash of a secret is the same value everywhere that secret is hashed, so it could be matched against a hash from somewhere else, and it's the habit this repo avoids for anything a person might have typed.
- **An HMAC-SHA-256 with the token as the key, over a fixed label (`home-hub login sessions v1`):** chosen. It's 64 hex characters that mean nothing outside this file: it can't be matched against a hash of the token made anywhere else, and checking a guess against it costs the same as against a plain hash, which for a 32-character random token is out of reach. It needs no new secret and no new setting. A slow hash (scrypt) would only matter for a short or guessable token, which the config already refuses.
- **A separate random key kept beside the file:** not chosen. One more secret to keep and back up, for no gain over keying with the token.

What a file with no fingerprint means, the first time the API starts after this change:

- **Adopt the current token's fingerprint and keep the logins:** not chosen. Nobody would be logged out by applying the patch, but a token changed just before, or in the same sitting as the patch, wouldn't be caught: the very case this is for, and the most likely moment for Phil to change it.
- **Drop them all once:** chosen. Every device types the token once more, one time only. It costs a minute, and only where `LOGIN_SESSIONS` is already on, which today is nowhere.

A file with no logins in it is only stamped with the fingerprint: nothing is dropped and nothing is logged.

## Decision
`sessions.json` holds a fingerprint of the hub's token (an HMAC keyed with the token over a fixed label). When the API starts and the fingerprint isn't the current token's, or there isn't one, every login in the file is dropped, the emptied file is saved, and the log says how many went. No new switch: it's a fix inside a feature that has its own.

## Confidence and the case against
High that the fix is right and that the fingerprint gives nothing away. Medium on dropping logins from an old file rather than adopting them. The case against: it logs every device out once for a reason the person at the phone can't see, and somebody who switched `LOGIN_SESSIONS` on yesterday, with no leak at all, pays for it. I'd still choose it, because the cost is typing a token once and the other choice leaves the hole open at exactly the moment it matters.

The case against the whole idea: a token typo in `api/.env` now logs every device out as soon as the API starts with it, even if it's put right a minute later. That's what "the token changed" means, and the API can't tell a typo from a change.

## Consequences
- Changing `API_TOKEN` now logs out every device, as well as ending the token: after a leak it's one step, not two. README says so.
- Going back to an old token doesn't bring old logins back: they were removed from the file.
- The file's strict reader takes the new `token` field and refuses one that isn't 64 hex characters (the whole file then counts as unusable, as any other fault does). The code before this change ignores the field, so going back a patch needs nothing done to the file.
- If the emptied file can't be saved, the old logins are still refused (they're dropped in memory), and they're dropped again at the next start.
- The file stays mode 600, and the log holds only the count.
- Not covered: `JARVIS_API_TOKEN`, the wall's token and the other tokens have no logins of their own, so there's nothing to end when they change. The wall's paired screens are a separate matter.
