---
paths:
  - "hub/drive-pretend*"
  - "hub/src/drive-pretend*"
  - "hub/src/drive-pretend/**"
  - "docs/drive-pretend.md"
---

# The pretend robot

- It's a real client of the real hub. Every word goes out through `createLink` in `hub/drive-pretend-link.js` to `/api/drive/robot` and the two camera routes. Never hand the drive screen anything directly, however handy: that's what makes it a test of the whole way round.
- `hub/drive-pretend-room.js` is the one map. Bumping, the sensor and the drawing all read `things`, and `hub/drive-pretend-room.test.js` checks each one is drawn where the map says. A new thing goes there first, then in `furniture` in `hub/src/drive-pretend/room3d.ts`. It's made up: never make it look like anybody's real room.
- `things` is what the robot can meet. `overhead` (the bed, the desk top, the curtains and so on) is for the light and the pretend drone, and `onTop` for the drone alone; the robot never bumps into either.
- x is right, y is forwards, in millimetres, and turns are clockwise from above, as in the drive contract. Three.js is in metres with y up, so a place on the map is `(x, height, -y)`.
- `mix` and every time and limit come from `hub/drive-shared.js`. Never write one of them again here, or practice stops being practice for the real one. The real robot's 40 cm and 15 cm are in `hub/drive-pretend-robot.js` (`slowFrom`, `stopAt`): change them if the real program's change.
- The robot decides for itself to stop: `stopped` in `hub/drive-pretend-robot.js`, on its own clock. The link only hands it orders. An order that isn't exactly the contract's shape is no order (`readOrder`), so it goes quiet and stops.
- The cameras say "ready" only while the robot has had two answers in a row with `on: true`. Any earlier and the hub lists pretend cameras for 25 seconds after a real drive, which `check.mjs` in the drive kit catches.
- A 410 for either camera means another pretend robot has started. Then this one stops altogether and never asks again. Don't make it take the name back.
- Everything runs in the worker. A picture is sent as plain bytes, one at a time, and never kept.
- The light is worked out once in `light.ts` as the room is made, giving the robot a turn every 12 ms (`rest`), or it would lose the hub meanwhile. Everything in the room is `MeshBasicMaterial` with that light in its colours, about twelve draws a picture. Real lights are for the robot only.
- Pictures lose their smoothed edges by themselves on a device that takes over 45 ms each (`plainer` in `view.ts`).
- Checking memory: Playwright and the browser's own tools keep a copy of every request, so the page seems to grow by 10 MB a minute. Start Chrome with nothing attached and read the process's size.
- Its battery (`volts`) and pulses (`pulse`, `told`) in `hub/drive-pretend-robot.js` copy how the real program works out a pulse, and the dips are made up: 0.3 volts for each wheel starting and 0.1 for each turning, never measured. `break({ signal: 1 })` cuts one wheel's signal (0 is the left one, null puts it back): it's still told, its pin does nothing and the wheel stays still. Only tests use that one: it has no switch on the page.
