# Controllers, and the Nunchuk

Anything you pick up can drive the robot: a game controller, a Wii Nunchuk, the keyboard, two sticks on a touch screen, or the phone's own tilt. You can put one down and pick up another half way. One rule covers all of them: **it only moves while you're holding the button to go.** Let go and it stops.

`hub/drive-try.html` is the page to try one on. It says what it thinks you're holding, draws a robot that moves as you do, and lists that controller's buttons, lighting each as you use it. Nothing on that page moves the real robot, and no menu opens there: Menu and Next view only light up as the press gets through.

**On real parts, a Nunchuk has only been tried on the try-it page, plugged into a phone:** the stick, the tilt, Z and C all got through. The rest has been run on a simulated Pico with made-up wires, and in Chrome with made-up controllers. The steps below are in the order that finds a fault soonest.

## What does what
| | Hold to drive | Forwards and back | Lean, or slide | Turn | Next view | Slower, faster | Menu | Leave |
|---|---|---|---|---|---|---|---|---|
| Nunchuk, tilting | Z | push it, pull it | lean it | thumb stick, or twist | tap C | hold C, stick down or up | hold C for a second | |
| Nunchuk, by its stick | Z | thumb stick | | thumb stick, or twist | tap C | hold C, stick down or up | hold C for a second | |
| Xbox controller | right trigger | left stick | left stick | right stick | Y | LB, RB | Menu | B |
| Keyboard | Space | W, S | Q, E | A, D | V | - and = | M | Esc |
| Touch | a thumb on the left stick | left stick | left stick | right stick | on the drive page | in the menu | on the drive page | on the drive page |
| The phone's tilt | a thumb on the left stick | tilt it | tilt it | right stick | on the drive page | in the menu | on the drive page | on the drive page |

- On two wheels it can't slide, so leaning steers it.
- What you're holding wins. If two are held, the first keeps it until you let go. Then the other carries on if they're on the same device, and has to be let go and held again if it's on another.
- A button that's already down when a controller is first seen doesn't count until you've let it go once.
- If you go to another tab or window, it stops there and then.
- **A game controller that says nothing new for three seconds stops the robot,** in case its battery's gone: the browser goes on showing its last push. If you were only holding it very still, move a stick a little and it goes again. A dead one keeps the controls until the browser drops it, so nothing else can drive for those few seconds.
- **"Let go, then hold again"** means it was already held when something ended: the menu shut, the robot changed, or somebody else stopped driving.
- The phone's tilt is off until you ask: **Steer by tilting it** in the drive page's menu, or **Tilt this phone instead** on the try page. However you're holding it as your thumb lands is level.

- **With the Nunchuk plugged into a phone, the sticks on its screen and its tilt are off,** so a stray thumb can't drive. `drive-screen.md` says what the phone shows then.

## What else the Nunchuk works
The hub gives the Nunchuk one of a few sets of buttons, and the phone shows which one it's on and what each button does.

| | The robot | The wall's menus | Music | Lights | The game | Turn it | Pointer | The hub app |
|---|---|---|---|---|---|---|---|---|
| Stick | turns it, or drives it | moves the highlight, and keeps going while it's held | left and right skip, up and down are the volume | left and right pick a light, up and down are brighter and dimmer | rolls the marble | up and down are nearer and further, left and right change tab | moves the pointer | moves the highlight, and scrolls when there's nothing near |
| Tap Z | | picks what's lit | play or pause | on or off | starts, or starts again | puts it back to how it started | clicks | opens what's lit |
| Hold Z | drives, and letting go stops | lean left or right for the place before or after, along the top of the TV | roll it like a knob for the volume | roll it like a knob for brighter or dimmer | nothing extra: tilting rolls the marble without it | tilt it to turn it in your hand | tilt it to aim | lean left or right for the tab before or after |
| Tap C | next view | back | likes the song | back | leaves the game | back | back | back |
| Hold C | the menu | the menu | the menu | the menu | the menu | the menu | the menu | the Menu, and holding it again shuts it |

- **Which set it's on follows the screen.** It's the robot while drive mode's on, the game while the marble maze is up, Turn it on a page with a 3D thing, music while Now playing is on the wall, the lights while Your room is, and the menus the rest of the time. While the wall's menu is up it's always the menus.
- **Going past the music doesn't stop you.** While something on the TV has the highlight round it, the stick goes on moving that. Tap Z on Watch and play and the highlight goes away, and then it's the music. To get back, hold C for the menu and tap C to shut it: the highlight's on the place along the top again. With Music pinned it stays the music, until you change that in the menu under Nunchuk.
- **Your room is the lights, once there are some.** With Your room on the TV and nothing lit, the stick left and right goes from all the lights through each one by name, up and down dims it, and so does holding Z and rolling it like a knob. Tap Z for on or off, and tap C to go back. The TV says which it is and rings it in the picture, with a bar for how bright it is. A light that's off comes on low when you push up, and none goes under its least. One that isn't answering says so. After a minute of not being used it's back on all of them. You can pin it like the music, for any page. With no light set up in the hub, none of this is there and Your room works as it did.
- **On a page with a 3D thing, it turns it.** That's the board, print or PC on the workbench, the robot on Robots, and the shape on the printer's page. With nothing highlighted, the TV says "Hold Z and tilt to turn it. C goes back" the first time you use the Nunchuk there each time the page is opened. One that's only lying there says nothing and doesn't keep the page up. Lean it to turn the thing, push or pull to tip it. It counts from how you were holding it when Z went down, and stays where you leave it, so let go, straighten up and hold Z again to go further round. Stick up and down is nearer and further, left and right goes to the tab beside on a page that has them, and a tap of Z puts it back. It's back how it started the next time the page is opened too. C and the menu are as for the music. It only ever turns the picture: no robot moves.
- **In the Gadget, Design and Robotics studios it turns what's on the page** while it's plugged into that phone or laptop. Over the Wi-Fi it works the TV and not those pages. The stick left and right spins it slowly there. C goes back a page.
- **The hub app is for when it's plugged into the phone or laptop that has the app in front.** It works the app on every tab, whatever the wall is showing, but on the Wall page it works the wall if a screen has the wall open. A page that opens outside the app, like the Circuit studio, doesn't read it. Pinned to music, the lights or the pointer, it does those from the app too.
- **While drive mode's on, holding C opens drive mode's menu,** on the drive page and nowhere else, whatever's pinned. A wall that's open says so.
- **You can pin one** in the wall's menu under Nunchuk, in drive mode's menu, or on the phone (Wall, then Trackpad). A pinned set stays put in drive mode too, so Z won't drive until you put it back on Follow the screen. The pointer is only ever pinned.
- **Tilting does nothing without Z, except in the marble maze,** and Z being let go always stops the robot.
- **The set never changes while Z is held.** After it has changed, Z has to be let go once and the stick has to come back to the middle before they count.
- **Drive by the stick or by tilting** is in drive mode's menu, under Nunchuk, and on the phone.
- It needs `DRIVE_MODE` and `PICO_GADGETS` on. Music needs Spotify set up, the pointer needs the wall, and the lights need `LIGHTS` with at least one light set up; without them that set isn't offered.
- It can't say yes to Jarvis, talk to him or unmute him, though picking an example on Ask Jarvis asks him that one. With guests here or in a lockdown it does nothing, except that a button you've set to Stop everything still stops the robot with guests here. It can pick anything in the wall's menu, though, and Mute Jarvis is in there: only the server can undo that.
- **A tap of Z is under 0.6 seconds.** Hold it longer and let go, and nothing's picked.
- Plugged into a phone or laptop by USB, it works these from the hub's app or the wall when that's the page in front there, and from the drive page once drive mode's on. A page that isn't in front reads nothing. Driving from the app or the wall goes slowly unless some screen has a fresh picture.

## Drawing a move in the air
Squeeze C and Z together, draw a shape, and let go. The hub gets the shape as you let go, and does what you've set that one to do.

- **Together means** C first and then Z, or Z and then C within about a tenth of a second. With Z held longer than that, C changes the speed as before, or is a tap.
- **It lets go of the robot the moment you squeeze,** and the stick and the tilt do nothing while you draw. C is no tap and no menu then.
- **Let go of both before you drive again.** Z doesn't count after a move until you have.
- It ends by itself after 4 seconds.
- **Teach it first,** on the phone: Workshop, then Nunchuk (or Wall, then Trackpad), then **Moves in the air** at the bottom. Name the move, pick what it does, and draw it five times. Nothing happens in the room while you're teaching.
- **It says when it isn't sure,** on the screen, and does nothing. If it misses one often, or you hold the Nunchuk differently another day, teach it a few more goes: it keeps 12.
- **It won't do anything while drive mode's on.** The screen says so.
- If the Nunchuk stops answering half way, or you press one of your extra buttons, that move is thrown away. So is one you're drawing as you go to another tab, with the Nunchuk plugged in.
- It works on the Wi-Fi, or plugged into a phone or laptop with the hub's app or the wall in front. **Not on the drive page while it's plugged in there:** a move drawn there does nothing.
- On a Linux laptop small movements don't come through, so a gentle shape may not be known there.
- Not tried on a real Nunchuk yet, only on the simulated Pico.

## The marble maze
Say "play the marble maze", or pick Marble maze under Watch and play. The Nunchuk is the game's for as long as that page is up, if it's on Follow the screen and drive mode's off. Plugged into a phone with the hub app in front, it works the app instead.

- **Tilt it to roll the marble,** or push the stick. No need to hold Z. Push it away from you and the marble goes up the TV.
- **Tap Z** to start, and for a new maze. **Tap C** to leave. **Hold C** for the menu, and the clock and the marbles stop while it's up, in a race too.
- **For two, tap Z on the other Nunchuk.** Both get the same new maze, set off side by side after a count of three, and the first one home wins. Gold is 1 and blue is 2. They go through each other, so nobody can block the way.
- A second one that's been still for a minute, or off for twenty seconds, drops out.
- Something ringing over the maze only pauses it. A page that's loaded again halfway through a round can't know where the marble was, so it asks for Z rather than timing half a round.
- Your best time is kept. The mazes are all about as long as each other, so one time can be fairly put against another.
- With no Nunchuk, a laptop showing the wall plays it: space to start, then the arrow keys.
- **If the marble lags behind the tilt,** the Pico still has its older program. On the Wi-Fi it fetches the new one by itself. The stick is quick either way.

## The Nunchuk
It's a thumb stick, two buttons and a tilt sensor, on four wires. A Pico reads it and is a controller in one of two ways, and picks by itself:

- **Plugged into a laptop or phone by its USB lead,** it's a game controller for that device. Nothing to install, and it needs no Wi-Fi.
- **On its own power** (a charger, a power bank, batteries), it's a gadget on your Wi-Fi, and drives whichever screen you're watching.

A TV or the server counts as a computer too: plugged into one of those, it's their game controller and not on the Wi-Fi.

### What you need
- A Nunchuk, and a Pico WH with MicroPython on it.
- A breadboard for the Pico to sit in. Every hole in one short row is joined, so a second wire for the same pin goes in the hole beside the first.
- Four jumper wires with a pin on both ends: one end goes in the Nunchuk's plug, the other in the breadboard. (With the Pico not in a breadboard, you'd want a socket on that end, to push onto its pins.)
- A USB lead that carries data. One that only charges looks the same and won't work for the USB way.

### 1. Try the page first
Open `https://hub.home/drive-try.html` on your laptop, click the page, hold Space and press W.

**You should see:** "You're using the keyboard", and the drawn robot going forwards while Space is down.

### 2. The wiring
Pull the Pico's lead out before you move a wire, every time.

Look into the end of the Nunchuk's plug. There are two rows of three holes, and a notch in the middle of one long side. **Turn it so the notch is on the left:**

```
        +----------+
   GND  |  o    o  |  SDA
        +          |
  notch  > .    .  |        the middle two aren't used
        +          |
   SCL  |  o    o  |  3.3 V
        +----------+
```

| Hole, notch on the left | What it is | Pico pin | Counting round the Pico |
|---|---|---|---|
| top left | ground | GND | 8 |
| bottom left | SCL, the clock | GP5 | 7 |
| top right | SDA, the data | GP4 | 6 |
| bottom right | power, 3.3 V | 3V3(OUT) | 36 |

- **Check the notch before the power goes on.** The other way up, power and ground swap over, and that can kill the Nunchuk.
- **Never 5 V.** VBUS and VSYS, at the end by the USB socket, are too much for it.
- **Don't trust the wire colours.** If you cut the lead or buy a copy, the same colour can be a different wire. In one pair that was opened and compared, red was 3.3 V in the real one and *ground* in the copy (https://raw.org/software/drivers/nintendo-nunchuk-driver/). Go by the hole in the plug, and check each cut wire against it with the multimeter's beep.
- The plug's drawing is from https://www.espruino.com/Wii.

### 3. Is it there?
In Thonny, in the Shell at the bottom:

```python
from machine import I2C, Pin
[hex(one) for one in I2C(0, sda=Pin(4), scl=Pin(5), freq=100000).scan()]
```

This asks every address on those two wires who's there.

**You should see:** `['0x52']`. That's the Nunchuk.

- `[]`: nobody answered. Check the notch, then that each wire is pushed right in, then that GP4 and GP5 aren't swapped.
- `[]` with the wires right: add a 4.7 k resistor from GP4's row to 3V3's, and another from GP5's row to 3V3's. Some Nunchuks have them inside and some don't.

### 4. Make it a gadget
On the phone: Gadgets, the plus (Add a gadget), Nunchuk. The rest is the same as any other gadget, and is in the README under "Gadgets you built from a Pico". It needs `PICO_GADGETS` on.

**You should see:** Heard just now under it on the Gadgets page, after two or three minutes. It fetches the Nunchuk's part by itself in that time and restarts once.

### 5. Plug it into the laptop
Pull its lead out and put it back. **Hold the Nunchuk the way you'll drive with it, upright like a plane's stick, and keep it still for the first five seconds:** that's when it learns what level is. Then open the try-it page, and press and let go of Z once. A browser doesn't show a controller at all until something on it has been pressed.

**You should see:** "You're holding a Nunchuk, plugged into this device". Push it forwards and "Forwards and back" lights up. Hold Z as well and the drawn robot goes.

- Nothing at all: press and let go of Z again, with the page clicked first. Then try another lead.
- It drifts by itself: it wasn't still, or not upright, at the start. Pull the lead out and in, or unplug the Nunchuk and put it back.
- Forwards goes backwards: say so. The directions come from other people's measurements, and nobody has held yours.

Then the same on the phone, with a USB-C lead or adaptor that takes the Pico's lead.

### 6. On its own
Plug it into a charger or a power bank. Some power banks switch off after half a minute because a Pico takes so little: use another, or a charger. Three AA cells work too, to VSYS (39) and GND (38). **Take the cells out before the USB lead goes in:** the two together can push current back into them (the Pico W's datasheet says to use a diode if you want both).

Turn drive mode on, open the try-it page, and hold C for a second.

**You should see:** the menu open on the drive screen, and "You're holding a Nunchuk, over the Wi-Fi" on the try-it page. Nothing moves while the menu's open, so this is the safe way to look at it. Hold C again to shut it. After that, Z drives.

### 7. Twist, if you want it
Without this, the thumb stick turns the robot. With it, twisting while you hold Z does too, and the stick still works. Add either one and the Pico finds it by itself at the next start:

- **A Wii MotionPlus** between the Nunchuk and the wires. The Nunchuk plugs into it, and your four wires go into its plug, notch on the left as before. No soldering.
- **The kit's MPU-6050** beside it on the breadboard, a wire each from the same four rows: VCC to 3V3, GND to GND, SCL to GP5, SDA to GP4. Its pins probably need soldering.

Hold it against the Nunchuk any way round. It works out which way is up from how it moves, so it doesn't have to be straight, but it does have to move with the Nunchuk. With the MotionPlus, push, pull and lean it both ways for a few seconds first: until it has seen it lean two ways it can't tell a twist from a tilt, and it leaves the turning to the stick.

**You should see:** on the try-it page, "Turn" lights up when you hold Z and twist it without touching the thumb stick, and doesn't when you only lean it. If it never does, pull the Pico's lead out, check the wires, and start it again: it only looks for one as the Nunchuk starts.

### Add a button
You can add up to four push buttons of your own, and pick what each one does on the phone: change control set, stop everything, go home, the menu, play or pause, or the lights. No code to change.

**The idea:** each of these pins on the Pico is held gently "up" from inside. The button joins its pin to ground. Press it and the pin is pulled "down", and the Pico sees that. So a button is two wires, with no resistor and no power wire.

| Button | Pin | Counting round the Pico | Its ground |
|---|---|---|---|
| 1 | GP9 | 12 | GND, 13 |
| 2 | GP10 | 14 | GND, 13 |
| 3 | GP13 | 17 | GND, 18 |
| 4 | GP14 | 19 | GND, 18 |

They're down the same side as the Nunchuk's own wires, and each is right beside a ground. Any GND pin works as well as any other. You need a push button from the kit and two jumper wires with a pin on both ends. Do button 1 first, all the way through.

1. **Get the newest program on it.** The Pico has to know about the buttons before you add one. Give the Nunchuk its own power near your Wi-Fi, and look at it on the Gadgets page.

   **You should see:** Heard just now, and no Update ready. If it says Update ready, tap it and wait for it to restart.

2. **Power off.** Pull the Pico's lead out, and take the batteries out if it has them. A wire in the wrong hole does nothing while there's no power.

   **You should see:** the Pico's little light is off.

3. **Put the button in.** It has four legs, but it's really only two: legs that face each other across the button's body are joined inside all the time. Push it into an empty part of the breadboard so it sits over the long gap down the middle, two legs on each side.

   **You should see:** it sits flat, with no leg folded under it.

4. **The ground wire.** Pick one leg. Put a wire from a hole in that leg's short row to a hole in the row of the Pico's pin 13, GND.

   **You should see:** one end in the same row as the leg, and the other in the same row as pin 13. Pin 1 is by the USB socket, on the left with the socket at the top, so count 13 down from there.

5. **The other wire.** Use the leg **diagonally opposite** the first one. The diagonal is always one from each of the two pairs, so it works whichever way round the button is. Put a wire from that leg's row to the row of pin 12, GP9.

   **You should see:** two wires on two opposite corners of the button, going to two pins next to each other on the Pico.

6. **Power on, without touching the button.** One that's held down as the Pico starts doesn't count until you've let it go. Then on the phone: Workshop, Nunchuk (or Wall, Trackpad), and at the bottom of the card open **I've added a button**. Press your button.

   **You should see:** the light by Button 1 come on for about a second.

   - No light at all: check the two wires are on opposite corners, and count the pins again.
   - The wrong light comes on: the wire is on another button's pin. That's fine, use that row on the phone.

7. **Pick what it does** in the list beside the light, and press it again.

   **You should see:** the words under the Nunchuk's guide say what it did, like "Nunchuk: Menus". The button is in the guide now too.

What each one does:

- **Change control set** goes to the next set that's there (follow the screen, menus, music, lights, pointer) and says which. It's the same as picking one on the phone, so it stays there till you change it. With Z held, the change waits till you let go.
- **Stop everything** stops the robot and leaves drive mode, on any set, then pauses the music. The robot goes first, and nothing Spotify does can hold that up. With guests here it still stops the robot, and leaves the music alone.
- **Go home** puts the wall on Home. **The menu** opens the wall's menu, or the app's own Menu when the Nunchuk's working the app. While drive mode's on it only says where that menu is.
- **Play or pause** and **Lights on or off** do that whatever's on the screen.
- Any of them takes over from the robot when it's driving itself or Jarvis is driving it, so it stands still. Apart from that only Stop everything does anything to the robot. With guests here the others do nothing, and in a lockdown the robot is stopped already.
- **It isn't an emergency stop.** It goes over the Wi-Fi or through the phone like everything else. Letting go of Z is still the quickest stop, and the robot stops by itself if it hears nothing.
- They work on the Wi-Fi, and with the Nunchuk plugged into a phone, a Windows PC or a Mac. **Plugged into a Linux laptop they do nothing.** None of it has been tried on real parts yet, only on the simulated Pico.

### Without tilt
On the Gadgets page, the Nunchuk has "Tilting the Nunchuk drives". Turned off, the thumb stick does forwards, back and turning, and it can be held any way up. It takes effect the next time the Pico starts.

### Only the hub, or the whole phone
Plugged into a phone, a game controller works more than the page you're on: in any app that doesn't read controllers, Android turns a push of its stick into arrow presses and most of its buttons into OK or Back. So the Nunchuk comes set to work only the hub. On the home screen and in ordinary apps it does nothing. A game that reads controllers for itself may still notice it.

On the Gadgets page, open the Nunchuk, tap the three dots and untick "Plugged in, the Nunchuk works only the hub" and it works the home screen and other apps too, as well as the hub. Either way it takes effect the next time the Pico starts, on the Wi-Fi. On its own power it never touched the phone's home screen, so there it changes nothing.

### If a program on it goes wrong
Hold C while you plug it in, and keep holding for five seconds. It leaves the USB part out, so the Pico is only the ordinary serial port Thonny knows. Thonny can still talk to it either way: press Stop, then do what you want straight after, because a gadget's watchdog starts it again about 8 seconds later.

## What it does when something's odd
- The Nunchuk stops answering (a wire pulled, a bad joint): it lets go within a fifth of a second, looks for it twice a second, and takes level again when it's back. Z has to be let go before it counts again.
- The wires say all noughts or all ones: that's no Nunchuk, so it's never read as Z held. One wrong report among good ones presses nothing: Z and C count once two reports running say so, about a hundredth of a second later. Letting go of Z still counts from the first.
- The Pico hangs while it's plugged in with Z held: every message over USB carries a beat, and a page that hasn't seen it change for 0.3 seconds lets go.
- It's picked up a whole other way from how it started (more than 60 degrees): the moment you press Z, how you're holding it is level. So it doesn't shoot off.
- Its Wi-Fi goes, or the hub: nothing arrives, the hub forgets it after 0.3 seconds, and the robot stops.

## For whoever works on it
- **Its messages** go to `POST /drive/hand`, over the Wi-Fi or from a page: the same as any controller's with `y`, the stick's up and down, and the answer has `set` (and `look`, how far it's turned, for a page that says `at: "studio"`). `api/src/modules/nunchuk/hand.ts` turns them into what the set does. `GET /drive/hand` is what the phone shows, and `PUT /drive/hand` `{ pin, steer }` is what you pick, kept in `/data/nunchuk.json`. A Pico with the program from before this still drives, and its stick's up and down count for nothing till it updates itself on the Wi-Fi.
- **Extra buttons:** a message may have `extra`, four bits, and has it only while one is pressed. `PUT /drive/hand` `{ extras: [four of them] }` picks what they do, kept by itself in `/data/nunchuk-extras.json` so a hub from before them still reads `nunchuk.json`, and `GET /drive/hand` has `extras`, each with `gpio`, `does` and `pressedMs` (how long ago, or `null`). A hub from before them answers 400, so the Pico leaves them out for a minute and goes on driving. Over USB a press is the beat at 21 to 24 for a tenth of a second (`pressing` in `nunchuk_usb.py`, `extraOf` in `drive-sticks.js`), which every older page reads as the stick at rest. Linux hands a controller's sticks on stretched, so those sizes can't be told apart there and a page on it reads none.
- `hub/drive-sticks.js` is the only place a page reads a controller. `createSticks({ send, hand, only, ageMs, surface })`: the page's own `send` posts one message and gives back the hub's answer, or `null` if it failed. It slows the driving as the picture gets old (`calm`, from `ageMs`), so the page doesn't. `tilt()` asks for the phone's tilt, from a tap, and answers whether it's on. `stop()` turns it off again.
- **A drawn move** goes to `POST /air-moves/drawn` in one message, from the Pico on the Wi-Fi or from the page (`hub/nunchuk-pass.js`): `{ v, boot, n, from: "nunchuk", every: 20, felt }`, where `felt` is up to 200 readings of right, ahead and up in fiftieths of a g, with level and still about 0, 0, 0 when it's held flat. A failure gets one more go with the same `n`, so the hub can tell it's the same one, and any 4xx gets none. The message that lets go of Z as a move starts has `drawing: true`, so the hub doesn't take Z for a tap. The hub answers `{ did, ok, said, move }`. What it knows is in `/data/air-moves.json` and it's read and changed on `/air-moves`, from the phone's login only.
- **How it knows a move:** it cuts off the still ends, evens the drawing out to 32 points, takes most of the lean and the size away, then stretches it in time to fit each of your recordings and sees how far off it is (dynamic time warping). It's the nearest one's move, but only if that's near enough and clearly nearer than any other move. There's no training: a new recording counts at once.
- **A glove or a sensor in the room** sends the same message with `from: "glove"` or `from: "hand"`. It's taught the same moves in its own way, and only its own recordings are used for it. Neither is built yet.
- Over USB a move is a stream: the beat at 17, about every 20 ms, with right, ahead and up in the bytes the lean, the push and the turning are in the rest of the time. A beat of 16 after it says the Nunchuk was lost, so there's no move. `createSticks({ drawn })` gets the whole of it once, as `{ boot, n, every, felt }`. Linux flattens the middle eighth of every axis and the ends, so there anything under 16 reads as 0 and anything over 112 as 112. Android keeps back a change under 4, so a reading on a phone can be 3 out.
- Over USB, set to work the whole phone, the Pico is a game controller called "Home Hub Nunchuk": sixteen buttons and four axes, 48 bits, on its third interface, with MicroPython's own serial port left as it was. X is the lean, Y the push (up is forwards), Z the turning, Rz the beat. The beat has the stick's up and down in it: its size is 26, and 2 for each of 15 steps from down to up, and 1 that comes and goes, missing out 40 and 55 (with 25, the older program's three), with the sign swapped every report (`beaten` in `nunchuk_usb.py`, `pushOf` in `drive-sticks.js`). Button 8 is Z held, 7 next view, 12 the menu, 14 slower, 15 faster.
- Those buttons and axes were picked because every browser can be read from them. Chrome numbers a controller it doesn't know in three ways: by its usage on Windows and a Mac (six axes, the beat sixth), in order on Linux (four axes), and through Android's own names on a phone (four axes, seventeen buttons or more, with buttons 3, 6 and 13 left out or moved). From Chrome's own source, `device/gamepad` in https://github.com/chromium/chromium.
- **Set to work only the hub,** which is how it comes (the option `hubonly`), it's "Home Hub Nunchuk, hub only": the same sixteen buttons and eight axes, 80 bits. X and Y are always 0, since those two are what Android makes arrow presses from. Z is the turning and Rz the beat. The lean is on Dial and Brake and the push on Wheel and Accelerator, twice over, because no one pair is read everywhere: Chrome on a phone hands on only the last two, as buttons 7 and 8's values, and a computer may list those two either way round. Button 8 is Z held and 7 next view as before, and 9 the menu, 10 slower, 16 faster, none of which Android makes a press from. A phone's page can't see those three, so each is a beat too, of 18, 19 and 20. `readHubNunchuk` in `drive-sticks.js` reads it, and `hub/nunchuk-phone-rig.js` is Android's rules and each browser's numbering, for the tests. From Android's own `ViewRootImpl.java` (`SyntheticJoystickHandler`), `Generic.kl` and `Generic.kcm`, in https://github.com/aosp-mirror/platform_frameworks_base.
- The tilt's signs are Dolphin's (`IMUAccelerometer.cpp` and `MotionPlus.cpp` in https://github.com/dolphin-emu/dolphin) and agree with the readings on https://wiibrew.org/wiki/Wiimote/Extension_Controllers/Nunchuck : a lean to the right and a tilt forwards both make their number bigger.
- A MotionPlus has no sense of down, so its up is learnt: `Axis` in `nunchuk.py` compares how the Nunchuk's tilt changes with what the MotionPlus says at the same moment. The MPU-6050 has its own, and uses that.
