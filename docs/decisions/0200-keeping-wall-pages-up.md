# 0200. Keeping wall pages up

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Every wall page goes back to the main page after two minutes. Phil wants to keep a page up when he chooses ("keep the trains up till I leave", "keep this up", "for 10 minutes", "back"), and slideshows that move on at a chosen speed and loop. A page kept up keeps the wall awake and shows to anyone in the room, and the wall's own view gains a new part (`pin` in `GET /wall/jarvis`), which CLAUDE.md treats as security-sensitive in the same way as `wallReads`.

## Options considered
- The desk's own page length, up to 12 hours, with a lazy pin beside it: chosen. The wall already draws any length the desk gives (`shownMs`), so the page framework changes by one constant (`pageLongestMs`) and one call for the chip.
- Opening the page again every minute, as slideshows do: no wall change at all, but the countdown bars jump every minute and every screen redraws the page each minute for hours on a weak projector chip.
- A timer in the API that re-checks pins: works with no screen open, but a pin only matters while a screen shows it, and the long poll already ticks every second while one does.
- No limit on keep: a page could stay up for days after Phil forgets it; 12 hours covers a day and a night.

## Decision
`WALL_PINS` (off by default) keeps a page up through the desk's own length: `keep` (12 hours at most), `for` 1 to 720 minutes, or `leave` (the trains page, following the leave-now nudge, else 30 minutes). A kept page and a looping slideshow are let go when the mode changes to bedtime or guest (Phil, 3 Dec). The wall's view carries only the kept page's id, how, who and its time left. Jarvis keeps a page up only for Phil's spoken words in his own code (`JARVIS_WALL_PINS`); he can read the pin but has no tool to set one; Claude Code's tools ask first.

## Confidence and the case against
Fairly sure. Against: a pin made in guest or bedtime mode stays (only a change lets go), so a guest-mode keep holds until back, another page or 12 hours; and with `MODES` off nothing lets a keep go but those. The fallback for "till I leave" is a fixed 30 minutes, which is a guess when there's no nudge.

## Consequences
Pages can stay up for hours, so standby waits while one is kept. A new way to keep a page, a longer cap, or Jarvis keeping pages up by his own choice needs its own decision. With the switch off the wall's view and every page's length are exactly as before.
