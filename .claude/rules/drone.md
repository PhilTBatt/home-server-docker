---
paths:
  - "hub/drone*"
  - "hub/src/drone-view.tsx"
  - "hub/src/drone/**"
  - "api/src/modules/drone/**"
  - "jarvis/src/drone-words*"
  - "docs/drone.md"
---

# The pretend drone

- `hub/drone-pretend.js` is the drone: `tell(text)` takes a Tello's own words and answers `ok` or `error` and why, `step(ms)` flies it. It knows nothing of the page, so something that talks to a real one can take its place: it needs the same `tell`, and a `look`.
- **Only the pretend one is built.** A real drone moves in a real room, so it needs its own decision record, a switch that's off, Phil's own voice in `chat.ts` (as `drive-on` has) and its own stop. Don't point this module or these words at one.
- It stops by itself: half a second with no sticks heard and it hovers, three seconds with no word and it lands (`quietMs`, `landQuietMs`). Hiding the page lands it. Keep those whatever else changes.
- Everything it can hit is in `hub/drive-pretend-room.js`: `things`, `overhead` and `onTop`. Something new in the room goes there first.
- The speeds, the lean, the draught and the knock are made up. Only the words, 20 to 500 cm a move, 1 to 360 degrees a turn and the 13 minutes come from the Tello's guides.
- `lift: true` in `createSticks` adds up and down (`y`) for a controller, the keyboard and the right thumb. It's off for the robot, and nothing about the robot's sticks may change with it.
- Jarvis's words go `POST /drone/say` (his token only), then out to the open page on its `POST /drone/next`, and its answer comes back with `POST /drone/did`. The page asks for the next word while it's still flying the last, or "drone, stop" would wait for the move to end. A word no page picks up in three seconds is dropped, never flown late.
- Jarvis does one thing at a time, so a move holds up his next turn. `droneHalt` in `chat.ts` sends the stop as soon as a stop or a land is heard, before that turn starts.
- A word goes to one page only: if handing it over fails, the same page can have it again within the three seconds, and nobody else.
- The newest page has the drone. An older one is told `gone` and stops listening, though its sticks still work.
- `drone` is in `droneNone` in `phrase-ways.ts`, a line of its own: Claude's list of phrases was full (`phrase-ways.test.ts`), and only said words fly it. `loosened` in `chat.ts` leaves a drone word alone, or "drone, stop" turns into a plain stop.
