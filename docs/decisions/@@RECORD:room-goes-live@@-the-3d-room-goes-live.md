# @@RECORD:room-goes-live@@. The 3D room goes live, by what things are called

- Date: 2027-01-01
- Status: proposed

## Context
Record 0170 made a 3D room for trying layouts, with plain boxes that never change. Phil wants it to show the room as it is now: what the TV is on, whether the server is well, whether it's dark outside, and to open things by tapping them. He hasn't settled on a layout, so it has to be easy to move things. The repo is public and his real room must not be in it. No new sensors.

## Options considered
- **A thing is live by its kind and its name** (chosen): call a box "TV" and it's the TV. Nothing new is saved in `room-twin.json`, so undoing the patch leaves a file the older hub still reads, and a layout copied or drafted by the AI works the same.
- **A new field saying what each thing is**: clearer, but the older hub refuses a file with a field it doesn't know, so an undo would lose the room until it was edited by hand.
- **New furniture kinds for a TV, a server and so on**: the same trouble, since the older hub knows a fixed list.
- **Colours in `room-twin.json`**: the same again, so they have their own file, as the gadgets' places do.
- **Asking the TVs more often, or taking a picture of the screen**: it could wake them, and the hub still couldn't see another input. It shows the hub's own wall page, which it knows, and says "not known" for the rest.
- **The real room as an example in the repo**: no, it's public. The room goes in from a file on Phil's phone, and the repo has a made-up one.
- **A switch of its own**: no. It reads what the hub already holds, and has the doctor look as the wall does, behind `ROOM_TWIN` and `WALL_ROOM_TWIN`.

## Decision
The TV, server, printer and window in the 3D room show how the real ones are, picked out by kind and name, from what the hub already knows. Colours have their own file, and a whole room can be put in from a file that is never in the repo.

## Confidence and the case against
Fairly confident. The strongest case against is that a name is a loose thing to hang behaviour on: a box called "TV remotes" would be drawn live as a TV, and renaming the server to something else stops it being live without saying why. A field would be exact. It was left because a wrong name costs a rename, and a field costs the room on an undo.

## Consequences
- Anything else that knows where things stand (pointing at them, tracking) reads the same places from `GET /room-twin`.
- With `ROOM_TWIN` on, Jarvis and Claude Code can read the real room's size and layout, as record 0170 says; neither can change it.
- Lamps stay unlit until something tells the hub they're on. Showing where Phil is in the room needs a sensor or a camera, and its own record.
