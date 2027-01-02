---
paths:
  - "hub/src/scan/**"
  - "hub/src/scan.tsx"
  - "hub/src/scan-worker.tsx"
  - "hub/scan*"
---

# Scan a thing (`hub/scan.html`, record 0410)
- No picture may leave the page: `save.ts` sends only the finished model and `light-flow.ts` only where to shine, and `scan-page.test.js` holds both to it.
- Everything is in mm on the mat (x right, y up, z up from the paper). `mat.ts` is both what's printed and what's looked for, so changing a mark makes every printed mat useless.
- The order in `scan.ts`: `find.ts` (marks), `place.ts` (every camera and picture together), `apart.ts` (what isn't mat), `hull.ts` and `carve.ts` (the outline's shape), `top.ts` (how high each top is, from matching pictures), `skin.ts`, `paint.ts`. `top.ts` leaves a plain area at the outline's height rather than guess, so a plain flat top is a few mm high.
- The low ring starts at 16 degrees: lower, the far side is off the mat, where nothing can be told apart, and the model came out 10 mm too tall. Steps need the middle and high rings too. The same makes anything over about 7 cm tall grow a spire, so `tallest` refuses it: raise it only with a test that measures the height.
- `hub/scan-draw.js` draws the mat, blocks and a projector for the tests. A pattern that repeats every few mm fools `top.ts`, so test with `speckled`.
- `point.ts` finds the projector as a camera run backwards: dots are seen on the mat and on the scanned model, and the last few are only for checking. The mat's dots alone would still agree after the thing had moved, so never drop the check on its level parts.
