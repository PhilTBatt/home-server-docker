---
paths:
  - "api/src/modules/benchlight/**"
  - "hub/src/benchlight/**"
  - "hub/src/bench-light.tsx"
  - "hub/bench-light.html"
  - "hub/bench-light.css"
  - "hub/bench-light*.test.js"
---

# The bench light: a projector or screen that lights the hole on the real board

- One phone is the camera and one screen or projector shows a black page. The hub (`api/src/modules/benchlight/`) only passes "show this" from the phone to the screen: no picture leaves the phone, and everything is in memory. It has no switch of its own, `BENCH_CAMERA` is its switch.
- Every route is for the phone's login from the hub's own page and nobody else: never Jarvis, the wall or the hub's token. The check runs in `onRequest`, before a body is read. A lockdown is a 423 and guest mode a 409, and both put the light out and forget the screen, also for one that was already waiting.
- `x` and `y` are shares of the screen's width and height, and a dot's `r` is a share of its height. `read.ts` takes exact keys only. The hub's `Show` in `hub/src/benchlight/types.ts` is the same shape: change them together.
- `POST /benchlight/screen` is the screen's long poll. `seen` is what it has painted, so send a number only once it's on the glass: `POST /benchlight/shown` answers the phone from it, and a picture taken too early finds the dot before.
- The newest screen wins. A new id takes over with its first call (`seen` 0), the one before is told `gone`, and an id that's been taken over from never gets it back, so a page that wants it again makes a new id. An id the hub doesn't know that has already painted something is taken only when no screen is there, as after a restart.
- `seq` starts from the clock, never from 1, or a screen left up through a restart could take a new light for one it's already painted.
- `screen.nth` in the answers goes up each time a different screen takes over, so the phone drops its line-up even when the new one is the same size.
- `shown` with a number that isn't up (0) only asks whether a screen is there: it changes no light and doesn't count as a word from the phone. The page waits with that, so a second phone never puts out the first one's light.
- 90 seconds with no `show` or `shown` from the phone puts it back to `ready` (`phoneGoneMs`), so a light never stays on by itself. The screen's own polls don't count.

## Finding the light

- `hub/src/benchlight/spot.ts`, `fit.ts`, `light.ts` and `run.ts` are pure: numbers in, numbers out, with the showing and the pictures passed in (`Deps`). They use `hub/src/benchcam/` for finding the board and never change it.
- A light is found by taking the picture before from the picture after (`newLight`), never by looking for something bright: a lamp in both cancels out. It gives null rather than guess when nothing stands out, a second light is nearly as strong, too much of the picture changed, or the light touches the picture's edge.
- `fitMost` tries fours of dots, keeps the flat fit most of them agree with and drops the rest, like one that landed on a hand or a part. Too few, or under `runSettings.share` of them, is no fit. Never loosen it to get an answer: a wrong fit lights the wrong hole.
- There are two line-ups. `lineUpBench` is for the table. The board's top is higher than the table, so the table's fit lands beside the hole: `lineUpBoard` uses it only to aim, then fits the board from dots that landed on it.
- Nothing is trusted on the fit's own word, since a fit can agree with its own dots and still be holes out at a far corner. `lineUpBench` lights one dot again at the end. `lineUpBoard` lights four new ones near the corners, refuses if any lands more than `boardWithin` out and needs three seen. `checkHole` says how many holes out one light was.
- A `BoardLight` is kept as camera to screen, never hole to screen, so a board slid along the table still works: the camera finds it again and `holeRing` goes from where it is now. Moving the phone or the screen means lining up again.
- A rail hole the camera can't place (`found.missing`) gets no light.
- `hub/src/scan/` (Scan a thing) lights its dots through `createLightHub` and finds them with `newLight`, so a change to either is a change there too (`scan.md`).
