# The Design studio

`hub/forge.html`, `hub/src/forge/`, `api/src/modules/forge/`. On screen it's the Design studio; in files it's `forge`, because `design` is already the module where Claude writes OpenSCAD and `shapes` is the wall's. Its class prefix is `fg-`. It follows `docs/studios.md`.

## A design
One format, version 1, in `hub/src/forge/model.ts` (kept a second time, byte for byte, in `api/src/modules/forge/model.ts`; `hub/forge-copies.test.js`). The file imports nothing.

```
{ v: 1, sizes: [{ name, value }], gap, parts: [...], joints: [...], links: [...], drive: [...], back, ends, note, sure }
```

- **Millimetres, z up.** The bed is 256 by 256 by 256 mm with its middle at 0, 0 and its surface at z 0. Every solid sits on the middle of its own underside, a ball included.
- **A number is a number or a sum**: `12`, `"wall*2"`, `"box_w - 2*(wall+gap)"`. A sum may use the sizes' names, `gap`, `pi`, `min(a, b)`, `max(a, b)`, `+ - * /` and brackets, in at most 60 characters. `evalNum` reads it with its own small reader; nothing is ever run as code.
- **`sizes`** are the named numbers (up to 60; small letters, digits and `_`). **`gap`** is the room left between parts that move or fit together, 0.05 to 2 mm, 0.3 to start with.
- **A part** is `{ id, name, colour, at, turn, shape, does }`: where it sits, how it's turned (degrees about x, then y, then z), its shape, and a sentence on what it does (for the things to take apart). Colours are a fixed list of eleven.
- **A shape** is a solid or a group, and may have its own `at` and `turn` inside the part:

| kind | takes | notes |
|---|---|---|
| `box` | `size` [x, y, z], `round` | |
| `cylinder` | `r`, `h`, `round` | |
| `sphere` | `r` | sits on z 0 |
| `cone` | `r`, `top`, `h` | `top` 0 is a point |
| `wedge` | `size` | a ramp, tall at -x |
| `extrude` | `outline` (3 to 240 points), `h`, `round` | the outline is seen from above |
| `text` | `text`, `size`, `h` | capitals, digits and `. : + - / ! ?`, up to 24, in block letters |
| `gear` | `teeth`, `module`, `h`, `bore`, `inside`, `rim` | involute, 20 degree; `inside` is a ring gear |
| `rack` | `teeth`, `module`, `h`, `back` | pitch line at y 0 |
| `ratchet` | `teeth`, `r`, `depth`, `h`, `bore` | |
| `cam` | `r`, `lift`, `h`, `bore` | |
| `join`, `cut`, `meet` | `of`: 1 to 40 shapes | `cut` takes the rest away from the first |
| `repeat` | `of`, `count`, `step` | a row |
| `ring` | `of`, `count`, `around`, `sweep` | copies turned about an axis |

- **Limits** (`limits`): 40 parts, 300 shapes written down, 900 solids once rows and rings are counted, 8 deep, 96 KB as JSON, every coordinate within 2,000 mm, every size from 0.05 to 1,000 mm.
- **`readDesign`** takes exactly these keys and nothing else, works out every number, and answers `{ design }` or `{ problem }` with one plain sentence. `designProblem` is the same check on a design already read.
- **Changes** are `Op`s (`opNames`, 20 of them: `size`, `unsize`, `gap`, `add`, `remove`, `move`, `turn`, `shape`, `set`, `rename`, `colour`, `does`, `merge`, `joint`, `unjoint`, `link`, `unlink`, `drive`, `ends`, `note`). `applyOps(design, ops)` reads each one strictly, applies them in order and checks the design after each: all or none, with a sentence for each (`words`). The phone, Jarvis and Claude Code all change a design this way.

## Rounding
Manifold has no fillet, so rounding is done per solid, and edges where two solids meet stay sharp:
- a `box` with `round` is the hull of eight balls set in from its corners;
- a `cylinder` with `round` is a profile with two quarter-circles, spun round;
- an `extrude` with `round` has its outline's corners rounded (shrunk and grown back, then grown and shrunk), so its upright edges are round and its top and bottom edges stay sharp.

## The engine
`hub/src/forge/engine.ts` turns a design into solids with Manifold (`createEngine(wasm)`), one per part, in the part's own frame, plus where it sits. It runs only in `hub/src/forge-worker.tsx`, which loads `dist/forge-manifold.js` and `dist/forge-manifold.wasm` by address (`postbuild` and `prewatch` in `hub/package.json` copy both out of `node_modules/manifold-3d/`), so no page's own file holds the engine. `worker-client.ts` is the page's side: one request at a time, a number on each.

A worker that errors, or that has said nothing for two minutes with something waiting (`quietMs`), is ended: everything waiting is told so ("didn't start", or "stopped part way" if it had answered before), and the next ask starts a new one. Inside the worker, anything that breaks the engine itself (a `WebAssembly.RuntimeError`, like running out of memory) throws the engine away, so the next shape gets a fresh one rather than failing too.

- A part whose shape and sizes haven't changed is kept from one build to the next (`keyOf`), and its mesh isn't sent again, so moving a part costs nothing.
- A part that comes out as nothing, doesn't close up or would take the design past 240,000 triangles is left out and named; the rest still draw.
- `outlines.ts` makes the gear, rack, ratchet and cam outlines and the block letters; `pose.ts` is the 4 by 4 maths. Neither imports anything.

## The editor on the phone
`hub/forge.html` loads `dist/forge.js` (`hub/src/forge.tsx`, then `hub/src/forge/ui/studio.tsx`). The tile is on the Workshop's Studios page; `forge.html?from=app&open=<id>` opens one design, and says so if it's gone and another is open instead. A hash (`#try`, `#real`) goes straight in too. It wears the shape in `docs/studios.md`: a front door, three tabs and a shelf.

- **The front door** (`ui/door.tsx`): the last design to carry on with, **Ready-made** (the machines and the cases to print), **Take apart** (the real mechanisms), **Empty**, and his other designs. Its back link goes to the Studios page; from inside, back goes to the door and the tab is kept.
- **Build** (`ui/build-shelf.tsx`): the shelf has a tile for each part, **Add** and **Named sizes**. Add has the shapes, gears and teeth, the ready-made machines and, when they're on, Ideas from Claude. A picked part's own settings take the shelf's place, with a back arrow.
- **Try it** (`ui/try-shelf.tsx`): Run, Pull it apart and Build it up stay in sight when the shelf's folded. Under them are the checks, Will it snap, what each part does and what moves. The parts can't be dragged here. Leaving the tab stops a run, puts the parts back and shuts Will it snap.
- **For real** (`ui/real-shelf.tsx`): what's still wrong, a case's sizes to measure, printing and files, each part to print, the filament, the screws and boards its holes were checked for, and Add to a project.
- **The name** opens his other designs, New design, Rename, Saved designs (copy and bin are there), Ideas from Claude and About this model.
- **Pictures** (`ui/pictures.tsx`) are the real solids, drawn by the worker one at a time when the page is quiet, on one shared view that's let go after 3 seconds. The door never waits for one, and none is kept on the phone. The shapes in Add are plain drawings (`ui/solids.tsx`).
- **With guests here** the door shows only the ways in, an address that asks for a design of his stays on the door, and they can still start one of their own. A model or a change Claude finishes meanwhile waits until they've gone.

- **The bed** is the A1's, 256 mm square with a line every 10 mm and its full height drawn faintly, at real size. One finger on empty space (or on a part that isn't picked) turns the view, two fingers zoom and slide it, and the frame button fits everything in.
- **Add** a shape: it lands in the middle of the bed, or beside what's there, never on top of it. Where things are is worked out from the design itself (`roughly.ts`), so shapes added faster than the engine draws them still get a place each.
- **Pick** a part with a tap. **Drag** it to move it across the bed; it snaps to other parts' faces, then their middles, then the bed's middle (within 7 px, and only to parts within 60 mm), and otherwise to whole millimetres. A part that's jointed or linked to others takes the whole machine with it (`dragOps` in `motion.ts`); its place typed under Where it sits moves that part alone. The yellow handle above it lifts it, snapping to the bed and to the tops of things.
- **Pull a face**: the white handles change the one size behind that face in half millimetres, keeping the opposite face still. A size that's a named size changes the named size, so everything worked out from it follows; a size that's a sum says which sizes to change instead. A turned part, or a shape made of several, has only the lift handle.
- **Type a size**: every number on the shelf under a picked part is a button; a number or a sum of sizes goes in, `min(a, b)` and `max(a, b)` included. The number keys come up first, and abc swaps them for letters. A comma between two digits is a decimal point, except in a sum with `min` or `max`, where it parts the two.
- **Cut out** and **Join** wait for a second part to be tapped. **Hollow** turns a plain box or cylinder into a shell with `wall` thick walls and names its sizes; **Lid that fits** then makes a lid with a lip that leaves `gap` all round, upside down beside it so it prints flat. **Draw it** opens an outline as corners on a grid: tap to add one, drag to move one.
- **Undo** and **Redo** (100 steps, one for a whole drag), **autosave** 800 ms after the last change (a damaged file, a save whose answer never came and leaving in the middle of one are as in `docs/circuits.md`, "The editor"), and the **saved list** under the design's name. All from `hub/src/studio/` as `docs/studios.md` says.
- Outline sketching by finger is in, as corners on a 1 mm grid; freehand tracing isn't.

How it's put together: `store.ts` is pure (every change is `applied`, through `applyOps`); `camera.ts`, `pick.ts`, `snap.ts`, `handles.ts` and `makers.ts` are pure maths with no DOM; `view3d.ts` is the one file that imports `three` and only draws; `ui/stage.tsx` owns the canvas and the gestures and does its own picking against the meshes the worker sent, so nothing is hit-tested by DOM node. The canvas's `data-spots` (where each part and handle is on screen) is only for driving it in a browser. Later pieces plug in through `panels` and `sheets` in `ui/studio.tsx`.

The policy: `(forge_engine)` in `caddy/Caddyfile` adds `'wasm-unsafe-eval'` for `/dist/forge-worker.js` only (record 0327); `forge.html` keeps the hub's own policy.

## Does it work?
The checks run in the worker 350 ms after the last change (`hub/src/forge/checking.ts`, `checkDesign`), on the real solids. Each answers **fine**, **a problem** or **can't tell**, in one plain sentence, and Show me lights the place on the model. The title of the shelf on Try it counts the problems and can't-tells, and Build's counts the problems; while a changed design is being checked it says so, never that the last version was fine. When the checks can't run (the engine didn't start, stopped part way or couldn't work the shape out) there's one can't-tell, "Not checked.", with why, and nothing is sent to the hub as found. Nothing here is a slicer, and no slicer runs on the server.

**Will it print**
- *Fits the bed*: everything inside 256 by 256 by 256 mm, and nothing below z 0. It only says a part won't fit in one print when it doesn't on any of three sides (as it lies, or a quarter turn about x or y), however it's turned on the bed. One that fits turned, or parts that only need to be closer together, are told so.
- *A flat face to sit on*: a part on the bed must touch it on at least 12 mm² and 3% of its own shadow. A ball fails.
- *Overhangs past 45 degrees*: the area of faces that point down more than 45 degrees and aren't on the bed or on another part. A face that starts on the bed counts from 0.8 mm up, and one with another part under some of it counts for the rest of it. Up to 8 mm² is ignored, under 150 mm² is a can't-tell ("may bridge, or may droop"), more is a problem. Bambu's own sheet for PLA Basic says 55 degrees; 45 is the cautious line the brief asked for.
- *Walls thinner than two nozzle widths* (0.8 mm): five slices across the part's height and five across its width, each shrunk by 0.39 mm and grown back with sharp corners; what's lost is thinner than 0.8 mm. Under 1.5 mm² in a slice is let go, so a wedge's edge or a gear's tooth tip isn't called a wall.
- *Loose pieces*: a part off the bed that touches nothing that's on it, and a part that's in separate pieces with one of them off the bed.

**Will it fit**
- *Overlap*: two parts sharing more than 0.5 mm³ would print as one piece.
- *Clearance*: parts joined by a joint that turns or slides, or by a gear link, need at least `gap` between them (measured with Manifold's `minGap`).
- *Holes against real screws*: every cylinder cut out of a part that leaves a wall round it is a hole, followed through the real solid (`boreOf`). One that stops part way says how deep it is and that a screw can't pass through, and a cut that misses the part says nothing. A hole within a screw's close to loose clearance sizes is fine and says which screw; the size drilled for a thread in metal is a can't-tell (a printed hole may not hold a thread); anything else says which screw rattles and which won't pass. The Screw hole button on a picked part cuts the normal clearance hole for M2 to M5 through the face that's tapped.
- *The Pico*: four small holes 11.4 by 47 mm apart are recognised as its mounting holes, and a box-shaped pocket within 4 mm of 51 by 21 mm is held to the Pico's size plus 0.25 mm each side, the clearance the repo's own case files use (`hub/circuits/boards/cases/*.scad`: `board_length = 51`, `board_width = 21`, `clearance = 0.25`). The sensor breakouts have no sizes in the repo (their cases hold them by a window, and the boards differ by maker), so nothing is checked against them.

**Will it stand**: for each group of parts that touch, where its weight sits (the middle of its volume, as if solid) against the hull of where it touches the bed. Outside is a problem, with how far it is to the nearest of the base; within 1.5 mm of the edge is a can't-tell.

**How long and how much**: said as a rough figure, never judged. Plastic used is the surface times two 0.42 mm walls plus 15% of the rest; grams from PLA at 1.24 g/cm³; length from 1.75 mm filament; time from 7 mm³ a second plus 6 seconds a layer at 0.2 mm. The 7 and the 6 are a rule of thumb, not from a source, which is why it says it could be out by half.

**Sources**, each opened on 24 Dec 2026 and held in `hub/src/forge/screws.ts` (`sources`):
- Clearance holes for metric machine screws (close, normal, loose): Machinery's Handbook, 31st edition, table 7, https://online.flippingbook.com/view/954046886/360, which agrees with ISO 273, https://www.iso.org/standard/4183.html.
- Tapping drill sizes: Accu, https://accu-components.com/au/p/117-iso-metric-thread-dimensions.
- The Pico's size and holes: Raspberry Pi's product brief, https://datasheets.raspberrypi.com/pico/pico-product-brief.pdf.
- The A1's bed, nozzle and filament: Bambu Lab's specification, https://cdn.shopify.com/s/files/1/0635/8247/0318/files/A1_Spec_EN_1.pdf.
- PLA's density and its overhang figure: Bambu's PLA Basic data sheet, https://cdn.shopify.com/s/files/1/0380/5149/files/Bambu_PLA_Basic_Technical_Data_Sheet.pdf (one copy of the sheet says 1.24 g/cm³, a newer table 1.26).

Couldn't confirm: how small a printed hole comes out on the A1, so the checks compare the hole as drawn; and any average print speed.

**Will it snap**: the last check, and the only one that has to be told something first. Try it in the checks list, or Will it snap? on a picked part, opens it in the shelf.
- *Held and pushed*: blue is where it's held (any number of faces, or the inside of a screw hole), yellow is where it's pushed, and the first guess is made from the shape: screw holes if there are any, else the back of whatever cups the load. Change lets him tap other faces. It's pushed into the face to begin with; Away and Sideways change that, and On one spot puts it all where he tapped, about as wide as a strap.
- *What it shows*: the part bending as it's pushed, drawn bigger than life with how much bigger said, and coloured grey, yellow, red by how near the low end of the range each place is. The slider goes from 100 g to 25 kg with something everyday beside it, and moves the picture without working anything out again, since the sum is a straight line in the load.
- *The answer* is fine at up to half the low end, can't tell from there to the low end, and a problem past it, with the range, the weakest place in words, the three ways up it could be printed, and one change that would help. A part so floppy that it'd bend by more than a tenth of its length before it broke gets no range at all: it's too much for it past half its length, and can't tell before that.
- *Folding*: something tall and thin pushed on its end, like a ruler stood up and leaned on, bows out sideways and folds long before the plastic breaks. When that comes first the answer says so with its own range, the picture shows which way it'd bow (not how far), and all of it goes red together. It takes it that nothing steadies the part where it's pushed, so a post with a shelf resting on it may do better.
- *Closing it* stops the sum. Nothing more is worked out until it's opened again, and then it starts afresh. The last answer stays in the checks list until the part changes.
- *One part at a time*: a joint between two parts can't be worked out, and it says to join them if they're really one piece.
- **Never for anything that holds a person up, or that could hurt someone if it broke.** That's on the check, above the answer, and it goes with the answer to Jarvis.

How the sum is done is under "Will it snap, underneath" below.

The phone hands what it found to the hub (`PUT /forge/designs/:id/checks { rev, checks }`, the login only, held in memory for that version, and only once that very design has been checked) so Jarvis and Claude Code can read it from `GET /forge/open`. `checks: null` there means the phone hasn't checked this version.

## Will it snap, underneath
Record 0349 says why it's done this way. All of it is in the phone's worker.

- **`faces.ts`** groups a mesh's triangles into the faces a finger means (a flat side, a round one, the whole wall of a hole), finds the one that was tapped, names it in words and makes the first guess. A tap is kept in the part's own frame, so moving, turning or resizing the part keeps it.
- **`breaking.ts`** cuts the part into bricks from slices of the real solid, about 10,000 for a solid part and never under about 0.8 mm. The number each way is chosen so that flat faces fall on the edges of bricks where they can. Each brick is as stiff as what's in it: two walls of 0.42 mm, 0.8 mm of top and bottom, and infill counting for as much of the stiffness as there is of it, which is what beams printed for the purpose were found to do.
- **`bricks.ts`** balances the forces: ordinary linear elasticity on eight-cornered bricks with extra bending shapes (Wilson's incompatible modes), so one brick is enough across a thin strip. All the bricks are alike, so their stiffness splits into eight 3 by 3 blocks and nothing big is stored. It's solved by conjugate gradients, sped up by doing it on coarser and coarser bricks first (multigrid).
- **From stress to breaking.** What's looked at is the outside of the part: every brick at least half full that has the outside, or a brick less than half full, beside it. How thick the walls are next to a brick doesn't come into it, so an arm on a big plate, where the bricks are bigger than its walls, isn't passed over. At each corner of those bricks there are two tests: how hard the plastic is pulled or sheared, against its strength along the layers, and how hard the layers are pulled or sheared apart, against the bond between them. What counts is the stress averaged over about a millimetre, not at the very tip of a sharp corner, where a sum on paper has no limit: that's what was found for printed PLA with notches, and it's why the answer hardly changes with the size of the bricks. The low end takes PLA's strength pulled straight (39 MPa along, 17 across) less a fifth, since a print at home isn't a test piece, and lets the very surface go to one and a half times that. The high end takes its strength bent (76 and 68, measured on the usual 4 mm bar, so 58 and 52 once averaged the same way), or its best pulled (59 and 35) when nothing in the part is being squashed.
- **From stress to folding** (`foldOf` in `bricks.ts`). A squeeze along a thin part makes it easier to push sideways, and at some load it takes nothing at all: that's when it folds. The sum has the stress in every brick already, so it works out how much each one gives way and finds the smallest load that cancels the part's stiffness, along with the shape it'd fold into (the usual linear buckling sum, by Lanczos steps on the same bricks). It covers a post, a strut inside a bracket and a flat hook turning over sideways alike. It's done on the coarse go; if folding comes within about three times of breaking it's done on the fine one too, and if those two differ by more than 1.6 times it can't tell. The low end takes a fifth off and the high end adds a quarter, since nothing printed at home is quite straight or quite as stiff as the sheet says. Both are guesses.
- **Too thin to say.** Wherever the stress is within 60% of the worst, the real thickness is measured through the solid. A sloping skin under three bricks thick, or a level one that doesn't fall on whole bricks, can't be told: those are where the bricks were found to be out by two or more.
- **Too much to hold.** A part with more than 40,000 triangles, or a thin frame spread over so much space that its box would take more than 4 million bricks, can't be told, and it says why. Measured in Node, a hook took about 80 MB on top, a pegboard of 46,000 triangles 200 to 290 MB and one of 190,000 over 600 MB; how much a phone's tab can take isn't known, so the line is a guess on the safe side. A pegboard with 280 holes in the studio is 28,000 triangles.
- **Two goes.** It's done once with about 4,000 bricks and once with 10,000, and the range is widened by however much they differ. More than 1.6 times, and it can't tell.
- **Which way up** uses the one sum three times, with the layers turned. The stresses don't change with it, only what the layers can take. Turn it that way is only offered for a design of one part; otherwise it's for the slicer.
- **The change that would help** (`stronger.ts`): more walls, each size a quarter bigger, an outline 1 mm fatter or its corners rounded are each tried with the quick sum. The one that gains most for its plastic is done again with the fine sum, and that's the gain it's offered with. One that closes up a hole is thrown away. Nothing is offered under 1.15 times.

**Against the textbook** (`hub/forge-snap.test.js`, which holds each of these to 15% or better):

| Case | How far it bends | The pull at its worst |
|---|---|---|
| A beam held at one end, four sizes, 522 to 9,750 bricks | 1 to 2% under | 2 to 8% over |
| The same, one brick thick | 2% under | |
| A plate with a hole pulled along (Heywood's factor) | | 5% under |
| Two round hooks (Winkler's curved beam) | | 9 to 10% over |

| Case | The load that folds it |
|---|---|
| A solid post 4 by 4 by 150 mm pushed on its end (Euler, 0.64 kg) | within 1% |
| One 8 by 8 by 200 mm (Euler, 5.75 kg) | within 1% |
| A strip 30 by 2 by 80 mm on its end (Euler, 2.1 kg) | 4% over |
| A blade 100 by 12 by 2 mm pushed on its edge, which turns over sideways (Timoshenko, 1.0 kg) | 7% over |

With two walls and infill the posts fold at 0.57 and 3.6 kg. The same 12 mm arm stood on plates of 60, 150 and 220 mm gives a low end of 2.7, 2.3 and 2.2 kg, and on one of 200 by 150 by 20 mm it can't tell: the test holds the first three within 30% of each other.

**What it leaves out:** knocks and drops, months under load, heat (PLA goes soft near 55 °C), a poor print, how a screw really bites, and the part's own weight. Folding is for the part as a whole: one thin wall wrinkling by itself between the lines of infill isn't seen. It treats a part as equally stiff every way; Bambu's sheet has it a fifth less stiff across the layers, and trying that moved the range by 7% at most and how far it bends by up to a quarter. Printed PLA held under a steady pull was seen creeping within an hour from about 7.5 MPa in its weakest direction, so past that the check says that a load left on it may slowly give. That test was on a tougher PLA than his.

**Figures**, each page opened on 25 Dec 2026 and held in `hub/src/forge/screws.ts`: Bambu's PLA Basic sheet, linked above (pulled 39 and 35 MPa, bent 76 and 68, stiffness 2,680 MPa, on solid pieces dried at 55 °C first); [Prusament's PLA sheet](https://www.matterhackers.com/r/xFvGl8) (17 MPa between layers, 59 at best pulled); [Portera and others, 2018](https://par.nsf.gov/servlets/purl/10087301) (infill); [Ahmed and Susmel, 2018](https://eprints.whiterose.ac.uk/138308/1/KT_3D-printed%20PLA_Accepted.pdf) (notches in printed PLA, within about 20%); [a creep test on printed tough PLA, 2023](https://link.springer.com/article/10.1007/s11665-023-08278-6). Guesses: the fifth taken off for a print at home, how much PLA narrows as it stretches (0.35), 0.8 mm of solid top and bottom, and the fifth off and quarter on for folding.

**Not checked:** no part has been broken to see. The figures are for new PLA in a cool room.

## Machines
Parts that move, worked out from shape alone. Nothing here falls, bounces or has weight: that's the robotics studio's.

- **A joint** (`joints`) moves one part on another, or on the bed (`on: null`): `turn` about an axis through a point, `slide` along an axis, or `fixed`. A part has at most one joint, and joints can't go round in a circle. `min` and `max` are its limits, in degrees or millimetres. A part rides on whatever its joint sits on, so a planet gear goes round with its carrier.
- **A link** (`links`) ties joints together. `ratio` sets one joint from another (`to = ratio * (from - frame)`): gears, a rack, a planet measured from its carrier. `rod` keeps two points a fixed distance apart by solving one joint, and can carry a part drawn between them: a crank and slider, a four-bar linkage.
- **Moving a part** (the `move` op) takes the point its own joint turns about, and any rod's end on it, along with it; nothing else moves. Dragging on the phone sends one `move` for every part of the machine.
- **The drive** (`drive`) is up to six steps, each a joint taken from one value to another by hand or by a motor at so many turns a minute; `back` plays it there and back. `ends: "stops"` says the design is meant to stop part way (a ratchet jamming, a lock that won't turn), so stopping is what counts as working.
- **A spring** (`spring: "less" | "more"`) pushes a joint that way until something is in its way, and gives when it's pushed: a cam's follower, a pawl, a lock's pins. **`free: true`** is a part that only moves when it's pushed, either way, or one way only with a spring direction set.

**Running it** (`running.ts`, in the worker; `motion.ts` is the pure maths). The drive is cut into steps of 3 degrees or 1 mm (at most 480). At each step the driven joint is set, the links are followed, then every free and sprung part settles by contact: the real solids are placed and intersected, and a part moves until it just clears. Then every pair with a moving part is intersected; anything sharing more than 0.03 mm³ **stops it there**, and the run bar says which two parts and Show me lights the place. Parts already overlapping before it starts stop it at the first step. A part can only be pushed gently, 0.8 mm or 6 degrees a step: if it would need more, it's jammed, which is how a ratchet's pawl and a lock's pin hold. The whole run is worked out once (the tape) and then played; scrubbing is free.

**On the phone**
- **Add** on Build, and Ready-made on the front door, have seven ready-made ones, each put on the bed working, in ordinary parts: a pair of gears, a gear and rack, a hinge and a slider that print in place, a crank and slider, a cam and follower, and a ratchet and pawl.
- A picked gear has **Mesh with…**: tap another gear or a rack and it's moved to the right distance, turned so the teeth interlock, jointed, linked by its teeth count and driven. Doing it again after the teeth change puts the new ratio in. Any part has **Make it move**: turn or slide, about x, y or z, then tap the part it moves on, or empty space for the bed.
- The **run bar**, on Try it, has Run, a slider to scrub, and the gear ratio and speeds in plain words ("For each turn of Small gear, Big gear turns half a turn the other way. At 30 turns a minute, Big gear does 15."). What moves, further down, lists each joint, and drives any joint by hand or by a motor.
- **Printed in place**: the `gap` setting is the clearance. The ready-made hinge, slider, crank, cam and ratchet are written in sums of `gap`, so changing it changes them all, and the checks hold every pair of parts that move against each other to it. A part resting within `gap` of the part under it counts as held, not floating, and its underside isn't called an overhang. Gear teeth only need 0.08 mm of play, since gears are usually printed apart.

Gears are involute, 20 degree pressure angle, with backlash of 0.05 mm plus 5% of the module (`outlines.ts`). `hub/forge-machines.test.js` runs every ready-made machine on the real solids.

## Saved designs and the API
`api/src/modules/forge/` (`store.ts`, `routes.ts`, `explain.ts`, `privacy.ts`), at `/forge`. No switch.

- **The file** is `api/data/forge.json` (`/data/forge.json` in the container, mode 600, git-ignored): `{ designs, open }`, up to 40 designs, each `{ id (8 hex), name, rev, changed, by: "phone" | "jarvis" | "claude", design }`. While the file can't be read every read and every write is a 409 (`forgeFileBad`, with `damaged: true`) until it's fixed, never an empty list, and a project with a design in it is told it can't be known whether it's still there.
- `GET /forge/designs` lists them (`{ designs: [{ id, name, rev, changed, by, parts, joints }], open, most }`), `GET /forge/designs/:id` reads one: a login or the hub's token.
- `POST /forge/designs`, `PUT /forge/designs/:id` (with the `rev` it was read at; a stale one answers 409 with the current one), `POST /forge/designs/:id/copy`, `DELETE /forge/designs/:id` and `PUT /forge/open`: the phone's login only.
- `POST /forge/designs/:id/ops` `{ ops }`: 1 to 12 changes, for a login, the hub's token (Claude Code) or Jarvis; it answers the sentences.
- `GET /forge/open`: the open design for a login, the hub's token or Jarvis. For anything but a login, what each part does and the design's note are left out, since those are free words.
- Saved designs are on "What the hub knows about me" (`forge`, "Your saved designs"). Every reply is `cache-control: no-store`. Logs hold ids and counts, never a name.

## Ideas from Claude
Off unless `FORGE_IDEAS=on` (record 0328). Off, every `/forge/ideas` route is a 404, `/system/features` has no `forgeIdeas`, and the studio shows no sign of it.

**On the phone** (Build, Add, Ideas from Claude; also under the design's name):
- **Four ideas.** Type what you want to make. Claude answers with four takes, each a whole design in the studio's format with a name and a sentence on what makes it different. They're drawn side by side, turning, by the same engine as everything else.
- **They branch.** Open puts a take on the bed as a new design of yours. Four more asks for four grown from that take. The takes are kept as a tree (`api/data/forge-ideas.json`, one tree, 60 takes at most): the chips along the top walk back up it, and a take that's been grown says "Its four".
- **Change the open design.** With a saved design open, type "make that 5 mm thicker". Claude answers with up to 12 ops; the phone applies them one at a time through `applyOps`, lists what each did in the hub's own words, and Undo takes them back.

**Who asks Claude.** Not the hub: it has no Claude key. `ideas.ts` is a desk holding one request at a time. Jarvis long-polls `GET /forge/ideas/next` with his own token, sends one Messages request (`claude-opus-5-5`, no tools, up to 24,000 tokens out with its thinking counted in them, five minutes, read a piece at a time as it's written, tried again once on a busy answer and never once Claude has started one), and posts the answer to `POST /forge/ideas/:id/answer`. A request nobody takes in 90 seconds fails as "Jarvis isn't running"; one taken and not answered in seven minutes fails as too slow.

**What goes to Anthropic:** the words typed, and for a grown take or a change, the design with every part's `does` and the design's `note` blanked. Part names go. Nothing else about the hub does.

**What comes back is data.** `readTakes` wants exactly four `{ name, why, design }` and puts each design through `readDesign`; `readChange` wants `{ ops }`, reads them with `readOps`, refuses the `does` and `note` ops, and tries them on the design it was asked about; `readThing` wants `{ name, design }` with `sure` as `known` or `guess` and a `note`. One wrong key anywhere and the whole answer is thrown away, with the reader's sentence as the reason. Nothing Claude writes is ever run, and the only text of Claude's that reaches the screen is names, `why`, `does` and `note`, each held to a plain character set and a length.

**Limits.** Only the phone's login, from the hub's own page, asks; guest mode or a lockdown asks nothing; a request already waiting isn't handed to Jarvis and ends unsent, usually as "Jarvis isn't running" when its 90 seconds are up. `FORGE_IDEAS_A_DAY` (20) caps all asks together, from midnight to midnight in London; the count is in memory, so restarting the API starts the day's count again. Jarvis's log line (`forge-ideas`) has the kind, the time, tokens and the cost estimate, never the words or the design, and the spend watcher counts it.

**Not known:** nothing in this build called Claude, so how good the takes are, how often an answer fails the strict reader, and what an ask costs are for the first real ones to say. The format guide Claude is given (`jarvis/src/forge-format.ts`) has two example designs that are tested against the reader and the engine.

## Tools for Jarvis and Claude Code
`get_studio_design` reads `GET /forge/open`: the open design without `does` or `note`, and the phone's last check results or `null`. `change_studio_design` sends 1 to 12 ops to `POST /forge/designs/:id/ops`. Both are there whether or not `FORGE_IDEAS` is on, since neither calls Claude. Claude Code asks before each change (`.claude/settings.json`). Jarvis changes the open design without a yes only when the words are Phil's own in that chat; after a web page, mail or another tool's text has come in, he asks first, and the question is built from the op names and ids, never from text in the design.

## Take things apart
A shelf of real mechanisms (Take apart, on the front door), each a design in the studio's own format built from its ordinary parts (`shelf.ts`). Opening one puts it on the bed as a design of yours, so everything else works on it: Run, the checks, editing, saving.

| On the shelf | What running it shows |
|---|---|
| Pin tumbler lock | the key lifts each pin to the line where plug and housing meet, and only then does the plug move |
| Clock escapement | the wheel gets through exactly one tooth for each full swing of the anchor |
| Planetary gearbox | 12 teeth on the sun, 36 on a ring held still: the carrier turns once for four turns in |
| Ratchet spanner | clicks round one way, locks the other |
| Camshaft and valve | the lobe's nose pushes the valve open and its spring shuts it |
| Omni wheel | the floor slides sideways and one small roller turns, then forwards and the whole wheel does |
| Printed rover | its sensor looks from side to side as far as the robot's program sends it, and its back wheel goes round clear of everything |

The list is a pick. Not made, and said so on the shelf: a differential (no bevel gears yet), a ballpoint click and a retractable pencil (no cam cut round a cylinder), a zip (parts that move here don't bend).

**The Printed rover is a robot of Phil's own to print** (`rover.ts`, and `docs/printed-robot.md` for how to build it), so it doesn't say "a well-known mechanism". Under it are nine more designs, one for each file to print, named by what they are and how many to print (`rover-shelf.ts` lists them and links their sources). `rover-wheel.ts`, `rover-motors.ts` and `rover-body.ts` hold the shapes, and both the whole rover and the print files are made from them.
- **One number picks the motor.** A size is a number and nothing else, so each motor's shape is drawn 200 mm along from the last and `motor` slides the right one under a window (`film`, `chosen`). A number that isn't a motor leaves nothing under it, and the studio says the part has no shape.
- **It's drawn simply when it's whole.** All 43 parts with every hole would be too many solids for one design, so the whole one leaves out the bolts, the wires and the insides of the wheels. `hub/forge-rover.test.js` puts the real ones together and checks nothing overlaps, with each of the four motors. `hub/forge-rover-build.test.js` builds it in the guide's order: each part has to get to its place past what's already there, and each screw has to have plastic to bite.

Any design that has a note, says how sure it is, or has parts that say what they do says what each part does on Try it (`ui/shelf-panel.tsx`), and any design with two parts or more can be taken apart there:
- **What each part does** lists every part with its picture and its sentence. Tap one to have it lit on the bed.
- **Pull it apart** moves every part away from the middle (`apart.ts`), and wins over a run that's playing. **Put it back** undoes it.
- **Build it up** goes through the parts one at a time in the shelf's order (the design's own order for anything else), showing only the ones placed so far and saying what each is for.
- **About this model** opens the whole note, what's simplified, what's left out and the sources as links.

**Honest about what it is.** Each one's note starts with what it is and then "Simplified:". The lock is unrolled flat, so its plug slides where a real one turns. The escapement's anchor is rocked by the drive where a pendulum would rock it. `sure` is `known`, shown as "A well-known mechanism, simplified". Each has the pages its facts came from (`sources`), opened on 24 Dec 2026 when it was written.

**They really work.** `hub/forge-shelf.test.js` runs every one on the real solids: the lock opens with its key and stops with two cuts swapped, the escapement moves 24 degrees a swing, the gearbox gives 4 to 1 with no tooth touching. For the lock, a sprung part now pushes another sprung part out of its way (a key pin lifting its driver): `escape` in `running.ts` tries again ignoring parts that give, and the run still stops if anything is left overlapping.

**Printing one.** They're laid out assembled, to be watched, so the checks will say parts are floating or too close: that's true of the layout. To print one, move its parts apart on the bed first.

## Cases to print
Cases in the studio's own format, each a row under **Cases to print** in Ready-made on the front door. One so far: the box for the controller's clip-on, in `docs/clip-on-case.md`.

- **A tap opens it** as a new design of yours, on For real, and says which sizes to measure first. If the open design hasn't saved yet, it stays open and nothing changes.
- **They're data in `cases.ts`**: `make` gives the design, `measure` the sizes to measure (what each is, the guess it starts at, and how far it can go either way), and `together` where each part goes once it's built. The sizes to measure are the first ones in Named sizes.
- **They say they're untried.** `sure` is `guess` and the note says nobody has printed it. What each part does leads with "Never printed, and its sizes are guesses until you measure them", in place of the words for a thing Claude guessed at.
- **For real** lists every size to measure, typed in right there, with whether it's still the guess and how to measure it. Then the order to print in and how it goes together. What's simplified and where the facts are from are in About this model.
- **It's laid out to print**, so the checks and a 3MF are right as it is. **Assemble** on Try it shows it put together, in place of Pull it apart, and **Lay it out** goes back.
- **What the test holds** (`hub/forge-cases.test.js`, on the real solids): every part whole and flat on the bed with no supports, nothing overlapping once it's together, the boards, plugs and screen going in, and all of that again with each size to measure at both ends of its range.

## How does a real thing work?
In the Ideas sheet, so it needs `FORGE_IDEAS`.
- **Name a thing** ("a stapler"). Claude builds a working model of how it thinks the thing works inside, as a design: every part says what it does, and it's driven so that Run shows it working. It lands on the bed as a new design of yours.
- **It says how sure it is.** Claude must set `sure` to `known` (a standard, well documented mechanism) or `guess`, and write in the note what's simplified and left out; an answer without both is thrown away (`readThing`). What each part does leads with it: "A well-known mechanism, simplified" or, in orange, **"My best guess at the insides"**. Unlike the shelf, nothing was opened to check it, and About this model says so.
- **Or photograph one** (`FORGE_PHOTO`, off, record 0329; it also needs `FORGE_IDEAS`). **Security-sensitive: a photo taken in your room goes off the server to Anthropic.** It follows the circuit studio's photo check (record 0271) step for step: the photo is shrunk on the phone to 1600 pixels on its long side and shown to you; nothing leaves the phone until you tap **Send this photo**, and that tap is the yes for that one photo (the request carries `photo-yes: this-photo`, and the hub refuses one without it); only the phone's login from the hub's own page may send; the hub cleans it with `cleanJpeg` (the camera's notes, place and time are cut out), holds it in memory only, one at a time, and lets go of it the moment Jarvis takes it or the wait runs out; Jarvis sends it in one request with no tools and forgets it when the answer is in. It's never written to disk or to a log, by the hub or by Jarvis. Guest mode and a lockdown send nothing. With guests here or the hub locked it says so before you take one, and a photo the hub didn't take stays there to send again; so do the words of an ask that didn't go.
- **From a photo it can't see inside**, so whatever Claude answers, the hub sets `sure` to `guess`: a model from a photo always says "My best guess at the insides". Claude is told to describe only the object, never people, the room, screens or any writing in the picture, and never to copy text from it.
- Each photo counts against `FORGE_IDEAS_A_DAY` with every other ask.

**Not known:** no photo and no name was sent to Claude in this build. Whether its models of real things are right, or even run, is for the first few to say; the run and the checks will show one that doesn't.

## Out of the studio
For real (`ui/out-panel.tsx`), for any design with a part in it:
- **Save 3MF** or **Save STL.** The phone's worker makes the file from the design as it is, every part where it sits on the bed (`export.ts`: a 3MF with each part as its own named object in millimetres, or one binary STL), and sends it to `POST /forge/designs/:id/library`. The hub can't make it: it has no engine and never runs a design. It goes into the model library under the design's name with origin `designed`, which the library shows as Designed. Only the phone's login may send one; the hub checks it's a zip or a binary STL with a triangle in it before the library takes it. A hub that never answers is given up on after two minutes for the file and half a minute for the rest, so the buttons always come back.
- **Add to the print list** saves the 3MF, adds a line to the print list and links the model to it.
- **On the wall** saves the 3MF and puts that model on the wall's workbench (`POST /bench/show`), in the new look, turning, where the workbench's own Apart shows it in its pieces and its hand control pulls it apart if that's switched on. The wall only shows it.
- **"Show me my design"** to Jarvis (`show_studio_design`) puts the model the phone last saved from the open design on the workbench. `GET /forge/shown` says which model that is and whether the design has changed since; the hub remembers it in memory only. With no model saved, he says how to make one on the phone and shows nothing.

Tried here: the planetary gearbox saved as both kinds; the hub's own 3MF reader read back 7,388 triangles in 7 named parts, and Python's zip reader passed the package. Not tried: opening the files in Bambu Studio, or anything on the real wall.

## How it was checked in a browser
Headless Chrome with touch, 412 by 860 at two pixels a point, under the Caddyfile's own policy with the one change for the worker (a stand-in server read the policy out of the Caddyfile), on 24 Dec 2026. No real phone, no real wall and no real Claude were used.
- **From empty, by taps:** a wall hook with a screw hole that fits an M3 in 4 taps; a box with a lid that fits in 12; a pair of meshing gears that run in 5.
- **Frame rate**, drawn in software with no graphics card (so a real phone should do better), with the gearbox on the bed (7 parts, 7,388 triangles): turning the view by touch 32 a second, 28 with the processor slowed four times and 25 slowed six times; with the gearbox running, 59, 24 and 24.
- **Will it snap** (25 Dec 2026), on a hook, a shelf bracket with three screw holes and a thin plate, upright, on its side and 360 points wide: the answer came 1.4 to 2.8 seconds after Try it, and the change that would help 2 to 8 seconds after that. Slowed four times, the sum itself took 2.4 to 6.6 seconds, in the worker. The page kept drawing all the while: its longest gap between frames was 0.3 seconds, with the page slowed four times. Working out folding came later and adds about a tenth of a second to an ordinary part. Closed in the middle of a sum and then edited, a hook was drawn again in 0.1 to 0.2 seconds, three times over, and nothing from this check ran.
- **The front door, the tabs and the shelf** (30 Dec 2026): every tab with the shelf down, half way and up, the menus, guests, the hub away and nothing saved, at 412 by 839, 360 by 740, 740 by 360 and 1280 by 800, on made-up designs and a stand-in hub. The times above are from before it.
- Ideas, the shelf, naming a thing, a photo, and printing or showing it were each driven by touch against the real routes with a stand-in for Jarvis answering.
