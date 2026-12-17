# The circuit studio

A page on the phone (`hub/circuits.html`, from More, Circuit studio) to build circuits on a breadboard, run them with real numbers, program a simulated Raspberry Pi Pico in MicroPython and work through 13 lessons. Jarvis and Claude Code can read and change the open circuit, the wall can show it, and a photo of the real board can be checked against it. The studio has no switch; the photo check has one (`CIRCUITS_PHOTO_CHECK`).

Where things are:
- `hub/src/circuits/`: the pure parts (model, solver, runner, Pico engine, lessons, layouts), no DOM. `hub/src/circuits/ui/` is the Preact page, `hub/src/circuits.tsx` its entry, `hub/circuits*.css` its styles, `hub/circuits-*.test.js` its tests.
- `api/src/modules/circuits/`: saved circuits, the running frame, the numbers for Jarvis and the photo check. Its `model.ts` and `solver.ts` are byte-identical copies of the hub's.
- `jarvis/src/circuit-tools.ts` and `wiring-check.ts`; `mcp/src/circuit-tools.ts`; the `circuits` skill in `.claude/skills/circuits/`.
- The wall: `api/src/modules/wall/circuit.ts`, `hub/wall-circuit.js`, `hub/src/wall-circuit-view.tsx`.

## The model

`hub/src/circuits/model.ts` owns the circuit format (version 1), the board's geometry, the parts catalogue (17 kinds), the edit operations and the netlist the solver takes. `api/src/modules/circuits/model.ts` is a byte-identical copy (`hub/circuits-copies.test.js` checks it): change the hub's, then `cp` it over. It imports nothing and uses no DOM or Node API.

- **Limits:** 60 parts, 160 wires, 12,000 characters of code, 64 KB of JSON. The 64 KB can't be reached while the others hold (the largest valid circuit is about 55 KB); it stays as a backstop.
- **Strict, never repaired:** `readCircuit` refuses unknown keys, a field a kind doesn't take, a missing field, numbers that aren't finite, a leg off the board, two things in one hole (the sentence names the hole), a shape the footprint can't take, duplicate ids, a second Pico or motion sensor, and anything over the limits. The problem is one plain sentence.
- **Ids:** a part's id is its kind's prefix (up to four letters) plus 1 to 999 (`r1`, `led2`, `pico1`). Wires are `w1` to `w999`.
- **Code:** refused, not cleaned, if it holds any control, format, surrogate, line or paragraph separator or default-ignorable character, or U+2800, other than `\n` and `\t` (so `\r` is refused). The same classes as `api/src/unseen.ts`, carried as a regex of its own because the file can't import.
- **Turned parts:** a row part reads left to right or exactly reversed. A button may also be turned right round (`a1` at `f`N, `a2` at `f`N-2, `b1` at `e`N, `b2` at `e`N-2) and so may the Pico (`p1` at `h`N running left, `p21`..`p40` back along row `c`).
- **`footprint`:** flex puts the second leg 4 columns right, 4 rows down, left or up; rows are counted in the order `tp tn a..j bp bn`. Lead parts put each lead one hole further the same way. It doesn't look at what's already in the holes.
- **`applyOps`:** checks the circuit after every op and gives back the first problem; nothing is changed unless all pass. `add` fills fields left out from the catalogue's defaults. `connect` without a colour picks red on a plus rail, black on a minus rail, else blue. `remove` leaves wires where they were.
- **Netlist:** node 0 is ground; the other touched strips follow in the order `tp`, `tn`, `1t`..`Nt`, `1b`..`Nb`, `bp`, `bn`; the Pico's inside ground node comes after the strips. A button's two always-joined pairs are the legs facing each other across the gap, as on a real 6 mm tactile switch: `btn1.a` joins `a1`-`b1` and `btn1.b` joins `a2`-`b2`, each 1 milliohm. Pressed adds `btn1.s` from `a1` to `a2`, joining column N to column N+2 (N-2 when turned; the same legs, so the same rule). The pairing is not confirmed from a datasheet, so the lessons say to find the pair with a meter. A GPIO's element is a `v` when driven out and an `r` otherwise, under the same id.

### Part models

Diodes are SPICE `D` with IS, N, RS only; the transistor is SPICE NPN with IS, BF, BR only; the MOSFET is level 1 with VTO, KP, LAMBDA (W = L). At 27 C.

| part | values | from |
|---|---|---|
| LED red, yellow, green | Vf 2.0, 2.1, 2.2 V at 20 mA: IS 1.52e-18, 2.199e-19, 1.877e-18; N 2, 2, 2.2; RS 4, 4, 5 | typical, not confirmed: fitted to green from [1] and red from [2], yellow between the two, but neither page is in the fact sheet's opened list. The opened Vishay TLHR/TLHY/TLHG540x sheet gives 2.0 V red and 2.4 V yellow and green, typical, at 20 mA |
| LED blue, white | Vf 3.3 V at 20 mA: IS 1.084e-18, 8.922e-20; N 3.2, 3; RS 10 | typical, not confirmed: fitted to [3] and [4], which are not in the fact sheet's opened list. The opened Kingbright WP7113QBC/D (blue) and Cree C503R-WAN (white) sheets give 3.3 and 3.4 V typical at 20 mA |
| 1N4148 | IS 2.52e-9, N 1.752, RS 0.568 (0.69 V at 10 mA) | the usual SPICE model, not from a datasheet; inside [5]'s 1 V maximum at 10 mA |
| PN2222A | IS 1e-14, BF 200, BR 5 | BF is mid-way in [6]'s 100 to 300 at 150 mA; IS and BR typical |
| IRLZ44N (TO-220) | VTO 1.5, KP 11.43, LAMBDA 0.01 | [7]: threshold 1 to 2 V; KP gives its 35 milliohm at 4 V and 25 at 5 V; LAMBDA typical |
| Motor (130 size) | 7.5 ohm, 1.5 mH, 0.004546 V s/rad, inertia 2e-7 kg m2, friction 2.64e-7 N m s/rad | [8]: 800 mA stall, 70 mA and 11,500 rpm free at 6 V. At 5 V: 58 mA free, 0.67 A stall, up to speed in about 0.2 s. Inductance and inertia typical, not from a datasheet; friction is viscous only |
| GL5528 LDR | 15 kilohm at 10 lux, gamma 0.7, 1 megohm dark; `set` 0..1 is 0.01 to 1000 lux on a log scale | [9], opened: 10 to 20 kilohm at 10 lux. Its dark figure read as 0.6 megohm, which the fact sheet marks CHECK; the model's 1 megohm is the commonly quoted figure, typical, not confirmed. Gamma typical |
| Buzzer (TMB12A05) | 200 ohm (25 mA at 5 V), sounds above 3 V | [10]: at most 30 mA, works from 3 to 7 V |
| AA cell, PP3 | 0.15 ohm a cell, 1.7 ohm | AA: 150 to 300 milliohm fresh, from [11] (Wikipedia; the Energizer E91 sheet failed to open). PP3: typical, not from a datasheet |
| USB supply | 5 V behind 0.1 ohm, folding back at its own 0.5 to 3 A | typical, not from a datasheet |
| Pico | 3V3 limit 0.3 A; pins 40 ohm out, 60 kilohm pulls | 0.3 A from [12]; the rest typical for the RP2040 |
| Light strip, motion sensor | 1 mA an LED idle (the runner sets the rest); 825 ohm (4 mA), 4.7 kilohm pull-ups | typical, not from a datasheet |

### Sources

1. https://www.digikey.com/en/products/detail/kingbright/WP7113GD/1747662
2. https://www.mouser.lt/catalog/catalogusd/645/144.pdf
3. https://dtsheet.com/doc/1272252/wp7113qbc-d---kingbright
4. https://www.mouser.co.uk/new/kingbright/kingbright-wp-white-leds
5. https://www.vishay.com/docs/81857/1n4148.pdf
6. https://www.onsemi.com/pdf/datasheet/pn2222a-d.pdf
7. https://www.infineon.com/dgdl/irlz44npbf.pdf?fileId=5546d462533600a40153567217c32725
8. https://www.pololu.com/product/1117
9. https://digilent.com/reference/_media/ni:photoresistor_ds.pdf
10. https://www.electrokit.com/upload/quick/0a/0c/a15b_41037353-tds.pdf
11. https://en.wikipedia.org/wiki/AA_battery
12. https://pip-assets.raspberrypi.com/categories/610-raspberry-pi-pico/documents/RP-008307-DS-3-pico-datasheet.pdf

## The solver

`hub/src/circuits/solver.ts` turns a netlist into voltages and currents; `api/src/modules/circuits/solver.ts` is a byte-identical copy (`hub/circuits-copies.test.js`). No package, no DOM, no Node API.

- **Method:** modified nodal analysis, one unknown per node but ground plus one per coil's current, LU with partial pivoting in a fill-reducing order worked out once per circuit shape, together with the pattern of entries that can ever be non-zero (fill included); the factor and both substitutions visit only that pattern and switch to the full dense pass from the first row swap, so the answer is the dense one bit for bit. `retarget` to the same elements and wiring with new values (a pin's duty, the runner's frozen states) keeps the layout and only restamps the values; `amps` and `watts` are worked out on first read.
- **Non-linear parts** by Newton's method with SPICE's limiting (`pnjlim` on every junction, `fetlim` and `limvds` on the MOSFET). If plain Newton fails (100 iterations): Newton damped to 0.4 V a step, then gmin stepping (1e-2 S down to none in 13 stages), then source stepping (all sources from 0 to full, at most 400 tries), then one loose pass at 100 times every tolerance, reported as `path: "relaxed"`. Otherwise `did-not-settle`, in one plain sentence.
- **Time:** variable-step BDF2 (coefficients for unequal steps), with backward Euler for the first step after a discontinuity (`dc()`, `retarget`, `hold`, a recovery) and for a step more than twice the last. Before that first step a probe step of a millionth of it measures each slope just after the change, so the first error estimate is a real one. Local error comes from divided differences of every capacitor's voltage, coil's current and motor's current and speed; a step over the limit is redone smaller. Each `step()` call has 64 solves; past that the rest of the interval goes in first-order steps with error control off and the answer says `rushed: true` (the runner then splits its ticks and says "Running approximately").
- **Settled:** when a whole `step()` moved every capacitor's voltage, coil's current and motor's current and speed by at most 1e-12 of itself (plus 1e-15, or 1e-12 rad/s), the next calls return that same answer without solving and keep count of the time, up to 0.5 s. Then the owed time is stepped for real in pieces of at most 0.25 s (a piece that fails is retried in quarters down to 1/64 s), and the new frame is its own step. If the owed time still can't be stepped it is counted anyway, so `time()` never falls behind. A step whose Newton solve leaned on a node's rounding noise (a node held only by picoamp leaks) is never reused, so a floating node can't freeze at a noise value. `dc`, `retarget` and `hold` wake it at once.
- **Tolerances:** reltol 1e-6, vntol 1e-9 V, abstol 1e-13 A, on every unknown and on every device current against its linearisation (SPICE's test); any limiting vetoes convergence; step error 1e-3 of the value (plus 1e-4 V, 1e-6 A, 1e-3 rad/s floors). From the 4th iteration a node may still move by its own estimated rounding noise (at most 0.25 V) and count as settled: only nodes held by picoamp leaks get there, and their voltage means nothing.
- **Leaks and ties:** 1e-12 S from every node to ground and across every junction (diode, both BJT junctions, the MOSFET's body diode, whose reverse branch is SPICE's continuous one). A floating island is tied by 1 S at one point (a source's minus if it has one) and carries no current through it. A group of two or more nodes joined to the rest only by capacitors gets a 1 gigohm tie to ground, so `dc()` reads such a group as 0 V, and over long times it drifts there (two 100 nF in series across 5 V: mid-point 2.500 V at 1 ms, 1.515 V after 100 s).
- **A limited supply** is its voltage behind its resistance until it would give more than `limit`, then a current source of `limit`; driven backwards past 0 V, its resistance takes the extra, so it sits a few millivolts below 0 V (two supplies of 0.5 and 0.3 A in series into 1 ohm: the weaker at -20 mV) rather than any negative voltage. A motor with friction 0 is refused as a bad value.
- **Signs:** every `amps[id]` is current through the element from its first terminal to its second (`r` a to b, `d` a to k, `c`, `l`, `motor` and `v` p to n, `q` the collector current with `amps["q1.b"]` the base current, `m` drain to source); `watts` is power taken in at the terminals. So a source giving power has negative amps and negative watts, and its watts leave out what its own series resistance burns. A capacitor's amps are 0 from `dc()`. The runner and the API flip a battery's and a supply's to what it gives.
- **`held()` and `hold(held)`** read and set every capacitor's voltage, coil's current and motor's current and speed by id (the runner's PWM uses them).

**Checked against ngspice 42** (`ngspice -b`, the same `.model` cards; a limited supply as a B-source, the motor as R, L, a controlled back-EMF and a capacitor for inertia; the solver's ties as resistors). DC: `.options reltol=1e-9 abstol=1e-18 vntol=1e-13 gmin=1e-12 itl1=1000 itl2=1000`, `.op`. Transient: `.options method=gear reltol=1e-6 abstol=1e-14 vntol=1e-9 chgtol=1e-18 trtol=1 gmin=1e-12`, `.tran ... uic` from the solver's own starting state, against the solver at step error 1e-8. Stated tolerance: DC 1e-4 relative plus 1 µV or 1 nA; transient 1e-3 of the trace's largest value plus 10 µV or 0.1 µA (capacitor currents 5 times wider), with a 0.1% time skew; ngspice that only converged with looser options is compared at 10 times that (`pass-loose`). Run of 16 Dec 2026, after the review fixes:

| set | count | passed | excluded, with why |
|---|---|---|---|
| hand-picked hard cases, DC | 58 | 58 | |
| hand-picked, transient | 26 | 25 (3 loose) | 1: ngspice stopped early on the two-transistor flasher (the solver's own test checks its rate) |
| random netlists, DC (seeds 1 to 5,000) | 5,000 | 4,902 (101 at leak-held nodes, 1 loose) | 75 ngspice failed to converge (the solver solved every one); 16 ngspice's answer breaks Kirchhoff's current law; 3 ngspice breaks its own source equation; 1 ngspice moves when only its tolerances change; 3 two answers: the circuit has two operating points, and ngspice started at the solver's stays there |
| random breadboards through `netlistOf`, DC | 600 | 597 (31 leak-held) | 1 failed, 1 not a solution, 1 inconsistent, all ngspice's |
| random transients, from rest or after a change | 600 | 580 (62 loose) | 13 ngspice failed, 6 ngspice unstable; 1 (seed 200592, a group floated on 115 pF beside 1.9 mF) drifts only at the lab's step error 1e-8 and passes at 1e-6 and 1e-7 |
| random breadboard transients | 182 with storage (118 without were skipped) | 179 (18 loose) | 1 ngspice unstable; 2 unexplained, at 1.3 and 1.7 times the tolerance (seeds 300221, 300158: 0.3% and 0.2% of 8 mV and 40 mV signals), the same answer at every step size and from the solver before the review fixes |

Worst passing DC case: 0.92 of the tolerance (seed 3516, -9.97050 mV against -9.97233 mV); worst passing transient: 0.70 (seed 200059, 1.49744 V against 1.49639 V). `api/src/modules/circuits/solver-fixture.json` keeps 160 DC and 35 transient cases with ngspice's answers, so the tests don't need ngspice.

**Rerunning it.** The scripts are outside the repo, in the workspace's `solver-lab/` (generator `gen.mjs`, deck writer `deck.mjs`, comparer `compare.mjs`, Kirchhoff check `residual.mjs`, `README.md`), because `host/lab-ai.sh kits` treats every folder in `lab/kits/` as a skill kit and refuses one without a `kit.conf`. With ngspice 42 on the path: `cd api && npx tsc`, then in `solver-lab/`: `./all.sh` (all of the above, two ngspice at a time, about 50 minutes on 2 cores), `node recheck.mjs dc- board-`, `node sum.mjs dc-` (and `board-`, `tran-`, `boardtran-`), and `node fixture.mjs <repo>/api/src/modules/circuits/solver-fixture.json` to rebuild the fixture.

## Saved circuits and the API

`api/src/modules/circuits/`: `store.ts` (the file), `live.ts` (the running frame), `routes.ts` (mounted at `/circuits`), `explain.ts` (the open circuit and its numbers), `photo.ts` and `photo-routes.ts` (the photo check, below), `privacy.ts`. No switch.

- **The file** is `api/data/circuits.json` (`/data/circuits.json` in the container, mode 600, git-ignored): `{ circuits, open, lessons }`. Each circuit is `{ id (8 hex), name, rev, changed, by: "phone" | "jarvis" | "claude", circuit }`. It is written whole and atomically (`saveAtomically`), one change at a time.
- **Limits:** 30 circuits, names 1 to 40 plain characters starting with a letter or digit (the parts drawer's rule), each circuit as `model.ts` allows, the file 2 MB, 40 lesson ids of 1 to 32 `a-z 0-9 -`.
- **If the file can't be read** or isn't exactly the right shape (an unknown key, a circuit the model refuses, a repeated id, `open` naming nothing, over a limit), the studio shows no saved circuits and every change is refused with a 409 that says so, rather than writing over it, until the file is fixed or removed. One warning is logged.
- **If the disk is full** (the save throws), the change is not kept: memory stays as the last saved state, the route answers 500 "The saved circuits couldn't be saved", and a warning is logged with the step's name only. The phone keeps its own copy and saves again.
- **Saving is optimistic:** `PUT /circuits/:id` sends the `rev` it read. If the stored rev differs (Jarvis changed it meanwhile) it gets a 409 with `current: { rev, name, circuit, by }` and nothing changes. Every successful save or change adds 1 to `rev`.
- **Memory only:** the phone's running frame (`PUT /circuits/live`) is never written to disk. It is forgotten after 10 seconds or a restart, and shown only while its circuit is the open one. A frame is numbers, ids and fixed states only (no free text), at most 24 KB.
- **Logs** hold the step, id, rev, counts and the code's length: never a name or code. The polled routes (`/live`, `/open`) log only warnings.
- Saved circuits are on "What the hub knows about me" (`circuits`, `privacy.ts`); Forget empties `circuits.json`. Every reply is `cache-control: no-store`.

"Login" below is a session from `POST /auth/login` (or, with `LOGIN_SESSIONS` off, the `hub_token` cookie). "Hub token" is `API_TOKEN` sent as a Bearer token; "Jarvis" is his own `JARVIS_API_TOKEN`.

| Route | Who | Body limit | What |
|---|---|---|---|
| `GET /circuits` | login, hub token | | summaries (`id, name, rev, changed, by, parts, wires`), `open`, `lessons`, `most` |
| `GET /circuits/:id` | login, hub token | | one saved circuit, whole |
| `POST /circuits` `{ name, circuit }` | login only | 80 KB | 201 `{ circuit: summary, rev }` |
| `PUT /circuits/:id` `{ rev, name?, circuit? }` | login only | 80 KB | `{ circuit: summary, rev }`, or 409 with `current` when stale |
| `POST /circuits/:id/copy` | login only | 1 KB | 201, named "Copy of ..." (then " 2", " 3") |
| `DELETE /circuits/:id` | login only | 1 KB | the list again; `open` is cleared if it was that one |
| `PUT /circuits/open` `{ id \| null }` | login only | 1 KB | which circuit is open on the phone |
| `GET /circuits/open` | login, hub token, Jarvis | | `{ open, numbers, problem? }`: the open circuit for a model to read and its numbers (below); what `get_circuit` gives |
| `PUT /circuits/lessons` `{ done }` | login only | 4 KB | the lessons finished |
| `PUT /circuits/live` (a frame) | login only | 32 KB | `{ rev }`: that circuit's stored rev, or null if it's gone |
| `GET /circuits/live` | login, hub token, Jarvis | | `{ open: { id, name, rev, circuit } \| null, frame \| null }`. Not the wall's token: the wall reads `GET /wall/pages/circuit`, which gives nothing in guest mode |
| `POST /circuits/:id/ops` `{ ops }` (1 to 20) | login, hub token, Jarvis | 16 KB | `{ circuit: summary, rev, made, changed }`; a refused change is a 400 with the model's sentence and nothing changes |
| `/circuits/photo-check...` | see "Is my wiring right?" | | |

**Who writes what.** `by` can't be chosen by the caller: the editor's routes write `phone`; `/ops` writes `jarvis` for Jarvis's token, `claude` for the hub token and `phone` for a login. `changed` is a list of fixed phrases the API builds from the checked result ("added a 330 ohm resistor (r2) from c1 to c4", "set r1 to 4.7 kilohms", "replaced the code (214 characters)"), never the caller's text. A `code` op is refused whole with a 403 for every caller but a login, and saving, copying, removing and opening are for a login alone (403 for the hub token), so a circuit's name and code are written only through a login. A login is not only the phone: `POST /auth/login` with `API_TOKEN` makes one, so anything holding the hub's master token can log in and do all of this as Phil. Jarvis's token, the wall's and the hub token can't write a name or code; Claude Code and its MCP server don't log in. On that footing Jarvis reading a name or code back with `get_circuit` doesn't count as outside text. The single master token is the hub's, not something these routes can fix.
