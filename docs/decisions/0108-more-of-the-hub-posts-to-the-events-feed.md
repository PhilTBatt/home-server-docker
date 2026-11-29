# 0108. More of the hub posts to the events feed

- Date: 2026-11-29
- Status: accepted

## Context
The events feed (record 0093) began with nine kinds: the API's start, modes, reminders, train changes, finding the phone, sessions waiting, wall pairing, the projector and the morning. "What happened today" showed little else. Phil queued more posters: backups, a container restarting, a note reaching the inbox, deals, look-ups and watchers. A new kind, or a kind moved to a wider audience, is security-sensitive (CLAUDE.md), because the feed reaches the wall, its day file and the logs.

## Options considered
Chosen by Phil:
- **More modules post to the feed**: backups, containers, inbox notes, deals, look-ups and watchers.

Claude's picks:
- **Ten new kinds, each with only words, counts and yes or no**, as the feed already requires: `backup.ran {ok}`, `container.stopped`, `container.started` and `container.unhealthy {name}`, where the name is the server map's own id for the service (like `sonarr`), never Docker's raw name; `monitor.down` and `monitor.up {count}`, from Kuma; `note.arrived {count}`; `deal.found {count}`; `lookup.finished {sites}`; and `watcher.fired {id}`, the watcher's 8-hex id, never what it watches. No kind carries a note's title, a deal's listing, a search's words or a monitor's name.
- **Which nodes post container changes:** every node the server map gives a container, apart from `mcp`, which runs only while a Claude Code session uses it and would post a start and a stop every session. A container that restarted between two looks (running both times, but up for less than the time since the last look, by Docker's own "Up ..." wording; wording the hub doesn't know posts nothing) posts `container.started`. A swap between Kokoro and Piper posts a stop for one and a start for the other.
- **A monitor counts as back** when it's up after being down, even by way of pending; the hub remembers it was down until it's up or the poller starts again from a fresh look.
- **Look-ups:** `sites` counts the sites the look-up read, not those it only found. The event is posted when the wall next hears from Jarvis after the look-up ends, so its time can be a little late, and none is posted if the API restarts mid look-up.
- **Sandbox deals post nothing**, since their listings are made up.
- **Audiences:** all `home`, apart from `lookup.finished`, which is `room`. The wall already shows a look-up on screen while it runs, so its count adds nothing private.
- **Kuma's monitor kinds added too**, though not on Phil's list. They come from the same reader as the health page's Kuma card (patch 58) and say only how many went down or came back.
- **Polling, for things that have no moment of their own:** backups every 5 minutes, containers and monitors every minute, the inbox every 2 minutes. A poller never posts on its first look, and starts again from a fresh look after its source was unreadable, so Beszel or Kuma coming back doesn't post a flood. At most 10 posts per kind per look; more are summed where the kind has a count, and dropped (and counted in the log) where it has a name.
- **No new switch.** Everything posts only while `EVENTS` is on, the container kinds only with `SERVER_BESZEL` on, and the monitor kinds only with `HEALTH_KUMA` on. With them off, nothing changes.

Not chosen:
- **A separate switch for the new posters.** The feed's own switch already covers them, and each source has its own.
- **Names of monitors, notes or deals in events.** These would put people's words on the wall, in the day file and in the logs.

## Decision
The ten kinds and their posters, as above.

## Confidence and the case against
High for the shapes, which the feed checks for itself. Medium for the polling intervals, which are Claude's guesses.

The case against:
- **The wall in guest mode sees more.** The wall reads `room` events, or `home` events while the hub's mode is known and isn't guest. So a guest sees only look-up counts, but the household sees that a backup ran, a container stopped or a deal was found.
- **Container names reach the wall:** the server map's ids, which are already on the server map and the health page.
- **Polling costs a little:** one more Beszel read a minute while the pages aren't open. The readers' own caches mean it's at most one call a minute each.

## Consequences
- "What happened today" shows backups, container and monitor changes, inbox notes, deals, look-ups and watchers, each coloured by source.
- Any further kind needs the same care: words, counts and yes or no only, and its audience set in `eventKinds`.
