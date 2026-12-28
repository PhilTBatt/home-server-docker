---
paths:
  - "hub/circuits/boards/part_wheels.py"
  - "hub/circuits/boards/part_sweep.py"
  - "hub/circuits/boards/drive_mix.py"
  - "hub/drive-robot.test.js"
  - "docs/drive-robot.md"
  - "hub/circuits/boards/part_trolley.py"
  - "hub/drive-trolley.test.js"
  - "docs/drive-trolley.md"
---

# The robot in drive mode

- What it does, the wiring and the measurements are in `docs/drive-robot.md`. The parts are `wheels` and `sweep` (`gadgetParts` in `pico.ts`), of kind `robot`. Change a `.py`, then its copy in both `board-files.ts`.
- **The wheels are moved by `Wheels.tick` and nothing else**, a `machine.Timer` with `hard=True`, because `link.ask` can hold the program up for seconds, and one long job in C (a sum, a step of a TLS handshake) shuts ordinary timers out until it ends. It runs with memory locked: whole numbers only, no floats, no lists, tuples, strings or f-strings made, nothing that can raise. An exception there ends the timer for good (`mind` notices within 200 ms, stops the wheels and starts it again).
- **One timer does the wheels and then the sweep** (`self.sweep.tick()` at the end of `Wheels.tick`). With one each, their offset is chance and lasts until a restart, and a wheels' tick that lands on an echo hides it or makes a wall look further off. Never give the sweep a timer of its own.
- `clear` starts at 0 and goes back to 0 when the sweep parks: no going forwards until the way has been looked at. `near` (what a report calls `near`) is only set by something heard. An echo that's lost keeps the last one for `LOST` pings.
- Speeds are thousandths, -1000 to 1000. The main loop hands the timer one new tuple (`plan`) in one assignment, so it never sees half an order. A new field an order needs goes in that tuple.
- What the timer writes and the main loop reads as a set (`gone`) is copied again if `beats` moved meanwhile, or one wheel is a tick ahead of another and the map gains a bend that never happened.
- `heard` is the whole of "may it move": set only by `obey` with an order that passed `planned`, cleared by the timer after `STOP_MS`. Never set it anywhere else. A refusal, an odd shape and a late answer all clear it.
- `kind` and `ways` (how many wheels, and which way each is turned) change only while every wheel is at 0, in `add`. The pulse is made from those two, never from the new order's, or a change of wheels throws one the other way at speed.
- `drive_mix.ramp` moves every wheel by the same share of what it has left, so three wheels don't twist the robot as they start. It's called from the timer, so it stays whole numbers.
- `WHEEL_MM`, `MIDDLE_MM`, `AT`, the ramp's times and how far the sweep turns are built into the printed rover (`hub/src/forge/rover-body.ts`, `docs/printed-robot.md`): `hub/forge-rover.test.js` or `hub/forge-rover-guide.test.js` fails if one changes here alone.
- The part's own watchdog is 1 s, fed by the timer, and only while the main loop has been round in the last 90 s (`rest`, before an update, gives it 15 minutes). PWM carries on by itself when a chip locks up, so this is what ends a pulse. Don't lengthen it, and don't feed it from anywhere that could run with the timer dead.
- `mine["sweep"]` is how the two parts meet: the wheels read `clear` (0 to 1000, how much of forwards is allowed), write `on`, call `tick()`, and `take()` the echoes. A robot without it drives.
- PIO would give a pulse only when the timer asks, but the simulated Pico runs PIO on the wall clock, so nothing about it could be read off the pins. That's why this is PWM.
- `hub/drive-robot.test.js` reads pulses off the simulated pins, with the real `gadget_main.py` and link. `DRIVE_SAY=yes` prints the measured stops. A new way to stop gets a test that reads the pins, never the program's own word.
- **The trolley (`part_trolley.py`, `docs/drive-trolley.md`) is `Wheels` with another motor**: it overrides `fit`, `hold`, `put`, `off`, `read`, `add` and `why`, and takes everything about when it may move from `Wheels`. A change to `obey`, `tick` or `mind` is a change to both, so run both tests. It never makes the wheels' own pins (`fit` is its own), and it's offered to a robot only: a test board's other parts use its pins.
- Its steps are made in `turnover`, a hard timer of its own at 400 a second, and the ends are read there, before the step: never move the reading to the 20 ms tick or the main loop. It makes no step without `Wheels.tick` having set `now`, and none towards an end that's touched. The same rules as the wheels' timer: whole numbers, nothing made, nothing that can raise.
- An end blocks the way the motor was turning when it was met (`stops` and `known` are the motor's way, after `ways`), whichever wire said so, so swapped wires still stop it and a flip in the menu can't send it into the block. Met again within `LEAVING` steps, it blocks the same way as last time: that's a contact that chatters as the trolley sets off.
- It reports an end as `near`, because the hub, the screens and the 3DS all know that word and refuse a new one.
