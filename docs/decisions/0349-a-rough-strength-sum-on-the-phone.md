# 0349. Will it snap: a strength sum on the phone, given as a range and never for people

- Date: 2026-12-25
- Status: proposed

## Context
The Design studio said whether a part would print, fit and stand, and nothing said whether it was strong enough. Phil asked for that: hold a part, push it, see it bend and see where it would go. A strength figure is the first thing in the studio that somebody might lean on in real life, so how it's worked out, and how honest it is, needed deciding.

## Options considered
- **A handbook sum** (treat the part as a beam and work out one bending stress, as the Robotics studio does for its own plain parts): not chosen. It needs to know what shape it's looking at, and a design here can be anything. It also can't say where the weakest place is.
- **A small-tetrahedra mesh of the real shape**, as engineering programs use: not chosen. Making a good mesh from any solid is a big program of its own, and a bad one gives confident nonsense.
- **Asking Claude**: not chosen. It would cost money, send the design off the server and give a guess where a sum is possible.
- **Little bricks**: chosen. The part is cut into up to about 10,000 equal bricks (more for some shapes), each with the stiffness of the walls and infill inside it, and the forces are balanced over all of them.
- **Leave out folding** (a tall thin part pushed on its end bows out sideways and gives way long before it breaks), and say it's left out: tried first, and wrong. A 4 mm post 150 mm tall was told it'd hold 10 kg, and it folds at about 0.6. A line in small print doesn't undo a green tick.
- **Guess at folding** by pushing the part sideways and seeing how easily it moves: not chosen. It's right for a post, but too low by about half for a flat hook that turns over sideways, and it can't see a thin strut folding inside a bracket.
- **Work folding out** from the same bricks and the same stress: chosen. It costs about a tenth of a second on an ordinary hook or bracket.
- **One figure, or a range**: a range. The sheets for PLA differ by more than four times between "pulled straight across the layers" and "bent along them", so one figure would be a lie.
- **Safety factor hidden in the answer, or shown**: shown. "Fine" means the load is at most half the low end of the range, and the range is always there to read.

## Decision
The sum runs in the phone's own worker, in `hub/src/forge/bricks.ts` and `breaking.ts`, with no new package, nothing on the server and nothing sent. The answer is a range in kilograms, the weakest place in words, and one change that the same sum was tried on. If it'd fold before it broke, that's the answer instead, with its own range. It says "can't tell" rather than guess when the shape is thin and sloping, isn't in one piece, bends too far for the sum to hold, has more detail than a phone should be asked to hold, or when a coarse and a fine go at it disagree by more than 1.6 times, about breaking or about folding. The words "Never for anything that holds a person up, or that could hurt someone if it broke" are on the check itself, above the answer, and the loads it offers stop at 25 kg.

## Confidence and the case against
Fairly confident in the sum: on beams, a plate with a hole and round hooks it comes within about 10% of the textbook, and the test holds it there. On solid posts pushed on their ends it folds within 1% of Euler's load, a flat strip 4% over and a blade 7% over, with nothing to steady the end that's pushed. How much sooner a real print folds, not being quite straight, is a guess (a fifth off the low end). On a very big part with a thin arm the bricks can be too big for the arm, and then it can't tell. Not confident in the last step, from stress to breaking, which leans on data sheets for test pieces that were solid and, for one of them, heat-treated; the fifth taken off the low end for a print at home is a guess. Nothing here has been checked against a part that was really broken. A print to learn Phil's own printer was offered and he said no, so the range stays wide. The case against having it at all: a green tick on strength invites trust that a green tick on "fits the bed" doesn't. That's why the warning can't be put away, why "fine" wants twice the load in hand, and why the range is always shown beside it.

## Consequences
A hook or a bracket can be made stronger before it's printed. The sum knows PLA only: another plastic needs its own opened figures in `screws.ts`. Closing the check stops the sum at its next step, so it never holds up the next edit for long. It takes one to three seconds on a quick machine and up to about eight on a phone four times slower, in the worker, so the page never stops but a check of the same design waits behind it. Knocks, months under load, heat, bad prints, how screws bite and the part's own weight are left out and the check says so.
