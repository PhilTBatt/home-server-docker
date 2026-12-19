---
paths:
  - "docs/pc.md"
  - "hub/src/pc/**"
  - "hub/pc/opendb/**"
  - "api/src/modules/pc/**"
  - "hub/src/studio/**"
  - "hub/pc-*.test.js"
  - "hub/pc.html"
  - "hub/src/pc.tsx"
  - "hub/pc*.css"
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
- The bench (`hub/pc.html`, `hub/src/pc.tsx`, `hub/src/pc/{store,layout,picker,owned,api,starters}.ts`, `hub/src/pc/ui/`, `hub/pc.css`, `hub/pc-sheets.css`): every state change is a pure function in `store.ts` that goes through `model.ts`'s `applyOps`, so the phone, Jarvis and Claude change a build the same way; never edit a build by hand in the UI. `layout.ts` is pure (millimetres, no DOM) and is the only place positions live; a new place or socket in `model.ts` needs a spot there, and `hub/pc-layout.test.js` fails until it's inside the board or case, apart from the others and a 44 px target at the view the bench opens to on a 360 px phone and sideways.
- Taps are hit-tested in millimetres (`tapAt`, 22 px reach), never by DOM node; two lit places too close to tell apart zoom in rather than guess. Lit places are what the model takes and the fitting checks (`blocking` in `store.ts`) don't refuse; anything else says why in one sentence from the model or checker.
- The picker's marks come from `checkBuild` with the part added (`picker.ts`); never mark a part fits from anything else. Parts lists load one kind at a time on first use through `catalogue.ts`'s reader; a part a person describes has only the facts the checks use, each optional (empty is not known).
- A parts-drawer match is sure only by model number; the kind's word alone is a guess, stored as `guess: true` and drawn dashed yellow. Names from the drawer are only set as text.
- Tabs and extra sheets go in `views` and `sheets` in `ui/studio.tsx` (`PcView`, `PcSheet`), each with `prefix: "pc"`, `apply(ops)` and `show(ids)`; only the shown tab is mounted. Every window is the shared `Sheet`; the back link stays in `ui/top-bar.tsx`.
- Starters are real OpenDB rows by id with the row's own name and facts; `hub/pc-starters.test.js` holds them to the lists and to the can't-tells each one lists. If the lists are refreshed and a row changes, update the starter from the new row, or pick another, rather than editing the facts.
- Stand-in for trying it out: build `hub/`, then run the API's own `pcRoutes` in a throwaway Fastify with a fake login, serving `hub/` beside them, and drive it with Playwright's touch at 412×915, 360×740 and 915×412.
- Shortcuts never guess: a picked part goes straight in only when exactly one free place takes it (`holdOrFit`), and Auto-plug adds only cables with exactly one right answer (`obviousPlugs`), each as one step of undo with a line that says what happened. A choice between two right places (memory A1/A2, two M.2 slots, SATA ports, fan headers) stays Phil's. Keep each cable's hint saying what it's for (`plugFor`).
- Build names: the rename row reads with the store's `readName` and explains with the PC's own `nameProblem` (× allowed), never the circuits' check; `hub/pc-store.test.js` keeps them agreeing.
- The bench's `data-part` and `data-socket` attributes are only for driving it in a browser; taps still go through `tapAt`.
- Where a drive sits is the `drive-fit` rule's (`driveFit` in `check.ts`); the bench refuses a drive only with that function's "no" and its own sentence, so the two can't disagree. Never add a drive refusal to `store.ts` that the checker doesn't make. A 2.5-inch drive in a 3.5-inch bay stays can't-tell until a page that was opened confirms the bays take one. `bays` only counts.
