# 0356. Claude writes how a printed model goes together, once, from drawings

- Date: 2026-12-23
- Status: proposed

## Context
Phil wants the bench to help him put a printed model together the way it helps with a breadboard. A circuit says exactly which hole each wire goes in. A model's file doesn't say how its pieces join: a print plate only has them laid out flat, and the maker's page can't be read by the hub (record 0313).

## Options considered
- **Work it out from the shapes with code:** matching a peg to a hole in any model is a research problem, and a wrong match would look just as sure as a right one.
- **Phil writes every step:** always there, and it's what's left with the switch off, but he'd need to know how it goes together first.
- **Claude looks at drawings of the pieces and writes the steps, once:** chosen. The phone's own viewer draws each piece and all of them, on one picture, and that goes with their names and sizes through Jarvis, like the photo check (record 0271). The maker's own words, if Phil pastes them, go too.
- **A switch of its own:** not chosen. It's a picture going to Claude for a build, so it follows `CIRCUITS_PHOTO_CHECK` and counts in the bench's 60 a day.

What the answer may hold is the other half. Free words about where a piece goes couldn't be drawn, and a position in millimetres would be made up. So each step picks from fixed lists (on top of, inside, behind; the way up it was printed, upside down, on its side; pushes in, screws, glue) and code turns those into a drawing that says "roughly" on the screen. Only an assembled file, which holds the real positions, is drawn exactly.

## Decision
Claude writes a model's steps once, on Phil's tap, from one picture of drawings, in a fixed shape that both sides check. They're kept with the model, he can change any of it, and nothing is asked again unless he taps again. At the bench a step is checked by a look at the photo beside the same drawing, and the answer is "matches the drawing, as far as I can see", "not yet" with a reason from a fixed list, or "I can't tell from here".

## Confidence and the case against
High that a bad answer can't do harm: it can only pick from the model's own pieces and the lists, its words are cleaned and capped, and they're only ever read out or shown. Low on how good the steps are. Claude has never been asked: the tests use made-up answers, and two flat pieces that fit either way round will be a guess. That's why the sheet says to check them, a low "sure" says so louder, and every step can be changed.

The case against: a wrong step said confidently by voice is worse than no step, and glue can't be undone.

## Consequences
- Drawings of his models go to Anthropic when he taps, never a photo for this part, never by themselves, and never in guest mode or a lockdown.
- One writing is about 5 US cents for a handful of pieces and about 35 at the very most, worked out from the picture's size, the price list and the longest answer allowed, not measured.
- A model's steps are private words kept on the hub, under Forget, removed with the model.
- A model in more than 40 pieces isn't taken on.
