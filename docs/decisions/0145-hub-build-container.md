# 0145. Building the wall's Preact pages in a throwaway container

- Date: 2026-11-30
- Status: accepted

## Context
Patch 112 moves wall pages to Preact, written as `.tsx` files in `hub/src/` and built by esbuild into `hub/dist/`. Caddy serves the whole `hub/` folder at `https://hub.home`, and every screen in the house, the wall included, runs what's there. The server has no Node, so the build needs a container. That container runs code from outside: the npm packages `preact` 11.2.0 and `esbuild` 0.28.2, which include esbuild's native binary. And it writes into the folder Caddy serves. So whatever runs in the build decides what the wall's browser runs next.

## Options considered
Chosen by Phil (30 Nov, answer 1):
- **Build in the API's own image** (option A): chosen. It's already on the server with Node 26 in it, and nothing is installed on the host.
- **Node on the host**: not now. Phil would like to revisit it as its own decision (pros and cons in `CLAUDE.md`, "Hub pages: Preact").

Claude's picks for how the container runs (`host/hub-build.sh`):
- **Two runs, not one.** The install (`npm ci`) is the only run with the network, because it has to reach npm's registry. The build and the watch run with `--network none`.
- **`npm ci --ignore-scripts`**: no package's install script ever runs. esbuild works without its install script, since it finds its binary in `@esbuild/<platform>` when it runs (checked with `node_modules` mounted read-only).
- **The narrowest mounts:**
  - `hub/` is always read-only.
  - The install can write only `hub/node_modules`.
  - The build and the watch can write only `hub/dist` and read `hub/node_modules` read-only.
  - `hub-build.sh` makes both folders first, as Phil's user, so Docker never makes them as root.
- **Locked down:** `--rm`, `--init`, `--cap-drop ALL`, `--security-opt no-new-privileges`, as the image's `node` user. No Docker socket, no host network, no `api/.env` or any other secret, and no other folder.
- **Pinned and locked:** exact versions in `hub/package.json`, and `hub/package-lock.json` holds each package's integrity hash, so `npm ci` refuses a package whose contents changed.
- **Only with `WALL_PREACT=on`:** `host/hub-update.sh` runs the build only while `api/.env` says exactly `WALL_PREACT=on`, so with the switch off an update never downloads or runs anything new.
- **Rejected: committing the built files to the repo.** That needs no build on the server, but the repo would then hold minified code no one reads in review, and every page change would need a builder to rebuild and commit it.
- **Rejected: building with Docker's `node:26-alpine` image instead.** It's the same Node, and the existing npm commands use it, but Phil chose the API's image.

## Decision
`bash host/hub-build.sh` builds the wall's Preact pages in two throwaway containers from the API's image. First `npm ci --ignore-scripts` runs with the network, writing only `hub/node_modules`. Then `npm run build` (or the watch) runs with no network, writing only `hub/dist`. `hub/` is read-only in both, no capabilities, as `node`. `hub-update.sh` runs it after a pull only while `WALL_PREACT=on`.

## Confidence and the case against
Fairly confident in the container's limits: `host/hub-build.test.sh` checks them with a pretend `docker`. They weren't run on Phil's Docker in the workspace.

The case against:
- **What it can still do.** Whatever the two packages contain ends up in `hub/dist`, and the wall runs it. A bad release of either package, pinned here by version and hash, would become code on every screen. The browser's security policy (`script-src 'self'`, `connect-src 'self'`) would still stop it loading anything from outside or sending anything outside. But it could still call the hub's own API with the screen's login, as any page on the hub can. Updating either package is a change to review like any code change.
- **The install needs the network** and writes `hub/node_modules`, which Caddy hides but which sits on the host as Phil's user (ID 1000 assumed).
- **The build runs esbuild's native binary**, a Go program from npm, on the server. It has no network, no capabilities and only `hub/dist` to write to, but it's still outside code running on the server.

## Consequences
- Every page change needs a build. `hub-update.sh` does it after a pull while the switch is on, and `bash host/hub-build.sh` does it by hand.
- Moving `preact` or `esbuild` to another version means changing `hub/package.json` and `hub/package-lock.json`, checking each release's licence and maintenance, and saying so in that patch's guide.
- Running package install scripts, giving the build container the network during the build, a writable `hub/` or any secret, or building anywhere but a throwaway container, each needs its own record.
