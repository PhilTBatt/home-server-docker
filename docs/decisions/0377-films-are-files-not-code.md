# 0377. A film is a plain file, worked out the same way every time

- Date: 2026-12-28
- Status: proposed

## Context
Phil wants films that explain how things work, made from his designs, by him, by Claude Code or by a chat, all at the same quality. Something has to say what's in a film. Whatever that is will be saved, handed about and written by an AI, so it's costly to change later.

## Options considered
- **A small program for each film** (three.js code, as most people do it): anything is possible, and no two films would match. It would mean running code that an AI or a paste wrote, on the hub's own page.
- **A timeline of numbers** (this part at this angle at this second): exact, and nobody could write or change one by hand.
- **A list of moments in words and names:** chosen. Each moment says what's seen, what moves and what's said. The studio works out the camera, the timing, the labels and the drawing.
- **A picture of each run kept as a video or a list of places:** quick, and it could show a lock opening that never could. Where things move to is worked out from the solids instead.

## Decision
One format, version 1, in `hub/src/explainer/format.ts`, read by one strict reader that refuses anything it doesn't know. Nothing in it is ever run. A moment says everything seen in it, so moments can be reordered. What a machine does comes from the Design studio's own engine, and a film stops where the machine does.

## Confidence and the case against
Fairly high: the lock needed cutaways, springs and a wrong key, the hub's film needed screens and things travelling, and both fit. The case against: a film can only do what the studio has a word for. A new kind of picture means a change to the studio, with its tests, where a program could just do it.

## Consequences
- Claude can write one and be told in a sentence what's wrong with it.
- Every film has the same look and the same change from real to technical, and none can be given its own.
- A new word in the format needs the reader, the document, the API's copy and a test, together. An old file must always read.
