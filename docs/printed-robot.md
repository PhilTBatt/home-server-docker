# The printed robot

A small sci-fi rover on three omni wheels, about 20 cm across. It goes any way without turning first, and spins on the spot. Your spare phone is its eyes. It's the robot in `docs/drive-robot.md` with a printed body and wheels: the same Pico, the same wiring, the same program.

**Nothing here has been printed.** Every part was built, put together and turned in the computer, and sliced for an A1 to see that it would print. How well a real one fits, grips and holds is for the first one to say. So print one wheel first.

A step at a time, on the wall or your phone: "walk me through the rover". No printer yet? Go to **For now, without a printer** below.

## Where it is
On your phone: More, then Workshop, then the **Design studio**. Tap the three dots, then **Take things apart**.
- **Printed rover** is the whole thing put together, to look at, run and pull apart.
- **Omni wheel** is one wheel on its motor. Run it and you can see how it slides sideways.
- Under them are the nine files to print. Each one's name says how many times to print it.

Open one and it's yours to change. To print it: the three dots, **Print it or show it**, **Save as 3MF**. The file goes in your models under that same name.

## Which motor
One number picks it. In the studio, tap the three dots, then **Sizes**, and set `motor`. Use the same number in **Rover motor plates** and **Rover wheel hub**: they're the only two files it changes.

| `motor` | Motor | Flat out | What it has to push with | Stalls at | So it works at | Three cost about | Needs a driver board |
|---|---|---|---|---|---|---|---|
| 1 | FS90R turning servo | 110 turns a minute, 0.35 m/s | 0.48 kg·cm | 1.3 kg·cm | 37% | £14 | no |
| 2 | Yellow TT gear motor, 48 to 1 | 250 turns a minute, 0.79 m/s | 0.85 kg·cm | 0.8 kg·cm | 107% | £9 and £9 of boards | **yes**, two TB6612FNG or DRV8833 |
| 2 | Yellow gear motor, 120 to 1 (Kitronik 2547) | 90 turns a minute, 0.28 m/s | 0.42 kg·cm | 1.4 kg·cm | 30% | £7 and £9 of boards | **yes**, two |
| 3 | N20 gear motor, 298 to 1 | 75 turns a minute, 0.24 m/s | 0.38 kg·cm | 3.3 kg·cm | 12% | £15 and £9 of boards | **yes**, two |
| 4 | 28BYJ-48 stepper | 10 turns a minute, 0.03 m/s | 0.21 kg·cm | 0.3 kg·cm | 70% | £18, boards included | its own board, one each |

**Buy three FS90R.** They're strong enough, about the right speed, and the only ones the robot's program can drive today. They need no driver board, and they fit the wiring you'll already have from the two-wheeled robot. Kitronik had them at £4.62 each and The Pi Hut at £7.10 on 28 Dec 2026.

- **The other three need the program changed.** `part_wheels.py` sends servo pulses. A TT or an N20 takes two pins each through a driver board, which can run two motors, so three motors take two boards. A stepper takes four pins and its own board. Nobody has written that yet.
- **The usual TT motor is fast and weak.** To set off as quickly as the program asks it would need more push than it has, and it's fast enough to tip the rover over if it hits something. The 120 to 1 kind is the one to get.
- **The TT must have a shaft on one side only,** like Kitronik's. With a shaft on both sides, snip off the one that points inwards or it meets the battery box.
- **The stepper crawls.** A metre takes half a minute, and it won't climb on to a rug.
- **How each is held.** The FS90R by two small screws from its own bag. The TT by two M3 screws 25 mm long with nuts, which it needs instead. The N20 slides into a holder, with a cable tie round the holder's groove. The stepper by two M3 screws 6 mm long, no longer, or they'd reach the wheel.

### The sum
The rover weighs about 1.05 kg with a heavy phone. It has to get up to speed quickly, because that's what the program does, and drag its rollers sideways as it goes. The program takes a quarter of a second to bring a wheel up to flat out. Going forwards the two front wheels only need 0.87 of that, so it's there in 0.22 s.

1. **Speed** = 3.14 × 0.06 m × turns a minute ÷ 60. For the FS90R, 0.35 m/s.
2. **Getting going** = 1.05 kg × speed ÷ 0.22 s. For the FS90R, 1.68 N.
3. **Dragging** = two thirds of 0.15 × 1.05 kg × 9.81, which is 1.03 N. A wheel that's rolling along still slides partly sideways on its rollers, and 0.15 is what a bought omni wheel was measured at on carpet.
4. Only the two front wheels push it forwards, each at 30 degrees to the way it's going, so **each wheel's push** = (getting going + dragging) ÷ 1.73. For the FS90R, 1.56 N.
5. **Twist** = push × 0.03 m, the wheel's radius. 1.56 N is 0.047 N·m, or 0.48 kg·cm.

Under about half of what stalls it, a motor's comfortable. These are sums from makers' sheets, not measurements.

## What to print
Plain PLA for everything but the rollers. 0.2 mm layers, **three walls**, 15% infill, **no supports**. Every file fits the A1's 256 mm bed as it lies.

| File | Colour | Time each | Filament each | What it is |
|---|---|---|---|---|
| Rover wheel rollers, print 3 | dark | 1 h | 16 g | Twelve rollers. TPU grips best |
| Rover wheel hub, print 3 | white | 50 min | 17 g | Two halves and the motor's cap |
| Rover wheel cap, print 3 | orange | 15 min | 4 g | The outside of the wheel |
| Rover motor plates, print 1 | dark | 35 min | 15 g | Three plates, one for each motor |
| Rover body, print 1 | dark | 3 h 15 | 108 g | The big one at the bottom |
| Rover deck and battery door, print 1 | dark | 1 h 20 | 47 g | The shelf for the Pico, and the door underneath |
| Rover top, print 1 | white | 2 h 45 | 100 g | Wheel arches and sloping sides, in one go |
| Rover trim, print 1 | orange | 1 h 45 | 54 g | Roof, hood, two side panels and the sensor's head |
| Rover phone holder, print 1 | dark | 45 min | 26 g | Set your phone's sizes first |

About 17 hours and 460 g altogether. The times are OrcaSlicer's own guess for an A1. No file has a colour change in it: each is one colour, so there's nothing to swap part way.

**What you can leave off.** The two side panels and the roof only cover wires. The hood holds nothing up either. It drives without any of them.

**What the studio's Checks will say.** They count anything flatter than 45 degrees as needing supports.
- **Rover top** has a cross for it. The tops of the three arches are a flat bit 24 mm wide between two slopes, which the printer bridges.
- **Rover trim** has one too. It's the sensor's head: the opening behind the sensor has a flat top 29 mm wide and only 3.6 mm deep, which it bridges the same way.
- **Rover motor plates** has one if `motor` is 3. It's the ledges in the N20's three holders, short bridges again.
- **Printed rover** has a long list, because Checks takes it for one print with everything in mid air. It's only for looking at. Check the nine files instead.

### The numbers to change
In **Sizes**, or the gap in the same place.

| Name | Starts at | When to change it |
|---|---|---|
| the gap | 0.25 mm | The room round each pin. Rollers stick: 0.05 more. They rattle: 0.05 less. In **Rover wheel rollers** and **Rover wheel hub** alike |
| `motor` | 1 | The table above |
| `spline` | 4.7 mm | The hole the FS90R's toothed shaft bites into. Won't push on: 0.1 more. Slips: 0.1 less |
| `axle` | 1.75 mm | What the rollers turn on. For 2 mm rod, 2 |
| `phonelong`, `phonewide`, `phonethick` | 150, 72, 9 mm | Your phone, out of its case |

**Why 0.25 mm.** On an A1 Mini with the same nozzle and PLA, a gap of 0.25 turned freely, 0.15 to 0.2 only slid, and 0.3 was sloppy. A round hole also came out about 0.1 mm small. The A1 is the same maker's bigger one, so it's a fair place to start and no more than that.

## What you need
**Everything in `docs/drive-robot.md`** but the tub, the foot and the ready-made wheels. Then:

| Thing | How many | What for |
|---|---|---|
| FS90R turning servo | 3 | You may have two from the two-wheeled robot |
| M3 screws 20 mm long | 9 | Three through each wheel |
| M3 screws 10 mm long | 12 | Top 6, deck 4, phone holder 2 |
| M3 screws 8 mm long | 17 | Side panels 5, roof 4, hood 4, battery door 4 |
| 1.75 mm filament | 36 pieces, 22 mm long | The pins the rollers turn on |
| Small cable ties | 2 or 3 | Loose wires, through the slots at the deck's back corners |
| Thin double-sided tape | a strip | Holds the Pico's battery box down |
| A short micro-USB lead | 1 | 15 to 30 cm. A long one has to be folded up under the roof |
| Three pennies | | Only while you make a wheel |

The screws cut their own thread in the plastic, so there are no nuts. Turn one gently, stop when it's snug, and start it in its old thread if you take it out. A box of mixed M3 screws has all of these. Any shape of head will do, up to 6 mm across and 3 mm tall.

The four AA box is the flat kind, four in a row, about 63 by 58 by 16 mm. The three AA box is up to 68 by 47 by 17 mm: The Pi Hut's is that size, and its lead ends in a USB-A socket, so it needs your micro-USB lead too.

## Building it
Front is the end with the open mouth.

**Power off** means two things: the lead out of the Pico, and the **red jumper wire** out of the motor box's lever connector. Leave the box's own red lead in the connector, so its bare end can't touch anything. Once it's built you reach both through the hole on its left side: pull the connector out through it, lift its lever, and the jumper comes away. Do it before any wire moves, and when you've finished for the day.

**Power on** is those two back in, then half a minute while it finds the hub.

### 1. One wheel first
Print **Rover wheel rollers**, **Rover wheel hub** and **Rover wheel cap** once each.

1. Cut twelve bits of filament 22 mm long. Off the reel they're bent, so roll each one under something flat until it lies straight.
2. Push three 20 mm screws up through the orange cap from its smooth side. Stand it on their heads, grooves up, with a penny under each: the rollers hang lower than the cap does.
3. Slide a roller on to six of the pins, and lay each pin in its groove.
4. Lower a wheel half on to the screws with its grooves **down**, over the pins.
5. The other half goes on with its grooves **up**. It only goes on to the screws one way, with its posts over the first half's gaps.
6. Lay the other six rollers and pins in it.
7. The motor cap goes on last, grooves down. Its three holes are tighter than the others, because that's where the screws bite. Turn each a bit at a time, going round.

**You should see:** every roller spins at a flick, and from the side the edge is one unbroken circle.
- **A roller's stiff:** is its pin straight? If they're all stiff, print the rollers again with the gap 0.05 bigger.
- **The halves won't close up:** a pin isn't down in its groove.

When you're happy with it, print the other two of each.

### 2. The motors, on the desk
Do steps 1 to 3 of `docs/drive-robot.md` with the motors loose on the desk, so you know each one turns and stands still. Then power off, and pull the motors' plugs off their wires.

Push each servo through its plate from the side that was **on top** as it printed, so its two ears lie flat and its shaft pokes out of the smooth side. Two small screws from the servo's bag hold it.

**You should see:** three plates, each with a shaft sticking out of its smooth side.

### 3. The motors' battery
This goes in first, while the body's empty.

Turn the body over, and screw the battery door on underneath with four 8 mm screws. Turn it back the right way up.

Check that each of the box's two bare leads is in a lever connector of its own. Put the four cells in, and lower the box into the square hole from above, its open side **down**.

**You should see:** the box sits level on the door, with both connectors inside the body.

### 4. The motors, into the body
Keep it the right way up until the top's on: only the top holds the motors down.

The body has a slot across the inside of each wheel's gap. Slide a plate down each, shaft outwards. An FS90R's shaft is nearer one end of it. On the two front ones the **long end points to the back**, so the front right one goes in upside down. The back one can go either way.

The kit's small servo goes in from the side. Stand it on the floor of the body, on the left of the two posts at the front, its shaft end forwards. Slide it in between them, so its ears sit on both and its lead comes out underneath. Two screws from its bag.

**You should see:** the plates sit level with the top of the slots. The back one leans in a little until the deck holds it.

### 5. The deck
Bring each wire up through the nearest notch in the deck's edge. The back motor's goes to either of the two at the back corners. Lower the deck on, ribs down, and put in four 10 mm screws. The front two sink below the surface, so things lie flat on top of them. Its ribs keep the motor plates upright, and its four pegs stop the motors' battery box falling in when you turn the rover over to change the cells.

Stick the breadboard across the back with its own tape, level with the deck's back edge, the end with the Pico's USB socket to the **left**. Seat the Pico **five rows in** from that end, so its plug has room: that's enough for one up to 28 mm long, with its lead turning away behind it. The three AA box goes in front of it, cover upwards and switched on, on a strip of thin double-sided tape.

**You should see:** nothing pinched, and no wire hanging in a wheel's gap.

### 6. The wiring
It's all in `docs/drive-robot.md`: step 2 for the power, step 6 for the sensor, and this for the motors.

| Motor | Orange goes to |
|---|---|
| Front left | Pico **pin 1** (GP0) |
| Front right | Pico **pin 2** (GP1) |
| Back | Pico **pin 4** (GP2) |

- **The motors' battery has its cells in already.** Leave the red jumper out of its connector until the checks are done.
- **Use the two long rails at the very back,** so the small battery box can still be lifted out over the front ones. If you used the other pair on the desk, move everything across.
- **The Pico's five rows further along than on the desk,** if you had it at the end of the board. Its wires move with it, and the sensor's two resistors go in the free rows past its far end. A row that was free on the desk may now be one of the Pico's pins.
- **Leave the motor box's red connector at the left,** beside the Pico's plug, so you can reach both together.

Do its checks before any power goes on.

### 7. The sensor's head
Slide the distance sensor down the grooves in its head from above, its pins at the bottom and its two round cans in the slots. A bit of tape over the top keeps it there. The gap down the middle is for the parts between the cans. If yours has something that won't go in, fix it to the front of the head with foam tape instead. Put one of the small servo's double-ended arms in the groove underneath, with a dab of glue or foam tape.

Power on. On your phone tap **Menu**, **Two wheels**, then **Three wheels**. Turn drive mode on and off again: the servo goes to its middle and stays there. Power off. Press the head on facing straight ahead, and put in the servo's tiny middle screw.

**You should see:** with the power and drive mode on again, it looks from side to side and touches nothing.

### 8. The top
Power off. Lower the top on. It presses on the motor plates and holds them down. Six 10 mm screws. Then the hood across the front arches, four 8 mm screws, and then the phone holder in front, two 10 mm screws.

The hole in the hood is over the sensor's middle screw, in case the head needs putting straight. Leave the roof and the two side panels off for now.

**You should see:** no gap between the top and the body.

### 9. The wheels
Push each wheel on to its shaft and put the servo's own small screw in through the hole in the middle of the wheel.

Stand it on a mug, so all three wheels hang clear. Power on.

**You should see:** turning right, all three roll the same way, anticlockwise as you look at each wheel's face. Forwards, the front two turn and the back one doesn't. **Then do step 4 of `docs/drive-robot.md` again, the two checks that it stops, before it goes on the floor.** The Pico's lead is there through the hole on the left.

### 10. The roof and sides
Power off. The roof goes on with four 8 mm screws, and the right side panel with four more.

**The left side panel is the hatch.** Give it one 8 mm screw, in either of its top corners, tight enough that it stays where you put it. It swings up out of the way on that screw, and behind it are the two things you pull to switch off.

**You should see:** no wire showing, and the left panel swinging up without catching on the roof.

### 11. On the floor
Slide the phone in from above with its back to the front, so its back camera looks ahead. `docs/drive-cameras.md` sets it up.

Power on. Clear a metre all round and set the top speed to 20%.

**You should see:** the left stick slides it any way without turning it, and the right one spins it.

- **It drifts as it goes:** a little is normal, since three motors never match. Nudge them as in step 3 of `docs/drive-robot.md`.
- **It slides about, or the wheels spin on the spot:** PLA rollers are slippery. TPU ones grip.
- **The map's out:** `docs/drive-robot.md`, "Its sizes". The numbers there are already this robot's: 60 mm wheels, 80 mm from the middle.

**When you've finished,** swing the left panel up and power off.

**To change the motors' cells,** power off, take the phone out, turn it over and undo the battery door. The box stays put. **For the Pico's,** undo the roof, peel the small box off its tape, and lift it a centimetre, until it's level with the top of the breadboard. Slide it back over the breadboard as far as the wires let it, then up and out.

## For now, without a printer
The same robot on thick card, a lid or a takeaway tub, with [a paper pattern](printed-robot-template.pdf) to stick on it.

**Print the pattern at 100%.** In the print box pick **Actual size** or 100%, never Fit to page. Then lay a ruler on the two lines marked 100 mm. If either isn't, it's been shrunk: change the setting and print it again.

- **Page 1, three omni wheels.** The same places as the printed one. It needs three omni wheels about 60 mm across that fit an FS90R, bought or printed.
- **Page 2, two wheels and a foot.** The one to build now, with two FS90R and the ordinary wheels they're sold with. It's the robot in `docs/drive-robot.md`, step 7.

1. Tape the pattern to the card or the tub's floor, front to the front. Two layers of box card glued crosswise is stiff enough.
2. Push a sharp pencil through each small circle. On a plastic tub, rest it on scrap wood and drill 4 mm holes. Never push towards your hand.
3. Cut round the thick line. Page 1 needs card, or a lid or tub with a flat floor, about 20 cm across. Page 2 needs 13 by 19 cm.
4. Turn it over. The servos go underneath, on their outlines, their widest side flat on foam tape. Slide each until its wheel's where the pattern says, then pull a cable tie through its four holes.
5. Everything else goes on top, on its outline. The three AA box sits on the four AA box, stuck with foam tape.
6. On page 2 the foot is a dome-headed bolt with a nut each side of the card. Turn the nuts until it's level: about 37 mm shows below.
7. For the phone, fold a strip of card into a triangle, tape it on top of the battery boxes and hold the phone against it, on its side, with two elastic bands. Low is steady.

**You should see:** it stands level and doesn't tip when you nudge it. Then carry on from `docs/drive-robot.md`, step 7's last check.

Everything electric moves straight across to the printed one.

## How the wheel works
An ordinary wheel only rolls one way. This one has twelve little rollers round its edge, lying across it. Rolling forwards, the wheel turns on them as if they were a tyre. Pushed sideways, the roller on the floor turns instead, so the wheel slides.

- **The edge is round because the rollers aren't straight.** Each is fatter in the middle, and its side is a slice of the wheel's own 60 mm circle.
- **Two rows, so there's never a gap.** Six rollers can't meet end to end, because something has to hold their pins. So there are two rows of six, and one row's rollers cover the other's gaps.
- **Three of them, a third of a turn apart, can push any way.** Driving all three the same way spins it. Driving the front two against each other goes forwards, and the back one slides along.

Why 60 mm: it's the size the robot's program and its map already use, it goes at a slow walk on an FS90R, and it leaves 10 mm under the battery door. The rollers are 12 mm fat. Fatter ones climb over crumbs and rug edges better, but leave less plastic between them to hold their pins.

## How it was checked
All in the computer, on the real solids (`hub/forge-rover.test.js` and `hub/forge-rover-build.test.js`):
- The wheel's edge is between 29.96 and 30 mm at 720 angles round it. Both rows touch at once as one takes over from the other.
- Put together with each of the four motors, no two of 43 parts overlap.
- **It goes together.** Each part was moved into place the way this page says, in this order, past everything already there. Every screw was put in its hole and has at least 3.2 mm of plastic to bite.
- Each wheel clears everything still by at least a millimetre all the way round, but for the end of its motor cap, which pokes through the plate with 0.6 mm to spare. The sensor's head clears everything by 0.9 mm as far as the program turns it, with four plugs hanging under the sensor.
- The left panel swings clear of everything on one screw, and a micro-USB plug 28 mm long fits behind it with room for its lead to turn. With the roof off, the Pico's battery box lifts out past wires standing 15 mm tall.
- Every part's surface is closed, sits flat on the bed, has no wall under 0.8 mm, and never starts a bit in mid air.
- **Balance.** Standing, the studio's own check says it stands. The hardest stop the program makes is forwards, from flat out in under a tenth of a second: 0.41 g. With a heavy phone its weight is still 6 mm inside its wheels. On fresh cells the motors turn faster than their sheet's 4.8 volt figure, and then it's 2 mm. If it ever did lift its back wheel it would drop back: even stopped dead it can't go right over below 0.54 m/s, and it does 0.41 at most.
- Sliced with OrcaSlicer 2.5.5's own settings for an A1, with no supports: every file sliced with no warnings.

**Not checked:** anything on a real printer. How hard the rollers grip, how long the pins last, whether the FS90R's teeth hold in a plain round hole, and how it all fares after a fall. The sizes of the battery boxes, the sensor and the small servo are from one maker's drawing each, and others differ by a millimetre or so.

## Where the facts come from
Each opened on 28 Dec 2026.
- FS90R: [the maker's sheet](https://www.mouser.com/datasheet/2/737/FS90R_V2_0_specs-1915423.pdf), and [an earlier one](https://www.pololu.com/file/0J1867/FS90R.pdf) for its spline and ears. They differ by half a millimetre, and the plate takes both. Prices: [Kitronik](https://kitronik.co.uk/products/2589-fs90r-360-degree-continuous-rotation-servo), [The Pi Hut](https://thepihut.com/products/continuous-rotation-micro-servo).
- TT: [a drawing](https://cdn-shop.adafruit.com/product-files/3777/3777_diagram.jpg) and [measured speed and push](https://www.adafruit.com/product/3777). The 120 to 1 one: [its sizes](https://resources.kitronik.co.uk/pdf/2547-yellow-right-angled-geared-hobby-motor-datasheet.pdf), and [its speed, push and price](https://kitronik.co.uk/products/2547-in-line-geared-hobby-motor) at 4.5 volts.
- N20: [a drawing](https://www.pololu.com/file/0J949/micro-metal-gearmotors-dimensions.pdf), and [the 298 to 1 one's speed, push and price](https://thepihut.com/products/micro-metal-gearmotor?variant=35654648273).
- 28BYJ-48: [its sheet](https://microcontroller-course.web.cern.ch/Project_Material/resources/stepd-01-data-sheet-1143075.pdf), and [its price with a board](https://38-3d.co.uk/products/stepper-motor-28byj-48). That it manages about 10 turns a minute with something to pull is a guess from its 14.7 with nothing.
- Driver boards: [TB6612FNG](https://thepihut.com/products/pololu-tb6612fng-dual-motor-driver-carrier), two motors each.
- How an omni wheel's rollers are counted and spaced: [a patent](https://patents.google.com/patent/US7980335). Their shape: [a paper](https://koreascience.kr/article/CFKO200333239336642.pdf). Their drag sideways: [measured on a bought one](https://people.ohio.edu/williams/html/PDF/IEEETRA02.pdf).
- PLA rollers slip and TPU ones grip: [somebody who made both](https://fabacademy.org/2022/labs/singapore/students/bryan-tee/projects/04-omniwheels/).
- Gaps: [measured on an A1 Mini](https://deepblue.lib.umich.edu/data/downloads/8s45qb25h?locale=fr), and [another](https://fabacademy.org/2025/labs/bottrop/Assignments/week05/). Holes for screws straight into plastic: [MakerWorld](https://makerworld.com/en/community/post/1182854).
- [HC-SR04](https://digsys.upc.edu/csd/units/TIMER/HC_SR04_Ultrasonic.pdf), [the small servo](https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf), [the four AA box](https://pololu.com/product/1153/specs), [the three AA box](https://thepihut.com/products/3xaa-usb-battery-holder-with-cover-and-switch).
