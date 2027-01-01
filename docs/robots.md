# The Robotics studio

A place on the phone to build a robot from parts, drop it under gravity, give it a brain, breed better ones and then build the best one for real. It's the hub's third studio, built on the same shared pieces as the Circuit and PC studios (`docs/studios.md`). It has no switch.

Everything in it is a simulation, and says so. The motors are held to real hobby parts' datasheet figures, so what walks on screen is something a desk could plausibly hold, but nothing here is a promise that it will.

## Where it is
- **Phone**: Workshop, Studios, then Robots. `robots.html?from=app&open=<id>` opens one saved robot. If that one's gone, the studio says so and which robot it's showing instead. Its back arrow goes to the Studios page.
- **Wall**: "show me the robots" opens Robot evolution, with a run's robots learning to walk and its family tree a tab away. The menu under the robot's name has Watch runs on the TV and Drive it on the TV. Both are under "On the TV" below.
- **Jarvis and Claude Code**: `get_robot`, `get_robot_run`, `start_robot_run`, `stop_robot_run`, and for Jarvis `show_robot_run`.

## A robot
A robot is one small JSON object, version 1, in millimetres, grams and degrees, with x forwards, y up and z to its right (`hub/src/robots/model.ts`). It's read strictly: anything of the wrong shape is refused with a sentence saying which part and why, never half-read.
- **Parts**: plate, beam, foot, wheel, omni wheel, ball, weight, a model from the model library, a Pico, a battery pack, and three sensors (tilt, distance, touch). Up to 40.
- **Joints**: fixed, a free hinge, a servo, a turning motor, or resting on (a ball in a tray). Up to 12 motors. Parts joined fixed are one rigid body.
- **A brain**: a pattern, a small neural net, or your own MicroPython.
- Printed parts get their mass from their volume and PLA's density at 45% of solid (walls and infill together; a guess, and it says so). Bought parts have their own mass: a datasheet's where one was opened, a marked guess where not.

Six starters: a four-legger (the one evolution learnt to walk first), a two-wheeler, a crawler, an arm, a three-wheeled rover and the printed rover. Or start from empty.

**The Printed rover** is the one in `docs/printed-robot.md`, at its real size: 60 mm wheels 80 mm from the middle, the battery boxes, the panels and the phone each where they sit, 936 g with a 170 g phone. Its panels and body are plain boxes, since that's all this studio has. In a run of 100 generations of Explore a room it went from 15.6 to 31.7 points (seed 2).

### Omni wheels
A wheel with rollers round its rim, so it drives along and slides sideways. Three of them, a third of a turn apart, move a robot any way without turning first. One goes on a side and turns itself to face straight out from the robot's middle: ahead, behind, to a side, or 60 degrees left or right of any of those (axis `l` and `r` in `model.ts`). The **Three-wheeled rover** has the measurements of the real one in `docs/drive-robot.md`: front left on GP0, front right on GP1, back on GP2, each 80 mm from the middle. Its battery and Pico hang underneath, so the top is free for a phone.
- 58 mm and 60 g are from [a shop's page](https://ozrobotics.com/shop/plastic-omni-wheel-for-lego-nxt-and-servo-motor-14135/) for one that fits a servo. Its 25 mm width and its grip (0.5) are guesses, and the page says so.
- The physics engine can't do rollers cheaply, so `rolling.ts` works out each wheel's push itself (the record "Omni wheels are worked out by a sum of our own").

### The motors
From each part's own sheet, opened on 24 Dec 2026. The page links every one under For real.

| Motor | Mass | Stall torque | Speed | Stall current |
|---|---|---|---|---|
| SG90 micro servo | 9 g | 1.8 kgf·cm at 4.8 V | 0.1 s per 60° | not on the sheet |
| MG90S metal-gear servo | 13.4 g | 1.8 kgf·cm at 4.8 V | 0.1 s per 60° | 700 mA |
| FS90R turning servo | 9 g | 1.3 kgf·cm at 4.8 V | 110 turns a minute | 550 mA |
| TT gearbox motor | 30.6 g | 0.8 kgf·cm at 6 V | 200 turns a minute | 1.5 A |

A simulated servo gets 70% of its stall torque and a turning motor 90%, and never moves faster than its sheet says. Why is in the decision record "How a simulated servo is kept no stronger than a real one": the physics engine's own limit let motors pull harder than they were set to.

## Finding your way round

A plain open shows the front door: your last robot to carry on with, Ready-made (the starters), Challenges, Empty (one plate) and your others. An address with `?open=` or a hash goes straight inside. With guests here the door has only the three ways in, a robot of yours that was open is put away behind the door, and the parts drawer, scores, server runs and TV buttons aren't shown.

Inside there are three tabs over one picture of the robot, and a shelf you pull up or fold away. The robot's name opens your others, All your robots (rename, copy, bin), New robot, Drive it on the TV, Watch runs on the TV and Add to a project. Back goes up one step at a time: a part, the list, the front door, the app.

## The tabs

**Build**, **Try it** (Brain, Evolve and Challenges, with Play and how far and how long above them) and **For real**. Leaving Try it stops what's playing; a run in Evolve goes on.

- **Build**: the parts and motors with a picture and how many of each. The strip counts what there is to print, and what there is to get once your parts drawer has been read (one that only might be in it is never called missing). Tap a part for what it's for, its pins, whether you have it and its sizes, then a + on the robot to add another there; mirrored parts are added in pairs. Set a joint's range, a part's size, a weight. Press Play in Try it to drop it under gravity (Stop puts it back where it began, in the middle of the picture), drive each motor by hand with a slider, slow it down, leave a trail. Undo, redo, autosave and the saved list are the shared studio's. A part that would reach more than 600 mm from the middle isn't added, because the hub can't keep a robot that big.
- **Brain**: a pattern (one wave a motor), a net, or MicroPython that runs on the Circuit studio's simulated Pico with the robot's servos and sensors as its pins, every one that has a pin: each tilt sensor answers for itself, at its own address, and each distance sensor on its own Trig and Echo. An older program gets a note above it saying what to change: a servo's ends used to be 1000 and 2000 µs, so asking for 30 degrees now gives 15; a distance sensor used to be a voltage, which now always reads 0; and a TT motor used to have one pin. It's spotted by the old numbers in the text, so sums you wrote your own way can be missed. Your program is never changed for you. A net fits the sensors and motors it learnt with, so a new sensor, another motor or a different number of cells empties it, and so does picking another kind of brain. The page says so when it had learnt something, and one Undo brings it back.
- **Evolve**: breed the brain (and the body's proportions, if ticked) towards a goal. A few generations run in the page, and carry on while you use the studio's other tabs or its front door but end if you close it or go elsewhere; a long run goes to the server. The family tree shows every robot that beat its branch's best. Tap one to replay it on the ground its run was for (the stairs, the shoves, the weight, the mark), stop its branch, split a new branch from it, or fork it into a new line with a different goal. Lines are named and kept, a line is binned only after it asks, and two lines' bests can race. A run that couldn't be started leaves nothing behind, and one that couldn't be carried on is left as it was. Taking a robot from a line says when its body changes as well as its brain.
- **Challenges**: seven, each with its rules and a board of your tries and the evolver's. The two over a metre are judged up to the line and no further. The highest step is the one it's standing on at the end. (Scores from before 25 Dec stay as they were given: a metre's joules then counted all 15 seconds.) The top three can go to the print list. A design's strength is an estimate with a range, from PLA's sheet figures, and says what it leaves out.
- **For real**: the parts list, the printed parts sent to the model library as STL, the wiring as a pin table and as a circuit, the brain as MicroPython, how to put it together and centre the servos, what the simulator leaves out, what to try when it walks worse than on screen, and how to keep it safe.

### Saving
`hub/src/robots/keeper.ts` does all of it, with nothing of the page in it, so the tests can run it.
- **A robot that hasn't saved is never put away.** Opening another, or starting a new one, saves this one first. If the hub can't take it, this one stays open and the page says why. A starter nothing's been done to is the exception: another takes its place.
- **It's kept in the tab too**, with whether it had saved, so after a reload it comes back "Not saved yet" and saves itself.
- **Two screens on one robot**: the page looks at the hub every five seconds, and as soon as you come back to it, and shows the newer one if there's nothing unsaved here. If both have changed it, yours stays, is saved, and Undo shows the other. A robot binned on another screen stays on this one until you leave it, and is saved as a new one only if you change it.
- **A damaged file is never shown as nothing saved.** While `robots.json` can't be read, every read, run and try is a 409 (`robotsFileBad`, with `damaged: true`). The page says the file's damaged and has been left as it is, shows "Can't save", keeps your robot on screen and in the tab, and asks again every five seconds, so it saves itself once the file's put right. The sticks' own file (`robots-controls.json`) is put to one side as `.bad` when it's damaged and starts again, and one that can't be opened at all is never written over.
- **A save the hub never answered** is sent again with the same key (a new robot) and known again when it comes back (any robot), so there's one robot, not two, and your own save isn't called another screen's.
- **Leaving the page** sends the last change at once, and the save carries on without the page. The browser asks first only when that can't be counted on: the hub's away, you're logged out, the file's damaged, or the robot's over 60 KB.

### When the hub can't be reached
Every answer the studio gets from the hub says whether it's there (`reach` in `hub/src/robots/api.ts`). When it isn't, a line at the top of the picture says so, and says that you can keep building and it saves by itself once the hub's back. When your login has run out the line has a Log in button. The same line is at the top of any sheet that covers the page. It goes by itself: the studio asks again every five seconds, and saves what was waiting at once.
- What couldn't be read is said where it would have been: the saved robots, the server's lines, the scores and what's on the TV. None of them says there's nothing there unless the hub said so.
- A studio opened while the hub was starting again shows your robot when it's back.
- Green words are for what was done. A refusal or a fault is in the warning colour.
- A question the hub never answers is given up on after ten seconds (half a minute for a save or a whole run, 80 seconds for a try at a challenge, two minutes for a model file on its way to or from the library).

### Goals
Go far, go fast, climb a step, stay up when pushed, turn to a target, carry a weight, use the least energy, explore a room. Each is a score worked out from one simulated run, or from four, one in each room, for exploring (`hub/src/robots/goals.ts`), and Evolve says in words what the score is.

### Exploring a room
The robot gets 45 seconds in each of four rooms, 2.4 by 1.8 metres, with a bed, tables on legs, a sofa or half walls in the way (`rooms.ts`). Every brain is tried in all four, so it can't learn one by heart.
- **The score** is a point for each percent of the floor covered, averaged over the rooms. A square of floor (10 cm) counts once the robot's middle has been within 15 cm. Each bump takes a tenth off that room, and leaning on something takes the share of the time it leant. Two touches within a quarter of a second are one bump.
- **What it can sense** is one distance sensor, as [the HC-SR04's sheet](https://cdn.sparkfun.com/assets/a/8/9/c/a/HC-SR04-33_Datasheet.pdf) has it: the nearest thing within 15 degrees each way, about 15 times a second. It passes under a table top. It hears the legs up close; from further off than about 70 cm one can slip between the echoes the simulator tries. The rover can turn as it drives, so one sensor sweeps the room.
- **It needs a net and a distance sensor.** With a pattern it can't see, and Evolve says so.
- A net learning this starts with bigger numbers, and changes them in bigger steps, than for the other goals (`boldness` in `evolve.ts`): with the ordinary ones it hardly learnt.
- **What to expect**, from three runs of 100 generations with the rover, 16 to a generation (27 Dec 2026, on a build machine, not the server): the best of the first generation covered 17 to 27% of the floor. After 100 it was 53%, 56% and 60%, with 8, 11 and 1 bumps over the four rooms together. In three rooms they had never been in, they covered 39%, 53% and 59%, with 23, 6 and no bumps, so some learn better than others: if one is stuck, start another from a different seed.
- A robot that stands on three or more omni wheels and nothing else gets a quick flat sum in these rooms instead of the whole physics engine: about ten times faster, and within 5 cm of it over a second and a half on an open floor. It can't tip over there. Any other robot gets the full physics, so its generations take much longer.
- It never fits through a gap narrower than itself: if it would end a step wedged into something, it stays where it was.
- Replay it on the phone in whichever room you pick. The floor it has covered is tinted.

### Same seed, same answer
A run is its robot, its settings and a seed, and nothing else decides what it finds: the page shows the seed, and running it again gives the same tree. That holds for one version of the physics engine and of the numbers in `tuning`; changing either may change what a seed gives.

### A long run's tree
A family tree holds 600 robots. Once it's full, each new best takes the place of the smallest step in it, and whatever was bred from that one hangs off the one before it instead. Where each branch began, each branch's best, and any robot a branch was started from always stay, so the best robot a run has found is always there to replay or keep. What a run tries next doesn't depend on its tree. A run that filled up before 28 Dec 2026 missed its later bests: carry it on and it takes them again.

## Runs on the server
A long run goes to the `robots` container (the decision record "Evolution runs in a container of its own" says why). It only runs when you, Jarvis or Claude Code start one. It stops at the generation or the time you gave, one run at a time. It waits while Jarvis is listening or speaking. If the hub or the container restarts, it carries on from the last generation saved. Your phone gets an ordinary notification when it ends, and when it finds something much better (a quarter better, ten minutes apart at most); both wait until morning at bedtime like any other.

The phone reads a run as strictly as it reads a robot, with the engine's own readers (`readSettings`, `readNodes` and `readLanes` in `evolve.ts`): one wrong thing in it and it says so, and draws none of it.

The container has no ports, no folders, no settings and no way out to the network, a read-only filesystem, 512 MB, one processor and the lowest priority. Measured on two cores outside Docker: about 50 MB idle, 265 MB at most while running, 12 generations a minute for the four-legger at 3 branches of 16. **It hasn't been measured on the server itself.**

The most a run can hold is worked out from its own limits: 600 robots in the tree, and the biggest net a 40-part robot can have. It's one number, `limits.bytes` in `evolve.ts` (18 MB): what the evolver takes, what's read back from disk and the most the hub reads of the evolver's answer. A 12-motor robot with three tilt sensors and a 12-cell net comes to about 3.4 MB with a full tree. Handed to the evolver at once, that took 198 MB in its worker and about 100 MB beside it, and the biggest tried, 10 MB, 255 and 196.

## From the screen to a real robot
The For real tab is honest about the gap. What the simulator leaves out: gear backlash and flex, a servo's torque falling as it speeds up, the battery sagging under load, wires and their weight, feet slipping on a real floor, and anything bending. Safety is on the page and not optional: power from USB or AA cells only, never a loose lithium cell; servos on their own supply, never the Pico's 3V3 pin; a common ground; and a supply sized from the stall currents above. A robot with only TT motors is told about its driver board, and nothing about centring servos.

**Wheels on the two sides turn opposite ways.** Their motors face opposite ways, so the same signal on both would spin a real robot on the spot. The program, the simulated Pico and the circuit all send the ones on one side the other way (`flip` in `pins.ts`), worked out from which side of its motor the wheel is on. More than 1500 µs turns an FS90R [anticlockwise](https://www.pololu.com/product/2820); that page doesn't say seen from where, so it's taken as seen from the wheel. If the whole robot drives backwards, change the sign of every wheel's last two numbers. A leg's servo can go on either way round, so those are left for you: hold it up, and change the sign of both numbers for any that goes the wrong way. **A program of your own from before 25 Dec** that sends both wheels the same signal now turns on the spot on screen too, as the real one always would have.

### Its wiring in the Circuit studio
Open the wiring in the Circuit studio, on For real, puts the robot on a full breadboard there: the Pico, a servo for each motor, the sensors, four AA cells for the motors with every ground joined, and its brain as the Pico's code (`hub/src/robots/circuit.ts`). Press play and each servo's horn turns as far as that joint does on screen.
- **Not on that board**, and the page says so by name: TT motors (they need a driver board, which that studio hasn't got), and anything there's no room or no pin left for (five distance sensors is the most that fit side by side). Every tilt sensor lies off the edge of the board, clear of its own wires, with AD0 wired to 3V3 on each one that answers at 0x69. A turning servo is drawn as an ordinary one, whose horn leans further the faster it would turn.
- **It's a saved circuit called "<robot> wiring"**, brought up to date each time you open it as long as you haven't changed it. If you have, yours opens as it is, and if the robot has changed as well you're asked whether to open yours or have a new one made beside it. Yours is never written over. How it knows: the first line of its code holds the robot's id and a print of the circuit as it was made (the decision record "A robot's wiring is a circuit of its own").
- **Pins come from one place**, `pinsOf` in `hub/src/robots/pins.ts`: the pin list, the MicroPython, the simulated Pico and the circuit all ask it. Motors start at GP0, one pin a servo and two a TT motor. The first two tilt sensors share GP16 and GP17 and answer at 0x68 and 0x69 (the second's AD0 goes to 3V3), and two more go on the Pico's other bus. The first distance sensor has GP18 and GP19, touch switches start at GP20, and the rest take what's left. What a Pico has no pin for is named and not wired.
- **Pulse widths**: 0.5 ms and 2.5 ms are a servo's two ends, 90 degrees each way, as the Circuit studio has it and as [M5Stack gives for its SG90](https://docs.m5stack.com/en/accessory/SG90_Servo). [Another SG90 sheet](https://tams.informatik.uni-hamburg.de/lehre/2023ss/vorlesung/es/doc/sg90.pdf) says 1 and 2 ms for the same two ends, so try a real one in the air first: `LOW_US` and `HIGH_US` in the program are the numbers to change.

## On the TV
### Watching them learn to walk
Robot evolution's first tab walks the best robot each time a better one was found, first to last, with its generation and how far it got. The one before it walks beside it, faint, and a flag stands where each earlier best stopped. While a run's going it stays near the newest, and a better one walks as soon as it's found. **Watch it on the TV**, on a line in Evolve, plays back an old run. "Show me the family tree" is the other tab.
- **It does what it did in the run.** The wall is sent each robot's own brain and body and works its walk out again in the same physics engine. Then it checks the distance, how long it stayed up, how far it turned and any fall against what the run kept, and says "not quite what it did in the run" if they differ. Checked here in Chrome 159 and Chrome 119 on 55 robots from two runs: all the same.
- **One that explores** is shown in all four rooms at once, from above, three times as fast as it drove. Furniture is cut off at 16 cm so it never hides the robot, table tops are left out, and the floor lights up where it has been, brightest where it has only just been. Each room says how much is covered. The same check says if it isn't what the run saw.
- At most 12 are shown (fewer for big nets): the first, the last and the ones that got better by most.

### Driving one
**Drive it on the TV** is in the menu under the robot's name. The robot stands on the wall, and your game controller drives it.
- **Wheels**: the left stick mixes forward and turning.
- **Omni wheels**: the left stick moves it any way without turning, and the right one turns it.
- **Legs**: the stick sets how strongly its own brain's beat runs. Turning isn't simply one side weakened, because that turned only some robots: the evolver tries the robot at different strides first (56 to 160 of them, three seconds each, 3 to 8 seconds of waiting here) and keeps the ones that go ahead, back, left and right best. The wall says "Working out how it steers" while it does, and the robot can already be driven by its plain beat. If the evolver can't answer (it's down, or a run's waiting while Jarvis talks) it's asked again every ten seconds.
- **Everything else** is on the right stick and the triggers, and stays where you push it.
- **What moves what** on that page (which can't be changed until what you'd set has been read) changes any of it, a motor at a time, or turns one the other way round. It's kept with the robot (`robots-controls.json`), works while you're driving, and Put them back undoes it.
- **It's the robot as it was when you pressed the button.** Change it while it's on the TV and Drive it on the TV says so, beside Start it again, which drives it as it is now. It isn't swapped by itself, since that would put it back where it started in the middle of a drive and make legs learn their strides again after every change.
- Once a drive has ended (B, three quiet minutes, guest mode or a lockdown) the studio stops saying it's on, within a couple of seconds.
- **A** puts it back where it started. **B or Y** leaves. The other buttons keep their usual jobs. It ends by itself after three minutes with nothing pressed.
- It says why when a robot can't be driven: no motors, legs whose brain has no beat yet, a brain that's your own code, or nothing put on a stick. With no controller connected it says so and joins in when one is.
- The controller's service on the server has to be a version from this patch or later. README's "A game controller, straight to the server" has the two lines, and the phone and the wall both say so until it is.
- With the wall's menu open, or while Jarvis is asking you something, the robot stands still and the controller works that instead. It's the robot's again as soon as that's gone.
- A controller joined to the browser that's showing the wall drives too (a phone that casts it, say): its sticks, triggers and A are the robot's, and B or Y leaves. Unless that browser's logged in as you, the hub can't tell it's moving, so the drive ends after three minutes all the same.
- With two controllers on the server, whichever one's pushed drives.
- **How fast**: 22 ms in the middle and 37 ms at the 95th percentile from the push to the robot drawn moving, at 60 pictures a second, in Chrome on a computer with no graphics chip. With its processor slowed four times: 124 and 159 ms at 17 a second for wheels, 206 and 375 ms at 10 a second for legs. Nearly all of that is the browser waiting for graphics the processor was doing, so the TV will differ and only it can say. If it can't keep up it drops shadows and sharpness before speed.

### How it's put together
The physics can't run in the wall's own page, so the wall holds `robots-wall.html` in a frame that can reach nothing (the decision record "Robots move on the wall in a frame of their own"). `hub/robots-frame.js` is the wall's side of it, `hub/src/robots-wall.ts` the frame's, `hub/src/robots/wall/` its drawing (three.js, as the Design studio uses) and its walks. `hub/src/robots/steer.ts` turns sticks into motors and `gait.ts` finds the strides.

## Jarvis and Claude Code
- `get_robot`: the robot open in the studio, from the hub's own count of it.
- `get_robot_run`: the runs, one run's family line, and with a generation or `best`, that robot's own numbers and why it fell or didn't. "Why did that one fall over?" is answered from those numbers only.
- `start_robot_run` and `stop_robot_run`: each after a yes (`JARVIS_HUB_ACTIONS` for Jarvis, `MCP_ACTIONS` and the ask list for Claude Code).
- `show_robot_run` (Jarvis): puts a run on the wall, up to a generation if one's named, or with "let me drive my robot" the open robot, ready to drive. It changes nothing.

## What's kept, and guests
Saved robots and tries are in `api/data/robots.json` (30 robots, the top 10 tries a challenge), what you changed on each one's sticks in `api/data/robots-controls.json`, and runs in `api/data/robots-runs/` (24). Where a stick is, is never kept or logged. Forget on "What the hub knows about me" stops any run and any drive and empties all three. In guest mode and in a lockdown, Jarvis and Claude Code are refused every read and every start, the wall page shows nothing and a drive ends. Your own phone, logged in, still works, except that nothing can be put on the TV.

## Not built yet
- Rooms of your own, or the real room.
- A stop of its own in the show-off tour.
- A robot on the wall's workbench.
- Racing on the TV, a second controller, and a robot learning from how you drive it.
