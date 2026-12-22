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
- The sensor boards' MicroPython is in `hub/circuits/boards/` and again, byte for byte, as strings in `hub/src/circuits/board-files.ts` (`hub/circuits-boards.test.js` checks): change the `.py`, then the copy. What a board posts and when is the contract under "The sensor boards" in `docs/circuits.md`; the hub's sensors module keeps to the same one, so change both sides together. No `secrets.py` ever goes in the repo, and no comments go in the `.py` files.
- A new part kind is a line in about fifteen places: `model.ts` (both copies; `api/src/modules/circuits/model.test.ts` counts the kinds), `words.ts`, `owned.ts`, `geometry.ts` `bodyOf`, `ui/part-shapes.tsx` (its shape and `trayParts`), `symbols.ts` and `schematic.ts`, `board3d.ts`, `runner.ts` (its noun, its reading, `plainReading`), `ui/run-cards.tsx`, `ui/inspector.tsx`, `circuitKinds` in `jarvis/src/circuit-tools.ts` and `mcp/src/circuit-tools.ts`, the table in `.claude/skills/circuits/board.md` and the part models in `docs/circuits.md`. `plainReading`'s last branch is the Pico's, so a kind without its own branch is described as a Pico.
- The simulated Pico's I2C devices sit on buses built by `rebus` in `pico-engine.ts` (one per SDA and SCL pair, each device a `begin`, `write`, `read`): add a device there and to `setSensors`, and it answers on `machine.I2C` and bit-banged alike. The lesson tests' own bench leaves a wired sensor's SDA and SCL pins alone; the page's run loop doesn't, so a lesson must never start with a sensor's power missing (its pull-ups then drag the bus low and `scan()` answers nonsense): take away its ground or a data wire instead.
- The doorway board (`hub/circuits/boards/doorway.py`, lesson 18, the `beam` part kind; "The doorway board" in `docs/circuits.md`) is the door module's sensor and keeps to `api/src/modules/door/sensor.ts`: `GET /doorway` only, two booleans read at that moment, no token because the hub sends none. It is asked, never posts, and must fail towards not clear and not shut: the receiver's high is only believed while the once-a-second proof (sender off, receiver must go low) keeps passing, and `hub/circuits-boards.test.js` cuts every wire to hold that. Change the board and the door's reader together, and never make `clear` true on a reading the board did not just take. The pretend hub asks through `askBoard` (a watchdog scratch register read by `hub/circuits/boards/sim/socket.py`); the last steps of the lesson's guide are the door record's test by hand (`doorwayHandTest`) and stay last.
