---
paths:
  - "hub/src/circuits/lesson-show*"
  - "hub/src/wall-lesson-run.tsx"
  - "hub/src/bench/running.ts"
  - "hub/lesson-show.test.js"
  - "hub/wall-look-lesson.test.js"
---

# A lesson running on the wall

- `hub/src/circuits/lesson-shows.json` is what doing each step took: the calls each solution in `hub/circuits-lessons.test.js` made, written with the other two files by `LESSON_BOARDS=write` and compared on every run. Never edit it by hand. A new kind of call in a solution goes in `shownVerbs` there and `deedsOf` in `lesson-show.ts`.
- `createShow` (`lesson-show.ts`) drives the studio's own `createRunController`, never a second engine, and is timed by the simulation's own seconds, so a slow wall is late and never wrong. `showRules` has every wait. Anything that starts or resets the run from inside a tick goes through `soon`, or the controller asks for two pictures at a time from then on. Only what's done by hand (`byHand`) is done again at the end of a step.
- `hub/lesson-show.test.js` runs the battery steps and a few Pico ones, judged by the lesson's own `done`. All 90 were run that way when it was made, about six minutes of work, so after changing `spread`, `deedsOf` or the timings run them all: put `all` in place of `tried`.
- `running.ts` is the wall's side. It loads `dist/wall-lesson-run.js` by its address when a step is up, so `wall-look-bench.js` stays small and has no packages in it (`wall-look-bench.test.js`). It looks four times a second at what's up and shuts the Pico's worker as soon as the step isn't: never leave one running behind another page. If the file can't load, the drawing stays and it's asked for again (`wall-retry.js`). A new `key` for the same step is a wire being shown or "where am I", so it only starts over once it has paused.
- It runs for `walk lesson-<number>` from step 1 only, never with the pieces apart. The bench camera comes first: a `build` with anything in it (`nothingToBuild` in `bench/build.ts`) stops it.
- The page's `draw` isn't changed and the hub isn't told anything: `runningDraw` lays the run over it. `Draw.run` is what `look.ts` goes by, and pages without it are drawn as they were.
