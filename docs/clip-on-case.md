# A case for the controller's clip-on

A box for two Picos and a small screen that sits on top of an Xbox Wireless Controller (model 1914, the one with a USB-C socket). It's in the Design studio: tap the design's name at the top, then **Controller clip-on case** under Cases to print. The design is `clipOn` in `hub/src/forge/cases.ts`.

**It's untried.** Nobody has printed it, there's no printer yet, and nobody has held it against a real controller, screen or Pico. The shapes have been checked against each other in the studio's own engine. That says the parts fit each other, not that they fit your things.

## What prints
Four parts, all flat on the bed with no supports, 223 by 188 by 34 mm laid out together. The studio's rough sum is 45 g and an hour and three quarters, and it could be out by half.

| Part | What it's for |
|---|---|
| Left clip, right clip | the same shape twice. Hooks over the controller's top edge, with a rail on the other side for the box |
| Box | holds both Picos by their short ends, wires hanging below. One USB opening at each end |
| Lid | snaps on with the screen behind its window. POWER and PAD are cut into it |

## What order to print it in
1. **One clip.** It's the only part that touches the controller, and the smallest. Try it, change its sizes, print it again until it holds.
2. **The second clip.**
3. **The lid**, to try the screen in it.
4. **The box**, last: it's the slowest.

## How it goes together
1. Stick soft tape inside both jaws of each clip.
2. Plug every jumper wire on first. Hold the box with the tall post inside it on your left.
3. Lower the Picos in, wires down. The one that takes the power goes at the far side, its socket out of the left end. The controller's one goes at the near side, its socket out of the right end.
4. Lay the screen face down in the lid with its pins nearest the middle of the lid, and hold it with tape or a dab of glue. Its wires hang down between the Picos.
5. Press the lid on: it should click, and it only goes one way round. The tall post is what stops it going on back to front, which would put the wrong word over each socket.
6. Slide a clip on from each end of the box, hook both over the controller's top edge, and slide them clear of the pairing button and the bumpers. A bit of tape stops them creeping.
7. The power lead goes in at POWER. The controller's adapter and lead go in at PAD.

**Never plug PAD into a computer while its power wire is on.** That's why the two sockets come out of opposite ends.

## How it holds on, and why like this
- **Two hooks and the box's own weight.** The box hangs out past the controller's top edge, so its weight tips each clip forward. On paper, that presses the short jaw down on the face and the long jaw up against the back. A clip that's a bit loose should still hold, with the box sagging a little.
- **The clips slide along the box**, so where they go isn't a size. Put each one where your controller has room.
- **Only the clips depend on the controller.** If it's measured wrong, that's one small part to print again, not the box.
- **Not a strap.** One round the middle would cross the USB-C socket and the Xbox button. In Microsoft's picture there's no strip down the front that's clear all the way.
- **Nothing sits on a button.** The controller's lead goes out under the box, between the clips. The box leans 20 degrees towards you so you can read the screen (`tilt_degrees`: degrees, though the Sizes sheet says mm after every number).
- **Turned upside down or shaken, it can slide off.** Sticky-backed hook-and-loop tape inside the long jaws, in place of foam, should stop that. Put its thickness in `pad_thick`.
- The clips have to come off to change the controller's batteries.

## The sizes to measure
Type each into **Sizes** (⋯, or Open Sizes under More) and the rest follows. The range is what this shape stands up to: each was tried at both ends in the engine. Outside it, the design needs changing, not only the number.

| Name | What to measure, and how | My guess, mm | Range |
|---|---|---|---|
| `body_thick` | the controller from face to back, 35 mm in from the top edge and 2 cm to one side of the USB-C socket. Cut a slot in stiff card, widen it until it just slips on, measure the slot | 40 | 25 to 60 |
| `clip_wide` | the clear strip on the top edge between the pairing button and the bumper beside it | 7 | 5 to 14 |
| `front_reach` | how far a clip can come down the face from the top edge, beside the Xbox button, before it's near another button | 14 | 6 to 22 |
| `back_reach` | how far a clip can reach in along the back from the top edge before your fingers would meet it | 35 | 20 to 45 |
| `pad_thick` | one layer of the tape you'll line the clips with, squashed between two fingers | 1.5 | 0.5 to 4 |
| `jumper_depth` | with the jumpers plugged on and bent over, from the underside of the Pico's board to the lowest bit of wire | 22 | 14 to 35 |
| `socket_up` | from the top of the Pico's board to the middle of its USB socket | 1.4 | 0.8 to 2.5 |
| `plug_wide` | the plastic body of the micro-USB plug, across its wide side. Two go in: measure the bigger | 12 | 8 to 16 |
| `plug_tall` | the same plug's body, across its thin side | 8 | 5 to 12 |
| `screen_long` | the screen's whole board, side to side, with its pins at the top | 27.5 | 24 to 34 |
| `screen_deep` | the same board, top to bottom | 27.5 | 24 to 30 |
| `screen_thick` | from the front of the glass to the back of the board, with anything soldered on the back but not the pins | 4 | 2.5 to 8 |
| `window_long` | the part that lights up, side to side, plus a millimetre | 23 | 18 to 26 |
| `window_deep` | the part that lights up, top to bottom, plus a millimetre | 12 | 9 to 17 |
| `window_up` | how far the middle of the lit part is above the middle of the board. Below is a minus number | 0 | -4 to 4 |

## What's from a page and what's a guess
Pages opened on 28 Dec 2026.

- **From a page:** the Pico's board, 51 by 21 by 1 mm ([Raspberry Pi's Pico W datasheet](https://pip-assets.raspberrypi.com/categories/686-raspberry-pi-pico-w/documents/RP-008312-DS-2-pico-w-datasheet.pdf)). Where the USB-C socket, pairing button, bumpers and Xbox button are, from pictures with no sizes ([Xbox Support](https://support.xbox.com/en-GB/help/hardware-network/controller/get-to-know-your-xbox-series-x-s-controller)).
- **The controller's sizes are guesses.** No page with the 1914's sizes was found. `body_thick`, `clip_wide` and `front_reach` were scaled off those pictures, taking the controller as about 153 mm wide. That width is from [a shop's page](https://shop.ee.co.uk/add-to-plan/xbox-wireless-controller) that looks to be for an older one, and [iFixit](https://www.ifixit.com/Device/Xbox_Series_X_Wireless_Controller) says the 1914 is slightly smaller.
- **The screen's sizes are guesses about yours.** Three pages for 0.96 inch screens give three boards: [27.3 by 27.3](https://electronics-lab.com/wp-content/uploads/2025/01/0.96_OLED_diplay.pdf), [26 by 26](https://www.waveshare.com/0.96inch-oled-module-c.htm) and [30 by 30 mm](https://wiki.dfrobot.com/dfr0650/). All light up about 21.7 by 11 mm. That your screen's pins point out of its back, along the top edge, is a guess too.
- **`plug_wide`, `plug_tall` and `socket_up`** are close to what the other cases use (`hub/circuits/boards/cases/shortcut-pad.scad`), and those are guesses.
- **Guesses with no page:** `jumper_depth`, `back_reach`, `pad_thick`, `screen_thick`, and that nothing under the Pico's short ends, between its two rows of pins, is in the way of what it rests on.

## Not checked
Whether the lid clicks or cracks, whether the clips grip a curved controller, how it feels to hold, whether the box gets in the way of your thumb on the Xbox button (its top edge leans back over it, about 40 mm up), and how the screen reads through the window.
