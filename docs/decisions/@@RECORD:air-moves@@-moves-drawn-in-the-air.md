# @@RECORD:air-moves@@. Moves drawn in the air

- Date: 2026-12-30
- Status: accepted

## Context
The Nunchuk feels how it's moved. Phil wants to draw a shape with it and have the hub do something, with moves he records himself, and wants a glove or a sensor in the room to use the same moves when they're built. So the hub needs a way to know a shape from a few goes at it, and a door a gadget can send one through.

## Options considered
- A small neural network trained at home on his recordings: tried, and worse. On 4,480 recordings of eight people with a Wii remote (uWave, Liu and others, PerCom 2009), with five goes at each of five moves, it ran the wrong move 0.88% of the time and took about 0.6 seconds to train after each change.
- Comparing each drawing with the recordings (dynamic time warping): 99.4% right and none wrong on the same day, nothing to train, and it can say how near it was. Chosen.
- A ready-made gesture library or a cloud service: a new package, or his movements leaving the house, for no better answer.
- Knowing the move on the Pico: quicker to answer, but each gadget would need its own copy of the moves and its own program change.
- One set of recordings for every sensor: a glove and a camera feel the same circle quite differently, so each move keeps recordings per sensor instead.

## Decision
A drawing goes to `POST /air-moves/drawn` as evenly spaced readings of three numbers, saying what drew it. The hub compares it with the recordings from the same kind of thing and runs the gadget move Phil picked, through the same runner a button uses. A Nunchuk's own token may use that one route, and only as a Nunchuk. Everything else under `/air-moves` is the phone's login only.

It has no switch. It does nothing until a move is taught, it needs C and Z squeezed together, and it can do nothing a gadget's button can't. It's off in guest mode and a lockdown, waits in drive mode, and can't press hold to talk. A move set to Choose what's highlighted picks what's lit as a tap of Z does, so on Ask Jarvis it asks him the example that's lit, and one that needs a yes is still asked out loud, with the short listen for the answer.

## Confidence and the case against
Fairly sure for shapes drawn the same day as they were taught. On another day the same recordings give about 88% right, still almost never wrong, and about 92% with three more goes, so a move may need topping up. Those numbers are other people with a Wii remote: a real Nunchuk hasn't been tried. A shape it wasn't taught was taken for a taught one 3 to 4 times in 100, so a move shouldn't be set to something that matters if it goes off by mistake. The best case against is that a button is quicker and never misheard.

## Consequences
- A new sensor needs to send one message, and nothing in the learning, the card or the list of moves changes.
- A stolen Nunchuk token can now also run what Phil has picked for his moves, and nothing else new. Removing the gadget ends it.
- `/data/air-moves.json` keeps recordings of how a hand moved: no sound, picture, time or place.
- Undoing the batch leaves that file, which an older hub doesn't read.
