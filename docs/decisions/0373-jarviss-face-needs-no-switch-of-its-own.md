# 0373. Jarvis's face needs no switch of its own

- Date: 2026-12-27
- Status: accepted

## Context
Phil wants the 8 by 8 light grid from his kit to be a face for Jarvis: eyes that blink, look about, squint while he thinks and shut at bedtime. Record 0342 says one switch, `JARVIS_LIGHT`, covers every light that shows him. It is there because the strip and the lamp are lights he uses for something else, and because the strip is read back over a connection with no password.

## Options considered
- **Under `JARVIS_LIGHT`**: not chosen. The face would blink but never react until a second switch was on, and that switch also takes over the strip and the lamp.
- **A switch of its own**: not chosen. He is cutting switches down, and adding the gadget on his phone already says he wants it.
- **`PICO_GADGETS` alone**: chosen.

## Decision
The face shows what Jarvis is doing whenever a gadget has the light grid fitted. `JARVIS_LIGHT` goes on deciding for the strip and the lamp. The hub sends one word for his eyes (`awake`, `asleep` at bedtime, `dark` in a lockdown or away mode) and one for what he's doing, only to a gadget with the grid, on the read it already makes. The Pico draws it.

This was Claude's pick, not discussed with Phil.

## Confidence and the case against
Fairly confident: nothing new is read or sent out, and the word is one the wall already shows. The case against is that "every light that shows him has one switch" was simple to say, and now has an exception.

## Consequences
With `PICO_GADGETS` on, the hub follows what Jarvis reports even if no face is fitted, which costs a timer. To stop the face, unplug it: removed on the phone, it only shuts its eyes.
