---
paths:
  - "hub/drive.html"
  - "hub/drive.js"
  - "hub/drive.css"
  - "hub/drive-view*.js"
  - "hub/drive-map*.js"
  - "hub/drive-menu*.js"
  - "hub/drive-rig.js"
  - "hub/drive.test.js"
  - "hub/wall-drive*.js"
  - "hub/wall-look-drive.js"
  - "hub/wall-look-fixtures/drive.js"
  - "api/src/modules/look/pages/drive*.ts"
  - "docs/drive-screen.md"
---

# The drive screen

- `hub/drive-view.js` is the one view: the picture, the small picture of the next view, the map, who's driving, the delay, the top speed and the words in the middle. `drive.js` (the page) and `hub/wall-drive.js` (the wall) both make it with `createView`, and it only ever asks for what the wall may ask for too: `GET /drive/live` and `GET /drive/cameras/:id/frame`. Anything that changes something belongs in `drive.js`.
- A picture is a `createImageBitmap` of the reply, drawn on a canvas and closed when the next one's drawn. Never a `blob:` address (the hub's policy refuses it), never read back, kept, logged or sent on. `hub/drive-view.test.js` reads the files for it. It goes grey past `pictureOldMs` and is dropped at `pictureForgetMs`, and everything's dropped the moment drive mode goes off, the page is hidden, or the hub says guests or a lockdown. A hidden page draws no frames, so `rest` blanks the canvases itself.
- Two requests are on the go for the big picture, the second asking for one past what the first asked (`nextAfter`), so a slow signal doesn't halve the pictures. `x-frame` decides: one that isn't newer is dropped unread, and one that took longer to open than a newer one is closed. After a 204 it asks from -1, or a camera that counts from one again would never be seen.
- The small picture is asked for four times a second. That also keeps its camera awake, which is why a swap shows a picture at once. Its name is only ever set in the same step as its picture.
- The delay is the hub's own age for the picture, plus half the shortest recent round trip and the time the picture took to arrive, plus the time since. A request that was held open says nothing about the signal, so the shortest of the last forty is used.
- **The slowing down isn't here.** `createSticks` does it once, from the `ageMs` the page gives it. The page only says "Slow signal". Doing it in both would slow him twice. A camera with no picture counts as `pictureForgetMs` old (`sightMs`), never `null`: `calm(null)` is full speed, so losing sight would speed him up. `null` is only for no camera at all.
- **A touch screen with the Nunchuk plugged in is a controller and nothing else** (`handUp`, `showHand` in `drive.js`): `view.blind(true)` asks for no pictures and drops what it had, and `sightMs` is then the hub's `x-sight-ms` from the newest answer to its own sticks, never its own. Nothing said, or a message that failed, counts as `pictureForgetMs`. Its Stop lets go on the page before it asks the hub, on `pointerdown`, and nothing on the page changes until the finger's up and its click has gone (`stopping`), or the click lands on Start, which comes up in the same place.
- `createEyes` says how old the big picture is on its own requests only (`telling`), never on the small one's.
- When the robot's there but nothing's been heard for `silentMs`, the hub is asked again at once (`looks.again`) before anything's called lost, because a robot that stops reporting changes nothing in the look until it's asked for.
- The map's own memory (`hub/drive-map.js`) starts again when the robot does: its place jumps back to nought faster than it could drive, the hub's echo numbers go down, it's another robot, or drive mode's off. Both lists in it are capped.
- **The menu** (`hub/drive-menu.js`, wired in `drive.js`): `menuOf`, `setupAfter`, `spinOf` and `createPusher` are pure. The hub says whether it's open; which part of it is up is each page's own.
- Who works the menu: this page's own controllers are read straight from `sticks.now()`, because a tap can be shorter than the wait between looks. A gadget's comes from the look's `driver`. A driver whose id starts `page-` and isn't this page's is left to that page, or one press would do two things. A step picked by a gadget is counted from the set-up as it was before the press (`restSetup`), so two screens ask for the same thing.
- **Steer by tilting it** is this page's own controllers and nothing the hub knows: `tilting()` reads `sticks.there()`, and `null` (no sticks on the screen to hold) means no row. It's asked for in the tap, because an iPhone only allows it then, so a controller on the Wi-Fi can't pick it.
- **A pick with this page's own controller that shuts the menu waits for `hubKnows`.** The hub counts whoever isn't saying `go` as the menu shuts as let go, and his `go` may still be on its way: then it lands a moment later, counts as a new push, and the robot sets off the way he was pushing the highlight. `hubHasGo` is about the newest message only, and is false from the moment a `go: false` is sent, not from when it's answered. A tap that's over may still have its `go` on the way (`goComing`), so that's waited for too.
- A wheel turns only while its button is held, because holding is the only way anything here moves the robot. `spin` shuts the menu (the hub moves nothing while it's open), sends a boot of its own that lets go first, then holds while `held()` is true, and opens the menu again. It never starts if he's let go before the hub answered, and it ends on a hidden page, a lost hub or `testMostMs`. For its first `takeOverMs` the hub may say the controls are still the controller's that picked it. `spinOf` is worked out backwards from `mix`, and a test puts it through `mix`. A wheel that needs some forwards isn't tried with anything nearer than `clearMm`, the `SLOW_MM` of `part_sweep.py`: the robot takes the forwards away and the other wheel turns.
- A gadget on the Wi-Fi can't pick a wheel test (nothing says when it lets go once the menu's shut) or the two that leave the page (every open screen would go).
- `drive-sticks.js` and `drive-pretend.js` are other parts' files, loaded with `import()` and allowed to be missing: the page still works and says so. Tests stand in for both with a module hook, never with a file.
- Class names start `drv-`. `dv-` is the wall's devices page.
- On the wall it's a layer between the canvas and the frame of words, like the tiny AI's (`showDrive` beside `showTiny` in `hub/wall-look-wall.js`), so his words still show over it. While it's up the wall's own drawing loop stops and there's nothing to point at. It's in `alwaysPrivate`, and the layer checks for guests itself as well.
- The wall can't pick from the menu: its token may only look. It says where the menu is instead. Giving it more needs a decision record.
- Sizes come from `--drv-u` (one pixel of a 1280 by 720 screen), set on the view from its own box, so the page and the wall's scaled stage match. Nothing sits within 5% of an edge, and on the wall nothing to read is under 28 px at 1920 wide.
