# 0353. The breadboard is drawn the way round a real one is

- Date: 2026-12-24
- Status: accepted

## Context
Since patch 400 the circuit studio has drawn its breadboard with column 1 on the left and row a at the top. No real breadboard is like that. Put column 1 on the left of a real one and row j is at the top and row a at the bottom, with the outermost line beside row a being plus. The studio's board was a mirror image. On a screen that did no harm: the hole names, what joins what and which hole each of the Pico's pins goes in were all right. Beside a real board it does. "The top rail" is the other rail, "the flat face towards the bottom" puts a transistor in back to front, a sensor's little board lies over the holes its wires need, and a camera that knows the board by the drawing would read b7 as i7.

## Options considered
- Leaving the picture and only changing the words: the ring on the TV and the drawing would still be the other way round from the board under my hands. Not chosen.
- Keeping row a at the top and putting column 1 on the right: true to a real board seen from the other side, but the numbers would run backwards. Not chosen.
- Renaming the rails (`tp`, `tn`, `bp`, `bn`) to match where they now are: every saved circuit holds those names. Not chosen: `tp` and `tn` are still the pair beside row a, whatever is said on screen.

## Decision
Everything that draws, squares up, points at or talks about the board has column 1 on the left, row j at the top and row a at the bottom. No hole's name changes, so a saved circuit means exactly what it did. A sensor's board lies on the side of its pins that a real one does. In the room, filament box and room box builds, the tilt and light meter starters and two of the kit checks the sensor is turned round to match, so its board hangs off the edge and its wires' holes are clear; in the glove lesson it's moved to row j for the same. The keypad, the joystick and the distance sensor have their pins along the bottom edge, so their starters and the shortcut pad lesson now wire them from row j with the part above the board: from below, their leads would read right to left. Which leg joins which is the same in every one of them.

## Confidence and the case against
Sure of the way round: checked against shops' photos of a half-size breadboard, a GY-521 and an SHT40 board, Adafruit's photo of the VEML7700 board, and the Pico's own pin drawing, which also put its BOOTSEL button, memory chip and crystal on pin 1's side in the drawings. From memory, not a photo: that a small OLED's pins run along the top of its screen, and which edge the joystick's and the distance sensor's are on. The BME280 and the dial come on a lead, so theirs is drawn on whichever side leaves the holes clear. The case against is that I'd got used to the old picture, and that a sensor in a circuit saved before this may now be drawn over holes its wires use. That's what would have happened on the desk; turning the sensor round and moving its wires to match puts it right.

## Consequences
- `rowNames` and `rows` are in the order the rows run down the picture, and anything else that needs the order holds the same one. A position is worked out from them, never from a letter's place in the alphabet.
- "Top" and "bottom" in anything said, written or sent to Claude are the picture's, with column 1 on the left.
- `hub/circuits-way-round.test.js` holds it to a real board: the rows, the Pico's corners and what's on pin 1's side, which side a sensor's board lies, that no words are drawn upside down, and that every starter, lesson and kit check joins the same legs it did before.
