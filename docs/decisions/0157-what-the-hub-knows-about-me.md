# 0157. What the hub knows about me, and forgetting it from the phone

- Date: 2026-11-30
- Status: accepted

## Context
The hub now keeps personal data in several places: the events feed, the habits the pattern finder tallies, play time, the device scout's hours online, the dog log, the email and calendar it last read from Google, the diary it sends to the brain, and Jarvis's answer and look-up logs. Soon it will keep a location trail (patch 135). Phil asked for one list of all of them (what's in each, how much, how long it's kept) and a forget button that deletes one after a yes on the phone, before the location trail arrives. Deleting data is security-sensitive: a wrong delete can't be undone, and whatever can ask for one could wipe a year of play time or the dog log.

## Options considered
Where the list lives:
- **The phone's Server tab, a card**: chosen (Claude's pick). The forget is on the phone anyway, the phone is Phil's, and the card is plain HTML in `hub/privacy-card.js`.
- **A wall page**: not built. The wall is seen by the room, guests included, and the list says what the hub knows about Phil; a page would need to be private and blank in guest mode. It can be added later from the same `GET /privacy`.

Who may forget:
- **Jarvis or Claude Code, with a yes**: not chosen, by Phil's brief ("never Jarvis or MCP"). There's no tool for it in the MCP server or Jarvis, a test in each says so, and `.claude/settings.json` allows nothing with "forget" in it.
- **Only the hub app's page, after `confirm()`**: chosen, the phone-yes pattern the update watch uses (record 0126). On top of that, `POST /privacy/<id>/forget` refuses any request with an `Authorization` header (403), so Jarvis's and the MCP server's Bearer token can't, even by accident, and the body must be exactly `{ "yes": "<the same id>" }`. Refused in guest mode. The wall's token never reaches it (not in `wallReads`). One forget at a time.

What forgetting does, store by store (each through its own module, so nothing in memory writes it back):
- events feed: today's and yesterday's events in memory and every day's file in `api/data/events`, never another file; the sequence carries on, so no number is used twice in a day.
- habits (patterns): the tally starts again from today and is saved at once; the feed's old events aren't counted again.
- play time: the sessions file and every session. A game still being played is noted again from when Steam or Xbox says it started.
- device history: each device's hours online. Which devices the hub knows and Phil's names for them stay, so nothing buzzes the phone as new.
- dog log: its file and entries (a bad file is forgotten too).
- email and calendar: only the hub's copy in memory; Google keeps the real thing, and the next page that asks reads it again. Signing out on `google.html` stops the reads.
- diary: listed, never forgotten from here. The notes are in the brain's inbox and the hub never deletes a note there (the memory module's rule), so the card says to do it in the brain.
- football's watched list (patch 126) and the deal watcher's guide prices (patch 127), both on disk: listed with their counts, never forgotten from here. The first is only match ids and the last tap's time, and forgetting it would hide scores Phil has watched again; the second is his own guide prices from `searches.json`, changed there.
- Jarvis's two logs: the API can't reach Jarvis's folder and shouldn't get it. They're listed only once he's reported. With `JARVIS_PRIVACY=on` he posts the two logs' sizes (lines, bytes, oldest time; no words) to `POST /privacy/jarvis` every 5 minutes; a yes on the phone puts that log in his next reply's `forget`, he empties the file (truncate, not delete, so a line appended after is kept) and says `forgot` at once, which clears it. Jarvis's own code only empties a log the hub's reply names, from a fixed list of two; nothing he or Claude says can ask for it.

The hook for later stores: `personalStores` in `api/src/modules/privacy/setup.ts` builds the list, and `buildApp`'s `personalStores` adds more; each one is checked as it's added (an id, plain words, a place, and either a forget or the reason it has none). Patch 135's trail is one more entry.

## Decision
`PRIVACY` (off by default) adds `GET /privacy` (the hub's token or a login, refused in guest mode), the phone card and `get_personal_data` for Claude Code and Jarvis, which only read. `PRIVACY_FORGET` (off by default, needs `PRIVACY`) adds the Forget buttons and `POST /privacy/<id>/forget`, from a login only, never a Bearer token, after a yes on the phone. `JARVIS_PRIVACY` (off by default) lets Jarvis report and empty his own two logs. Logs hold the store's id and counts, never what was in it.

## Confidence and the case against
High that nothing changes with the switches off: every route is a 404 that says so, the card stays hidden, nothing is counted, and Jarvis sends nothing. High that the Bearer check holds for Jarvis and the MCP server as they're written.

The case against:
- **The header check isn't a wall.** Anything holding `API_TOKEN` can still forget: with `LOGIN_SESSIONS` off the `hub_token` cookie is the API token itself, and with it on, `POST /auth/login` turns the token into a login. What stops Jarvis and Claude Code is that they have no tool for it and their code never sends a cookie; Claude Code on the server could still run `curl` if Phil let it. `LOGIN_SESSIONS=on` and Claude Code's permission prompts are the real guard.
- **`confirm()` is one tap.** There's no second step or undo, and no copy is taken first; the server's backup is the only way back, and only to its last run.
- **Forgetting Jarvis's answer log** leaves his spend and timings totals as they were until he restarts (they're added up from it as it's written), and `npm run compare` loses the old answers.
- **The list is only as complete as its registrations.** A module that starts keeping something personal and doesn't add a store won't be shown. Reminders, office days, the mode, the held notification titles and the login sessions aren't listed: they're settings or things Phil set himself, each with its own way to change them.

## Consequences
A new store of personal data adds an entry to `personalStores` (or `buildApp`'s `personalStores`) with an honest "kept" line and its own forget. Letting Jarvis or Claude Code forget anything, a wall page of this list, or forgetting a note in the brain each needs its own record.
