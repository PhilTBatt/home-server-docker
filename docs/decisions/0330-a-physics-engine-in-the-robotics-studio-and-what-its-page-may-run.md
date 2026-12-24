# 0330. A physics engine in the robotics studio, and what its page may run

- Date: 2026-12-24
- Status: proposed

## Context
The robotics studio has to drop a robot under gravity, drive its joints with motors no stronger than real hobby servos, and give the same answer every time for the same seed. That needs a rigid-body physics engine in the phone's page and in the evolver on the server, and the engine found is WebAssembly, which the hub's pages aren't allowed to run: every page is served with `script-src 'self'`.

## Options considered
- Write the physics by hand: no new package and no change to what pages may run, but joints, contacts and friction that hold up under evolution are months of work, and evolution finds every hole in a home-made solver.
- Rapier (`@dimforge/rapier3d-compat`, pinned to 0.21.0), with its WebAssembly inlined in the built file: chosen. It's deterministic on one machine and across machines, has the joints and motors needed, and the same build runs in a browser, a worker and Node.
- cannon-es or Oimo, which are plain JavaScript: no change to what pages may run, but neither promises the same answer twice, and "same seed, same answer" is in the brief.
- Run all physics on the server and send frames to the phone: pressing play would wait on the network, and the studio would be dead whenever the evolver was busy.

## Decision
Rapier 0.21.0, imported only by `hub/src/physics/world.ts` and its copy in `robots/src/physics/world.ts`. Caddy adds `'wasm-unsafe-eval'` to the script rule for two files only, `/robots.html` and `/dist/robots-worker.js`, in a snippet of its own, `(robots_page)`. No other page changes.

## Confidence and the case against
Fairly high. The case against is that `'wasm-unsafe-eval'` lets a page compile WebAssembly, and until now only the hand tracker's page could. It doesn't allow `eval`, inline script or script from anywhere else, and the page still loads only the hub's own files, so what it adds is that those files may run compiled code as well as JavaScript. The other cost is trusting one more package from npm, 2 MB of it compiled: it's pinned exactly, in the lock file with its hash, and dependabot watches it.

## Consequences
The studio simulates on the phone with nothing sent anywhere. The engine's version is part of "same seed, same answer": a run kept from one version may not replay the same on another, so the version is in `world.ts` and a test holds the hub's and the evolver's to the same one. Rapier's own limit on a joint motor's torque turned out not to be honest, which is its own record (0331).
