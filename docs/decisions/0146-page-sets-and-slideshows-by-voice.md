# 0146. Page sets and slideshows, by voice

- Date: 2026-11-30
- Status: accepted

## Context
Phil, 30 November: "hey jarvis, display some data/network pages for me", "hey jarvis, display some of the cool visual pages for me with about 20 seconds between each one". Until now Jarvis opened one page at a time (record 0094: the code words or `open_wall_page`, back after two minutes). A slideshow puts several pages on the screen in the room, one after another, for up to an hour, which is new for Jarvis to do by himself (with `JARVIS_PAGE_SETS=on`) and for anyone in the room to see.

## Options considered
Chosen by Phil (answers, 30 November, item 3):
- **Both looks from the PageSets board**: look A, the five sets round Jarvis, when choosing a set; look B, one big live tile and three still tiles, while a set is showing. Chosen.
- **20 seconds between pages, in order** unless asked. Chosen.

Claude's picks, each easy to change:
- **The show lives in the API**, worked out from the time whenever it's read (the wall's long poll reads it every second, as do the routes), never on a timer of its own. One place decides which page is up, so the wall, Jarvis and Claude Code agree, and a reload of the wall picks up where it was. Against: with no screen and no reader, nothing moves, which only matters to nobody watching.
- **Each page is opened on the existing desk**, as `words` or `jarvis` (Claude Code's shows open as `jarvis`, since the desk knows no other), and opened again each minute while it's up, so a gap longer than the two minutes a page usually shows still works and open-only pages keep giving their details. Against: the desk's open count rises once a minute during a long gap.
- **The caps**: a gap from 5 seconds to 10 minutes (kept inside, not refused), at most 30 pages, ending after 60 minutes at most, one round of the list unless asked. A new show replaces the one running; opening another page, the wand, or saying back with no show running ends it and leaves the wall as asked.
- **Skipped pages**: a page whose details are switched off, an open-only page with no details, the sets page and the map of maps are never in a show; private pages are skipped while the hub is in guest mode, checked at every step, so guest mode starting part-way skips them from then on. That covers `WALL_PRIVATE_PAGES` and the always-private pages (play time, email).
- **The sets**, a fixed list in the API, of the register's real pages (the board's Tide, Dream, Teams and Mum pages don't exist yet): Visual (server, sky, brain, how, timeline, explorer), Data (today, health, memory, code, weather, github, playtime), Network (server, network, devices, security, explorer), Projects (projects, github, code, timeline), People & plans (calendar, remember, reminder, train, mail). The city (the server page) is in two sets, as on the board.
- **Code words**, matched in Jarvis's own code on what was said, never typed text, after a page's own words: show me, show, display, put up or bring up, a set's name (or two), an optional gap ("about 20 seconds between each one", "every minute") and an optional shuffle. While a show runs: next, back (the page before), pause, stay on this one, carry on, stop. With no show running, back takes a page down as before and the other control words go to Claude, so "stop" or "pause" still mean what they did.
- **Stay on this one** shows the page full size, outside look B, so it can be read: the big tile is the real page at 64%, whose smallest words are under the wall's 14px.
- **Jarvis's tools** `start_slideshow` and `control_slideshow` ask no yes, like `open_wall_page` (record 0094): they only change what's on the screen, from the wall's own pages. In Claude Code they're actions that ask (`.claude/settings.json`). `get_page_sets` reads the sets and the show.

## Decision
With `WALL_PAGE_SETS=on` (and `WALL_PREACT=on`), the hub keeps the five page sets and runs one slideshow at a time of a set or a list of pages, within the caps above, skipping what can't or mustn't be shown. With `JARVIS_PAGE_SETS=words` Phil's spoken words start and steer one; with `on` Jarvis can start and steer one himself.

## Confidence and the case against
Fairly sure. The strongest case against: a slideshow Jarvis starts by himself puts up to 30 pages in front of whoever is in the room for up to an hour, more than one page for two minutes; guest mode skips private pages, but outside guest mode everything on the list can show. The answer is the same as for single pages: only the wall's own pages, never anything else, and the tool's description asks him to use it only when Phil asks for several pages. Against keeping the show in the API: the wall could run it alone, but then Jarvis and Claude Code couldn't read or steer it.

## Consequences
Phil can ask for a set by voice, with a gap, and steer it. Pages added later join a set only by editing the list in `sets.ts`. Anything new Jarvis shows unasked still needs its own decision; this record covers only slideshows of the wall's own pages.
