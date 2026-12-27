---
paths:
  - "host/patches.sh"
  - "host/patches.test.sh"
  - "host/hub-update.sh"
  - "host/hub-update.test.sh"
  - "host/hub-build.sh"
  - "docs/patches.md"
  - "mcp/package.json"
---

# Putting patches in, and the rebuild that follows

`server.md` has the older notes on `host/patches.sh` and `host/hub-update.sh`; new ones go here, since that file is nearly full. The system itself is in `docs/patches.md`.

- `mcp/`'s own `npm test` is what builds the copy Jarvis runs, so it compiles into `mcp/dist.next`, tests there, and its `posttest` swaps that in for `mcp/dist` without the compiled tests (patch 821). It lives in `mcp/package.json`, not in `host/hub-update.sh`, so an apply, the way back, an undo and README's command by hand all get it. Keep `mcp/dist` free of compiled tests: a batch taken out leaves nothing there for the older version's `node --test "dist/**"` to trip over. Nothing else has the fault: the API's, ears's, the evolver's and the MCP image are built from a clean folder, `hub/dist` is swapped whole, and Jarvis only ever starts named files from `jarvis/dist`, never what's lying there. `host/hub-update.test.sh` runs the real script text with a pretend `tsc` and `node`.
- npm leaves out an optional package whose download was dropped and still exits 0 (tried on 25 Dec with a local registry: cut half way through once is enough, since npm doesn't retry that; a needed package dropped the same way fails with `ECONNRESET`). TypeScript, esbuild and Claude's own program each come as one, so every place that installs checks and tries once more (patch 822): `run_step` in `host/hub-update.sh` through `never_arrived`, a few lines of Node that compare `package-lock.json` with what's there for this machine (`api/src/host-hub-update.test.ts` runs them), `install_packages` in `host/hub-build.sh`, and the `RUN npm ci && npx tsc --version || (...)` line in each Dockerfile, which has to stay one step so Docker never keeps a bad install. npm ends with an error on Ctrl+C, and `docker run` passes that on as an ordinary failure, so both host scripts trap INT while they install, or Ctrl+C would only start the install again. A new package made per machine needs nothing here; a new Dockerfile that installs needs the same line.
- In `host/patches.sh`, `run_suites` returns 1 for a test that failed and 2 for a suite that couldn't start for want of a package; 2 stops the run without blaming a batch, mending anything or leaving anything out. Only a suite with no `ℹ tests` line is ever run twice (`counted`), and never one with a compile error or a `✖` line in what it printed. `whole_output` lets `npm ci`'s own words through, so `never_arrived` there can name what was dropped. A new word for how a run ended (`"result"`) goes in `runResults` (`api/src/modules/roadmap/patches.ts`), `troubleWords` (`hub/wall-roadmap.js`) and `troubles` (`jarvis/src/build-list.ts`): the wall's page refuses one it doesn't know.
- `patches/.failures/` holds the last run's failed output, mode 700, cleared only by the next `apply` (never in `clean_up`, which `list` and `undo` run too). Claude Code's mending step reads the `.txt` files at its top level only, so what's kept for a batch that was set aside goes in a folder under it.
