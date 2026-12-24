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

- A part whose shape and sizes haven't changed is kept from one build to the next (`keyOf`), and its mesh isn't sent again, so moving a part costs nothing.
- A part that comes out as nothing, doesn't close up or would take the design past 240,000 triangles is left out and named; the rest still draw.
- `outlines.ts` makes the gear, rack, ratchet and cam outlines and the block letters; `pose.ts` is the 4 by 4 maths. Neither imports anything.

## The editor on the phone
`hub/forge.html` loads `dist/forge.js` (`hub/src/forge.tsx`, then `hub/src/forge/ui/studio.tsx`). The tile is on More under Your things; `forge.html?from=app&open=<id>` opens one design.

- **The bed** is the A1's, 256 mm square with a line every 10 mm and its full height drawn faintly, at real size. One finger on empty space (or on a part that isn't picked) turns the view, two fingers zoom and slide it, and the frame button fits everything in.
- **Add** a shape from the tray: it lands in the middle of the bed, or beside what's there, never on top of it.
- **Pick** a part with a tap. **Drag** it to move it across the bed; it snaps to other parts' faces, then their middles, then the bed's middle (within 7 px, and only to parts within 60 mm), and otherwise to whole millimetres. The yellow handle above it lifts it, snapping to the bed and to the tops of things.
- **Pull a face**: the white handles change the one size behind that face in half millimetres, keeping the opposite face still. A size that's a named size changes the named size, so everything worked out from it follows; a size that's a sum says which sizes to change instead. A turned part, or a shape made of several, has only the lift handle.
- **Type a size**: every number in the sheet under a picked part is a button; a number or a sum of sizes goes in.
- **Cut out** and **Join** wait for a second part to be tapped. **Hollow** turns a plain box or cylinder into a shell with `wall` thick walls and names its sizes; **Lid that fits** then makes a lid with a lip that leaves `gap` all round, upside down beside it so it prints flat. **Draw it** opens an outline as corners on a grid: tap to add one, drag to move one.
- **Undo** and **Redo** (100 steps, one for a whole drag), **autosave** 800 ms after the last change, the **saved list** under the design's name, and **Sizes** and **Parts** in the ⋯ menu. All from `hub/src/studio/` as `docs/studios.md` says.
- Outline sketching by finger is in, as corners on a 1 mm grid; freehand tracing isn't.

How it's put together: `store.ts` is pure (every change is `applied`, through `applyOps`); `camera.ts`, `pick.ts`, `snap.ts`, `handles.ts` and `makers.ts` are pure maths with no DOM; `view3d.ts` is the one file that imports `three` and only draws; `ui/stage.tsx` owns the canvas and the gestures and does its own picking against the meshes the worker sent, so nothing is hit-tested by DOM node. The canvas's `data-spots` (where each part and handle is on screen) is only for driving it in a browser. Later pieces plug in through `panels` and `sheets` in `ui/studio.tsx`.

The policy: `(forge_engine)` in `caddy/Caddyfile` adds `'wasm-unsafe-eval'` for `/dist/forge-worker.js` only (record 0327); `forge.html` keeps the hub's own policy.

## Does it work?
The checks run in the worker 350 ms after the last change (`hub/src/forge/checking.ts`, `checkDesign`), on the real solids. Each answers **fine**, **a problem** or **can't tell**, in one plain sentence, and Show me lights the place on the model. The chip in the top bar counts the problems and can't-tells. Nothing here is a slicer, and no slicer runs on the server.

**Will it print**
- *Fits the bed*: everything inside 256 by 256 by 256 mm, and nothing below z 0.
- *A flat face to sit on*: a part on the bed must touch it on at least 12 mm² and 3% of its own shadow. A ball fails.
- *Overhangs past 45 degrees*: the area of faces that point down more than 45 degrees and aren't on the bed. Under 8 mm² is ignored, up to 60 mm² is a can't-tell ("may bridge, or may droop"), more is a problem. Bambu's own sheet for PLA Basic says 55 degrees; 45 is the cautious line the brief asked for.
- *Walls thinner than two nozzle widths* (0.8 mm): five slices across the part's height and five across its width, each shrunk by 0.39 mm and grown back with sharp corners; what's lost is thinner than 0.8 mm. Under 1.5 mm² in a slice is let go, so a wedge's edge or a gear's tooth tip isn't called a wall.
- *Loose pieces*: a part off the bed that touches nothing that's on it, and a part that's in separate pieces with one of them off the bed.

**Will it fit**
- *Overlap*: two parts sharing more than 0.5 mm³ would print as one piece.
- *Clearance*: parts joined by a joint that turns or slides, or by a gear link, need at least `gap` between them (measured with Manifold's `minGap`).
- *Holes against real screws*: every cylinder cut out of a part is a hole. A hole within a screw's close to loose clearance sizes is fine and says which screw; the size drilled for a thread in metal is a can't-tell (a printed hole may not hold a thread); anything else says which screw rattles and which won't pass. The Screw hole button on a picked part cuts the normal clearance hole for M2 to M5 through the face that's tapped.
- *The Pico*: four small holes 11.4 by 47 mm apart are recognised as its mounting holes, and a box-shaped pocket within 4 mm of 51 by 21 mm is held to the Pico's size plus 0.25 mm each side, the clearance the repo's own case files use (`hub/circuits/boards/cases/*.scad`: `board_length = 51`, `board_width = 21`, `clearance = 0.25`). The sensor breakouts have no sizes in the repo (their cases hold them by a window, and the boards differ by maker), so nothing is checked against them.

**Will it stand**: for each group of parts that touch, where its weight sits (the middle of its volume, as if solid) against the hull of where it touches the bed. Outside is a problem; within 1.5 mm of the edge is a can't-tell.

**How long and how much**: said as a rough figure, never judged. Plastic used is the surface times two 0.42 mm walls plus 15% of the rest; grams from PLA at 1.24 g/cm³; length from 1.75 mm filament; time from 7 mm³ a second plus 6 seconds a layer at 0.2 mm. The 7 and the 6 are a rule of thumb, not from a source, which is why it says it could be out by half.

**Sources**, each opened on 24 Dec 2026 and held in `hub/src/forge/screws.ts` (`sources`):
- Clearance holes for metric machine screws (close, normal, loose): Machinery's Handbook, 31st edition, table 7, https://online.flippingbook.com/view/954046886/360, which agrees with ISO 273, https://www.iso.org/standard/4183.html.
- Tapping drill sizes: Accu, https://accu-components.com/au/p/117-iso-metric-thread-dimensions.
- The Pico's size and holes: Raspberry Pi's product brief, https://datasheets.raspberrypi.com/pico/pico-product-brief.pdf.
- The A1's bed, nozzle and filament: Bambu Lab's specification, https://cdn.shopify.com/s/files/1/0635/8247/0318/files/A1_Spec_EN_1.pdf.
- PLA's density and its overhang figure: Bambu's PLA Basic data sheet, https://cdn.shopify.com/s/files/1/0380/5149/files/Bambu_PLA_Basic_Technical_Data_Sheet.pdf (one copy of the sheet says 1.24 g/cm³, a newer table 1.26).

Couldn't confirm: how small a printed hole comes out on the A1, so the checks compare the hole as drawn; and any average print speed.

The phone hands what it found to the hub (`PUT /forge/designs/:id/checks { rev, checks }`, the login only, held in memory for that version) so Jarvis and Claude Code can read it from `GET /forge/open`. `checks: null` there means the phone hasn't checked this version.

## Machines
Parts that move, worked out from shape alone. Nothing here falls, bounces or has weight: that's the robotics studio's.

- **A joint** (`joints`) moves one part on another, or on the bed (`on: null`): `turn` about an axis through a point, `slide` along an axis, or `fixed`. A part has at most one joint, and joints can't go round in a circle. `min` and `max` are its limits, in degrees or millimetres. A part rides on whatever its joint sits on, so a planet gear goes round with its carrier.
- **A link** (`links`) ties joints together. `ratio` sets one joint from another (`to = ratio * (from - frame)`): gears, a rack, a planet measured from its carrier. `rod` keeps two points a fixed distance apart by solving one joint, and can carry a part drawn between them: a crank and slider, a four-bar linkage.
- **The drive** (`drive`) is up to six steps, each a joint taken from one value to another by hand or by a motor at so many turns a minute; `back` plays it there and back. `ends: "stops"` says the design is meant to stop part way (a ratchet jamming, a lock that won't turn), so stopping is what counts as working.
- **A spring** (`spring: "less" | "more"`) pushes a joint that way until something is in its way, and gives when it's pushed: a cam's follower, a pawl, a lock's pins. **`free: true`** is a part that only moves when it's pushed, either way, or one way only with a spring direction set.

**Running it** (`running.ts`, in the worker; `motion.ts` is the pure maths). The drive is cut into steps of 3 degrees or 1 mm (at most 480). At each step the driven joint is set, the links are followed, then every free and sprung part settles by contact: the real solids are placed and intersected, and a part moves until it just clears. Then every pair with a moving part is intersected; anything sharing more than 0.03 mm³ **stops it there**, and the run bar says which two parts and Show me lights the place. Parts already overlapping before it starts stop it at the first step. A part can only be pushed gently, 0.8 mm or 6 degrees a step: if it would need more, it's jammed, which is how a ratchet's pawl and a lock's pin hold. The whole run is worked out once (the tape) and then played; scrubbing is free.

**On the phone**
- The **Machines** chip in the tray has seven ready-made ones, each put on the bed working, in ordinary parts: a pair of gears, a gear and rack, a hinge and a slider that print in place, a crank and slider, a cam and follower, and a ratchet and pawl.
- A picked gear has **Mesh with…**: tap another gear or a rack and it's moved to the right distance, turned so the teeth interlock, jointed, linked by its teeth count and driven. Any part has **Make it move**: turn or slide, about x, y or z, then tap the part it moves on, or empty space for the bed.
- The **run bar** has Run, a slider to scrub, and the gear ratio and speeds in plain words ("For each turn of Small gear, Big gear turns half a turn the other way. At 30 turns a minute, Big gear does 15."). The Machines sheet lists what moves, and drives any joint by hand or by a motor.
- **Printed in place**: the `gap` setting is the clearance. The ready-made hinge, slider, crank, cam and ratchet are written in sums of `gap`, so changing it changes them all, and the checks hold every pair of parts that move against each other to it. A part resting within `gap` of the part under it counts as held, not floating, and its underside isn't called an overhang. Gear teeth only need 0.08 mm of play, since gears are usually printed apart.

Gears are involute, 20 degree pressure angle, with backlash of 0.05 mm plus 5% of the module (`outlines.ts`). `hub/forge-machines.test.js` runs every ready-made machine on the real solids.

## Saved designs and the API
`api/src/modules/forge/` (`store.ts`, `routes.ts`, `explain.ts`, `privacy.ts`), at `/forge`. No switch.

- **The file** is `api/data/forge.json` (`/data/forge.json` in the container, mode 600, git-ignored): `{ designs, open }`, up to 40 designs, each `{ id (8 hex), name, rev, changed, by: "phone" | "jarvis" | "claude", design }`. A file that can't be read shows as empty and refuses every write until it's fixed.
- `GET /forge/designs` lists them (`{ designs: [{ id, name, rev, changed, by, parts, joints }], open, most }`), `GET /forge/designs/:id` reads one: a login or the hub's token.
- `POST /forge/designs`, `PUT /forge/designs/:id` (with the `rev` it was read at; a stale one answers 409 with the current one), `POST /forge/designs/:id/copy`, `DELETE /forge/designs/:id` and `PUT /forge/open`: the phone's login only.
- `POST /forge/designs/:id/ops` `{ ops }`: 1 to 12 changes, for a login, the hub's token (Claude Code) or Jarvis; it answers the sentences.
- `GET /forge/open`: the open design for a login, the hub's token or Jarvis. For anything but a login, what each part does and the design's note are left out, since those are free words.
- Saved designs are on "What the hub knows about me" (`forge`, "Your saved designs"). Every reply is `cache-control: no-store`. Logs hold ids and counts, never a name.

## Ideas from Claude
Off unless `FORGE_IDEAS=on` (record 0328). Off, every `/forge/ideas` route is a 404, `/system/features` has no `forgeIdeas`, and the studio shows no sign of it.

**On the phone** (⋯, Ideas from Claude; also a button on an empty design):
- **Four ideas.** Type what you want to make. Claude answers with four takes, each a whole design in the studio's format with a name and a sentence on what makes it different. They're drawn side by side, turning, by the same engine as everything else.
- **They branch.** Open puts a take on the bed as a new design of yours. Four more asks for four grown from that take. The takes are kept as a tree (`api/data/forge-ideas.json`, one tree, 60 takes at most): the chips along the top walk back up it, and a take that's been grown says "Its four".
- **Change the open design.** With a saved design open, type "make that 5 mm thicker". Claude answers with up to 12 ops; the phone applies them one at a time through `applyOps`, lists what each did in the hub's own words, and Undo takes them back.

**Who asks Claude.** Not the hub: it has no Claude key. `ideas.ts` is a desk holding one request at a time. Jarvis long-polls `GET /forge/ideas/next` with his own token, sends one Messages request (`claude-opus-5-5`, no tools, up to 24,000 tokens out, five minutes, tried again once on a busy answer), and posts the answer to `POST /forge/ideas/:id/answer`. A request nobody takes in 90 seconds fails as "Jarvis isn't running"; one taken and not answered in seven minutes fails as too slow.

**What goes to Anthropic:** the words typed, and for a grown take or a change, the design with every part's `does` and the design's `note` blanked. Part names go. Nothing else about the hub does.

**What comes back is data.** `readTakes` wants exactly four `{ name, why, design }` and puts each design through `readDesign`; `readChange` wants `{ ops }`, reads them with `readOps`, refuses the `does` and `note` ops, and tries them on the design it was asked about; `readThing` wants `{ name, design }` with `sure` as `known` or `guess` and a `note`. One wrong key anywhere and the whole answer is thrown away, with the reader's sentence as the reason. Nothing Claude writes is ever run, and the only text of Claude's that reaches the screen is names, `why`, `does` and `note`, each held to a plain character set and a length.

**Limits.** Only the phone's login, from the hub's own page, asks; guest mode or a lockdown asks nothing; a request already waiting isn't handed to Jarvis and ends unsent, usually as "Jarvis isn't running" when its 90 seconds are up. `FORGE_IDEAS_A_DAY` (20) caps all asks together; the count is in memory, so restarting the API starts the day's count again. Jarvis's log line (`forge-ideas`) has the kind, the time, tokens and the cost estimate, never the words or the design, and the spend watcher counts it.

**Not known:** nothing in this build called Claude, so how good the takes are, how often an answer fails the strict reader, and what an ask costs are for the first real ones to say. The format guide Claude is given (`jarvis/src/forge-format.ts`) has two example designs that are tested against the reader and the engine.

## Tools for Jarvis and Claude Code
`get_studio_design` reads `GET /forge/open`: the open design without `does` or `note`, and the phone's last check results or `null`. `change_studio_design` sends 1 to 12 ops to `POST /forge/designs/:id/ops`. Both are there whether or not `FORGE_IDEAS` is on, since neither calls Claude. Claude Code asks before each change (`.claude/settings.json`). Jarvis changes the open design without a yes only when the words are Phil's own in that chat; after a web page, mail or another tool's text has come in, he asks first, and the question is built from the op names and ids, never from text in the design.

## Take things apart
A shelf of real mechanisms (⋯, Take things apart; also a button on an empty design), each a design in the studio's own format built from its ordinary parts (`shelf.ts`). Opening one puts it on the bed as a design of yours, so everything else works on it: Run, the checks, editing, saving.

| On the shelf | What running it shows |
|---|---|
| Pin tumbler lock | the key lifts each pin to the line where plug and housing meet, and only then does the plug move |
| Clock escapement | the wheel gets through exactly one tooth for each full swing of the anchor |
| Planetary gearbox | 12 teeth on the sun, 36 on a ring held still: the carrier turns once for four turns in |
| Ratchet spanner | clicks round one way, locks the other |
| Camshaft and valve | the lobe's nose pushes the valve open and its spring shuts it |

The list is a pick. Not made, and said so on the shelf: a differential (no bevel gears yet), a ballpoint click and a retractable pencil (no cam cut round a cylinder), a zip (nothing here bends).

Any design that has a note, says how sure it is, or has parts that say what they do gets the **about bar** over the bed (`ui/shelf-panel.tsx`):
- **Tap a part** and the bar says its name and what it does.
- **Pull it apart** moves every part away from the middle (`apart.ts`), and wins over a run that's playing. **Put it back** undoes it.
- **Build it up** goes through the parts one at a time in the shelf's order (the design's own order for anything else), showing only the ones placed so far and saying what each is for.
- **More** opens the whole note, what's simplified, what's left out, the sources as links, and every part's sentence.

**Honest about what it is.** Each one's note starts with what it is and then "Simplified:". The lock is unrolled flat, so its plug slides where a real one turns. The escapement's anchor is rocked by the drive where a pendulum would rock it. `sure` is `known`, shown as "A well-known mechanism, simplified". Each has the pages its facts came from (`sources`), opened on 24 Dec 2026 when it was written.

**They really work.** `hub/forge-shelf.test.js` runs every one on the real solids: the lock opens with its key and stops with two cuts swapped, the escapement moves 24 degrees a swing, the gearbox gives 4 to 1 with no tooth touching. For the lock, a sprung part now pushes another sprung part out of its way (a key pin lifting its driver): `escape` in `running.ts` tries again ignoring parts that give, and the run still stops if anything is left overlapping.

**Printing one.** They're laid out assembled, to be watched, so the checks will say parts are floating or too close: that's true of the layout. To print one, move its parts apart on the bed first.

## How does a real thing work?
In the Ideas sheet, so it needs `FORGE_IDEAS`.
- **Name a thing** ("a stapler"). Claude builds a working model of how it thinks the thing works inside, as a design: every part says what it does, and it's driven so that Run shows it working. It lands on the bed as a new design of yours.
- **It says how sure it is.** Claude must set `sure` to `known` (a standard, well documented mechanism) or `guess`, and write in the note what's simplified and left out; an answer without both is thrown away (`readThing`). The about bar leads with it: "A well-known mechanism, simplified" or, in orange, **"My best guess at the insides"**. Unlike the shelf, nothing was opened to check it, and More says so.
- **Or photograph one** (`FORGE_PHOTO`, off, record 0329; it also needs `FORGE_IDEAS`). **Security-sensitive: a photo taken in your room goes off the server to Anthropic.** It follows the circuit studio's photo check (record 0271) step for step: the photo is shrunk on the phone to 1600 pixels on its long side and shown to you; nothing leaves the phone until you tap **Send this photo**, and that tap is the yes for that one photo (the request carries `photo-yes: this-photo`, and the hub refuses one without it); only the phone's login from the hub's own page may send; the hub cleans it with `cleanJpeg` (the camera's notes, place and time are cut out), holds it in memory only, one at a time, and lets go of it the moment Jarvis takes it or the wait runs out; Jarvis sends it in one request with no tools and forgets it when the answer is in. It's never written to disk or to a log, by the hub or by Jarvis. Guest mode and a lockdown send nothing.
- **From a photo it can't see inside**, so whatever Claude answers, the hub sets `sure` to `guess`: a model from a photo always says "My best guess at the insides". Claude is told to describe only the object, never people, the room, screens or any writing in the picture, and never to copy text from it.
- Each photo counts against `FORGE_IDEAS_A_DAY` with every other ask.

**Not known:** no photo and no name was sent to Claude in this build. Whether its models of real things are right, or even run, is for the first few to say; the run and the checks will show one that doesn't.

## Out of the studio
⋯, **Print it or show it** (`ui/out-panel.tsx`), for any design with a part in it:
- **Save as 3MF** or **Save as STL.** The phone's worker makes the file from the design as it is, every part where it sits on the bed (`export.ts`: a 3MF with each part as its own named object in millimetres, or one binary STL), and sends it to `POST /forge/designs/:id/library`. The hub can't make it: it has no engine and never runs a design. It goes into the model library under the design's name with origin `designed`, which the library shows as Designed. Only the phone's login may send one; the hub checks it's a zip or a binary STL with a triangle in it before the library takes it.
- **Add to the print list** saves the 3MF, adds a line to the print list and links the model to it.
- **Show it on the wall** saves the 3MF and puts that model on the wall's workbench (`POST /bench/show`), in the new look, turning, where the workbench's own Apart shows it in its pieces and its hand control pulls it apart if that's switched on. The wall only shows it.
- **"Show me my design"** to Jarvis (`show_studio_design`) puts the model the phone last saved from the open design on the workbench. `GET /forge/shown` says which model that is and whether the design has changed since; the hub remembers it in memory only. With no model saved, he says how to make one on the phone and shows nothing.

Tried here: the planetary gearbox saved as both kinds; the hub's own 3MF reader read back 7,388 triangles in 7 named parts, and Python's zip reader passed the package. Not tried: opening the files in Bambu Studio, or anything on the real wall.

## How it was checked in a browser
Headless Chrome with touch, 412 by 860 at two pixels a point, under the Caddyfile's own policy with the one change for the worker (a stand-in server read the policy out of the Caddyfile), on 24 Dec 2026. No real phone, no real wall and no real Claude were used.
- **From empty, by taps:** a wall hook with a screw hole that fits an M3 in 4 taps; a box with a lid that fits in 12; a pair of meshing gears that run in 5.
- **Frame rate**, drawn in software with no graphics card (so a real phone should do better), with the gearbox on the bed (7 parts, 7,388 triangles): turning the view by touch 32 a second, 28 with the processor slowed four times and 25 slowed six times; with the gearbox running, 59, 24 and 24.
- Ideas, the shelf, naming a thing, a photo, and Print it or show it were each driven by touch against the real routes with a stand-in for Jarvis answering.
