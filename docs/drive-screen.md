# The drive screen

What you look at while you drive the robot: what its camera sees, filling the screen, with a rough map of what it's heard round it.

## Where it is
- **Phone or laptop**: Workshop, then Drive mode. The page is `drive.html`, so on a laptop you can go straight to `https://hub.home/drive.html`.
- **The TV**: say "enter drive mode", or "show me the drive page", or open Workshop along the top and pick the Drive mode tile, or find it in the wall's own menu (Every page, then under Workshop). On a laptop plugged into the TV, open the page and click the picture for full screen.
- Leave the page open and it wakes by itself when drive mode's turned on.
- **To leave it on a tablet or phone showing the wall** (Touch the wall), press **Leave drive mode**, top left. It turns drive mode off if it's on, stops the robot, and the wall goes back to what it showed before.

It needs `DRIVE_MODE` on. With it off, the page and the wall both say so. While drive mode is there but nobody's turned it on, the wall shows the car turning slowly, once a minute; a screen that's slow or asked to keep still gets a picture of it instead.

## Before you start
The page says what's ready: whether the robot's been heard, which cameras are there, and what this device can read to steer with. **Start** turns drive mode on. With no robot, it offers the pretend one.

## While you drive
| Where | What |
|---|---|
| The whole screen | What the camera sees |
| Top left | A small picture of the next view, with its name. Tap it to swap |
| Top right | Who's driving, how far behind the picture is, and the top speed |
| Bottom left | The map |
| The middle | Why it's stopped, in big words |

They fade back when nothing's changed for a few seconds.

**Turn picture,** at the top, turns that camera's picture a quarter of the way round each time you tap it, for when the phone on the robot has slipped or fallen on its side. The robot doesn't stop and nothing on it is touched. It's only on the screen you tap: another screen and a recording stay as they were, and opening the page again starts it the phone's own way up. Forwards is still the robot's own forwards. It can't help with a phone that's fallen flat.

**The delay** is how old the picture is by the time you see it, counted from when it reached the hub. The time it takes to get from the camera to the hub isn't in it, because the hub can't know that. Over 250 ms it says "Slow signal" and your own driving is slowed down to match. A picture more than a second and a half old goes grey and says how old it is.

**The map** has the robot in the middle, pointing up, with rings at 25 and 50 cm. The edge is 1.2 metres away. The bright curves are what its sensor's hearing now: each is as wide as the sensor's beam, because it can't tell where in the beam the thing is. The dots are everything it's heard since it started, and the dashed line is the way it's come. It works out where it is from its own wheels, so the longer you drive, the more the map drifts. It's a sketch.

## See the wiring, live
With **Show the wiring** on in the menu, the robot's own wiring is drawn beside the picture, on the phone and on the TV. The picture moves over to make room, so nothing's in front of it. The two long rows on the side nothing's plugged into are left off the drawing.

| A wire that's | Means |
|---|---|
| Solid | Measured at the Pico. Long gleams running along it mean the Pico felt that motor's pin going up and down |
| Dotted | The Pico says it's sending something, and nothing has checked. It can only feel its own pin, so the rest of each orange wire, to the motor, is always dotted |
| Dim red, brown or black | It joins on to the pack's wires, which are measured. Nothing measures this one |
| Grey | Not known |
| Red | The Pico is sending something and the pin isn't moving. The words say which motor, and the key says "Pin not moving" while it lasts |

- **Under each motor** is which way and how fast it's being told to turn, to the nearest 5%. It's what it's told: nothing on the robot sees the wheel turn.
- **The motor pack's red and black wires** are lit only when its voltage is measured, which needs the battery wire and its two resistors. Until they're fitted, they're left out of the drawing, and it says "Motor pack not measured". Each motor's own red and brown stay dim, because one reading at the pack can't tell whether they're joined. Under 2 volts it says "Motor pack off or flat". Nothing measures how much flows, so nothing moves in those wires.
- **"The robot isn't saying what its wires are doing"** means its program is older than this.
- **All grey** means the robot can't be heard.
- **While Jarvis's card is up,** the wiring moves under the picture on the TV or a laptop. A phone hasn't the room, so it goes away and comes back when he's done.
- On a phone, a red warning takes the key's place when there's no room for both. On a short phone held upright it takes the motors' names too.

The holes are where the drawing puts them, not where yours are: the pins and what joins what are right, but any hole in the same row does. It can't see a loose wire or a short, only what the Pico says and feels.

## The Nunchuk on your phone, the picture on a bigger screen
Open the drive page on both: the phone with the Nunchuk plugged into it, and a laptop on the TV or the TV itself. Nothing's cast. The hub sends the picture straight to the big screen.

**While another screen has the picture,** the phone turns into a controller, with that picture small at the top. It does that with the Nunchuk plugged into it once a button on it has been pressed, or when you use one that's on the Wi-Fi. One lying on the table changes nothing. **While no other screen has the picture,** the phone shows it, with the map, so you can drive with the phone alone. It swaps by itself as that changes, until you press one of the two buttons that swap it yourself; then it stays how you put it until the Nunchuk's gone. As a controller it has:
- **A small picture at the top.** It's the same view, cut the same way, as the big screen, a few pictures a second, so the big screen keeps nearly all the signal. Tap it for full screen, and **Back to the buttons** puts it back. With no camera on it says so and keeps its place, so Stop doesn't move under your thumb when one joins or goes.
- **What the Nunchuk does now,** button by button, with the top speed and the nearest thing ahead of the robot.
- **A big Stop.** It lets go the moment you touch it, then turns drive mode off everywhere. It stays there until your finger's off the glass, so the tap can't land on Start.
- **No sticks on the glass.** With the Nunchuk plugged in they're gone while the picture's showing too, so a stray thumb can't drive. Pull it out and they're back.
- **It slows by the screen you're watching,** not by the phone. If that screen's picture is over 250 ms behind, it drives slower and says why. With no other screen showing the picture it goes slowly, as it does whenever it can't see. With two showing, it goes by the one furthest behind. The hub can't tell which one you're looking at, so a wall in another room with the picture up counts as well. A screen that drops off the network counts as further and further behind for a minute, so close its page if you've finished with it.
- **The menu's highlight moves on the phone,** not on the big screen, since the phone is what reads the Nunchuk. With the Nunchuk on the Wi-Fi it moves on both.

Keep that page in front with the phone's screen on. If it goes to the background or the phone locks, the robot stops.

A 3DS's own picture isn't counted as a screen here.

## Race your own ghost
Works with the pretend robot, with nothing to set up. Menu, **Race yourself**:

1. **Start line here** puts a line just in front of the robot. The clock starts as it crosses.
2. Drive round and back over the line. That's a lap, and it lays out the way round. Or stop somewhere else and pick **Finish line here**: that lap ends when the robot stopped, not when you pressed.
3. The next lap races your ghost: the see-through orange robot on the map, where your best lap was at this moment. The orange line is the way it went.

The time and your best are at the top. A faster lap becomes the ghost.

- **Rings.** The first lap leaves rings along its way, about every 70 cm. The map shows the next one. Each lap has to go through them in order, so cutting across doesn't count. A ring is 60 cm across, so there's room for a better line.
- **Too small to count.** A lap back over the line needs at least 1.2 m of driving and has to get 50 cm from the line. A lap over 5 minutes doesn't count either. The clock just starts again.
- **Kept.** One best lap for the pretend robot and one for the real one, until you beat it. **New start line here** starts afresh, and the old one's kept until you finish a lap from the new line. **Race your ghost** picks it up another day.
- **A real robot that's been switched off** has lost its place. Put it on the start line, facing the same way, and pick **It's on the start line**. A bit of tape on the floor helps.

**How fair is it?** Fair enough to race yourself, not to split tenths.
- The robot has nothing that sees the floor or counts its wheels. It races where it thinks it is, worked out from what it was told to do. A slipping wheel, carpet or pushing sideways against something puts that out, and the lines on the map move with it.
- It adds up lap by lap. The pretend robot, driven round a 4 metre lap by a program, was 1 to 14 cm out after one lap and up to 36 cm after five. Line it up again every few laps. The pretend one is back exactly on its line when you leave drive mode and start again. A start line put down after it's wandered comes back out by that much. A real one hasn't been measured, and could be worse.
- The same program driving the same way round took anything from 19.2 to 19.6 seconds, so a gap under half a second could be luck.
- A lap that runs straight on from the last has a rolling start, and one from standing still hasn't.
- Top speed matters, so your best says what it was at. Drive slows down on a bad signal, and the clock doesn't stop for that, for the menu or for anything in the way.

## The menu
The Menu button, M on a keyboard, or the menu button on any controller. Nothing moves while it's open. Push forwards or back to move the highlight and press the button you hold to drive to pick, or tap. A controller that's on the Wi-Fi by itself works all of it but five things, which are for the screen in front of you: spinning a wheel and checking the wires (the hub can't tell the screen when it's been let go), Steer by tilting it, Use it as a camera and Try a controller.

- **View**: which camera.
- **Slower** and **Faster**: the most it'll do, 20% at a time.
- **Two wheels** or **Three wheels**, and then each wheel by itself:
  - **Hold to spin it** turns only that one, slowly, for as long as you hold it (five seconds at most). If a different wheel turns, two are swapped over. If it goes backwards, **Turn it round**. With something close in front the robot holds back or turns the other wheel, so it says so and doesn't try: give it half a metre of room.
  - **Nudge up** and **Nudge down** are for a wheel that creeps when it should be still. Nudge it until it stops.
- **Drive the pretend robot**, or back to the real one.
- **Steer by tilting it**, on a phone or tablet: keep a thumb on the left stick and tilt it. Tap it again for the sticks. It's only for the one you're holding, and an iPhone asks you first.
- **Use it as a camera**, and **Try a controller**.
- **Race yourself**: above.
- **Show the wiring** draws the robot's real wiring on this screen and the TV. Pick it again to put it away.
- **Check the wires**: below.
- **Leave drive mode** turns it off everywhere, and takes the drive page off the wall.

### Check the wires
Lift the wheels off the ground, then hold **Hold to check**. It watches with everything still for about half a second, then turns each wheel by itself at the same slow speed as **Hold to spin it**. Let go and it stops. It also stops for everything that ends a held wheel, and something close in front stops it starting. Letting go and pressing again counts as letting go. It ends too if anybody else starts driving, or another screen opens the menu, and it won't start while Jarvis is driving. What it saw stays on the page until you leave the menu or hold it again.

| It says | It goes by |
|---|---|
| The signal's there, or that pin isn't moving | The Pico looking at its own pin while it's told to turn that wheel. It can't see the far end of the wire |
| The pack looks off, flat or not joined | 2 V or less with nothing turning |
| It looks like a loose ground or pack wire | The pack's volts differing by 0.3 V or more with nothing turning |
| That looks low | Under 4.4 V with nothing turning |
| No battery reading: its wire isn't fitted, or it's come loose | At least three reports with everything still and no volts in any |
| The robot isn't saying what its wires or battery are doing | Its program is from before this check: no signals and no volts in any report. Update it from the Gadgets page |
| It dipped while the wheel was told to turn | The lowest reading, 0.2 V or more under the pack at rest. 1.5 V or more looks like tired batteries or a loose pack wire |
| No dip, and to check its red, brown and orange wires if it didn't turn | Under 0.2 V while that wheel was told to turn |
| If it didn't turn, it looks like one of those wires isn't joined | The same, when another wheel dipped 0.3 V or more in the same check |
| It could have dipped | The report from just before it was told to turn was missed |

- **These are guesses.** The numbers have never been tried on a real robot, so it says "looks like" and shows what it read. Strong batteries may hardly dip, so if you saw the wheel turn, believe that. Nothing here can see it turn.
- **Without the battery wire** it can only check the signals, and says nothing about power. Nor does it for a wheel whose signal is missing or comes and goes, or if the robot never said it was still first.
- **It goes by the robot's own reports**, about five in half a second. With fewer than three for a wheel it waits, up to a second and a half, and then says it's too few. If you let go early it says how far it got.
- With the pretend robot it runs, but there are no wires to judge.

On the TV through the wall you can see the drive but not pick from the menu, because the wall's own login may only look. Pick on a phone or laptop with the page open. Slower, faster, next view and leave still work from the controller's own buttons.

## Guests, and the lockdown
The camera's in your own room, so with guests here drive mode goes off, the page says so and names nothing, and the wall won't open it. A lockdown shuts it too. Unless you've pressed Record (`drive.md`), a picture is only ever drawn: it isn't kept, it's gone from the screen within five seconds of the last one, and it goes at once when the page is put in the background.

## How it was measured
On 26 December 2026, in Chrome 159 in a cloud workspace with two processors and no graphics chip, with the kit's pretend hub, robot and two cameras on the same machine.

| | Pictures shown a second (12.5 sent) | From reaching the hub to being on the screen |
|---|---|---|
| 1920 by 1080 | 12.5 | 14 ms in the middle, 32 ms at worst |
| 1280 by 720 | 12.4 | 14 ms, 32 ms at worst |
| 1280 by 720, slowed 6 times | 12.3 | 56 ms, 186 ms at worst |
| 390 by 844, slowed 6 times | 12.4 | 44 ms, 166 ms at worst |
| 1280 by 720, on a signal with 120 ms added | 10.9 | 198 ms, 271 ms at worst |

- Swapping between two cameras took 6 to 48 ms, and 68 to 192 ms slowed 6 times. The small picture named the right camera every time.
- Swapping to a third camera that nobody had been watching took 84 to 129 ms. A real phone's camera needs longer to wake.
- After 20 minutes of driving Chrome's page process was at 226 MB, the same as at 8 minutes, with never more than two pictures open.

Not measured: a real phone, TV, camera, robot, or your own Wi-Fi.

## While Jarvis drives himself
Only with `JARVIS_DRIVES` on, and only during a go (`drive-himself.md`). The screen says **Jarvis is driving**, with the picture he decided from, the move he's about to make, what you asked, what he said and what he saw, what's left of the go, and how many pictures have gone today with about what they've cost. When he's done it says why for 20 seconds. Guests, a party or a lockdown clear it at once. If the hub goes quiet it says **Jarvis was driving**, and that it can't tell what he's doing.

- **Stop** is a big button for as long as he's going. It ends his go and leaves drive mode on. On a touch screen it takes the place of the two sticks, so press it first if you want to drive with your thumbs. A controller or the keyboard takes over straight away.
- **On the TV** there's nothing to tap, so it says "Say stop, or pick up a controller".
- **On an upright phone** the map and the race step aside for it, and a small one leaves out what you asked.
- **Record** can't be turned on while he drives.
