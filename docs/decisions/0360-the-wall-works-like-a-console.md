# 0360. The wall works like a console, and its own screen may ask for a page

- Date: 2026-12-25
- Status: accepted

## Context
A game controller, the TV's remote and the phone's trackpad each worked the wall their own way. On a controller, left and right turned pages, up and down opened the map of pages with a ring the hub kept, B closed everything, and most of what a page draws couldn't be reached at all. Every move of the ring went from the pad to the hub, was worked out there and came back to the screen.

Phil, 25 Dec, picked the shape: the wall works like a games console's home screen, with one highlight and a menu of its own. The TV's remote and the trackpad work it the same way. That means the choosing happens on the screen, and the screen holds only the wall's token, which until now could read, say which page or tab it opened itself (records 0306 and 0324) and keep a page from Claude that's up.

## Options considered
How a controller works the wall:
- **A highlight that jumps from thing to thing, and a menu:** chosen, by Phil.
- **The stick as a mouse pointer.** It would work on every page at once with nothing to teach the pages. But it's slow to aim across a room and shows every bit of lag, because the eye follows it all the way. Not chosen.
- **A fixed job for every button:** the quickest to press, but he'd have to remember them all, and nothing on the screen would help. Not chosen. The buttons with one job that stay the same everywhere are Back, Home, the tabs, the page beside and hold to talk.

Where the highlight is worked out (Claude's picks from here on):
- **On the hub, as the ring was:** every screen shows the same place, but each move waits for a round trip, and the hub would have to know where each page draws everything. Not chosen.
- **On the screen that leads:** chosen. The hub passes on only which way he pressed. Of the screens with the wall open, the one opened or used last acts.

What the wall's token may do:
- **Nothing new:** the screen would tell the hub what was chosen and something else would have to ask for it. That is the same power with a longer way round. Not chosen.
- **Run any move by itself:** a copy of the token could play music, set scenes and start timers whenever it liked. Not chosen.
- **Open a page, go back and go Home by itself; run or star only with a real press:** chosen.

## Decision
`POST /controls/do` takes the wall's token.
- **By itself**, because the TV's remote sends its keys to the browser and to nothing else, it may open a page by name, go back a page and go Home, 60 times a minute at most. A page opens through the same code as saying it, so a private page stays shut for guests and a switched-off one isn't opened.
- **With a press that chose something** (A on a controller, a tap on the trackpad), it may also run something from the wall's menu or star a page. The press is a number the hub gave out when a gadget it had let in, or the phone's trackpad, chose something: one that moved the highlight, went back or opened the menu can't be used for it. It counts for 3 seconds, once, and only from the screen that leads. A move runs only if it could be in the menu at that moment, to the very amount.
- The moves that no button may have (the door, a print, unmuting, undoing a lockdown, anything that buys or deletes) can't be asked for here either, and neither can hold to talk.
- In a lockdown every one of these routes is a 423. In guest mode the menu is a guest's, and stars and the menu's order are left alone.

Also Claude's picks: the buttons' first jobs; that a button Phil had changed keeps its change; that Back keeps up to 12 pages and forgets them at Home; and that a press that did nothing is counted by page and reason for fourteen days, never which button or when.

## Confidence and the case against
High on the highlight being on the screen: it's the only way the picture moves as he presses. Fairly sure of the rest, which hasn't been tried with a real controller or the TV's own remote.

The strongest case against is what the wall's token is worth now. Every paired screen holds the same token in its cookie, and whoever has the device can read it out. Until now a copy could look and say which tab was up. Now it can change which page is up, in a room with people in it, from anywhere on the network or the tailnet. It can also answer Phil's own press: for 3 seconds after he presses A, something holding the token and posing as the screen that leads could use that press for another choice from the menu, a different scene or a timer. It can't make a press, so nothing in the menu runs unless he has just chosen something, and the worst thing in the menu is muting him, which only the server undoes. The rest is lights, scenes, songs, timers and his volume. Taking the token away still means a new one, and pairing every screen again.

The other case against is that two screens no longer show the same highlight. Only the one in charge has it, and a screen left open since before this works the old way until it's loaded again.

## Consequences
- Easier: one way of working the wall, whichever thing is in his hand. A page gets the highlight by naming what can be chosen on it, with nothing to add on the hub.
- Harder: the hub no longer knows what's highlighted, so nothing on the hub can say it, and a fault in the choosing is a fault in the page.
- Ruled out: the wall's token running a move, or starring a page, without a press that chose something; and a new kind of ask on that route without a record of its own.
- Record 0324 said the wall's token can't open or close a page. It can now.
