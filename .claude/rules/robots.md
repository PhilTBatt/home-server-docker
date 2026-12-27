---
paths:
  - "docs/robots.md"
  - "hub/src/robots/**"
  - "hub/src/physics/**"
  - "hub/src/robots.tsx"
  - "hub/src/robots-worker.tsx"
  - "hub/robots.html"
  - "hub/robots-wall.html"
  - "hub/robots-frame.js"
  - "hub/robots*.css"
  - "hub/robots-*.test.js"
  - "hub/wall-look-robots*"
  - "hub/wall-look-fixtures/robots.js"
  - "api/src/modules/robots/**"
  - "robots/**"
  - "host/robots.test.sh"
  - "jarvis/src/robots-*.ts"
  - "mcp/src/robots-tools*.ts"
---

# The Robotics studio

- Ten files are the same bytes in three places: `model`, `parts`, `brain`, `goals`, `evolve`, `rng`, `shape`, `challenges`, `strength` and `gait` in `hub/src/robots/`, `api/src/modules/robots/` and `robots/src/robots/`, and `hub/src/physics/world.ts` in `robots/src/physics/`. Change the hub's and `cp` it over; `hub/robots-copies.test.js` fails otherwise. `controls.ts` (which stick moves which motor) is in two: the hub's and the API's. The evolver's image builds only from its own folder, which is why they're copies and not imports.
- `hub/src/physics/world.ts` (and its copy) is the only file that imports Rapier. Never import it anywhere else, and never import `world.ts` into a file the API loads: the API holds no physics.
- No outside address goes in the copied files: the API's test for outside addresses reads them. Datasheet links live in `hub/src/robots/sources.ts`, which only the page loads.
- A motor's numbers come from a datasheet that was opened, with its link in `sources.ts` and its words in `parts.ts`. A number that's a guess says so in its `says`. Never round one up.
- `tuning`, `servoShare` and `spinShare` in `world.ts` are measured, not chosen (record 0331). Rapier's own motor limit doesn't hold with more than one solver pass. Change any of them and `hub/robots-physics.test.js` must pass again: a servo holds 0.9 of its real limit and gives way at 1.1, and a still robot stays put.
- Same seed, same answer: everything in a run comes from `rng.ts` and the settings. Never use `Math.random` or the clock in anything a run reads, and never let the order of an object's keys decide a result.
- `readRobot` is the only way a robot gets in, on the phone, the API and the evolver alike. It refuses a whole robot on any wrong shape and says which part in plain words. A new field means a new version, not an optional key.
- The evolver (`robots/`) keeps nothing and reads nothing: no files, no settings, no fetch. `main.ts` is the HTTP server and must never load the physics; the worker is forked only for a job or a task and exits after 30 idle seconds. Its lock-down is a line each in `faults` in `host/robots.test.sh`, which breaks a copy of the compose file once for each.
- Engine flags go in `engineFlags` in `robots/src/worker.ts`, set from inside the worker, never on the command line: an engine flag Node doesn't know stops a process starting, and set from inside it's only a warning.
- The API is the one that knows about a run (`runner.ts`): it asks the evolver every 2 seconds only while a run is going, saves every 10, hands the run back after an evolver restart, and pauses it while the desk says Jarvis is listening or speaking. Nothing starts a run by itself: not a chore, not a timer. A restart only carries on the one run that was going, and marks any other stopped.
- Who may do what (`routes.ts`): the phone's login writes robots, tries and runs; the hub's token and Jarvis read the facts, start a run with `POST /robots/runs/said` and stop one. The hub's token and Jarvis are refused every read, start and stop in guest mode (409) and lockdown (423), and every other write always (403): a new route needs the `shut` line, and its address added to `everyRead` in `routes.test.ts`. `POST /robots/wall` is refused for the phone too. A robot's and a run's name is typed on the phone: tools say it's data.
- The wall page is `api/src/modules/robots/wall.ts` (its reader, joined in `app.ts` beside `lookPages`) and `hub/wall-look-robots.js`. It sends a run's robots (`walkOf`: at most `mostWalks`, thinned to `mostGenes`) and the family tree's dots, or the one robot being driven, and nothing at all to a guest. `familyOf` caps it at 240 dots with parents before children; the drawing's `fits` refuses anything else. A tab's id is in `wall/tabs.ts` too.
- Robots move on the wall in `robots-wall.html`, held by `hub/robots-frame.js` in a frame with `sandbox="allow-scripts"` and nothing more (record 0347). Never add `allow-same-origin`, never give `wall.html` `'wasm-unsafe-eval'`, and never give the frame a way to fetch: what it needs is posted to it. Its script is a plain one (`--format=iife`), since a page with no origin can't load a module.
- A walk on the wall is worked out again there (`story.ts`), never sent as frames, and checked against the run's own outcome (`sameOutcome`). `evaluate` and the wall both go through `trialOf` in `goals.ts`: anything that changes how a run is stepped goes in there, or the two part company.
- Driving (`drive.ts`, `drive-routes.ts`): sticks come only from a `pad` gadget's token, go to the screens in memory and are never stored or logged; keep `logLevel: "warn"` on those routes. A drive ends on Stop, when the page is left, in guest mode or a lockdown, or after `quietMs`; `current()` checks all of that, so always ask it and never keep the answer. Each new way in needs its line in `drive-routes.test.ts`.
- What the sticks do to motors is `steer.ts`, physics-free and the same wherever it runs. Legs turn by a stride found for that robot (`gait.ts`), because weakening one side turned only some of them.
- Class names start `rb-`. The studio's shared pieces come from `hub/src/studio/` and are never changed from here.
