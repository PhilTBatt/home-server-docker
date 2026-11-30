# 0125. A memory watch

- Date: 2026-11-29
- Status: accepted

## Context
The server is a laptop with 8 GB of memory, and the voices, Whisper and Jellyfin all want a share of it. Phil asked (ideas doc 80) to see which container uses the most and to hear on his phone when swap is over 75%, at most once a day. Beszel (record 0105) already gives each running container's memory. This adds a new wall page anyone in the room can see, a new kind of phone alert the hub sends unasked, and one more field read from Beszel, so it gets a record.

## Options considered
Where swap comes from:
- **`readStatus` (`/proc/meminfo` inside the API's container)**: not chosen. A container's view of swap isn't reliably the host's, and the health page already takes the server's vitals from Beszel.
- **Beszel's newest 1m `system_stats` record, which the hub already asks for**: chosen (`api/src/modules/beszel/swap.ts`). Beszel 0.21.2 (`internal/entities/system/system.go`, `Stats`) keeps `swap` as `[total, used]` bytes, and older agents' `s`/`su` in GB; both are left out when they're zero, so none of them means no swap. Stats older than 3 minutes give no reading, the same as the temperatures. No new request, no new connection.
- **A key added to `GET /containers` for everyone**: not chosen. The reader adds `swap` to the host only with `MEMORY_WATCH=on` (`swap` in `BeszelOptions`), so with it off `GET /containers` and every page are as they were.

What the page shows:
- **The containers' share of the server's memory**: not chosen. Beszel's container memory and the server's "in use" are counted differently (cache, the kernel), so the shares wouldn't add up. Each container's share is of all the containers' memory, and the server's memory is shown on its own, as Beszel's `memoryPct`.
- **A card on the health page**: not chosen. The health page's cards are a fixed list that the wall checks by count, and other patches touch it. A page of its own (`memory`, open-only, in "The server" group) keeps the change in new files.

The phone warning:
- **Over 75% sends one ntfy message a London day**, kept in `/data/memory-watch/sent.json` (`{"day":"YYYY-MM-DD"}`, mode 600) so a restart doesn't repeat it; checked every 5 minutes from Beszel's kept read. Not urgent and not `unbatched`: bedtime holds it and `NOTIFY_BATCH` may batch it, like any alert that can wait. A message that can't be sent isn't marked as sent, so the next check tries again.
- **Words**: the swap's use and the biggest container's name and size. Container names are the compose file's names, not personal, and go through ntfy.sh like the server's problem alerts. Logs hold the event and a whole percent only.

## Decision
`MEMORY_WATCH`, off by default and only with `SERVER_BESZEL=on`: the swap reading, `GET /memory-watch` (hub token only, never the wall's), the wall's memory page, `get_memory_watch` for Jarvis and Claude Code, and the once-a-day swap warning.

## Confidence and the case against
Fairly sure. The 75% line is Phil's; "a day" is a London day, so a warning at 23:50 and another at 00:10 is possible. The case against: a laptop with little swap may sit above 75% for days, and a daily message that never changes becomes noise; if so, a higher line or a weekly reminder is a one-line change. Swap that's set up but read as zero by an old Beszel agent would show as "None set up".

## Consequences
Phil sees which container is the memory hog and hears when the server is short. The page shows container names to anyone in the room, as the health page and server map already do; add `memory` to `WALL_PRIVATE_PAGES` to hide it from guests. Nothing new reaches Beszel, Docker or the network.
