# 0166. A spoken recap, and the Sunday one

- Date: 2026-11-30
- Status: accepted

## Context
Phil wants "How was my day?" answered in three sentences from the day's data, and a weekly one on Sunday evenings (ideas 110 and 140). Jarvis runs on Claude, so whatever the recap holds can reach a Claude chat: Phil's rule (29 Nov) is place names, times and counts, never coordinates. Phil's answer on 30 Nov: the Sunday one starts itself at 19:00 on Sundays. That makes Jarvis speak unasked, so it needs a record.

## Options considered
Chosen by Phil:
- **The Sunday recap starts itself at 19:00 Sunday**, behind its own switch.
- **Place names, times and counts only.**

Claude's picks, each easy to change:
- **The hub writes the three sentences itself, from fixed words** (`api/src/modules/recap/recap.ts`), rather than Claude writing them from raw data. The case against: they read the same every week, and Claude would phrase them better. For "How was my day?" Claude still gets them through `get_recap` and may say them in his own words; for the Sunday one Jarvis says the hub's words straight, so nothing goes through Claude unasked and it costs nothing.
- **Only what other modules already hold**: the location module's day summaries (through its `view()`, never the trail), today's events feed, play time and catch-up's cached commit counts. No new outside call, no new store but one date. The case against: Jarvis's own chat counts, music and pages opened (the day map's list, patch 139) aren't in it; they need their own sources first.
- **Names follow the places switches**: the hub leaves place names out unless asked with `places=on`, and only `get_recap` asks that way, only while `MCP_PLACES` (Claude Code) or `JARVIS_PLACES` (Jarvis) is on. Without them visits are counted and timed. The case against: one more rule to remember; but it means turning on `RECAP` alone never sends a place name anywhere it didn't already go.
- **Distances are left out** even though the summaries have metres: Phil said names, times and counts.
- **The window is 19:00 to 22:00 London**, said once per Sunday. Jarvis only runs when started, so if he isn't running by 22:00 it's skipped rather than said on Monday. The case against: a missed Sunday is gone; Phil can still ask "how was my week?".
- **Modes**: the hub doesn't offer it in guest, bedtime or away; Jarvis says it in normal and coding mode only (`speaksUnprompted`, notice `recap`), and in gaming, bedtime and away it waits, with one line on screen, until the mode allows inside the window. In guest mode it isn't said or named. The case against: in coding mode it can interrupt; Phil can switch it off with `JARVIS_RECAP_SUNDAY=off` and still ask.
- **Guest mode**: `GET /recap` and `GET /recap/sunday` leave place names out while the hub is in guest mode, even with `places=on` (the routes get `guest` from `app.ts`).
- **Said once**: Jarvis tells the hub with `POST /recap/sunday/said` and the hub keeps the date in `api/data/recap/said.json` (mode 600). A file that can't be read stops it rather than risk a second time.
- **No new Jarvis switch for asking**: `get_recap` is one of his hub reads, behind the hub's `RECAP`. Claude Code's `get_recap` isn't allowed ahead in `.claude/settings.json`, so it asks before reading one that can hold names, as for `get_places`.

## Decision
With `RECAP=on` the hub answers `GET /recap` (today, yesterday or the week) with three sentences and their facts, read by `get_recap`. With `RECAP_SUNDAY=on` too and `JARVIS_RECAP_SUNDAY=on`, Jarvis says the week's recap by himself once, from 19:00 on Sundays.

## Confidence and the case against
Medium-high. The sentences are tested against made-up days, the window in winter and summer time, and the modes in the chat.

The case against:
- **Jarvis speaks unasked, and says where Phil went aloud in the room.** Outside guest mode that's the household. Turning off `JARVIS_PLACES` keeps names out; turning off `JARVIS_RECAP_SUNDAY` keeps it to asking.
- **Fixed words can be wrong in the small things**: a visit that runs past midnight is counted on the day it started, and yesterday's hub events are only there while the API has been up since then (otherwise that sentence says "That's the day.").
- **It says what the hub saw, not what happened**: a day with the phone off says it didn't see you at your places.

## Consequences
- New routes: `GET /recap`, `GET /recap/sunday`, `POST /recap/sunday/said` (the hub's token, never the wall's).
- A new tool, `get_recap`, for Jarvis and Claude Code.
- Another time, another span said unasked, saying it twice, or a recap with distances or coordinates needs its own decision.
