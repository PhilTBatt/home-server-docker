# 0187. The test containers get only tracked files, through stdin

- Date: 2026-12-02
- Status: accepted

## Context
The 30 Nov security review (HOST-RUNNER-1) found that `run-tests` mounted each package's folder into its container read-only, then copied it inside without `.env`, `node_modules`, `dist` and `data`. The copy was clean, but the mount stayed for the whole run, and the tests run other people's package code with the internet. A bad package could read the mounted folder's `.env` (the API's has every key the hub holds) and send it out. It runs at night with `NIGHTLY_TESTS=on`, and whenever Jarvis or Claude Code asks for the chore. Phil said yes to fixing every finding on 1 Dec.

## Options considered
- **Keep the mount and add more exclusions**: not chosen. While anything is mounted, an install script can read it.
- **Stream a filtered copy of the whole folder over stdin** (the review's fix): not chosen. Nothing is mounted, but the list of what's left out is a deny-list: anything secret that isn't named (`ears/voice`, a key someone drops in a package folder later) still goes in.
- **Stream only the files git tracks** (`git ls-files`), with `.env` and `.env.*` taken off the list as a second guard: chosen. Secrets are never tracked by design, so the list is an allow-list: the files git tracks, as they are in the folder now. The whole repo's tracked files go in, not only the package's, because tests read files outside their package (`host/runner.sh`, `lab/`, `.claude/settings.json`, and since 172 to 176 the wall skill, `jarvis/wall-rules.md`, `caddy/Caddyfile`, `api/src/modules/canvas`, `lab/kits/wall-page-helper` and `mcp/`); the old copy of one package left those out, so they failed in `run-tests` though they pass in the folder.
- **Run the containers with no network**: not chosen. `npm ci` needs the registry.

## Decision
`run-tests` lists the repo's tracked files with `git ls-files`, drops any `.env` or `.env.*`, packs the rest with `tar` on the host with `--no-recursion` (so a tracked path that's a folder, such as a submodule, goes in empty, never with what's in it), and pipes it into `docker run -i` once per package, where it's unpacked into `/tmp/app` and `npm ci` and `npm test` run in that package's folder. The container runs as the image's `node` user, with `--cap-drop ALL` and `--security-opt no-new-privileges`, as `host/hub-build.sh` already does. Nothing from the server is mounted. `set -o pipefail` makes a failed listing or packing fail the package, instead of testing an empty folder.

## Confidence and the case against
High that nothing secret reaches the container now; medium that every suite passes from tracked files alone on the server (they did in Claude's workspace). Two tracked paths are over 100 characters, so GNU tar writes them with its long-name headers; Alpine's busybox tar, which unpacks them in the container, is built with GNU's extensions ([Alpine's busybox settings](https://github.com/alpinelinux/aports/blob/master/main/busybox/busyboxconfig), `CONFIG_FEATURE_TAR_GNU_EXTENSIONS=y`), though that wasn't run here.

The case against:
- **A file you haven't added to git isn't tested.** A patch's new files go in once it's committed (or they're added with `git add`); run the chore before that and they're left out, so their tests don't run, or `tsc` fails on an import of one.
- **Package code still runs with the internet,** when `tsc` and the tests load it, as before. It now sees only public code. npm 11 skips dependency install scripts unless they're allowed ([npm's docs](https://docs.npmjs.com/cli/v11/commands/npm-install-scripts)); which npm `node:26-alpine` ships isn't checked.
- **`node:26-alpine` is still pulled by its tag.** Pinning it is a separate fix.

## Consequences
- With `CHORES` or `NIGHTLY_TESTS` off, nothing changes.
- `host/runner.test.sh` builds a pretend repo whose packages have `.env`, `.env.local`, data, builds, packages and an untracked file, and checks only the tracked source reaches each container.
- `ears/voice` (the voiceprint), `ears/switch` and the other ignored files no longer reach the test containers either.
- README's commands for running the suites by hand on the server follow the same rule: each lists the tracked paths its suite reads with `git ls-files` and pipes them in with `tar`, instead of mounting the repo or copying folders that hold git-ignored files (`lab/token.env`, `lab/anthropic.env`, `host/digest.env`, `host/mission.env`, `host/hub-sessions.conf`, `.claude/settings.local.json`, `jarvis/.env` and `jarvis/data`). The MCP server's, Jarvis's and the wall page's commands lend that package's installed `node_modules` read-only, as they used the installed packages before; the API's runs `npm ci` inside, as before. Unlike `run-tests`, each sends only the paths its suite reads, so a suite that starts reading another file needs its path added there. After the move onto 176, each was checked by building its container's files in the workspace and running the suite there under `strace`, which showed nothing read outside them; Docker itself wasn't run.
