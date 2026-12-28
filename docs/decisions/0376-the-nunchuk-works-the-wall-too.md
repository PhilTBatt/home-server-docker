# 0376. The Nunchuk works the wall, the music and a pointer too

- Date: 2026-12-28
- Status: accepted

## Context
The Nunchuk only drove the robot. Phil wants to hold it in one hand with his phone in the other, and use it for the menus and other things as well, with a set of buttons for each. He chose that it drives by tilting to begin with and the menu swaps it to the stick, that it follows what's on the screen unless he pins a set, and that he wants all the sets.

It has a thumb stick, two buttons and a tilt, so the same button has to mean different things at different times. The thing that must never go wrong is a button meaning "drive" when he thought it meant "pick", or the other way round.

## Options considered
- **The page or the Pico works out what a button does:** quick to show, but the wall, the phone and the laptop could each think it's on a different set, and the Pico has no idea what's on the screen.
- **The hub works it out from whole messages** (what's held, how it leans, where the stick is), as it already does for driving: one place knows the set, and the phone only shows it. A press takes one trip to the hub, as every gadget's does.
- **Make it an ordinary gadget with buttons he can set on the Gadgets page:** he could change each one, but the same buttons can't then follow the screen, and a tilt or a roll isn't a button.
- **A switch of its own:** another one to know about, for something that already needs `PICO_GADGETS` and `DRIVE_MODE`.

## Decision
The hub decides. `POST /drive/hand` takes a whole message, and `modules/nunchuk/hand.ts` gives it to the robot, the wall's menus, the music or the pointer. It's under `/drive`, so it has drive mode's keys, limits, guest mode, lockdown and switch.

Three rules hold in every set: holding C opens the menu, tilting does nothing without Z, and the set never changes while Z is held. After a change, Z has to be let go before it counts.

It has no button that says yes to Jarvis or talks to him, its presses can't answer his questions, and nothing it can reach unmutes him.

## Confidence and the case against
High on the hub deciding, and on the three rules. Medium on the buttons themselves: nobody has held it yet, and they may want moving.

The strongest case against: a Nunchuk's key could only stop drive mode and send driving messages while it was on. Now somebody with that key could move the wall's menus and pages, pick or click what's lit (a scene, a light, a timer, muting Jarvis, which only the server undoes, or which set the Nunchuk's on, if they're in the menu), pause and skip the music, change the volume and add the song that's playing to Phil's library. It still can't read a page, a picture or the music, turn drive mode on, or do anything with guests here or in a lockdown. Taking the Nunchuk off on the Gadgets page ends it. That's about what a shortcut pad's key can do already.

The other one: with `DRIVE_MODE` off the Nunchuk does nothing, even the menus. A switch of its own would fix that, and there are too many switches.

## Consequences
A new set is a few lines in `sets.ts` and `hand.ts`, and the phone's guide shows it by itself. A hub game that takes a pointer would work with the pointer set as it is.

Over USB there's no room for the stick's up and down among the buttons and axes that every browser can read, so it goes in the beat, in seven steps each way.

What he picks is in `/data/nunchuk.json`. The wall's menu has a Nunchuk part, and a saved order that names it can't be read by a hub from before this, which goes back to the usual order.
