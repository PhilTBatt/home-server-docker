# The trolley on a thread

A camera that goes back and forth, made from the starter kit. The kit's stepper motor stays put at one end and winds a loop of thread, and the thread pulls a small trolley with an old phone on it. You drive it from drive mode with whatever you drive the robot with. It can't steer: forwards and back is all it does.

A step at a time, on the wall or your phone: "walk me through the trolley board".

## Why this and not wheels
A phone is about 200 g, and with something to stand on it's about 300. What the kit has to move that with:

| Part | What it could do |
|---|---|
| **Stepper motor and its driver board** | Slow and strong, and it counts its own steps. Its sheet says at least 34.3 mN·m. On a 38 mm milk lid that pulls about 1.8 N, the weight of 185 g. This one |
| Small servo (SG90) | Only turns half way round, so a short arm moves things a few centimetres. Better for turning a camera than carrying one |
| Small motor with the propeller | Fast with hardly any push, and no gears. It can't start a phone moving |

What it has to pull:
- **On wheels**, 300 g needs very roughly 0.3 N. That's a sixth of what there is.
- **Sliding on card over a smooth table**, roughly 0.9 N. Half of what there is, so it should go, but slowly.
- The turn at the far end adds to it. Round something that doesn't turn it can nearly double the pull, which is why that end is a lid that spins on a pencil.

These are sums with typical figures for rubbing, not measurements. The motor also pulls less the faster it turns, and its sheet doesn't say how much less.

**How fast.** At the top speed of 100% the motor makes 400 steps a second, 2,038 to a turn, so a 38 mm lid moves the trolley 23 mm a second: about 43 seconds a metre, and 70 at the usual 60%. A 70 mm jar lid nearly doubles that, and nearly halves the pull. Start with the small one.

## What you need
Everything electric you have.

| Thing | What it's for |
|---|---|
| Pico WH and a breadboard | The same as the robot's |
| Kit's stepper motor (28BYJ-48) and its driver board (ULN2003) | Winds the thread |
| 6 jumper wires, a pin one end and a socket the other | Pico to driver board |
| Jumper wires with a pin at both ends, and the two 2 m black wires | The touch pads at each end |
| Phone charger and a micro-USB lead | Runs all of it. The three AA box with a USB lead does instead |
| Two plastic milk lids, a pencil, a tin or jar | The drum, and the turn at the far end |
| Strong thin thread, about four times as long as the track | Button thread, or dental floss |
| An elastic band, kitchen foil, card, tape | The joint, the touch pads, the trolley |
| A trolley | A toy car or anything small on wheels. With nothing on wheels, a smooth piece of card on a smooth table |

**Why no batteries on the trolley?** Nothing electric rides on it but the phone, which has its own battery. The lighter it is, the less there is to pull.

## The wiring
Pin 1 is top left with the USB socket at the top. Power off, which here means the USB lead is out of the Pico.

| Wire | From | To |
|---|---|---|
| Motor power | driver board **+** | Pico **pin 40** (VBUS), never pin 36, which is 3.3 V |
| Motor minus | driver board **-** | Pico **pin 3** (GND) |
| Coil 1 | driver board IN1 | Pico **pin 4** (GP2) |
| Coil 2 | IN2 | Pico **pin 5** (GP3) |
| Coil 3 | IN3 | Pico **pin 6** (GP4) |
| Coil 4 | IN4 | Pico **pin 7** (GP5) |
| Both ends' ground | Pico **pin 8** (GND) | one foil pad at each end |
| Home end | Pico **pin 9** (GP6) | the other foil pad at the motor's end |
| Far end | Pico **pin 10** (GP7) | the other foil pad at the far end |

The motor's white plug only goes into the driver board one way. Leave the little jumper beside the power pins on.

**Pin 40 is the 5 volts from the USB lead.** The motor takes about 0.3 A from it with two coils on, so the plug has to give half an amp or more, which any phone charger does.

**The pins only ask.** A Pico pin can't run a motor. It tells the driver board's chip which coil to join to the minus side, and the coil's power comes from pin 40.

## The ends
Each end is a block that won't slide, a book say, with two pieces of foil side by side on its face, not touching. The trolley has one piece of foil across that end of it. When the trolley meets the block its foil joins the two pads, the pin is pulled to ground, and the program stops the motor. A push button would want more force than the trolley has: foil wants hardly any. Stand the blocks a little to one side, because the thread has to run past them.

## The thread
Both ends of the thread are tied to the drum, and that's why it can't slip.

1. The drum is a milk lid pushed onto the motor's shaft, which has two flat sides, through a small hole made in its middle. A dab of glue helps.
2. Put the trolley at the motor's end. Tie one end of the thread to the lid's rim, wind on enough for the whole track, and take the rest straight to the back of the trolley.
3. From the front of the trolley, take the thread to the far end, round the loose lid, and back to the drum. Tie it on with two turns wound the **other** way.
4. As the drum turns, one side winds on as the other comes off, so the loop stays the same length.
5. Join the thread to the trolley's front with an elastic band. It keeps the loop tight and gives a little at the ends.

Once it's tied on, don't push the trolley by hand: the motor's gears hold it, and you'd strain them or snap the thread. Try the foil against each book before you tie it.

## What it does by itself
- **It stops when it loses the hub**, about half a second after the last good answer, as the robot does.
- **If the Pico locks up, it stops too.** A stepper motor turns only while the program keeps switching its coils one after another. Nothing switching means nothing turning.
- **It stops at an end** within about a hundredth of a second of the foil touching, and then goes only the other way. It doesn't wait for the hub. The screen says "Something's in the way", which is the block.
- If a foil wire's come off it doesn't know it's at the end. The trolley pushes at the block with that same small force, the motor clicks, and nothing breaks. Let go.
- With the two foil wires swapped it still stops at whatever it meets, and the Pico prints that the ends are swapped.
- The motor's coils go off half a second after it stops, so it stays cool. Its gears hold the trolley where it is.
- Leaning the stick does nothing.

If forwards goes towards the motor, tap **Menu**, **Two wheels**, **Left wheel**, **Turn it round**. Nudging, and two wheels or three, change nothing here.

The map is a line. It starts at nothing when it's switched on, and again each time it touches the motor's end. Distances are for a 38 mm drum: `DRUM_MM` in `hub/circuits/boards/part_trolley.py`, which is copied into both `board-files.ts`.

## Its program
`part_trolley.py` is the robot's `part_wheels.py` with another motor. Asking the hub, checking the answer, giving up after 400 ms, the ramp and the watchdog are the same code. What's its own is a second timer, 400 times a second, that looks at the two ends and then makes a step if one's due. How often one's due is how fast it goes.

An end remembers which way the motor was turning when it was met, so turning the motor round in the menu while the trolley's touching a block can't send it into the block.

A robot has wheels or the trolley, never both: untick **Wheels** and **Sweeping distance sensor** on the Gadgets page and tick **Trolley on a thread**.

### Not tried
All of it was run on the simulated Pico, reading its pins. Nobody has run it on a real Pico, motor or thread yet.

## Where the facts come from
- 28BYJ-48: 5 V, 50 ohms a coil, more than 34.3 mN·m at 120 steps a second, more than 600 half steps a second from standing and 1,000 once going, with nothing to pull: [its sheet](https://cdn.shopify.com/s/files/1/0015/7571/4865/files/datasheet_28BYJ-48.pdf). 400 whole steps is 800 of those half steps, and it's reached over a quarter of a second.
- About 2,038 steps a turn, and 315 mA at 5 V with two coils on: [measured here](https://www.github.com/mgesteiro/steppers).
- One person's fastest at 5 V was 14.5 turns a minute: [their test](https://medium.com/jungletronics/28byj-48-stepper-motor-peak-rpm-658eae6afe2f). This tops out at 11.8.
