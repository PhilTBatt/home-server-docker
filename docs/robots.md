# The Robotics studio

A place on the phone to build a robot from parts, drop it under gravity, give it a brain, breed better ones and then build the best one for real. It's the hub's third studio, built on the same shared pieces as the Circuit and PC studios (`docs/studios.md`). It has no switch.

Everything in it is a simulation, and says so. The motors are held to real hobby parts' datasheet figures, so what walks on screen is something a desk could plausibly hold, but nothing here is a promise that it will.

## Where it is
- **Phone**: More, then Robotics studio under Your things. `robots.html?from=app&open=<id>` opens one saved robot (an id it doesn't know opens the studio as usual).
- **Wall**: "show me the robots" opens Robot evolution, the family tree of a run growing a generation at a time. The studio's ⋯ menu has On the wall.
- **Jarvis and Claude Code**: `get_robot`, `get_robot_run`, `start_robot_run`, `stop_robot_run`, and for Jarvis `show_robot_run`.

## A robot
A robot is one small JSON object, version 1, in millimetres, grams and degrees, with x forwards, y up and z to its right (`hub/src/robots/model.ts`). It's read strictly: anything of the wrong shape is refused with a sentence saying which part and why, never half-read.
- **Parts**: plate, beam, foot, wheel, ball, weight, a model from the model library, a Pico, a battery pack, and three sensors (tilt, distance, touch). Up to 40.
- **Joints**: fixed, a free hinge, a servo, a turning motor, or resting on (a ball in a tray). Up to 12 motors. Parts joined fixed are one rigid body.
- **A brain**: a pattern, a small neural net, or your own MicroPython.
- Printed parts get their mass from their volume and PLA's density at 45% of solid (walls and infill together; a guess, and it says so). Bought parts have their own mass: a datasheet's where one was opened, a marked guess where not.

Four starters: a four-legger (the one evolution learnt to walk first), a two-wheeler, a crawler and an arm. Or start from empty.

### The motors
From each part's own sheet, opened on 24 Dec 2026. The page links every one under For real.

| Motor | Mass | Stall torque | Speed | Stall current |
|---|---|---|---|---|
| SG90 micro servo | 9 g | 1.8 kgf·cm at 4.8 V | 0.1 s per 60° | not on the sheet |
| MG90S metal-gear servo | 13.4 g | 1.8 kgf·cm at 4.8 V | 0.1 s per 60° | 700 mA |
| FS90R turning servo | 9 g | 1.3 kgf·cm at 4.8 V | 110 turns a minute | 550 mA |
| TT gearbox motor | 30.6 g | 0.8 kgf·cm at 6 V | 200 turns a minute | 1.5 A |

A simulated servo gets 70% of its stall torque and a turning motor 90%, and never moves faster than its sheet says. Why is in the decision record "How a simulated servo is kept no stronger than a real one": the physics engine's own limit let motors pull harder than they were set to.

## The tabs
- **Build**: tap a part, then a pad on it, to add another there; mirrored parts are added in pairs. Set a joint's range, a part's size, a weight. Press play to drop it under gravity, drive each motor by hand with a slider, slow it down, leave a trail. Undo, redo, autosave and the saved list are the shared studio's.
- **Brain**: a pattern (one wave a motor), a net, or MicroPython that runs on the Circuit studio's simulated Pico with the robot's servos and sensors as its pins.
- **Evolve**: breed the brain (and the body's proportions, if ticked) towards a goal. A few generations run in the page; a long run goes to the server. The family tree shows every robot that beat its branch's best. Tap one to replay it, stop its branch, split a new branch from it, or fork it into a new line with a different goal. Lines are named and kept, and two lines' bests can race.
- **Challenges**: seven, each with its rules and a board of your tries and the evolver's. The top three can go to the print list. A design's strength is an estimate with a range, from PLA's sheet figures, and says what it leaves out.
- **For real**: the parts list, the printed parts sent to the model library as STL, the wiring as a pin table, the brain as MicroPython, how to put it together and centre the servos, what the simulator leaves out, what to try when it walks worse than on screen, and how to keep it safe.

### Goals
Go far, go fast, climb a step, stay up when pushed, turn to a target, carry a weight, use the least energy. Each is a score worked out from one simulated run (`hub/src/robots/goals.ts`), and the Evolve tab says in words what the score is.

### Same seed, same answer
A run is its robot, its settings and a seed, and nothing else decides what it finds: the page shows the seed, and running it again gives the same tree. That holds for one version of the physics engine and of the numbers in `tuning`; changing either may change what a seed gives.

## Runs on the server
A long run goes to the `robots` container (the decision record "Evolution runs in a container of its own" says why). It only runs when you, Jarvis or Claude Code start one. It stops at the generation or the time you gave, one run at a time. It waits while Jarvis is listening or speaking. If the hub or the container restarts, it carries on from the last generation saved. Your phone gets an ordinary notification when it ends, and when it finds something much better (a quarter better, ten minutes apart at most); both wait until morning at bedtime like any other.

The container has no ports, no folders, no settings and no way out to the network, a read-only filesystem, 512 MB, one processor and the lowest priority. Measured on two cores outside Docker: about 50 MB idle, 265 MB at most while running, 12 generations a minute for the four-legger at 3 branches of 16. **It hasn't been measured on the server itself.**

## From the screen to a real robot
The For real tab is honest about the gap. What the simulator leaves out: gear backlash and flex, a servo's torque falling as it speeds up, the battery sagging under load, wires and their weight, feet slipping on a real floor, and anything bending. Safety is on the page and not optional: power from USB or AA cells only, never a loose lithium cell; servos on their own supply, never the Pico's 3V3 pin; a common ground; and a supply sized from the stall currents above.

The wiring can't yet open in the Circuit studio, because that studio has no servo part. It's a pin table here until it does.

## Jarvis and Claude Code
- `get_robot`: the robot open in the studio, from the hub's own count of it.
- `get_robot_run`: the runs, one run's family line, and with a generation or `best`, that robot's own numbers and why it fell or didn't. "Why did that one fall over?" is answered from those numbers only.
- `start_robot_run` and `stop_robot_run`: each after a yes (`JARVIS_HUB_ACTIONS` for Jarvis, `MCP_ACTIONS` and the ask list for Claude Code).
- `show_robot_run` (Jarvis): puts a run on the wall, up to a generation if one's named. It changes nothing.

## What's kept, and guests
Saved robots and tries are in `api/data/robots.json` (30 robots, the top 10 tries a challenge) and runs in `api/data/robots-runs/` (24). Forget on "What the hub knows about me" stops any run and empties both. In guest mode and in a lockdown, Jarvis and Claude Code are refused every read and every start, and the wall page shows nothing. Your own phone, logged in, still works, except that On the wall is refused too.

## Known gaps
Found by the review on 24 Dec and left for a later round:
- A net with many motors and cells on a long run can outgrow what one run may hold (about 2 MB handed to the evolver, 3 MB on disk). Such a run stops making progress or is dropped at the next restart. Pattern brains and small nets are nowhere near it.
- A run's tree holds 600 robots at most. Past that, the run goes on but later bests aren't recorded.
- Two devices editing the same robot: the later save wins, with only a passing "couldn't save" on the way.
- A run in the page ("Evolve here") is lost if you leave the Evolve tab while it's going.
- Edits made offline show as saved after a reload until the next change.
- Two tilt or two distance sensors share the same pins in the wiring and the MicroPython, and a fourth touch switch is given a pin a Pico doesn't have.
- The phone reads a run's summary less strictly than it reads a robot.

## Not built yet
- A stop of its own in the show-off tour.
- The wiring as a Circuit studio starter (needs a servo part there).
- A robot on the wall's workbench.
- Robots walking on the wall: the wall page draws the family tree, not the robots.
