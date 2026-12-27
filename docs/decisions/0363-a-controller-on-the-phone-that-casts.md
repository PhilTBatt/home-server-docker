# 0363. A controller on the phone that's casting works the wall through the phone's login

- Date: 2026-12-25
- Status: accepted

## Context
A controller works the wall through the pad service on the server (record 0337). When the wall is cast from the phone, the TV is showing the phone's own screen, and the controller may be joined to the phone instead: an Xbox pad remembers one Bluetooth device at a time. Phil asked for the same highlight, strip, menu and Back there, his own buttons, hold to talk through the phone's microphone, and that anything not only on the screen goes to the hub with the phone's login.

The page on the phone can read a controller itself (the browser's Gamepad API), and only while it's the page in front.

## Options considered
How the presses reach the wall:
- **Send every press to the hub, as the pad service does:** one path, but the highlight would wait for a round trip, and the phone would need a gadget's token of its own. Not chosen.
- **The page works the highlight itself, and asks the hub only for what isn't on the screen:** chosen (Phil's words, Claude's detail).

How it asks (Claude's picks from here on):
- **The routes there are:** the trackpad's takes only its own dozen moves, and the wall screen's needs a press the hub gave out. Not chosen, since either would have to be widened.
- **One route of its own, `POST /controls/pad`, for the phone's login and nothing else:** chosen, so what it may do is written in one place and tested as one thing.

A press heard by both the phone and the server's pad service (a pad by cable to one and Bluetooth to the other, say):
- **Leave it:** a song skipped twice. Not chosen.
- **The same move within 0.7 seconds from the other one is the same press:** chosen. Two presses on one of them are always two.

Which presses may answer Jarvis: the same short list, half second and guest and lockdown rules as a pad on the server (record 0362), for a question asked in the room or through this phone. The phone could already answer those with a tap.

## Decision
The casting page reads the controller. What only changes the screen stays on the page. `POST /controls/pad` runs one of the moves a gadget's button may be set to, answers one of Jarvis's questions, or says a talk has begun, so the same press isn't heard twice. What no button may do (the door, a print, unmuting, undoing a lockdown, buying, deleting) is refused there as everywhere. The microphone is the one the page already had with `WALL_CAST_TALK` (record 0246), with the same switch: letting go sends, and leaving the page or losing the controller sends nothing.

There's no switch of its own (record 0260): it costs nothing and gives the phone's login nothing it couldn't already do from its own pages.

## Confidence and the case against
Fairly sure of the rules, which are tested on both ends. Not sure of the phone: it hasn't been tried with a real controller, and Android gives a pad's B to the browser as Back unless the page is reading the pad. As far as I know Chrome holds it back while a page does; the check in the README tries exactly that.

The strongest case against is that whoever holds a controller joined to Phil's phone now has a hand on what his buttons do, with his login behind it, for as long as the wall is in front there. That's lights, scenes, music, timers, pages and Jarvis's volume, the same as a controller joined to the server, and it ends when he leaves the page.

## Consequences
- Easier: the wall can be worked from the sofa on any TV the phone can cast to, with nothing on the server.
- Harder: the times that tell a press from a hold are written twice, in Python and in the page. A test compares them.
- `hub/pad-sticks.js` gives how far each stick is pushed, for anything that wants to be driven.
