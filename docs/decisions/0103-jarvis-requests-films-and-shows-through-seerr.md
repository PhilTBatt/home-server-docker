# 0103. Jarvis requests films and shows through Seerr

- Date: 2026-11-28
- Status: accepted

## Context
On 28 Nov, planning the media page (record 0102), Phil chose to include requests by voice: asking Jarvis for a film or a show and having it requested through Seerr, which already runs on the server and hands requests to Sonarr and Radarr. Until now the hub has only read media: scanning the library and starting or stopping a download are its only media actions. A request is a new kind of action. Seerr may approve it on its own and start a download, from a title Jarvis only heard, and the Seerr key the hub needs is as strong as the account it was made for.

## Options considered
Chosen by Phil, 28 Nov:
- **Requests by voice through Seerr, in this patch**: chosen. Leaving requests to Seerr's own pages wasn't chosen.
- **Jarvis asks Phil's yes first, every time**, as a hub action tool like `scan_library`: chosen.

Claude's picks:
- **Yes every time, with no switch to skip it.** `request_media` is in `hubActionTools`, so Jarvis's code asks before each one, and it isn't on the allow list in `.claude/settings.json`, so Claude Code asks too. It never joins `hubNoYesTools`.
- **Search first, and the yes names Seerr's title and year, looked up by the hub.** `search_media` is a read with no side effects (`GET /api/v1/search` in Seerr). Before asking, Jarvis's code (`describeAction` in `jarvis/src/hub-tools.ts`) asks the hub's `GET /media/found/<film|series>/<id>`, which reads Seerr's own `GET /api/v1/movie/<id>` or `GET /api/v1/tv/<id>` (the address the requests list already reads titles from) and gives its tidied title, year and state. The question is built only from that answer, never from the title and year Claude put in the tool's input, which could be a mix-up or a catalogue title written to fool it: a film is `Jarvis wants Seerr to get the film "<title>" (<year>). Seerr approves it itself, so it starts downloading straight away.` and a series `... get every season of the series "<title>" (<year>) ...`. If Claude's title isn't Seerr's, the question adds `Jarvis called it "<Claude's title>".` so a mix-up is heard. If the lookup fails or times out (5 seconds), the question names Seerr's item by its id and says its title couldn't be checked, so Phil can say no. A film and a series of the same name are told apart by the word film or series.
- **A request names Seerr's own id from a search in the last 15 minutes**, a positive whole number, and the kind. The hub never sends a title, and `POST /media/request` refuses with a 409 and fixed words any id and kind that `POST /media/search` didn't return in the last 15 minutes (kept in memory, at most 200, forgotten on a restart), so it can only request something Seerr listed. The MCP tools' descriptions say so.
- **A series asks for every season.** Seerr's request takes `seasons` as a list or `"all"`, and it has no default: leaving it out fails inside Seerr. `"all"` is every season TMDB lists with episodes, without season 0 (specials), less any already requested or available. If every season is already there, Seerr answers 202 with nothing made, which the hub reports as not made. Asking for only some seasons would need Jarvis to confirm which, so it's left for later.
- **What's already there is said before asking.** The search gives each title's state in Seerr (available, requested, none, other), so Jarvis can say it's already on Jellyfin or already asked for instead of asking for a yes.
- **`MEDIA_REQUESTS`, off by default, and only with `MEDIA_SEERR=on`.** With it off, `POST /media/search` and `POST /media/request` are 404s.
- **Never 4K, never another user, server, profile or folder.** The hub sends only `mediaType`, `mediaId` and, for a series, `seasons`, so Seerr's own defaults decide where it goes.
- **Fixed words for every refusal**, at most 80 characters: Seerr's own message is never passed on, and the key never appears in a reply, an error, a `why` or a log. A request that times out says it may or may not have gone in, since Seerr may have made it.
- **Logs hold only the id, the kind and the outcome**, never a title or a search's words.

## Decision
With `MEDIA_SEERR=on` and `MEDIA_REQUESTS=on`, Jarvis can search Seerr and, after Phil's yes to the title, year and kind the hub looked up in Seerr for that id, request something that search found in the last 15 minutes: a film as itself, a series with all its seasons, which Seerr approves and starts downloading straight away.

## Confidence and the case against
Medium. The case against:
- A misheard title requests the wrong thing. The search-then-confirm question is the guard, and it only works if Phil listens to the title and year: a quick "yes" to a near miss still requests it, and so does a yes to a question whose title couldn't be checked. Anything Seerr's search listed can be requested, including a title written to look like something else: the question shows Seerr's title for the id as it is (tidied and quoted), which is the guard. Cancelling is in Seerr's own pages, not by voice.
- Seerr will most likely approve the request on its own and start downloading at once. Its API says a user with the `ADMIN` or `AUTO_APPROVE` permission is approved automatically, and Seerr's API key (there's one, in its main settings) acts as the original admin account unless an `X-API-User` header names another user. A wrong yes can then fill the disk or fetch something Phil didn't want before he notices. Sending `X-API-User` for a Seerr user with `REQUEST` and without auto-approve would make every voice request wait for a yes in Seerr too; that needs a setting and its own decision, so it's left for later.
- All seasons of a long series is a lot of downloading for one spoken yes. The question says "every season" and "starts downloading straight away" so it's heard.
- Seerr's key can do everything Seerr's admin can, including its settings. The hub uses only its search, its request list, making a request and its movie and tv pages, but the key in `api/.env` is that strong.

## Consequences
- The hub can make something happen outside itself from a voice yes: a new kind of side effect, behind its own switch.
- Requests for some seasons, 4K, cancelling or approving by voice would each need their own decision.
- Anything else Jarvis may request or buy by voice gets the same shape: search first, the yes names exactly what was found, then the request by id.
