---
paths:
  - "hub/drive-camera*"
  - "cameras/esp32/**"
  - "api/src/modules/gadgets/camera-file.ts"
---

# Drive mode's cameras

- `hub/drive-camera.js` has the rules in `createEye` (what's asked, sent and said, with everything outside passed in) and the page in `startPage`. A new rule goes in `createEye` with a test in `hub/drive-camera.test.js`, never in the page.
- **Nothing starts a camera but a tap.** `?as=robot` and what's kept on the device only pick the name. Get it ready is what tells the hub, and it's never pressed by the page, not even after a reload. It sends only while the hub's last answer said `want`, and Live is up before the first byte goes.
- **What's hidden is painted in `drawEye`, straight after the picture and before `toBlob`**, on whole dots and one wider. The canvas is the only place a picture's made and the only thing sent. The blue lines are drawn only in the preview, while nothing's being sent. Never make a second way for a picture to leave.
- Boxes are kept as shares of the camera's own picture, before it's turned or zoomed, with the picture they were drawn on (`seen`: its size, the screen's angle, the lens). `linesUp` fails shut: anything different, and nothing's sent (`moved`). It's asked again after the JPEG's made, since a phone can be turned meanwhile. Only a change to boxes that already line up, or a second tap on Get it ready after the warning, writes `seen` again: never a turn, a zoom, a lens, or one more box beside old ones that don't line up.
- A camera is opened as something (`openedAs`: the robot's or not, and the lens), and `open` shuts one that was opened as something else. The robot's goes to its widest, so its picture isn't the room's. A lens that's gone falls back to the back camera under the same `openedAs`, so it can't go round for ever, but only for the set-up page: `using` is the lens he saw as he tapped Get it ready, and a picture from any other is never sent (`swapped`).
- A wake lock the device takes back is asked for again a second later (`againMs`), only while it's a camera.
- One picture at a time: `take`, then `ask`, then the wait. `fresh` wants a picture the camera has made since the last one, so a frozen camera sends nothing (`stuck`) and an old picture never looks new.
- `turn` is the one thing that cuts short whatever's being waited for (Stop, out of view, back in view, signal back). After every wait the loop checks `run === mine` first, so nothing from before a Stop can send. An old `want` is never acted on: out of view clears it, and so does a camera that took over `watchedMs` to open. Out of view always stops it, on a laptop too, since its page can't then show Live.
- A 409 to a picture means the hub started again (say ready), and a 409 to a ready means guests. A 410 to either is final: `taken`, and only a tap takes the name back.
- A not-wanted answer that comes at once is followed by `askGapMs`, on the page and on the board, so a hub that doesn't hold a ready is never hammered.
- The camera's let go `restMs` after it was last wanted, not at once, so swapping the view is quick. That holds in trouble too.
- Refusals come at once and a ready that's fine is held for 20 seconds, so a trouble on the page is cleared by `checkHeld`: still held after a second, and `GET /drive` answers. A camera's trouble waits by its own count (`stumbles`), since the hub's answers are fine all the while.
- `cameras/esp32/eye.h` is the same rules in plain C++ with no Arduino in it, so `g++` can test it: `Kit` is everything the chip does. `esp32.ino` is only the chip: Wi-Fi, the certificate, the camera, the light. Keep it that way. Its folder has to be called `esp32`, as its `.ino` is, or the Arduino IDE won't open it, and the IDE builds every `.cpp` beside it, which is why the test is in `test/`.
- `camera_key.h` comes from `camera-file.ts`. A new name in it goes in the program too (`test.sh` compares them). It and `build/` are in `cameras/esp32/.gitignore`: a built program has the Wi-Fi's password and the key inside.
- The board has no clock and Espressif's kit doesn't check a certificate's dates, only who signed it and its name. Never `setInsecure`.
- `eyeIdOf` puts `phone-` before `camera-<number>`, because those are the camera boards' own ids and the newest with an id has it: a phone called Camera 1 would stop the first board.
- A camera board and a handheld aren't Picos, and `deviceFiles` (API) and `ownFiles` (page) are what say so: no version, no drawing, nothing to fit. A handheld's set-up is asked for the address alone (`onlyAddress`), since it joins the Wi-Fi by its own settings.
- The words for a camera's and a handheld's file are `ownFiles` in `hub/gadgets-pico.js`. `sayFile` swaps them in and puts a Pico's back.
