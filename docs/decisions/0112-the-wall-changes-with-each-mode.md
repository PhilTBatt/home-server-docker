# 0112. The wall changes with each mode

- Date: 2026-11-29
- Status: accepted

## Context
Round 8's "Gaming mode" board draws how the whole wall changes with the hub's mode (record 0068): the orbit takes the mode's colour, Jarvis gets brighter or dimmer, and only the cards that suit the mode stay up, using the rules Phil set on 27 Nov ("Bedtime is any time after 12", "tell it I'm not here so it skips all of them", "Gaming: reminders are still spoken", coding "I'm not sure tbh"). Phil, 28 Nov: build it after the kept pages, as drawn, with the wall's own mode colours from patch 19 (record 0081). The board also draws a page of all six modes. Two parts touch what the room sees: the picture every paired screen reads all the time gains the mode's look (a held-alert count and, in coding mode, how many Claude Code sessions are working or waiting), and a new page, `modes`, shows to anyone in the room, guests too, unless it's put on `WALL_PRIVATE_PAGES`.

## Options considered
- **Each screen works out the look from the mode it already reads** (`hub/wall-modes.js`, a pure plan per mode): chosen. The API sends only the counts the look needs; which cards stay, how dim, and when the wall rests are decided on the page, like standby (record 0099).
- **The API sends a finished plan per mode**: not chosen. It would put the wall's drawing rules in the API, and every screen would still need to know how to draw each one.
- **Per-mode settings in `api/.env`** (which cards, how dim): not chosen for now. Six modes times several knobs is a lot of settings for something Phil hasn't seen yet; the plans are one table in `hub/wall-modes.js`, easy to change.
- **Session names in coding mode's note**: ruled out. Counts only, since the picture goes to every paired screen.
- **Coding mode with the checks on the last push** (the board's "maybe"): not built. The GitHub page (record 0110) has them, but the picture doesn't, and coding mode's look isn't decided.

Claude's picks, each easy to change:
- One switch, `WALL_MODE_LOOKS` (`off` or `on`, off by default). It does nothing without `MODES` (the API still starts, like `WALL_MUSIC` without `SPOTIFY`). Off, the picture and every page are exactly as before.
- Normal: as before. Bedtime: the dimmest look of all, dimmer than gaming, the clock and top bar too, with the held alerts counted in the bottom corner. Away: standby straight away (just Jarvis, dim) with "Away until ..." in the corner. Gaming: the orbit, title and clock dimmed, Jarvis a little dimmer, only reminders and the music on the orbit, no fireflies or arcs. Coding: exactly as normal. Phil said "I'm not sure tbh" about coding mode, so what it changes on the wall is his call; until he says, nothing changes (the sessions corner is kept in `hub/wall-modes.js`, unused, for when he does). Guest: no fireflies (the brain's inbox), deals or reminders on the orbit, and no card whose page is private just now (`WALL_PRIVATE_PAGES`, the wall's `privateNow`), even one that needs you, since its card would show what the page hides.
- The mode names on the page are the phone page's (Normal, Away), not the board's (Home, Not here); away's rule is the board's and Phil's words, "Skips everything, and asks when you're coming back".
- The modes page, `modes` ("show me the modes"), lists the six with their rules and lights each in turn with a picture of the wall in that mode, as drawn, with the one now marked and since when.

## Decision
With `WALL_MODE_LOOKS=on` and `MODES=on`, `GET /wall`'s picture carries `modeLooks` (`held`, and in coding mode `sessions`: working and waiting counts), each screen changes the main wall by the mode's plan, and the `modes` page can be opened; anything that needs you and Jarvis's caption always show, in every mode.

## Confidence and the case against
Medium. The looks follow the board and the 27 Nov rules, but they're Claude's reading, and Phil hasn't seen them on the projector.

The case against:
- **Session counts reach every paired screen.** Only numbers, and not drawn while coding looks like normal, but a guest's screen could read that Claude Code is waiting on someone. The count is sent only in coding mode, so switching to guest mode when guests come stops it.
- **Guest mode hides more on the main wall than Phil asked for.** He chose "every page shows" in guest mode (28 Nov); this only takes deals, reminders and fireflies off the orbit, and pages are unchanged, but it's a step he didn't take himself.
- **Away rests at once**, so the wall looks off while he's out, and a sweep plays each time Jarvis wakes it. That's the board's "standby until you're back", but someone house-sitting sees only the clock.
- **The timer's words still show** in guest and gaming mode when a timer reaches its last 3 minutes, as they always have.

## Consequences
- A change to which cards a mode keeps is one line in `hub/wall-modes.js`, tested there.
- A new item on the orbit stays off the orbit in gaming and guest mode until it's added to their lists (anything that needs you still shows).
- Anything else that reads the mode for the wall should come from the same plan, so a screen never shows two different ideas of a mode.
- Words in the picture, or a session's name, need their own decision.
