# The robot in drive mode

Two or three turning servos, a Pico and a distance sensor on a small servo, driven from drive mode. This page is how to build one with no printer, what the program does, and the numbers to change once it's built.

The same build, a step at a time on the wall or your phone, is the walk-through called **The robot**. Tell Jarvis "walk me through the robot board", or on your phone open House, Build, and pick it.

With a printer, the [Gadget studio](../README.md#gadget-studio) can draw a body for the two-wheeled one. It has no place for the distance sensor, and none has been printed yet, so the build here is still the one to follow for the rest.

## What you need
**Not in your parts yet:** two FS90R turning servos with their wheels, a 4 x AA battery box with bare leads, cable ties, double-sided foam tape, a food tub or thick card about 15 to 20 cm long, a dome-headed bolt about 5 cm long with two nuts for its foot, and, for a plastic tub, a small drill and a bit of scrap wood. For three wheels, later: a third FS90R, and three omni wheels that fit it.

Everything else you have. Each thing, and what it's for:

| Thing | What it's for |
|---|---|
| Pico WH | The robot's brain. The W is its Wi-Fi, the H is its pins |
| Half-size breadboard | Joins the wires. No soldering anywhere in this build |
| 2 FS90R servos and wheels | They drive it. An FS90R looks like an ordinary servo but turns round and round, faster or slower, either way |
| 4 x AA box, bare leads | Power for the motors, and nothing else |
| 3 x AA box with a USB lead | Power for the Pico, through its USB socket |
| Starter kit's servo, and a plastic arm from its bag | Turns the distance sensor from side to side |
| Starter kit's distance sensor (HC-SR04) | Hears how far away things are |
| 1 kilohm and 2 kilohm resistor | Bring the sensor's 5 volt answer down to what a Pico can take |
| 2 lever connectors | Join the battery box's bare leads to jumper wires, which fit a breadboard |
| Jumper wires with a pin at both ends | Everything but the sensor |
| 4 jumper wires with a socket at one end | The sensor, whose pins stick out |
| Micro-USB lead that carries data | For the laptop, once |
| Small crosshead and flat screwdrivers, scissors | The wheels' screws, and one tiny adjuster |

**The phone you drive with stays in your hand.** Later an old, spare phone can ride on the robot as its eyes. Leave room for it, but you don't need one to build this.

**Why two battery boxes?** A motor pulls hard as it starts. On one box that dip can make the Pico restart, and the robot forgets what it was doing. The two boxes share only their minus side, so the servos can understand the Pico.

**Which cells?** Either kind in the motor box. In the small box use ordinary ones, not rechargeable: the distance sensor wants about 4.5 volts, and three rechargeable cells give 3.6. If the sensor goes deaf while everything else works, those cells are tired. A small USB power bank does instead, if it doesn't switch itself off.

**Four rules**
1. The motors never run from the Pico's 3V3 pin.
2. AA cells or USB only. Never a loose lithium cell.
3. Before any wire moves: cells out of the motor box, and the lead out of the Pico. This page calls that **power off**.
4. When you've finished for the day, power off. A tap on drive mode by accident could send it off a desk.

## How a breadboard joins things
You need this for every step.

- **Long rows.** Down each side are two long rows, usually marked red and blue. Every hole along one is joined. They're called rails. Use the pair on **one side only**: red is the **plus rail**, for the motors, and blue is the **minus rail**, for everybody. The pair on the other side isn't joined to them, so leave it empty.
- **Short rows.** In the middle, each short row of five holes is joined, and stops at the gap down the centre. Two wires in the same short row are touching. In different rows they aren't.
- **The Pico** sits across that gap, so each of its pins has a short row of its own. Push it in with its USB socket at the end of the board.
- **Its pins.** Hold the board with the USB socket at the top. Pin 1 is top left. They count down the left to 20, then from 21 at the bottom right **up** to 40 at the top right.

**A lever connector:** lift the lever, push the bare end right in, close it, and give it a tug. Everything in one connector is joined, so the box's red lead gets one connector and its black lead another. Never both in one.

## 1. Put the program on
Do this first, with nothing wired.

1. If the Pico is new, hold its BOOTSEL button (the only one on it), plug it into the laptop and let go. A drive called RPI-RP2 comes up.
2. Get `RPI_PICO_W-20260824-v1.29.0.uf2` from [MicroPython's page for the **Pico W**](https://micropython.org/download/RPI_PICO_W/) and drag it onto that drive. A WH is a W with its pins fitted. The drive goes away and stays away. If it comes back, that was another board's file, which the Pico ignores without a word.
3. In the laptop's browser, on the hub's Gadgets page, add a **Robot**. Leave **Wheels** and **Sweeping distance sensor** ticked. Make its set-up file with your Wi-Fi's name and password and the server's address at home, and save it. If the page says something has to be switched on or copied first, do that and come back.
4. Open [Thonny](https://thonny.org). The first time: Run, Configure interpreter..., MicroPython (Raspberry Pi Pico), leave the port on < Try to detect port automatically >, OK. The bottom right corner then says MicroPython (Raspberry Pi Pico).
5. In its File menu choose Open..., then This computer if it asks, and open `gadget-setup.py`. Don't run it yet.
6. Press Stop, on a new Pico too. The shell at the bottom ends in `>>>`.
7. Press Run straight away, once. It says wrote a few times, then Set up. Restarting. If red words come with no wrote above them, a program already on the Pico got in first: pull the lead out and in, press Stop in the first few seconds, then Run. A robot's own program is back one second after a Stop, so on a Pico that's been a robot before you may need this.
8. Red words come next: PROBLEM IN THONNY'S BACK-END, with EOF in them. That's normal. Close Thonny.
9. Pull the Pico's lead out and plug it back in. Delete `gadget-setup.py`: your Wi-Fi password is in it.
10. Leave it plugged in for two or three minutes while it fetches its own program.
11. Drive mode has to be switched on at the hub, once: `DRIVE_MODE=on` in `api/.env`, then `docker compose up -d --wait api` from `~/docker` on the server. After that, on your phone open Workshop, then **Drive mode**.

**You should see:** Heard just now, beside the robot on the Gadgets page, and the drive page on your phone.

## 2. The first wheel
Pull the USB lead out. Keep the cells out of both boxes. Seat the Pico on the breadboard.

| Wire | From | To |
|---|---|---|
| Motor box plus | red lead, through a lever connector | plus rail |
| Motor box minus | black lead, through the other connector | minus rail |
| Shared minus | Pico **pin 3** (GND) | minus rail |
| Left wheel, red | servo's red | plus rail |
| Left wheel, brown | servo's brown or black | minus rail |
| Left wheel, orange | servo's orange or yellow | Pico **pin 1** (GP0) |

A servo's plug is three little sockets: push a jumper wire into each. Push the wheel onto the servo's shaft and hold it on with the small screw from the servo's bag.

**Tape the servo to the edge of the desk,** its wheel hanging clear over the side. You'll want both hands.

**Check before the cells go in.** Follow every wire on the plus rail with a finger. It should reach the motor box's red lead and the servo's red wire, and nothing else. No wire goes from the plus rail to the Pico. With a meter on its beep setting, plus rail to minus rail must not beep.

Put the cells in, each one's flat end against its spring, switch the motor box on if it has a switch, and plug the small box into the Pico. **Wait half a minute** while it finds the hub. On your phone open Drive mode and tap **Start**. Put a thumb on the left stick and push it up: a thumb on it is how you say go.

**You should see:** the wheel turns while your thumb's on the stick, and stops when you lift it.

- **Nothing moves:** is the motor box switched on, is pin 3 joined to the minus rail, and does the Gadgets page say it was heard?
- **It turns when nothing's held:** see the next step.

## 3. Make it stand still
An FS90R stops when it's told "1500", but each one's idea of 1500 is slightly off. With drive mode on and nothing held, look at the wheel.

If it creeps, there's a tiny adjuster in a small hole in the servo's case, at the end away from the shaft. It isn't one of the four corner screws. Turn it gently with the small screwdriver, a hair at a time, until the wheel stops. It only goes part of the way round, so don't force it. Or leave it alone and nudge it from the phone: tap **Menu**, then **Two wheels**, then **Left wheel**, and tap **Nudge up** or **Nudge down** until it stops. **Hold to spin it** there turns that one wheel, so you can see which is which.

**You should see:** a still wheel.

## 4. Check that it stops
Do this now, not after it's on the floor.

1. **Nothing from the Pico.** Tape the breadboard to the desk. Keep the stick up with one hand, and pull the lead out of the Pico with the other. Leave the motor box on. The wheel must stop while you're still pushing: if you let go of the stick, do it again.
2. **Nothing from you.** Put the lead back and wait half a minute. Open the drive page on the laptop. Hold Space and W with one hand so the wheel turns, and with the other turn the laptop's Wi-Fi off, still holding the keys. The wheel must stop in under a second.

**You should see:** a stopped wheel both times. **If either fails, don't go on.** Power off, and tell Claude which one.

## 5. The second wheel
Power off.

| Wire | From | To |
|---|---|---|
| Right wheel, red | servo's red | plus rail |
| Right wheel, brown | servo's brown or black | minus rail |
| Right wheel, orange | servo's orange or yellow | Pico **pin 2** (GP1) |

Tape both servos to a box, taller than the wheels and narrow enough for a wheel to hang over each side. Set them as they'll sit on the robot: the left one on your left, shafts pointing outwards, the front of the robot facing away from you. Check the plus rail with a finger again, then power back on.

**You should see:**
- Up: the tops of both wheels roll away from you.
- Down: both roll towards you.
- Right: the left wheel rolls away, the right one rolls back.

If a wheel goes the wrong way, tap **Menu**, **Two wheels**, that wheel, then **Turn it round**. No wire has to move. Then do step 3 again for this wheel.

## 6. The sensor
Power off.

| Wire | From | To |
|---|---|---|
| Small servo, red | kit servo's red | plus rail |
| Small servo, brown | kit servo's brown or black | minus rail |
| Small servo, orange | kit servo's orange or yellow | Pico **pin 5** (GP3) |
| Sensor's power | VCC | Pico **pin 40** (VBUS), **never the plus rail** |
| Sensor's minus | Gnd | minus rail |
| Sensor's trigger | Trig | Pico **pin 31** (GP26) |

Then the sensor's answer. Echo gives about 5 volts and a Pico's pins take 3.3, so two resistors share it out. Pick two empty short rows well away from the Pico, on the same side as your minus rail. Call one **the Echo row** and the other **the Answer row**. (A row is the five joined holes. Ignore the letters printed along them.)

| Wire | From | To |
|---|---|---|
| Echo | the sensor's Echo | the Echo row |
| 1 kilohm resistor | the Echo row | the Answer row |
| Answer | the Answer row | Pico **pin 32** (GP27) |
| 2 kilohm resistor | the Answer row | minus rail |

Keep the resistors' bare legs from touching anything else. **Echo never goes straight to the Pico.**

The resistors' stripes: 1 kilohm is brown, black, red, or on a five-stripe one brown, black, black, brown. 2 kilohm is red, black, red, or red, black, black, brown. The last stripe, set a little apart, is only how exact it is.

**Check before the power goes on,** because this is the one part that can hurt the Pico. Read the names on the sensor and follow each wire with a finger: VCC to pin 40 and not the plus rail, Trig to pin 31, Echo to the Echo row and nowhere else. Then the resistors: the 1 kilohm joins the two rows, and the 2 kilohm runs from the row that feeds pin 32 to the minus rail. Without the 2 kilohm nothing holds the voltage down.

**Aim it.** Push a plastic arm onto the small servo and tape the servo to the desk, standing up. Decide which side is the front. Power on. Turn drive mode on: the arm looks from side to side, about once a second. Turn it off: the arm goes back to its middle and stays there. Power off. Now fix the sensor on the arm with foam tape, looking forwards. If the arm itself points somewhere silly, lift it off and press it back on.

Power on, and drive mode on again.

**You should see:** the sensor sweeping. Push up with a book 10 cm in front of it and the wheels stay still. Take the book away and they start, within about a second. With the book back, pulling down still works: it can always back away. Your own hands count as a wall too.

- **It sweeps but the book does nothing:** power off, and check Trig and Echo aren't swapped, the two resistors aren't swapped, and the small box's cells are fresh and not rechargeable.
- **On the drive page's small map, a hand on its left shows on the right:** your servo turns the other way. Tell Claude, or change `WAY` at the top of `part_sweep.py` from -1 to 1.

## 7. The body
Power off, and cells out of both boxes. The tub is the right way up, open at the top. Straight sides are best: a tub that gets wider at the top can rub on the wheels.

**Making holes.** Thick card is easiest: a sharp pencil does it. For a plastic tub, rest it on scrap wood and use a small drill. Never push something sharp through towards your hand.

1. **Wheels.** Under the tub, a little behind the middle, stick the two servos on with foam tape, widest side flat against it, shafts pointing out to each side and in line with each other. Make a small hole each side of each servo and pull a cable tie through and round it.
2. **Their leads.** Make a hole beside each servo big enough for its plug. Pull the jumper wires out of the plug, push the plug up through, and put the same colours back.
3. **The foot.** Two wheels fall over, so the front rests on something smooth. Put the bolt through the floor near the front, dome down, a nut each side. Turn the nuts until the tub is level: with 60 mm wheels that's about 37 mm of bolt showing below. It goes at the front because the robot stops harder than it starts, and that throws its weight forwards.
4. **Weight low.** Both battery boxes lie on the floor of the tub, between the wheels and the foot.
5. **The rest.** Tape the breadboard beside them, and the small servo upright at the front edge, high enough for the sensor to see over the rim. If it sees the rim it won't go forwards. An old phone goes low and in the middle, and only stands up as far as it must: a tall one tips the robot when it stops.

Leave the cells where you can reach them, and keep every wire clear of the wheels.

**Check the wiring again, as in steps 2 and 6,** before any cells go in: you've moved wires.

**You should see:** with the cells in and nothing switched on, it stands level and doesn't tip when you nudge it. The wheels won't roll when you push it: that's their gears.

## 8. On the floor
Put it on the floor with a clear metre all round, then power on and wait half a minute. Tap **Menu**, then **Slower** until the top speed says 20%. Forwards, back, left, right. Then drive it at a wall and keep pushing: it slows from 40 cm and stops at about 15.

Tap **Faster** a step at a time, and only when it stops where you expect.

**You should see:** it goes where you push. A gentle curve when you ask for straight on is normal, since no two motors match: steer a little.

**Know what it can't see.** Curtains, bedding, cushions and thin chair legs often give no echo. It has no idea about stairs. It only looks ahead, never behind.

## Extra: let it read its own battery
**You can skip this.** The robot drives just the same without it, and the hub says it doesn't know the battery, never a made-up number. With two resistors it can tell the hub the motor box's voltage, and catch it dipping as a wheel starts.

You need a **10 kilohm** resistor, a **5.1 kilohm** resistor, one jumper wire with a pin at both ends, and a **meter**. No meter, no resistors: step 6 is the one that keeps the Pico safe.

**Why two resistors?** Four cells give up to 6.6 volts and a Pico's pin takes 3.3. The two resistors share the voltage out, and the pin gets the part across the smaller one: 5.1 out of 15.1, about a third.

| Motor box | Sum | What GP28 gets |
|---|---|---|
| Four rechargeable cells | 4.8 x 5.1 / 15.1 | 1.6 volts |
| Four fresh alkaline cells | 6.6 x 5.1 / 15.1 | 2.2 volts |
| The worst case: fresh alkaline, and both resistors 5% out the wrong way | 6.6 x 5.355 / 14.855 | 2.4 volts |
| **The two resistors swapped over** | 6.6 x 10 / 15.1 | **4.4 volts, which can hurt the Pico** |

**1. Power off.** Cells out of the motor box, and the lead out of the Pico.
**You should see:** no light on the Pico.

**2. Tell the resistors apart.** Set the meter to ohms and touch one probe to each end. By their stripes, 10 kilohm is brown, black, orange, or on a five-stripe one brown, black, black, red. 5.1 kilohm is green, brown, red, or green, brown, black, brown.
**You should see:** 9.5 to 10.5 kilohms on one, and 4.8 to 5.4 on the other.

**3. Pick a row.** Find an empty short row past the end of the Pico, on the same side as the rails you're using. Row 26 will do if nothing's in it. This page calls it **the Battery row**.
**You should see:** five empty holes in it.

**4. The 10 kilohm resistor.** One leg in any hole of the **plus rail**, the other in the Battery row.
**You should see:** it bridges the red rail and the Battery row, and its bare legs touch nothing else.

**5. The 5.1 kilohm resistor.** One leg in another hole of the Battery row, the other in any hole of the **minus rail**.
**You should see:** both resistors meet in the Battery row. Nothing goes from it to the Pico yet.

**6. Check it with the meter, before the Pico is joined.** Leave the Pico's lead out. Fit **full** cells in the motor box and switch it on. Set the meter to DC volts, black probe on the minus rail, red probe on a resistor leg in the Battery row.
**You should see:** 1.6 to 2.4 volts, about a third of what you read from the plus rail to the minus rail. **It must never be over 3.3.** If it's over 2.5, take the cells out and don't go on: over 4 is the two resistors swapped, and the same as the plus rail is the 5.1 kilohm not touching. 0 volts means the box is off, or the 10 kilohm isn't touching.

**7. Power off again.** Cells out of the motor box.
**You should see:** the meter falls to nought.

**8. Join the Pico.** One jumper wire from the Battery row to Pico **pin 34** (GP28). On the right-hand side with the USB socket at the top, that's the seventh pin down.
**You should see:** one end in the Battery row and the other in pin 34's row, not 33 or 35.

**9. Power on, the Pico first.** Put the lead in the Pico, then the cells in the motor box. Measure again: black on the minus rail, red in a spare hole of pin 34's row.
**You should see:** the same reading as in step 6, give or take 0.1. If it's over 3.3, take the cells out straight away.

**10. Look at the number.** Give it half a minute to find the hub, drive for ten seconds with the wheels off the ground, then open that drive's log.
**You should see:** **Lowest battery**, in volts. It should be a little under what the meter says from the plus rail to the minus rail, because it's the lowest it saw. No such line means the robot found no resistors: power off, and check both ends of all three.

**11. Do step 4's check again, "Check that it stops".** The resistors make a small new path. If the Pico's lead comes out while the motor box is on, a little current reaches the unpowered Pico through the 10 kilohm resistor: about half a milliamp, since (6.6 - 0.6) volts / 10 kilohms is 0.6 and some of that goes down the other resistor. That's far less than a Pico needs to run, so it shouldn't change anything, but nobody has tried it on this robot.
**You should see:** a stopped wheel both times, as before. **If not, take out the wire to pin 34** and tell Claude.

From now on: the Pico's lead in first and out last, and the motor box off when you've finished.

## Three wheels
Same Pico, same program. Once it's wired, tap **Menu**, **Two wheels**, then **Three wheels**: it stops first, then changes over.

| Wheel | Where it sits | Orange goes to |
|---|---|---|
| Front left | 60 degrees left of the front | Pico **pin 1** (GP0) |
| Front right | 60 degrees right of the front | Pico **pin 2** (GP1) |
| Back | straight behind | Pico **pin 4** (GP2) |

Power off first. Red to the plus rail and brown to the minus rail, as before. The sensor and its servo don't change. All three shafts point straight out from the robot's middle, and all three wheels are the same distance from it. There's no foot: three wheels stand by themselves. It needs a third FS90R.

**A body and wheels for it:** `docs/printed-robot.md` has a rover to print, omni wheels included, and a paper pattern for the same robot on card or a tub until then.

**You should see, held in the air:** turning right, all three roll the same way, anticlockwise as you look at each wheel's face. Forwards, the front two turn and the back one doesn't.

## Its sizes
The robot works out where it is by counting its own wheels, so the small map is as good as these numbers. They're at the top of `hub/circuits/boards/part_wheels.py`, and the same lines are copied into `hub/src/circuits/board-files.ts` and `api/src/modules/circuits/board-files.ts`. Tell Claude your three measurements and it can change all of them, then the Gadgets page offers the robot its update.

| Name | Starts at | How to measure it |
|---|---|---|
| `WHEEL_MM` | 60 | Across a wheel, edge to edge |
| `APART_MM` | 150 | Two wheels: from the middle of one wheel's tyre to the middle of the other, where they touch the floor |
| `MIDDLE_MM` | 80 | Three wheels: from the robot's middle to where a wheel touches the floor |
| `TURNS` | 110 | Turns a minute flat out: 110 at 4.8 volts and 130 at 6, by its sheet. Drive a measured metre. If the map says more than it really went, make this smaller by the same share |

It drifts, more on carpet, and starts again from nothing each time the robot's switched on. The map is a sketch.

## What the program does
- `part_wheels.py` tells the hub what it's doing (`POST /drive/robot`) and gets back what to do. The hub answers at once if there's something new, or after a tenth of a second if not.
- **The wheels aren't moved by that loop.** Asking can hold the program up for four seconds when the Wi-Fi drops. So a timer 50 times a second moves the wheels, and nothing the program is busy with can hold it up. When the last good answer is over 400 ms old, it heads for a stop.
- An answer that took over half a second to arrive isn't driven on, and one that isn't exactly the right shape is a stop.
- Speeds rise over a quarter of a second and fall over a tenth. All the wheels get there together, so starting and stopping don't twist it round. Changing direction, the number of wheels or a wheel's flip goes through a stop first. Leaning hard as it meets a wall takes the full quarter of a second, because it turns the last of its way forwards into a turn.
- With drive mode on, a still wheel is told to stand still. A second after drive mode goes off or the hub is lost, the pins say nothing at all, and an FS90R that hears nothing doesn't turn.
- `part_sweep.py` turns the sensor through seven stops over 90 degrees, one every 80 ms, on that same timer, so it never holds the loop up. The nearest thing in the middle three slows it from 40 cm and stops it at 15, for going forwards only, without waiting for the hub. Until it has looked it won't go forwards, which is about a quarter of a second. One lost echo doesn't clear the way: three in a row do. With no servo or no sensor the robot still drives, and reports no echoes.
- If the Pico locks up completely, its watchdog restarts it in just over a second, and a Pico that's restarting or has no program says nothing to the wheels.

### What it says about its wires
- **The battery** is read 50 times a second by the timer that moves the wheels, and each report carries the lowest since the one before, so a short dip isn't missed. One decimal, worked out for 10 and 5.1 kilohm resistors.
- **Are the resistors there?** About once a second it lets the Pico's own weak pull lift the pin and then lower it. A loose pin follows, a pin with the resistors on it barely moves. Loose, or anything in between, is told as not known. So is a reading at the very top of what the pin can measure. A motor box that's switched off is a real nought. A wire that comes off can take about a second to be noticed.
- **What each motor is told** is the pulse's width in microseconds, 0 for none.
- **Whether the pin really pulses** is read off the pin itself, from marks the chip keeps each time a pin goes up or down. Those marks can be wiped by the sensor or the Wi-Fi, so no marks isn't a no. When they're missing it reads the pin itself, where a pulse must be high and where it must be low, three times each. Only a pin at the wrong level is a no, and if it can't catch the moment it says it doesn't know. That can hold a report up by about a twentieth of a second, never the wheels. It shows the Pico's own pin, not the far end of the wire: a wire that has come out of the servo still says yes.
- **An older hub** doesn't know the words about the motors and pins and refuses the report. The robot stops that once, leaves them out until it's next switched on, and drives on about two seconds later. It still tells the battery.
- The battery is only read on a gadget set up as a robot. On a test board, GP28 is left for your own program.
- On a chip other than the Pico's RP2040 it doesn't look at the pins, and says it doesn't know.
- None of this can hold up a stop. If any of it goes wrong it says it doesn't know, and the wheels carry on as before.
- The trolley sends neither: it has no motor box and other pins.

### Measured
On the simulated Pico, reading the pulses off its pins, flat out:
- **The longest a wheel kept turning after the last good answer was 530 ms.** Dozens of drops at different moments took 506 to 530 ms: the 400 ms wait, the tenth of a second it takes to slow down, and up to two 20 ms steps.
- Told to stop by the hub: still within 270 ms, most of which is the hub's own wait and the slowing down.
- A chip locked solid: restarted after 1.1 seconds.

With the same files on the desktop build of MicroPython, over real https to the kit's pretend hub on the same machine: 18 asks a second while driven for a minute, and 10 a second standing still. Over Wi-Fi expect fewer.

### Not tried
Nobody has run this on a real Pico, a real FS90R or a real HC-SR04 yet. That an FS90R stops when its pulses stop is how an ordinary analogue servo behaves, but its sheet doesn't say so. Step 4 is where you find out.

Nor has anyone fitted the two battery resistors. Everything it says about its wires has only been seen on the simulated Pico, and how far a loose pin moves on a real one is from the sheet.

## Where the facts come from
- The Pico's marks for a pin that went up or down stay until they're cleared, and are cleared by writing a 1 to them: [the maker's own list of its registers](https://github.com/raspberrypi/pico-sdk/blob/2.1.0/src/rp2040/hardware_regs/include/hardware/regs/io_bank0.h). MicroPython clears every pin's marks each time any pin it's listening to changes, and the Wi-Fi chip shares that interrupt, so the distance sensor's Echo and Wi-Fi packets both do it: [`gpio_irq` in its source](https://github.com/micropython/micropython/blob/v1.29.0/ports/rp2/machine_pin.c).
- FS90R: analogue, 4.8 to 6 V, 110 turns a minute at 4.8 V and 130 at 6, 650 mA stalled at 6 V, stops at 1500 microseconds give or take 45, 700 to 2300 in all, and more than 1500 is anticlockwise: [the maker's sheet](https://www.mouser.com/datasheet/2/737/FS90R_V2_0_specs-1915423.pdf). That it works from 3.3 V signals, and the adjuster: [Pololu](https://www.pololu.com/product/2820).
- Pico W: 1.8 to 5.5 V on VSYS, so three AA cells are fine there and four are not: [its product brief](https://datasheets.raspberrypi.com/picow/pico-w-product-brief.pdf). This build uses the USB socket, so VSYS stays empty. Never feed both at once.
- HC-SR04: 5 V, a 10 microsecond trigger, 58 microseconds a centimetre: [its sheet](https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf).
