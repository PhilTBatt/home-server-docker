# 0384. The Nunchuk works the hub app

- Date: 2026-12-28
- Status: accepted

## Context
A Nunchuk plugged into the phone worked the wall, the music and the robot, but did nothing in the hub app it was plugged in beside. The hub decides what its buttons do, never a page (record 0376), and the hub can't see what's on the phone's screen.

## Options considered
- The page reads the buttons and moves itself: least work, but then two places decide what a button does, and a press could count in both.
- The page says where it is, the hub picks the set and works out the move, and the page carries it out: chosen. A press has one meaning, and drive mode still comes first.
- Pressing things in the app through the hub's own list of moves: only covers what's on that list, and most of the app isn't.

## Decision
With each message a logged-in page may say `at`: `app`, or `app-wall` on the Wall tab. The hub answers with the moves once each, and the page moves a highlight and presses what's lit as a finger would. Jarvis's talk button and the sheet that holds his yes are marked `data-finger`, and the highlight never lands there.

## Confidence and the case against
Fairly sure. Against it: Z can now press anything a finger can on those pages, so an accidental tap counts. It has to be lit and on the screen first, and what asks "are you sure" still asks.

## Consequences
Any new way to say yes to Jarvis in the app needs `data-finger`. The Nunchuk's own Wi-Fi key can't use this: only a page that's logged in can. Pages that open outside the app don't read it.
