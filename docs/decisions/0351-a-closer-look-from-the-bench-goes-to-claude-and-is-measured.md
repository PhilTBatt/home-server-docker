# 0351. A closer look from the bench goes to Claude, and is measured

- Date: 2026-12-25
- Status: proposed

## Context
The bench checks each step by itself, on the phone, for nothing. Sometimes it can't tell, and sometimes Phil asks something only eyes can answer: "is that right?", "what's this part?", "why isn't it lighting up?". Record 0271 already lets one photo go to Claude per tap, and says that sending more, or letting anything else send one, needs a new record.

## Options considered
- One photo per tap, as now: not chosen. Both hands are busy, and the whole point is that he looks.
- Every picture the camera takes: not chosen. It would cost pounds an hour and send a room to Anthropic all evening.
- One picture when he can't tell, at most once a step by himself, and one whenever Phil asks: chosen.
- A switch of its own: not chosen. It's the same thing as the photo check, so it uses the same one, `CIRCUITS_PHOTO_CHECK`. The camera has a switch of its own, `BENCH_CAMERA`, and a look needs both.

What Claude is asked for:
- His own opinion, as the photo check does: not chosen alone. A confident wrong answer about which hole a wire is in looks just like a right one.
- Where each end is, in pixels, before what he makes of it: chosen. The picture has been squared up, so Jarvis's own code knows where every hole is in it and works out the hole from the pixels. Where the two disagree, "right" becomes "I can't tell", and a hole that's out by the measurement is said as "I'm not sure, but". He measures two far corners first, because the squaring up is sometimes wrong itself; then nothing is judged by pixels.
- "Can't tell" whenever a leg is out of sight: not chosen. A knob, a switch or an upright LED always covers its own legs from above, so a whole board could never have been right. He says which column he couldn't see instead.

## Decision
While the bench camera is on (`BENCH_CAMERA`, and he has tapped Start) and `CIRCUITS_PHOTO_CHECK` is on, the phone may send one squared-up picture of the board (or, for a part in his hand and a printed model's pieces, the whole view; never when the board it's about isn't in view): once a step by itself when its own check can't tell, and whenever Phil asks, 60 a day at most. Jarvis collects it with his own token, sends it to the Messages API with no tools (`jarvis/src/benchcam-look.ts`), and posts back data in one fixed shape, which both sides check. Every word Phil hears is the hub's own.

## Confidence and the case against
Low on how well it reads a real board: it has only been tried on 82 drawn pictures, by a helper given the same instruction and picture (59 of the first 64 right; after two changes, 18 of 18 new ones), never by the model it will use and never on a real photo. High on what can go wrong with the answer: it can only pick from ids, holes and fixed words, so writing in the picture can't say or do anything.

The case against: a picture can now leave the house without a tap for that picture. What bounds it is that Phil starts the camera, the picture is the board and a little round it (the raw one goes when he asks what he's holding), the phone shows how many this build has used, nothing is kept, and it stops with the bench, in guest mode and in a lockdown. It also costs: by the price list and the picture sizes, about 3 to 5 US cents a look, so a build with ten looks is about 30 to 50 cents and a day at the limit a few dollars.

## Consequences
- Claude Opus 5.5 always thinks before it answers and that can't be switched off, so the reply is read by the kind of each block, and the room for an answer includes the thinking. The photo check's reader is changed the same way.
- Each look is a `bench-look` line in `answers.jsonl` (numbers only) and counts in the spend watcher.
- The pixel check only works on a squared-up picture. What he's holding is Claude's word alone, and is said that way.
