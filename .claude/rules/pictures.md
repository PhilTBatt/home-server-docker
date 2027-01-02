---
paths:
  - "hub/finished*.js"
  - "hub/pictures/**"
  - "hub/wall-car*.js"
  - "hub/wall-look-room.js"
  - "hub/app-picture.js"
  - "api/src/modules/wallpages/room-picture*.ts"
---

# Finished pictures (rendered in Blender, shown by the hub)

- `hub/pictures/` holds what was rendered once, away from the server: a made-up room in three layers, the printer with nothing on it, the car (`car.bin` its shape, `car-skin.webp` its light and colour, `car-still.webp` a still of it) and the two phone tiles. Nothing on the server renders anything. The repo is public, so a picture of the real room never goes in here.
- `finished(addresses, again)` in `hub/finished.js` is the one way to get them: `ready` only when all of them are, `waiting` for up to `waitMs`, then `missing`, when the page draws what it drew before. A failed one is asked for again after `againMs`. `again` is run when one arrives, and once at `waitMs`, since a page standing still wouldn't look again: `pen.again` on the wall.
- Your room is one picture a light: `none` is the room with no lamps, and `big` and `lamp` are only what each one adds, on black with the room's own outline. `wall-look-room.js` lays each over with `screen` at the lamp's own brightness, so the lights stay live. The window in the picture is always shut, so its card is the only thing that says it's open.
- His own room is in `api/data/room-picture/`: `none.webp`, `big.webp`, `lamp.webp` (up to 1 MB each) and `places.json` (`{"lamp": [across, down], "big": [across, down]}`, 0 to 1 of the picture, for the ring round a picked light; a light left out gets no ring). `room-picture.ts` puts a version of the three in the page's `draw.picture`, and `GET /wall/room/:layer` gives them to a login or the wall only: never the hub's token, Jarvis, a guest or lockdown. All three or none. If they fail to load it's the drawn room, never the made-up one, which would be someone else's. `roomPictureStore` lists it on `GET /privacy` and forgets its four files.
- A guest's room is `bare`, which is still drawn and asks for no picture.
- The printer's picture is for `idle` only: anything being printed, or just ended, is still the live drawing.
- `hub/wall-car.js` is the car on the drive screen while drive mode is off, on the wall only (`wall-drive.js` turns it on from `heard` and off from `troubled`). It's plain WebGL with no library: one draw a picture, 30 a second at most, one turn a minute. Less motion, a low power screen, no WebGL, a broken file, a lost context or `slowLooks` slow pictures in a row all show `car-still.webp`. It ends its WebGL when it goes, since a screen only has a few.
- `madeTiles` in `hub/app-picture.js` are the phone's two tiles. Bench light has its own art id, so Home's lamp (`lampon`) keeps its drawing.
- The scripts that made them aren't in the repo. A new one is WebP with see-through edges, under 256 KB (`hub/finished.test.js`).
