# 0332. Evolution runs in a container of its own

- Date: 2026-12-24
- Status: proposed

## Context
Evolving a robot means simulating thousands of six-second runs. The server has 8 GB shared with everything else, and Jarvis has to stay quick while a run is going. Something on the server has to do the simulating, and it runs code from an npm package that is mostly compiled WebAssembly.

## Options considered
- Inside the API: no new container, and the run's file is right there. But the API is the hub: a simulation that eats a processor slows every page and Jarvis, a crash or a memory blow-up in the physics takes the hub down, and the package would sit in the process that holds every token.
- On the phone only: nothing on the server at all, and the studio does have this (a short run in the page). But a phone asleep stops, a long run flattens its battery, and the wall and Jarvis couldn't see a run.
- A worker thread of the API: shares the API's memory limit and its secrets, so most of the first option's problems stay.
- A container of its own that holds nothing: chosen.

## Decision
A `robots` service in `docker-compose.yaml`, built from `robots/` on the API's own pinned Node image. It has no ports, no volumes, no settings and a read-only filesystem, runs as `node` with every capability dropped, and sits on a network (`evolver`) that only it and the API are on and that has no way out. It's held to 512 MB, one processor and the lowest share of it. It keeps nothing: the API hands it a run and asks for the newest generation every two seconds, saves that to `api/data/robots-runs/`, and hands the run back if the container restarts. A run only starts when the phone, Jarvis or Claude Code starts one, stops at its generation or its time, and waits (SIGSTOP to its one worker) while Jarvis is listening or speaking.

## Confidence and the case against
High that it should be apart from the API. The case against is the cost of one more always-on container on a small server: about 50 MB while idle, since the worker that loads the physics only exists while there's a run or a replay to do. Measured here on two cores, not in Docker and not on the server: 12 generations a minute for a four-legger (3 branches of 16), 265 MB at most. Letting the engine optimise the physics nearly doubles the speed and took 460 MB, too near the limit, so it's off (`engineFlags` in `robots/src/worker.ts`); that's a choice to revisit once it's been measured on the server itself.

## Consequences
The hub stays quick and can't be taken down by the physics. A run survives a restart of either side, from the last generation saved (ten seconds apart at most). The evolver can't reach the network, the disk or any token, so the worst a bad package can do there is waste its one processor. The price is a fifth copy of nine small files (`robots/src/robots/`), held byte for byte by a test, because the image builds only from its own folder.
