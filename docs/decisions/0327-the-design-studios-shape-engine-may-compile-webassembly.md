# 0327. The Design studio's shape engine may compile WebAssembly, in its worker only

- Date: 2026-12-24
- Status: proposed

## Context
The Design studio turns a design into solids with Manifold (`manifold-3d` 4.0.0, Apache-2.0, published by the Manifold project; Phil's yes on 24 Dec). Manifold is C++ built to WebAssembly: a 600 KB `.wasm` file and a small loader. The hub's policy (record 0084) is `script-src 'self'`, which stops a page compiling WebAssembly at all. Hand control already has the same need, and record 0280 answered it with `'wasm-unsafe-eval'` for its page and its worker, behind its switch. This is security-sensitive: it loosens the policy the whole hub is served with, for one address.

## Options considered
- **Run the engine on the server**: not chosen. It would put the package in the API's image, use the server's 8 GB for every drag of a finger, and make the studio feel like a web form.
- **A shape engine written by hand in TypeScript**: not chosen. Cutting one solid from another reliably is exactly the hard part Manifold exists for.
- **`'wasm-unsafe-eval'` for `forge.html` and the worker**, as the hand page has it: not chosen. The page itself never compiles anything, so it doesn't need it.
- **`'wasm-unsafe-eval'` for `/dist/forge-worker.js` only**: chosen.

## Decision
One snippet in `caddy/Caddyfile`, `(forge_engine)`, rewrites the script rule of the hub's own policy to add `'wasm-unsafe-eval'` for the one address `/dist/forge-worker.js`, and the hub's https site imports it with no switch. A worker is held to the policy its own file came with, not its page's, so `forge.html` and every other page keep the strict policy unchanged. The studio is always on, so the snippet is too: a switch would only decide whether the studio works.

What it loosens, plainly: code running in that one worker may compile and run WebAssembly. It may still not use `eval`, `new Function`, inline script, or load anything from another site, and it has no DOM. The worker's code is the hub's own file, built from `hub/src/forge-worker.tsx`; the WebAssembly it compiles is `dist/forge-manifold.wasm`, copied by the build from the pinned package. A design is data read by a strict reader (`readDesign`), never code, so nothing a design says reaches the compiler.

## Confidence and the case against
Fairly confident. It was checked in headless Chrome with the real policy from the Caddyfile: the page's console shows no policy error, the engine starts, and taking the snippet's line out stops it starting. The case against: any loosening of the policy is a door, and if a way were found to make that worker fetch and compile a different `.wasm`, this is what would let it run. The worker only ever loads the two addresses in `hub/src/forge/protocol.ts`, both the hub's own (`hub/forge-build.test.js`), and `connect-src 'self'` still holds. It hasn't been tried in the phone's real Chrome or in Safari, which could hold a worker to its page's policy; if so the engine won't start there, the page says so, and the answer would be to add `/forge.html` to the snippet in a new record.

## Consequences
The studio can cut, join and check real solids on the phone without the server doing any work. `host/caddyfile.test.sh` now allows two lines with `'wasm-unsafe-eval'` and holds each to its own addresses. Another page that wants WebAssembly needs its own record and its own snippet. Updating `manifold-3d` changes what that worker compiles, so it's a deliberate change to the pinned version, never a range.
