---
paths:
  - "docs/pc.md"
  - "hub/src/pc/**"
  - "hub/pc/opendb/**"
  - "api/src/modules/pc/**"
  - "hub/src/studio/**"
  - "hub/pc-*.test.js"
---

# The PC studio

- `hub/pc/opendb/` is made only by `node hub/pc/opendb/slim.mjs <open-db clone> hub/pc/opendb` (never hand-edited) and read only through `readCatalogue` in `hub/src/pc/catalogue.ts`, which refuses a whole file on any wrong shape. `hub/pc-opendb.test.js` checks that every part fits a build, plus the counts in `NOTICE.md` and the size limits. It's CC BY-NC-SA 4.0 data from BuildCores OpenDB: keep `LICENCE.txt` and `NOTICE.md` beside it, and never copy parts data from PCPartPicker into it.
- In this data `null` means not known, never "none". A 0 that OpenDB plainly didn't record (SATA ports, fan headers, bays, PSU plugs) is mapped to null, and every `m2[].turnsOff` is null, so a rule that needs one answers "unknown". When `factSpecs` in `model.ts` changes, rerun the script and the test: the data has to fit the build format exactly.
- The PC studio's core: `hub/src/pc/model.ts` (the build format, places, sockets, ops and their words), `check.ts` (`checkBuild`, the rules and the chipset table with a source on every row), `power.ts` (`powerOf`), and `api/src/modules/pc/` (`store.ts` for `api/data/pc.json`, `routes.ts` at `/pc`, `explain.ts` for `GET /pc/open`, `privacy.ts`). Read `docs/pc.md` ("The build", "The checker", "Power", "Saved builds and the API") before changing any of it. No switch.
- `model.ts`, `check.ts` and `power.ts` are kept twice, byte for byte (`hub/src/pc/` and `api/src/modules/pc/`; `hub/pc-copies.test.js`): change the hub's and `cp` it over. `model.ts` imports nothing; `check.ts` and `power.ts` import only each other and the model; no DOM or Node API in any of them.
- Every fact is nullable and `null` means not known: a rule that needs it answers `unknown` with a `lookUp`, never `fits` (`hub/pc-check.test.js` sets every fact to null and checks no rule fits). A new rule, chipset row or typical figure rests on a page someone opened, with its URL in the data (`source`, `also`, `ruleSources`, `typical`), never a comment; nothing from PCPartPicker; no invented figure (`typical.cpu` and `typical.gpu` stay `null`).
- Fact words are fixed shapes (socket, chipset, the 31 `families`, PSU forms, M.2 sizes), so the only free text in a build is a part's name and ref, and `POST /pc/:id/ops` refuses an `add` with a `name` or `ref` from anyone but a login (403 `namesFromPhone`). Keep it that way: a new free-text fact would let Jarvis or Claude Code write words Jarvis later reads back.
- `turnsOff` on an M.2 slot is `null` unless typed from the board's manual: OpenDB carries no sharing data. An empty OpenDB `display_outputs` is `video: null`, never `false`; an M.2 `interface` without "SATA" is `sata: null`.
- Adding a fact key changes the format: every saved build and every test's fixtures must gain it, and `readBuild` refuses builds without it. Bump `v` rather than loosen the reader.
- `hub/src/studio/` is shared with the circuit studio: a change there changes both, so run both studios' tests (`hub/studio-*.test.js`, `hub/circuits-*.test.js` and `hub/pc-*.test.js`).
