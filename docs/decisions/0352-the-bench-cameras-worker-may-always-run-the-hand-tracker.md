# 0352. The bench camera's worker may always run the hand tracker

- Date: 2026-12-25
- Status: proposed

## Context
On the bench page I can put a finger on a hole and ask "Is it this one?", and the phone answers from where my fingertip is. That needs the hand tracker the hub already has (record 0281), which is WebAssembly. The hub's security policy (record 0084) doesn't let any page compile that. Record 0280 made one exception for the hand control page and its worker, and only while `HANDS` is on. Since then the Design studio's worker (record 0327) and the robotics studio (record 0330) have one each. The bench camera has a switch of its own, `BENCH_CAMERA`, and shouldn't need hand control's.

## Options considered
- **Put it behind `HANDS`:** the bench would half work until I'd found a switch about something else. Not chosen.
- **Tie it to `BENCH_CAMERA`:** that switch is in `api/.env`, which Caddy never reads, so it would take a second copy of it in the top-level `.env`, and the two could disagree (record 0260). With it off the camera never opens and the tracker is never fetched, so the word allows nothing that happens. Not chosen.
- **Load the hand control page's worker, already allowed:** it's only allowed with `HANDS` on, and the finding of the board would have to go in it. Not chosen.
- **Do without the tracker, and tap the hole on the phone's screen:** free and simple, but the phone is on a stand over the desk and my hands are full. Kept as what it does when a phone can't run the tracker.
- **The same one word for the page and its worker, always:** how it was first built. The page never compiles anything itself, so it was one address more than it needs. Not chosen.
- **The same one word, for the worker alone, always:** chosen.

## Decision
`(benchcam)` in the Caddyfile adds `'wasm-unsafe-eval'` to `script-src` for `/dist/benchcam-worker.js`, always, by rewriting the policy the site already sent. Nothing else in the policy changes, and no other address gets it. The page isn't given the hand page's way to a sensor program.

## Confidence and the case against
Sure of what it allows: `benchcam.html` keeps the hub's own policy, no other page or script gains anything, and `host/caddyfile.test.sh` works that out for every page and every built script, with `HANDS` on and off. It was tried in headless Chrome with that policy sent: the tracker loads in the worker and answers.

- The case against is that an exception with a switch is now one without. `'wasm-unsafe-eval'` lets the worker compile WebAssembly the hub already has. It doesn't allow `eval`, inline script or a file from anywhere else, so using it for harm would first need a way to put a script in the hub.
- The tracker is somebody else's code, and version 1.4.0 posts usage figures to its maker. It's stopped twice, as on the hand page: the policy only lets this worker talk to the hub, and `guardFetch` runs before the library loads.
- It's only fetched the first time I ask about a finger, so a build that never does never runs it.

## Consequences
- The page works on every phone that has loaded it, with nothing to set.
- Another page that wants the tracker needs its own decision and its own line.
- The hub sends no `Permissions-Policy`. If it ever does, it has to allow the camera on this page, or Start stops working. The test says so.
