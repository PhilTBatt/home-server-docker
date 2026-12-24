---
paths:
  - "hub/circuits/boards/part_sensors.py"
  - "hub/circuits/boards/part_tags.py"
  - "hub/circuits/boards/room_sensors.py"
  - "hub/circuits/boards/bme280.py"
  - "hub/circuits/boards/veml7700.py"
  - "hub/circuits/boards/mfrc522.py"
  - "hub/circuits-roombox.test.js"
  - "api/src/modules/gadgets/tags.ts"
  - "api/src/modules/gadgets/tags-app.test.ts"
  - "api/src/modules/sensors/pressure.test.ts"
  - "api/src/modules/sensors/reader.ts"
---

# The room box, its lamp and reading its sensors back

- The room box (kind `roombox`, patch 745; "The room box" in `docs/circuits.md`). Its parts: `sensors` is `part_sensors.py` over `room_sensors.py` (which finds a BME280, SHT40, VEML7700 or BH1750 by scanning the bus, the same finder `room.py` and `filament_box.py` use) and `tags` is `part_tags.py` over `mfrc522.py`. A part's pins are the constants at the top of its file and the pin plan is `roomBoxPins` in `hub/src/circuits/lessons.ts`, README and `docs/circuits.md`: change them together.
- **A tag is a button, never a second tag system.** The tags part sends `link.press(name, "down")` then `"up"`, so what a tag does is the one button table, a new tag is learnt through `seen` like a new button, and the never-list, guest mode and lockdown are the presses' own. Don't give tags a route, a store or a list of flows of their own; the phone's NFC tags (`api/src/modules/nfc/`) are the phone's and stay separate.
- **A tag's number never reaches the hub.** `part_tags.py` names a tag `tag-` and ten hex characters: the first five bytes of an HMAC-SHA-256 of its number under a 32-byte key made on the Pico with `os.urandom` and kept in `tags.key` there. Chosen over sending the number for the hub to hash: the hub then has nothing to log, store or leak, and a stolen `gadget-buttons.json` can't be turned back into tag numbers without the Pico. The cost is that a wiped Pico learns its tags again. Never print, log or send the number or the key, never widen the name, keep the name itself out of the request log too (the two button routes that carry it in their address log at `warn`, as the press route does), and show a person only `tagLabel` (`tags.ts`: "Tag" and the last two characters; `labels` in each gadget's view carries them for the page). `hub/circuits-roombox.test.js` and `tags-app.test.ts` hold this.
- Not tried on real hardware: the BME280 and VEML7700 drivers run against the studio's simulated chips (`hub/circuits-roombox.test.js`), the RC522 driver only against a pretend reader outside the repo. The simulated Pico now takes 16 files (`fileRules.most`), and `boardFilesFor` adds any board file the code imports after its usual eight.
- In the studio a program that says what's fitted (`gadgetProgramWith`) gets each part's files from `partFiles` in `board-files.ts` (both copies): `sensors` and `tags` are there with the drivers they import, in import order. A room box with every part is the largest real set and must stay within `fileRules.most`; a test board ticked with every part of every gadget would not fit, and nothing builds one.
- Pressure is a reading kind (patch 745): `pressure` in hPa, 300 to 1100, to a tenth, in `reader.ts`, `Latest`, the quarter-hour `Step` and `BoardView`, and on the phone's Sensors card (`hub/room-sensors.js`, whose `isBoard` takes the exact keys). A readings file written before it still loads (`latestKeys`, `stepKeys` in `sensors.ts` take the old key sets and fill `pressure: null`): keep that when a reading is next added. The wall's `sensors` page has no pressure, on purpose. Nothing corrects a temperature for the Pico's own heat, on a board or the hub: the build steps move the sensor instead.
- A loose wire on the room box takes a part's power and brings it back as new, still answering: `veml7700.py` sets itself up again on a reading of 0 (`wake`) and `mfrc522.py` when its aerial is off (`ready`). Keep both, and give a new driver that's set up only once the same. Its tests are the pretend chips in `hub/circuits-roombox.test.js`.
