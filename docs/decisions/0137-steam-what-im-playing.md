# 0137. Steam: what I'm playing

- Date: 2026-11-29
- Status: accepted

## Context
Phil games two or three evenings a week and wants his Steam account linked, so the hub, Jarvis and Claude Code know what he's playing now, how long he's played lately, and his achievements. Later patches build on it: a game card on the wall in gaming mode, a play-time log and achievements as sparks. Steam's Web API takes a personal key, and only in the request's address (`?key=`), so this is a new outside connection with a secret that's easy to leak through a logged address or an error message.

## Options considered
Chosen by Phil:
- **Steam's own Web API with his key**, behind `STEAM` (off by default), with `STEAM_API_KEY` and `STEAM_ID` in `api/.env`: chosen.
- **His game details public on Steam**: Phil's call, and maybe not needed. Valve's Steam Web API page (checked November 2026) says `GetRecentlyPlayedGames` and `GetOwnedGames` don't honour private or friends-only settings except when "you are asking for your own personal details", that is when the key is linked to the Steam ID asked about, as Phil's is. So the steps have him try with his profile private first and make game details public only if the recent games come back empty. Achievements and who's playing may still need it; that's checked when it's switched on.
- **The hub, Jarvis and Claude Code**: `GET /steam`, and `get_steam` for both.

Claude's picks, each easy to change:
- **The three documented calls**, `ISteamUser/GetPlayerSummaries/v2`, `IPlayerService/GetRecentlyPlayedGames/v1` and `ISteamUserStats/GetPlayerAchievements/v1` (checked against developer.valvesoftware.com's Steam Web API page and partner.steamgames.com's ISteamUserStats and IPlayerService pages in November 2026), GET only, at `api.steampowered.com` only.
- **On a timer, never per request**: who's playing every 2 minutes, the recent games and their achievements every 30 minutes, the game being played every 10 minutes and once when it stops. About 1,300 calls a day against the terms' 100,000 (steamcommunity.com/dev/apiterms, checked). A 429 waits 10 minutes.
- **Polling the reader, not a page**: no wall page in this patch; the game card (103) reads `now.playing`, play time (104) `now.playing` and `recent.games`, achievements (105) `achievements[].latest` and `newAchievements`.
- **A session's start** (`since`) is when the hub first saw the game, in memory: a restart starts it again. Keeping it on disk was left for play time (104), which keeps its own log.
- **Reading visibility**: `public` is Steam's `communityvisibilitystate`, which is about the profile, not game details, and only ever 1 (not visible to you: private, friends only and the like) or 3 (public). A profile that isn't public isn't a failure on its own; the read says game details may be private only when the profile isn't public and the recent games answer is empty, which can also mean no games in two weeks.
- **What's thrown away**: Steam's answer has his persona name, real name, country, picture and Steam ID; none of it is kept or returned.
- **Key safety**: the hub builds the address itself and never logs, stores, returns or puts it in an error; every reason is fixed words, and a fetch error's own message (which can carry the address) is never used. The log has counts and milliseconds only. Tested with failures whose messages carry the address.

## Decision
With `STEAM=on`, the hub reads Phil's Steam with his key on a timer, GET only, and gives what he's playing, two weeks of minutes and his latest achievements at `GET /steam` and through `get_steam`. It only ever reads.

## Confidence and the case against
Medium-high for the reading, tested against stand-in answers shaped from Valve's documentation; how real answers differ (especially for private profiles and games without stats) is checked when it's switched on.

The case against:
- **The key is in every address.** Anything between the hub and Steam that logs addresses (a proxy, a future logging change, an error that includes the request) would show it. The hub's own code is kept clean and tested, but Node or a future library could still put an address in an error the hub doesn't expect; the hub never uses those messages. The key can be revoked at steamcommunity.com/dev/apikey at any time, and it can only read, though for Phil's own Steam ID that includes details he's set private.
- **Public game details are public to everyone on Steam**, not just the hub.
- **Two minutes is not instant.** A short game, or the first minutes of one, can be missed or late; the game card and play time inherit that.
- **Game and achievement names are untrusted text** from game makers. They're tidied, capped and labelled untrusted.

## Consequences
- Jarvis and Claude Code can answer "what have I been playing?", and patches 103 to 105 have one reader to share instead of asking Steam each.
- `STEAM_API_KEY` is a new secret in `api/.env`.
- A write to Steam, a new Steam call, another player's data or keeping Steam's answers on disk needs its own record.
