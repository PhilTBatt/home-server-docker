---
paths:
  - "hub/circuits.html"
  - "hub/src/circuits/**"
  - "api/src/modules/circuits/**"
  - "hub/src/wall-circuit-view.tsx"
  - "jarvis/src/circuit-tools.ts"
  - "jarvis/src/wiring-check.ts"
  - "mcp/src/circuit-tools.ts"
  - "docs/circuits.md"
  - "hub/circuits-copies.test.js"
  - ".claude/skills/circuits/**"
---

# The circuit studio

- The circuit studio (patches 400 to 409, records 0270 and 0271, both proposed): `hub/circuits.html`, `hub/src/circuits/`, `api/src/modules/circuits/`, `hub/src/wall-circuit-view.tsx`, `jarvis/src/circuit-tools.ts`, `jarvis/src/wiring-check.ts` and `mcp/src/circuit-tools.ts`. Its rules and notes are in `docs/circuits.md`: read that before changing any of it. `model.ts` and `solver.ts` are kept twice, byte for byte (`hub/src/circuits/` and `api/src/modules/circuits/`; `hub/circuits-copies.test.js`): change the hub's and `cp` it over. No switch but `CIRCUITS_PHOTO_CHECK`. For helping with a circuit, read the `circuits` skill (`.claude/skills/circuits/`).
- On a landscape phone (`circuits-run.css`, the `orientation: landscape` and `max-height: 540px` block) the scope sits in a narrow column beside the run bar, so `.cs-scope-top` wraps and each `.cs-probe` has a row of its own, with the fold and close buttons on the row after: two probes side by side there leave their words no width and they stand a letter a line. `hub/circuits-page.test.js` checks; looked at in headless Chrome at 568x320.
