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
