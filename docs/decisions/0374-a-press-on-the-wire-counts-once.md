# 0374. A press on the wire counts once, and a hold has to go on being said

- Date: 2026-12-28
- Status: proposed

## Context
A second Pico reads an Xbox controller over its cable and says what's held down on one wire. As it's written now it sends a line each time that changes, but not the empty one when the last button is let go. So a line that's the same as the one before could be a second press, a line repeated by a fault, or noise. A press can open a page or put the music on, and a hold can start the microphone.

## Options considered
- **Change the lines, and until then count only what can't be wrong**: chosen.
- **Count the same line again as a second press**: the D-pad would work with the reader as it is, and a stuck line would press for ever.
- **Count it again after a gap**: the same, more slowly. No gap tells a fault from a finger.
- **Leave the lines alone and let go after a while**: a hold would then run on time alone, which is how a microphone gets started by nobody.
- **Refuse the reader's lines until they're changed**: safe, and there'd be nothing to try the wiring with.

## Decision
The lines are changed: what's held is sent at once on every change, letting go included, and again every 100 ms, with a sum at the end that catches half a line and a changed letter. They're written out in `docs/clip-on.md`. With them, a button is down while a line has said so in the last 0.4 seconds. A hold is only sent on, and only kept up, by a line read fresh in the last quarter of a second, and never past 30 seconds.

With the lines as they are, a button is one quick press when its name first appears, the same line again is nothing, and there are no holds at all. The first good new line switches a clip-on over; `started` switches it back.

A button that's down when the reader starts, when a controller is joined, or when the wire has been quiet isn't a press until it's been let go.

This was Claude's pick, not discussed with Phil.

The clip-on's A can be a yes to Jarvis, like a game pad's (Phil, 28 December), which adds a kind to who may press in record 0362 and changes nothing else in it: the same short list, only a question the TV is showing, half a second or more after it showed, and never with guests or in a lockdown.

## Confidence and the case against
High for the new lines, on a simulated Pico. The case against a yes from it is that nobody has pressed a real one yet, and a wire has faults a radio doesn't: the sum at the end of each line is what stands between noise and an A. The case against the old lines: pressed twice running, a button counts once, so the D-pad is close to no use until the reader is changed. It says so on the screen. No controller has been on the end of either.

## Consequences
The reader needed a small change, about 20 lines of C, made the same day. If its program ever stops with a button down but its line still going out, that button is let go after 30 seconds. Anything else that sends presses down a wire uses these lines.
