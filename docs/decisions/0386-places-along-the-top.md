# 0386. The wall has nine places along the top, and passing one isn't a step for Back

- Date: 2026-12-29
- Status: accepted

## Context
Twenty pages were behind one menu, and each had a title, a strip of buttons and notes round it. I tried several layouts as pictures and picked the one with places on top, four tiles and no bar of buttons.

## Options considered
- **Nine places, each with four tiles and its page's tabs** (chosen): everything is one or two presses away, and the row says where I am.
- **The menu as it was, drawn again**: less to change, but a page still took a menu, a part of it and a press.
- **Every page in one long row of tabs**: twenty names don't fit at a size that reads from the sofa.

For Back, once resting on a tile opens it:
- **Every page opened is a step**: Back would walk through each tile and place on the way.
- **Only what's chosen is a step** (chosen): places, tabs and tiles in the same place are passed through. A tile that leads to another place, something in a drawing, a voice ask or a row in the inbox is a step.

## Decision
The new look has nine places with their pages, tiles and tabs, and an inbox panel in place of the menu. The wall may do nothing it couldn't before: a row in the inbox opens a page, and never restarts an app or ticks anything off. There's no switch: undoing the batch puts the old frame back, and `WALL_LOOK=old` still works.

## Confidence and the case against
Fairly sure of the layout, since I picked it from pictures. The case against is that resting on a tile opens it, which reads a page I may only be passing. It waits about a quarter of a second first, and a tile that leads away waits for A.

## Consequences
- A new page needs a place, a small picture, and a tile if it's to be one of the four.
- What a tile says comes from pages read in the background, one at a time while a wall is asking, so a page nobody has opened can take a few minutes to say anything.
- The hub hands LB and RB to a screen only when it shows the places, so a page left open from before keeps working.
