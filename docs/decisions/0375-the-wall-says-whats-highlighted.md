# 0375. The wall says what's highlighted

- Date: 2026-12-28
- Status: proposed

## Context
A small screen on a gadget shows what's on the wall, with what's highlighted under it. The highlight belongs to the screen (record 0360): the hub passes on which way was pressed and never works out where that goes. So the hub couldn't say what's highlighted on a page, only which row of the menu is.

## Options considered
- **The screen says it, in words, on the read it already makes**: chosen. Nothing new is asked, and it's never later than the next read.
- **The hub works it out**: it would need every page's layout, and record 0360 rules it out because the highlight would wait for the hub again.
- **The spot's name only, with the hub finding the words**: most spots have no name the hub knows. It's what happens where there is one (a tile that opens a page).
- **A route the wall's screen posts to**: a second request for each press, and a new thing the wall's token can do.

## Decision
`GET /wall/jarvis` takes `lit`, up to 60 characters, or `litpage`, a page's name, beside the screen's own name. Only the screen that leads is believed. It's kept in memory, for the one use of showing it on a gadget with that screen, and never with guests here or in a lockdown.

## Confidence and the case against
High. The case against is that words from a page, a calendar entry say, now travel in an address, where the wall's reads held only short fixed words before. Nothing here writes addresses down: the route logs only warnings and Caddy keeps no log of requests. Turning on Caddy's access log would write them down.

## Consequences
A gadget can show what the TV shows without asking the TV. The wall's token still can't do anything it couldn't. Anything else that wants what's highlighted reads the same place.
