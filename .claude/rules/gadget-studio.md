---
paths:
  - "hub/gadget.html"
  - "hub/gadget.css"
  - "hub/gadget-*.js"
  - "hub/src/gadget.tsx"
  - "hub/src/gadget/**"
  - "api/src/modules/gadgetstudio/**"
---

# The Gadget studio

- What's saved is only what Phil chose: parts, sizes, the breadboard, the screen's first pin, and which circuit and design were made from it. The circuit (`layout.ts`), the case (`case.ts`), the program and the steps are worked out from that every time, so nothing can disagree. Never save one of them.
- `hub/src/gadget/format.ts` and `api/src/modules/gadgetstudio/format.ts` are the same bytes: change the hub's and `cp` it over. `readGadget` is the only way one gets in, and an old one must always read.
- This isn't the Gadgets page (`hub/gadgets-*.js`, `api/src/modules/gadgets/`), which holds the real, running ones. `words.ts` tells him which kind to add there, and `hub/gadget-pull.test.js` holds those names to `pico.ts`.
- A new part needs: `partIds` and `measures` (and the copy), a seat in `layout.ts` with its pins, a body in `shapes.ts` with where its guesses came from, its look in `view.ts`, its short name in `tileNames` and its lines in `partFacts` (`words.ts`), its program in `programParts`, and a run on the pretend Pico in `hub/gadget-layout.test.js`.
- Pins are fixed by the programs (`part_keypad.py`, `part_oled.py` and the rest), so the layout moves holes and never pins.
- Sizes are guesses until he types his own. Never show a guess as measured, and never say a case fits: nothing has been printed from here yet.
- Between the breadboard and the parts on the lid the case keeps 19 mm, since a jumper wire's plug is 14 mm tall and the wire has to bend. A lid part's own lead has a plug too, so where one hangs over a hole that's used there's 14 mm more (`plugsMeet`). Both are sums from ordinary leads. The Design studio's checks don't notice, because the wires aren't in the design; `hub/gadget-case.test.js` does.
- `placed` in `copies.ts` is the only way anything goes to the Circuit or Design studio. It writes over a copy only when that copy is at the revision it was left at.
- The first pin on a small screen's board is VCC on some and GND on others, and the wrong one puts power in backwards. It starts as VCC, and "Wire it up" on the For real tab says which it's wired for before the first step: never drop that line.
- The page is the shared shape (`hub/src/studio/front.tsx`, `title.tsx`, `tabs.tsx`, `shelf.tsx`): the front door, then Build, Try it and For real over one stage that's never remade. `ui/panels.tsx` is what each tab puts on the shelf, and `ui/part.tsx` is one part, the breadboard or the case opened there.
- Nothing runs a gadget here, so Try it says so and sends him to its circuit. Never make it look like it runs.
- How far the lid is open is `lid.ts`, a store the stage and the slider both listen to, since the slide would draw the whole page again otherwise.
- Every small picture comes from `pictures.ts`: one hidden view, `snap`, copied to a canvas. A part's own picture is a pretend gadget with the case left out.
- `view.ts` is the only file here that imports three.js, so `gadget.js` is in the `users` list in `hub/wall-server3d.test.js`. The board, Pico and wires come from the Circuit studio's `sceneOf`, and the case from the Design studio's engine. Wires are pressed down to fit under the lid (`flattened`).
- The whole page takes its hub, engine, studios and view from `StudioProps`, so `hub/gadget-studio.test.js` runs it with no browser.
- `start_gadget` (`mcp/src/gadget-studio-tools.ts`, `jarvis/src/gadget-studio-tools.ts`) posts to `/gadget-studio/start` (`start-routes.ts`), the one route here for Jarvis's and the hub's tokens and not the phone's. It only adds: never let it read, change or bin a gadget. He starts one without a yes only on Phil's own words (`forgeGate`). `started` in `format.ts` is the one way a new gadget is made, on the page and by him. What he saves is still `by: "phone"`, because an older hub refuses a file that says anything else.
- A robot is `wheels`, or `wheels` and `phone`, and nothing else (`partsProblem`). Its body is `robot.ts` and its words are the robot half of `words.ts` (`isRobot`). A saved robot is kept in `gadget-robots.json`, never in `gadget-studio.json`: an older hub reads that file whole or not at all, and one part it doesn't know would show the studio empty.
- The robot's motors run from their own box of four cells on the plus rail. Nothing joins that rail to any pin of the Pico, and only the minus is shared: `hub/gadget-layout.test.js` holds it. The same file runs its program through the drawn wires and stops the hub's answers: both motors must go still.
- For a robot "power off" is always the cells out of the motors' box and the lead out of the Pico, since neither box is sure to have a switch. Its words quote two steps that `api/src/modules/guides/make.ts` writes, "Battery in" and "Plug it in": change them together (`hub/gadget-pull.test.js`). Swapped motor leads pass the forwards test, so the push-right test stays too.
- The For real tab's stop check comes with the wheels in the air and the lid off, before the floor: never drop it or move it later. The body has no place for the sweeping sensor, so it always says to untick it and that it can't see walls.
- `measured.ts` offers his saved sizes on a part's sheet: whole or not at all, so one that's too thick isn't offered with its thickness dropped. A board is only offered a thing named like it. One tap is one change to undo (`do: "sizes"`).
- A new part also goes in `gadgetParts` in the MCP tool, with its words there, and in `gadgetPartWords`.
- Guests get an empty list with `guest: true` and a 409 for the rest; a lockdown is a 423. The page asks every 10 seconds and puts away what's open. Logs hold ids and counts, never a name.
