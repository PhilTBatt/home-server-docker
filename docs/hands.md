# Hand control: how it works, and how to add a sensor

Point, pinch, grab and throw things on the wall with a bare hand. This page explains what's built well enough to explain it to someone else and to change it, then how to try it all with nothing bought, and how to plug a real sensor in. Numbers say where they come from: most are from a simulator or from drawn hands, because no real sensor, real room or real hand has been in front of this yet.

Everything here is behind one switch, `HANDS=on` in the top-level `.env`. It needs `WALL_TOKEN` too.

**Reading order.** [The whole thing on one screen](#the-whole-thing-on-one-screen) is the map. [What happens when you pinch to open the Server](#what-happens-when-you-pinch-to-open-the-server) follows one tap through every piece with real names and numbers. [The ideas behind it](#the-ideas-behind-it) explains the computer-vision and signal ideas in a few lines each. After that come the reference sections: [each piece in detail](#each-piece-in-detail), [how well it does](#how-well-it-does) (with [what to expect in a room](#in-a-room-drawn-hands-in-drawn-rooms) and [on the TV box](#on-the-tv-box)), [trying it](#try-it-with-nothing-bought), [adding a sensor](#add-a-sensor-in-an-afternoon), [what a sensor needs](#what-a-sensor-needs-to-deliver), [security](#the-security-side), [what was and wasn't measured](#what-was-measured-and-what-couldnt-be) and [the choices still open](#choices-still-open).

## The whole thing on one screen

Three devices, one path. Each box names the file that does it.

```
 ON THE LAPTOP (the device with the camera or sensor) .............................
 :                                                                                :
 :  [camera]       pictures, 1280 x 720             hub/hands.js  loop()          :
 :     |                                                                          :
 :     v                                                                          :
 :  [crop]         a square about 4 hands wide       hub/hands-follow.js  plan()   :
 :     |           round where the hand should be    hub/hands-crop.js  cropFor()  :
 :     v                                                                          :
 :  [tracker]      MediaPipe in a web worker         hub/src/hands-core.ts         :
 :     |                                             hub/src/hands-worker.tsx      :
 :     v                                                                          :
 :  [21 points]    each hand's joints, back in       hub/hands-follow.js  take()   :
 :     |           the whole picture's terms                                      :
 :     v                                                                          :
 :  [HandFrame]    time, picture shape, 0-2 hands    hub/hands-follow.js           :
 :     |           (mirrored for a camera)           cameraFrame()                 :
 :     |      <--  or a sensor program or a          hub/hands-door.js             :
 :     |           recording sends HandFrames        hub/hands-format.js           :
 :     v                                                                          :
 :  [engine]       frames in, events out             hub/hands-engine.js  push()   :
 :     |                                             hub/hands-filter.js           :
 :     v                                                                          :
 :  [events]       wake, aim, pinch-start, tap,      hub/hands-send.js             :
 :     |           grab, let-go, flick, sleep ...    createSignals(), createSender():
 :.....|..........................................................................:
       |  the wand's feed:  POST /api/wand/move     {"seq":...,"x":0.31,"y":-0.2}
       |                    POST /api/wand/gesture  {"seq":...,"kind":"tap"}
 ON THE SERVER ...................................................................
 :     v                                                                          :
 :  [the hub]      Caddy passes /api/* on; the API   caddy/Caddyfile               :
 :     |           checks each request and keeps     api/src/modules/wand/         :
 :     |           the newest spot and a few         routes.ts, wand.ts            :
 :     |           gestures                                                       :
 :.....|..........................................................................:
       |  the wall's long poll:  GET /api/wall/wand?after=<seq>   (held open until
       |                         something changes, then answered at once)
 ON THE TV BOX ...................................................................
 :     v                                                                          :
 :  [the wall]     moves the pointer, opens what     hub/wall.js  followWand()     :
 :     |           a tap lands on                    hub/wall-wand.js              :
 :     v                                                                          :
 :  [the light]    the glow, held things, throws,    hub/wall-hands-show.js        :
 :                 the server pulled apart in 3D     hub/wall-hands.js             :
 :                                                   hub/wall-server3d.js          :
 :................................................................................:
```

What to hold in your head:

- **Pictures and points never leave the laptop.** Everything above the first dotted line runs in the browser on the device with the sensor. What crosses the network is a spot like `{"seq": 1765871002417, "x": 0.31, "y": -0.2}` or a gesture like `{"seq": 1765871002418, "kind": "grab"}`, each well under 100 bytes.
- **One format in the middle.** Whatever the sensor (a camera through the tracker, a sensor program on the laptop, or a recording), what reaches the engine is a HandFrame: up to two hands of 21 points each. Changing sensor never means changing the engine.
- **The engine is pure.** `hub/hands-engine.js` has no camera, no clock of its own, no randomness and no page: frames go in, events come out. The same engine runs in the browser and in the tests.
- **The hub decides nothing.** It checks requests and passes them on. The wall decides what a tap or a grab lands on, by the same paths a phone's tap already uses, so private pages stay shut in guest mode.
- **Two places to point at in code:** `push()` in the engine (where moves are recognised) and `requestsFor()` in the sender (what each move becomes on the wire).

## What happens when you pinch to open the Server

One tap, followed from the camera to the wall. The setup: the hand page (`/hands.html`) is open on the laptop with its camera, the wall is showing the orbit with the Server on it, and the engine is asleep. Times are medians from the test machine (two cores, no graphics chip, headless Chrome, the real API and the real Caddy, all on one computer), from the end-to-end run and the speed work after it, or from the simulator where it says so.

### 1. Wake it: an open palm for half a second

Each camera picture goes through the [crop and the tracker](#2-each-picture-becomes-a-handframe) and reaches the engine as a HandFrame. While asleep, `doze()` in the engine looks at every hand and asks: is it an open palm, fingers up, facing the camera, all in view, held fairly still (under 0.8 hand-sizes a second, `wakeStill`), and not the back of a hand? Each frame that fits adds its time to the hand's `wakeHeld` (half of it if the palm leans 22 to 32 degrees); each frame that doesn't takes away twice as much. When `wakeHeld` reaches 500 ms (`wakeMs`) the engine wakes, starts following that hand and nobody else's, and sends `wake` then `aim {x: 0, y: 0}`: the light appears in the middle of the wall. On the page the state line goes `Asleep`, `Waking...`, `Awake: pointing`. In the simulator a wake comes about 540 ms after the palm is up and still.

### 2. Each picture becomes a HandFrame

This happens about 20 times a second with one hand on the test machine.

1. `loop()` in `hub/hands.js` hands the newest picture to the tracker (`hub/src/hands-tracker.tsx`), which turns it into an `ImageBitmap` and passes it to a web worker (`hub/src/hands-worker.tsx`) without copying it.
2. In the worker, `track()` in `hub/src/hands-core.ts` first shrinks the picture to a 64 by 36 grey thumbnail. If it's the same as the last one within 40 ms (`sameFrameMs`) the picture is skipped; otherwise the difference between thumbnails says where things are moving, which helps the search for new hands.
3. `plan()` in `hub/hands-follow.js` predicts where your hand will be now from where it was and how fast it was going (`predict()`, at most 200 ms ahead) and asks for a square crop round it about four hand-lengths wide (`cropFor()` in `hub/hands-crop.js`, at least 96 pixels). A hand 60 pixels long, as at 2.5 m from a 1280 by 720 camera, gets a 240 pixel square, drawn at 256 by 256 (`outSize()` picks 192, 256, 384 or 512). If the other followed hand is near, it's painted grey in the crop first.
4. That crop goes to your hand's own follow tracker: a MediaPipe hand landmarker in its video mode, which puts 21 points on the hand without running the slower palm finder ([why that's faster](#palm-finder-and-landmark-model-and-why-following-skips-the-finder)). One look takes 30 to 35 ms here.
5. `take()` in `hub/hands-follow.js` maps the points from the crop back to the whole picture (`toPicture()`) and matches them to the hand it was following. `cameraFrame()` turns them into a HandFrame: `x` becomes `1 - x`, because a camera facing you sees you the other way round, and `t` is the page's own clock at the moment it took the picture to track.

From the camera's picture to the HandFrame: about 65 ms at the middle, 95 in 100 within about 105 ms.

### 3. Aim at the Server

`take()` in `hub/hands.js` calls `engine.push(frame)`. Inside, `measureHand()` works out your hand-size ([why everything is in hand-sizes](#why-everything-is-measured-in-hand-sizes)): on a typical adult hand that's about 9.5 cm, about 30 pixels at 2.5 m from that camera. The palm's centre (the average of the wrist and the four knuckles) is smoothed by a [One Euro filter](#the-one-euro-filter-in-three-sentences), and `steer()` moves the pointer by how far the palm moved, in hand-sizes, times a gain that grows with speed: 0.25 when the palm moves slower than 0.6 hand-sizes a second (about 6 cm a second), up to 1.1 when it moves faster than 5 (about 48 cm a second). So a slow 10 cm move nudges the light about an eighth of the wall's width, and a quick one sweeps it more than half way across.

The engine sends an `aim` event with the new spot, from -1 to 1 each way across the wall. `createSignals()` in `hub/hands-send.js` passes it on, and the sender's `pump()` posts it:

```
POST /api/wand/move
{"seq":1765871002417,"x":0.31,"y":-0.2}
```

At most 30 a second, one at a time, rounded to three places, and the same spot again every 2 seconds while awake so the wall knows the hand is still there. `seq` is a count that always goes up (the clock in milliseconds, or one more than last time), so the hub can drop a late, out-of-order spot.

The hub (`api/src/modules/wand/`) checks it: the login cookie and that it came from the hub's own page (as for every change on the hub), the wall set up (the wand comes with it), the body under 256 bytes, exactly `seq`, `x` and `y` with `x` and `y` from -1 to 1 (`readMove()`), no more than 60 spots a second, and a `seq` newer than the last one. Then `createWand().move()` keeps it as the newest spot, counts it, and wakes any long poll that's waiting. A spot counts as "active" for 3 seconds.

On the TV box, `followWand()` in `hub/wall.js` always has one long poll waiting: `GET /api/wall/wand?after=<the last seq it saw>&pointing=none`. The hub holds it open for up to 20 seconds and answers the moment anything changes, with the newest spot and any recent gestures. The wall turns the spot into a place on its 1280 by 720 stage (`stageSpot()`: `x` 0.31 is 838 pixels across, `y` -0.2 is 288 down), `drawPointer()` works out what's under it (`pages.reached`), the Server swells to say it's reached, and the light (`hub/wall-hands-show.js`) glides and springs there. The `pointing=` part tells the hub what the wall has reached, which is how the phone can say what you're pointing at. The wall asks again at once.

From the moment a spot leaves the page, the wall's poll returns in about 5 to 10 ms, and the light starts to move about 9 ms after that. From a sensor's frame to the light first moving took 16 to 24 ms; from a camera picture, 122 ms (measured before each hand had its own follow tracker, which took about 40 ms out of the tracker's share). The light then eases in and is 90% of the way there about 114 ms after the poll returns; that's on purpose, so it doesn't jitter.

### 4. Stop, then close thumb and forefinger

The engine only counts a pinch made on purpose ([how it decides](#awake-on-purpose-and-paused)). The moment the fingers start to close, it asks whether the hand has settled, and either of two answers will do:

- **Still.** `readyToClose()` looks back a quarter of a second: did the palm face the wall for at least 0.15 s, move less than a quarter of a hand-size and turn less than 20 degrees? And `stillFor()` asks whether it's been still (under 0.8 hand-sizes a second, facing the wall) for about the last sixth of a second (`stillMs` 150).
- **Kept.** `kept()` asks whether the hand kept its shape on the way in (how open the fingers are and the thumb-to-finger gap both stayed within 0.15 for at least 0.45 s before the close began, `keptShape` and `keptMs`), whether the close began as the hand slowed below 1.5 hand-sizes a second (`keptSpeed`), and whether it isn't speeding off again (`unhurried()`). That's a pinch made as the hand comes to a stop on the Server, rather than after.

That's why it's "point, stop, then pinch", though the stop can be the same moment as the pinch. A pinch in the first 0.7 seconds after waking, or while [paused](#awake-on-purpose-and-paused), doesn't count either. When the engine refuses a pinch or a fist for want of settling or of facing the wall, `listening()` says which, and the page shows "Hold still a moment before you pinch." or "Turn your palm to the wall before you pinch." for a moment (at most once every 20 seconds).

`shape()` measures the pinch as the gap between the thumb tip (point 4) and the forefinger tip (point 8), divided by the hand-size, smoothed. When it falls under 0.34 (`pinchOn`: about 3.2 cm on that 9.5 cm hand, 10 pixels at 2.5 m) with the other fingers still fairly open (otherwise it's a fist), and stays under for 45 ms (`pinchMs`), the hand is pinching. That start line and the later stop line are [hysteresis](#hysteresis-a-start-line-and-a-stop-line). `steer()` sends `pinch-start` with the spot, and `settle()` undoes any small drift of the last 110 ms (closing your fingers tugs the palm) and holds the pointer still for 120 ms. In the simulator `pinch-start` comes about 20 ms after the fingers finish closing.

Nothing goes to the hub yet. `createSignals()` notes where the pinch started; only if it's still held after 450 ms (`holdAfterMs`) does it become a `press`.

### 5. Open again within half a second: a tap

When the gap grows past 0.52 hand-sizes (`pinchOff`, about 5 cm) and stays there for 45 ms, `endHold()` sends `pinch-end` with how long it was held and, right after, `tap` at the spot where the pinch **started**, if:

- it was held no longer than 0.5 s (`tapMs`); at slow frame rates that grows by one and a half frame gaps beyond 35 ms (`tapGaps`), so at 21 frames a second it's about 520 ms. Half a second because a quick tap measures that long between the two lines: a drawn tap with the fingers together for 0.3 s measured 400 to 500 ms, so a shorter limit caught it at some frame rates and not others,
- the pointer moved no more than 0.08 wall units while pinched (`tapTravel`),
- it didn't twist or become a two-hand stretch.

In the simulator the `tap` event comes about 135 ms after the fingers start to part: the smoothing, crossing the 0.52 line and the 45 ms wait.

### 6. Two requests go out

`createSignals()` turns the tap into `{kind: "tap", x, y}` and `requestsFor()` makes two requests, which the sender's `deliver()` sends one after the other:

```
POST /api/wand/move      {"seq":1765871002630,"x":0.31,"y":-0.2}
POST /api/wand/gesture   {"seq":1765871002631,"kind":"tap"}
```

The spot first, so the pointer is exactly where the pinch began even if the hand drifted while opening; then the tap. The hand frame to the first request leaving the page takes about 0.1 ms; a request's round trip through Caddy took 7 to 14 ms. The sender then waits 120 ms before its next gesture.

### 7. The hub checks the tap

The same login and origin checks, then: the wall set up (otherwise 404), the body under 512 bytes, exactly `seq` and `kind` (`readGesture()`), `tap` being one of the wand's own kinds (so it's taken even with `HANDS` off), no more than 10 gestures a second (429 otherwise), and a `seq` newer than the last gesture's. `createWand().gesture()` keeps it for 10 seconds (at most 20 kept), bumps the feed's own `seq` and wakes the wall's poll. It answers `{"seq": 4182, "kept": true}`. The hub doesn't know what's under the light and opens nothing itself: a tap carries no page.

### 8. The wall opens the Server

The poll returns `{"seq": 4182, "at": "...", "x": 0.31, "y": -0.2, "active": true, "gestures": [{"seq": 4182, "kind": "tap"}]}`. `freshGestures()` drops any it has seen; `actOn()` sees a tap while the pointer is showing and calls `openReached()`, which finds the Server item in `pages.reached` and calls `openHere()` (which refuses a page that's private in guest mode). `render()` shows the Server page, which then fetches its own details from the hub. From the tap's request leaving the page to the page opening took 26 ms (46 ms with the pages built from `hub/src`).

### The whole tap, added up

| step | about | from |
| --- | --- | --- |
| camera picture to HandFrame | 65 ms | the speed work after the end-to-end run |
| fingers start to part to the engine's `tap` | 135 ms | the simulator |
| HandFrame to the requests leaving | 0.1 ms | the end-to-end run |
| the spot's round trip | 7 to 14 ms | the end-to-end run |
| the tap's request leaving to the page open | 26 to 46 ms | the end-to-end run |

So roughly a quarter of a second from your fingers parting to the Server opening, on that machine. That's addition, not one measurement. A real camera adds its own delay (roughly 30 to 60 ms, an estimate), and Wi-Fi, the TV box and the projector add theirs; see [how late is too late](#how-late-is-too-late).

A grab is the same story with a fist instead of a pinch, except that it goes at once (`grab` in the engine about 35 ms after the fist closes, then `grab` to the hub, and the wall lifted the item 17 to 31 ms after the request), and letting go sends `let-go` with the throw's speed.

## The ideas behind it

### The 21 landmarks

A hand tracker doesn't see "a hand"; it puts dots on 21 joints, always in the same order (MediaPipe's): 0 the wrist; 1 to 4 the thumb from its base to its tip; 5 to 8 the forefinger from knuckle to tip; 9 to 12 the middle finger; 13 to 16 the ring finger; 17 to 20 the little finger. The tips are 4, 8, 12, 16 and 20. Each dot has `x` and `y` as shares of the picture and `z`, a rough depth compared with the wrist. `hub/hands-format.js` names them (`WRIST`, `THUMB_TIP`, `INDEX_KNUCKLE` ...).

The engine uses a handful of measurements built from them (`measureHand()` in `hub/hands-engine.js`):

- **where the hand is**: the average of the wrist and the four knuckles (0, 5, 9, 13, 17), so curling your fingers doesn't move it;
- **pinch**: the gap from 4 to 8;
- **fist**: how far each fingertip reaches from its knuckle compared with that finger's usual length;
- **which way the palm faces**: the triangle wrist, forefinger knuckle, little knuckle (0, 5, 17) has a front and a back, and which one you see says whether the palm or the back of the hand faces the sensor, given which hand it is;
- **upright or not**: the angle of the line from the wrist to the middle knuckle (0 to 9);
- **back of a hand, with depth**: for a palm the fingertips are nearer the sensor than the knuckles; for the back of a hand, further away.

### Why everything is measured in hand-sizes

A hand 1 m from the camera looks three times as big as the same hand at 3 m, and a child's hand is smaller than an adult's. If a pinch were "thumb and finger closer than 10 pixels", it would come too easily far away and never close up. So the engine divides every distance by your hand-size, and every speed is in hand-sizes a second.

A hand-size is the distance from the wrist to the middle knuckle, or 1.6 times the width across the knuckles if that's bigger (so a hand tipped towards the sensor doesn't seem to shrink), smoothed over about a quarter of a second so a closing fist doesn't shrink the ruler. On an adult hand it's about 9.5 cm, the size the simulator uses. Rough real-world feel: a pinch starts under 0.34 (about 3.2 cm), "still" is under 0.8 a second (about 8 cm a second), and a flick is over 11 a second (about 1 m a second).

The camera side uses a different ruler: in `hub/hands-crop.js` and on the page, "hand pixels" is the whole hand's length, wrist to fingertip (about 19 cm), because that's what has to fit in a crop.

### Palm finder and landmark model, and why following skips the finder

The model file (`hub/hands-model/hand_landmarker.task`) holds two neural networks:

- **the palm finder** looks at the whole picture, squeezed to 192 by 192 pixels, and says "there are palms in these boxes";
- **the landmark model** looks at one box, squeezed to 224 by 224, and puts the 21 dots on the hand in it, with how sure it is and whether it's a left or right hand.

Finding is the slow and fragile part. But once you know where a hand was, you can guess where it is now and hand the landmark model a box straight away: that's following, and it's how game code tracks a sprite rather than searching the screen every frame. MediaPipe's video mode does exactly this: after the first find it makes each new box from the last dots, and runs the finder again only when it loses the hand.

So the camera page keeps one landmarker in video mode for each hand it follows (two, made at Start: about 0.33 s longer to start and about 140 MB more memory), each fed its own crop, and one in picture mode (finder and dots on every look) for everything else: the search for a new hand, a hand that was missed last frame, and two hands that touch or cross, where a follower could jump to the wrong one. Since then each look takes 30 to 35 ms instead of 62 to 74, and the page manages 20 to 22 frames a second with one hand instead of 9 to 13, and about 13 with two instead of 5 to 7.

### Why a crop helps small hands

Squeeze a 1280 by 720 picture into the finder's 192 pixels and a hand 60 pixels long becomes 9 pixels: too small to find. Cut a square four hand-lengths wide round it first and the same hand is about 48 pixels long in the finder's picture, a quarter of it, and the landmark model gets it bigger still. From the lab's tests on cut-out and drawn hands, a hand followed in a crop tracks well from 35 pixels long, is usable at 25, and isn't worth it at 18; in the whole picture with no crop it has to be about 15% of the picture's width. To find a hand that isn't followed yet, the page tries the whole picture and squares a half and a quarter of the picture's height (overlapping by a third), one or a few a frame, and every other try picks the square with the most movement in it.

### The One Euro filter in three sentences

Raw dots shake, so each measurement is smoothed by moving only a share of the way towards each new reading, where a lower "cutoff" means a smaller share: steadier, but lagging behind. The One Euro filter's trick is that the cutoff rises with speed (`minCutoff + beta x speed`), so a still hand is smoothed hard and the light doesn't tremble, while a moving hand is smoothed lightly and the light doesn't trail. Here speed is in hand-sizes a second, and a shaky sensor lowers the cutoff further (`calm`).

It's `createOneEuro()` and `createOneEuroPoint()` in `hub/hands-filter.js`; the aim uses a cutoff of 1.2 Hz and a `beta` of 0.4 (`aimCutoff`, `aimBeta`), the finger measurements 4 Hz and 1.

### Hysteresis: a start line and a stop line

If a pinch started and stopped at the same line, say a gap of 0.4, a gap hovering round 0.4 would flicker on and off with the shake, and every flicker would be a tap. So there are two lines with a gap between them bigger than the shake: a pinch starts under 0.34 and ends only over 0.52; a fist starts under 0.52 and ends over 0.64. Like a game's analogue trigger that fires at 70% and resets at 50%. On top of that, the hand has to stay past the line for 45 ms (`pinchMs`, `grabMs`) before it counts, which is a debounce. The wall does the same with the server in 3D: it comes apart at 1.25 times the hands' starting distance and goes back together only under 1.08 (`apartOn`, `apartOff` in `hub/wall-server3d.js`).

### Awake, on purpose and paused

The engine is a small state machine; `state()` reports `mode`: `asleep`, `waking`, then, awake, `aim`, `pinch`, `grab` or `stretch`.

- **Asleep to awake.** Asleep, nothing comes out. `doze()` fills a wake bar for each hand that fits the wake pose and drains it twice as fast when it doesn't; full at 500 ms. `state().waking` is how full, from 0 to 1, which is what the palm glyph on the page shows. Awake means the engine is following exactly one hand. It goes back to sleep when that hand drops, points down, turns away, sinks, wanders about not facing the wall, disappears for a second or does nothing for 15 seconds ([the sleep rules](#sleep)).
- **On purpose.** The moment fingers start to close, the engine decides whether the close is "meant" and remembers that with the pinch or fist: either the hand was steady and facing the wall for the quarter second before (`readyToClose()`) and still for about the sixth of a second before (`stillFor()`), or it kept its shape on the way in and closed as it stopped (`kept()`). `steer()` turns a pinch or fist into an event only if it was meant, the hand isn't fresh from waking (0.7 s, or a fist held from before then), and the engine isn't paused.
- **Paused.** `living()` looks back 0.4 seconds for the fingers changing shape while the palm travels more than half a hand-size: what a hand does when you talk with it. That pauses grabs, pinches and flicks until an open palm is held still towards the wall for 0.3 s, or the hand rests still for a second with nothing closed. It never starts while the hand is still or making a kept close, so it can't stick. The pointer still moves. `listening()` reports the pause (and the last close it refused, and why) without changing `state()` or the events; the page shows it and tells the wall, as in [Talking pauses it](#talking-pauses-it).

### The simulator, and why its numbers are only a guide

`hub/hands-sim.js` builds a jointed 3D hand (bones in metres, a 9.5 cm hand-size) and acts out scripts: the moves on purpose (aim, tap, hold, twist, grab and drop, grab and throw, flick, stretch, open palm, a drag with the hand half hidden), fifteen slices of ordinary life (drinking, typing, talking, yawning, eating, clapping, someone walking past and so on), and seven scenes once awake (someone else joining in, scratching your head, picking up a cup ...). It also acts out quick closes, where the hand pinches or makes a fist 0 to 300 ms after arriving on its target or while still coasting onto it, because people don't always stop first. It views them through a pretend sensor at 10 to 60 frames a second, adds shake set from the real tracker's own (about 0.7 pixels each way on a still 50 pixel hand, measured on drawn-hand clips), and writes down what the engine should have said. `hub/hands-eval.js` runs thousands of sessions and counts what was caught, how late, and what came out that nobody meant. `hub/hands-fixed-set.js` is 25 of those clips kept in the repo for the tests.

Treat its numbers as a guide for comparing one version of the engine with another, not a promise of how it will feel:

- its people move the way its author guessed people move; no real person has been measured;
- its hands curl much less than real ones;
- its shake is a simple model fitted to drawn hands, not a real camera in a real room;
- the engine was tuned against it (mostly on two seeds, 1 and 9001, and some made-up scenes), so it's partly marking its own homework: the figures on this page are ranges over four seeds, two of them (555 and 8080) that nobody tuned on, which come out a point or so lower;
- the hourly figures depend on the mix of activities, an equal-time mix of fifteen.

### What `'wasm-unsafe-eval'` allows, and what it doesn't

Every hub page is sent a content security policy whose `script-src 'self'` lets it run script files from the hub and nothing else. The tracker is WebAssembly, and compiling WebAssembly from bytes counts as making code at run time, so the browser refuses it under that rule. Adding `'wasm-unsafe-eval'` for `/hands.html` and its worker `/dist/hands-worker.js` only, and only with `HANDS=on`, lets them compile the tracker's `.wasm`, which itself comes from the hub (`/dist/hands-wasm/`).

It does not allow `eval()`, `new Function()`, code in a string passed to `setTimeout`, or inline `<script>`; those are still refused. It doesn't widen where scripts may load from or what the page may fetch either: those rules are unchanged. Every other page still can't compile WebAssembly at all (the end-to-end run checked the hub page and the wall). So the cost is small and local: a script already running on that one page could compile WebAssembly from bytes it already has, which gains it no new way to load code or to reach another address.

## Each piece in detail

### The sensor and the hand page

The hand page (`/hands.html`) has three sources under "Watch with":

- **This device's usual camera**, read by the tracker described above. Each hand it follows has a tracker of its own that looks only at a small crop round where that hand should be next (with the other followed hand greyed out of it); the slower search for a hand runs only when one is lost, when two hands touch or cross, and to find a new one. The page doesn't wait for the screen's next frame before sending the next picture, and identical pictures within 40 ms are skipped.
- **Sensor on this laptop**: a program on the same laptop sends HandFrames itself over a WebSocket ([how](#add-a-sensor-in-an-afternoon)).
- **A recording** of HandFrames, replayed ([how](#try-it-with-nothing-bought)).

Over the picture a calm coach line says one thing at a time, not too often and never over the hand. Under the picture a short state line says what the engine thinks (`Awake: pointing`, `Asleep`), and beside the picture a small copy of the wall shows where the light is and what it's doing, drawn from the engine's own state, with nothing extra sent. The tick-boxes are under More options. From 760 pixels wide it's two columns; on a phone, one.

What the coach line says, and when:

- **Paused.** After the engine has been paused for 0.6 s: "Paused: hold your palm up still to carry on." The small wall dims its light and shows a two-bar pause mark, with "On the wall: paused, the light still follows" under it.
- **A close it didn't count.** "Hold still a moment before you grab." or "Turn your palm to the wall before you grab." (or pinch), for up to 2.5 seconds, at most once every 20 seconds.
- **A bit far.** Under a 56 pixel hand (about 2.7 m from a 720p webcam with a wide view): "You're a bit far: come closer or use a camera with a narrower view." The page sizes the hand by the width across its knuckles too, so a fist isn't taken for a far hand.
- **Too dark.** Only when no hand is found and the picture is dark: a mean under 40 of 255 for a colour picture, but under 6 for a black-and-white one, so an infrared camera's dark room isn't called too dark.
- **Grey or not.** After 3 seconds of a picture with no colour in it and Help with a grey camera unticked, it suggests ticking it; after 3 seconds of colour with it ticked, unticking it. It never ticks or unticks it itself ([why](#grey-or-colour)).
- **Slow.** Under 7 frames a second: "This device is struggling", with a suggestion to close other tabs (taps and flicks need about 7 or more).

**Practice** teaches nine moves in about a minute: wake, reach for the corners, tap, hold, grab, throw, flick, stretch and sleep. Each is shown as a small animation with a live meter of what the engine sees; a tick shows for 1.2 seconds when one is done, and after 5 seconds stuck a plain hint says what to change. If a pinch or a fist nearly closes but doesn't quite, it eases that line once, within the limits below, and says so. If it closed but too soon after the hand arrived, it says "Stop the hand for a moment, then pinch." (or make a fist) and eases nothing for it. The end screen, What it learned, lists what it tuned and ends by sending you to the wall to grab the Server.

### The hand frame, exactly

One frame is one JSON object with exactly these five keys:

| key | what it is |
| --- | --- |
| `v` | `1` |
| `t` | the time in milliseconds on a steady clock. Only differences matter to the engine. Send the computer's own clock (Unix milliseconds) and the hand page can also show how late each frame is |
| `source` | a name for the sensor: 1 to 32 of `a-z`, `0-9` and `-` |
| `aspect` | the sensor picture's width divided by its height, 0.2 to 5 |
| `hands` | a list of 0, 1 or 2 hands |

Each hand has exactly three keys:

| key | what it is |
| --- | --- |
| `side` | `"left"` or `"right"`: the person's own hand |
| `sure` | how sure the sensor is that this is a hand, 0 to 1. Hands under 0.3 are ignored |
| `points` | exactly 21 points, each `[x, y, z]`, in [the landmarks' order](#the-21-landmarks) |

- `x` runs 0 to 1 from **your left to your right** as you face the wall. A camera that faces you sees you the other way round, so it sends `1 - x`.
- `y` runs 0 at the top of the picture to 1 at the bottom.
- Both are shares of the picture. A hand half out of view may go as far as -0.5 or 1.5.
- `z` is depth compared with the wrist, in the same units as `x`, negative towards the sensor. Send 0 if the sensor has no depth. Its direction is trusted only from the camera page and the simulator (`depthSignSources` in `hub/hands-engine.js`); from any other source the engine uses depth only where its direction doesn't matter ([why](#depth)).

Anything else is refused (`readHandFrame()` in `hub/hands-format.js`): an extra key, a missing one, 20 points, a number that isn't finite, a side spelt `"Right"`.

A worked example, one right hand held up as an open palm in a 16:9 picture (z left at 0):

```
{"v":1,"t":1765871000123,"source":"my-sensor","aspect":1.7778,"hands":[{"side":"right","sure":0.97,"points":[
[0.500,0.700,0],
[0.455,0.670,0],[0.425,0.620,0],[0.405,0.575,0],[0.390,0.535,0],
[0.470,0.540,0],[0.462,0.470,0],[0.458,0.425,0],[0.455,0.385,0],
[0.500,0.530,0],[0.500,0.450,0],[0.500,0.400,0],[0.500,0.355,0],
[0.528,0.540,0],[0.534,0.470,0],[0.538,0.425,0],[0.540,0.390,0],
[0.555,0.560,0],[0.568,0.505,0],[0.576,0.470,0],[0.582,0.440,0]]}]}
```

The thumb (points 1 to 4) is on the left here, at smaller `x`: a right hand with its palm to the sensor has its thumb towards your own left. If yours comes out with the thumb on the other side, `x` is mirrored.

For storing and replaying there is also a compact text form, one frame a line (`packHandFrame()` in `hub/hands-format.js`): the time in whole milliseconds, then for each hand `;`, `l` or `r`, and 128 letters. A recording file is those lines under a first line such as `aspect 1.7778`. About 130 bytes a hand a frame, so ten seconds of one hand is about 40 KB. When the page saves a recording it leaves out any frame whose time doesn't move forwards by at least a millisecond (a sensor can send two in the same millisecond, or one out of order), so every file the page saves loads again.

### The engine's rules

Distances are in [hand-sizes](#why-everything-is-measured-in-hand-sizes), so being nearer or farther doesn't change anything. Every number is a field of `handTuning` in `hub/hands-engine.js`; pass different ones to `createHandEngine({ ... })` or to the engine's `tune({ ... })`. The practice on the hand page tunes six of them to your hand (`pinchOn`, `pinchOff`, `grabOn`, `grabOff`, `gainSlow`, `gainFast`) and saves them in the browser, each kept within limits set from the engine's own value (`tunedBounds` and `boundTuning` in `hub/hands-practice.js`); Reset the tuning goes back to the engine's own numbers.

What the engine sends out, each with its time `t`: `wake {side}`, `sleep {why}`, `aim {x, y}`, `pinch-start {x, y}`, `pinch-end {x, y, heldMs}`, `tap {x, y}`, `grab {x, y}`, `let-go {x, y, vx, vy}`, `flick {vx, vy}`, `twist {turns}`, `stretch-start {x, y}`, `stretch {zoom, turn, x, y}`, `stretch-end`, `palm-start` and `palm-end`. Spots are wall units, -1 to 1 each way. Pairs always close: a `pinch-start` always gets its `pinch-end`, a `grab` its `let-go` and so on, even when the hand is lost, just before the `sleep`.

#### Wake

Asleep, nothing comes out, whatever the hand does. To wake it: an open palm, fingers up, facing the sensor, all of it in view, held fairly still (slower than 0.8 hand-sizes a second, `wakeStill`) for half a second (`wakeMs` 500). A palm leaning more than 22 degrees from upright (`wakeUpright`), up to 32 (`wakeTilt`), fills the wake at half speed (`wakeSlant`), so it takes about a second. Two open palms up together, as in a stretch or a yawn, never wake it (`wakePalmsMost` 1). A hand whose fingertips and thumb tip are further from the sensor than its knuckles is taken for the back of a hand and doesn't wake it (`wakeCurl` 0.15); that needs depth whose direction is known, so it's used only for frames from the camera page or the simulator, and does nothing when `z` is 0. For 0.7 seconds after waking (`wakeQuietMs`) only pointing comes out, and a hand that is already a fist then has to open first.

#### Whose hand

Once awake it follows the hand that woke it and nobody else's. Each frame it takes a hand as yours only if it is about where yours should be by now, about your hand's size and not called the other side (the `follow...` fields). If another hand that has been in the picture could just as well be yours, it skips the frame rather than guess. If your hand is missing for about a third of a second (`followDoubtMs`; longer at slow frame rates) it takes back only a hand close to where yours was lost (`followLostNear`), and after a second unseen it sleeps. In the reviewer's 200 runs of someone else joining in and waving, making fists and pinching while you aim, nothing they did moved anything (the engine's first version made a move in 19 of them).

#### Aim

The pointer starts at the middle of the wall and moves like a trackpad: by how far the palm moves, not where it is. Slow is fine and quick is far: the gain runs from `gainSlow` (0.25) to `gainFast` (1.1) as the hand's speed goes from 0.6 to 5 hand-sizes a second. The shake is smoothed with a One Euro filter (`aimCutoff`, `aimBeta`). It aims from the palm, so closing the fingers doesn't drag it, and when a pinch or fist starts it takes back the last tenth of a second's small drift and holds still for 120 ms (`settleMs`, `freezeMs`).

#### Pinch

Thumb and forefinger together: starts when the gap is under 0.34 hand-sizes (`pinchOn`) for 45 ms (`pinchMs`; at once if it's clearly closed, `pinchDeep`) with the other fingers still fairly open, ends when it is over 0.52 (`pinchOff`). Those lines were 0.3 and 0.48 until the robustness lab found that darker skin and a bright screen behind the hand read a closed pinch at 0.31 to 0.33 ([in a room](#in-a-room-drawn-hands-in-drawn-rooms)); an open palm reads about 0.95, so there's room. Practice can move the start line from 0.24 to 0.48 for your hand. A pinch shorter than half a second (`tapMs` 500) that didn't travel is a **tap**: it opens what the pointer was on when the pinch started. At slow frame rates that half second grows with the gap between frames (`tapGaps`), and when frames are 70 ms or more apart (`quickFrameMs`) one clearly closed frame is enough (`pinchQuick`), so a quick pinch isn't lost between frames. A pinch held past 0.45 seconds (`holdAfterMs` in `hub/hands-send.js`) is a hold: with `HANDS` on it goes to the hub as `press` and, when it ends, `release`, and the wall only tightens its light. It doesn't point anything out.

#### Grab

A fist: starts when the fingers' reach falls under 0.52 (`grabOn`), ends over 0.64 (`grabOff`). A hand hidden for a moment mid-drag keeps its grab.

#### Only on purpose

A pinch or a fist counts only if the hand has settled, in one of two ways, and the allowances widen when the sensor is shaky:

- **Still.** For the quarter second before the fingers started to close (`steadyMs` 250), the palm faced the wall (`presentFace`, `presentTilt`), moved less than a quarter of a hand-size (`steadyTravel`) and turned less than 20 degrees (`steadyAngle`); and for about a sixth of a second up to that moment (`stillMs` 150, less one frame gap), it drifted less than 0.8 hand-sizes a second (`stillSpeed`) and faced the wall (`stillFace` 0.5).
- **Kept.** It held its shape (openness and the thumb-to-finger gap within `keptShape` 0.15) for at least 0.45 s (`keptMs`) before the close began, it faced the wall, the close began while it was under 1.5 hand-sizes a second (`keptSpeed`) with frames no more than 150 ms apart (`frameGapMs`), the line was crossed within a quarter second of that (`keptLagMs` 250), and it didn't speed up by more than 0.3 hand-sizes a second while closing (`keptRise`). In a sentence: a pinch or fist made as the hand stops counts if the hand kept its shape on the way and isn't setting off again.

A fist made in the middle of a gesture is ignored. So point, stop, then close, and the stop and the close can be the same moment. In the simulator a close made the instant the hand arrives is caught about 7 times in 10, one made a sixth of a second after about 9 in 10, and one made a third of a second after 98 to 100 in 100 at 30 frames a second ([quick closes](#quick-closes)). Grabbing while the hand still drifts steadily is caught 98 times in 100 at 0.4 hand-sizes a second, 84 at 0.8 and 59 at 1, so above about 1 hand-size a second (about 10 cm a second) "stop, then grab" is still the advice.

#### Throw

Opening the fist lets go. The speed of the hand just before (`throwWindowMs` 100) goes with it, up to 8 wall units a second (`throwMost`); under 0.25 it's a plain put-down. The wall closes a page that is thrown off an edge. A fist opened within a quarter of a second of closing (`throwHeldMs` 250) throws nothing, so a quick clench and open never sends a page flying.

#### Flick

A quick swipe of an open hand facing the wall (`flickOpen`, `flickFace`) that starts from a hand that has rested at least 0.1 seconds (`flickRestLeastMs`, within `flickFromMs`), reaches 11 hand-sizes a second (`flickSpeed`), travels 1.3 hand-sizes (`flickTravel`), stops, and is over within about 0.3 seconds (`flickMostMs` 300, plus one and a half frame gaps, `flickGaps`). The palm must have faced the wall for the second before it (`flickPreMs`, `flickPreFace`) and keep facing it all through (`flickFaceDuring`), so a hand turning round in a wave doesn't flick. Sideways it spins the orbit. A steep one, up or down, sends nothing at all. How hard you flick counts: the engine reports the swipe's average speed, up to 24 wall units a second (`flickMost`), and the sender turns it into a spin of 0.16 x (speed / 12)^1.75 turns a second, at most 4 (`spinAtFlick`, `flickComfortable`, `spinCurve` and `spinMost` in `hub/hands-send.js`). In the simulator, on a twelve item orbit, a gentle flick moves it about one place, a comfortable one two or three, and a hard one four or five. A second flick while it's still turning adds to it.

#### Twist

While pinching, turning the hand like a dial in the picture's plane. Nothing counts for the first 10 degrees (`twistDead`).

#### Stretch

Two hands, both pinching or both in a fist: your followed hand and a hand of the other side, of similar size, about level, closing within 1.5 seconds of each other (`stretchSyncMs`). `zoom` is how far apart they are compared with the start, `turn` how far the line between them has turned. A pinch that becomes a stretch ends its hold, so the wall doesn't show a pinch during it. At most 8 a second go to the hub and only the newest matters.

#### Talking pauses it

When the fingers change shape (`livingShape`) while the palm travels (`livingTravel`, within `livingWindowMs` 400), as a hand does when you talk with it, grabs, pinches and flicks stop counting until an open palm is held still towards the wall for 0.3 seconds (`pauseMs`), or the hand rests still for a second with nothing closed (`pauseStillMs` 1000). It never starts while the hand is still or making a kept close, so it can't stick (in a run of a close 120 ms after arriving and then five more, the later closes were caught 749 to 750 times in 750). The pointer still moves while it's paused, and the engine's state still says it's aiming; `listening()` says it's paused.

It's shown, and sent: after 0.6 s paused the page's coach line says "Paused: hold your palm up still to carry on." and its small wall dims; the sender sends `pause`, then `resume` once it has carried on for 0.4 s, and the wall dims its light with a two-bar mark until then ([the wall](#the-wall)). Nothing is sent after a sleep: the `rest` clears it.

#### Sleep

When the hand drops fast (`dropHands`, `dropMs`), points down (`downTilt`, `downMs`) or turns its palm away for 0.4 seconds (`awayMs`); when the palm sinks more than 3.5 hand-sizes below where it woke for half a second (`droopHands`, `droopMs`); after about two seconds of waving about, turning or not facing the wall with nothing held (`attendMs`); when it hasn't been seen for a second (`lostMs`); or when nothing has happened for 15 seconds (`idleMs`). The wall is told to put everything down.

#### Once it's awake

It still does not ignore ordinary life while your hand is up, though it ignores much more of it than it did. A hand held up and facing the wall while you talk can still look like aiming, and a still palm closing looks like a grab. In the reviewer's scenes (his scripts, now 500 runs each, counting runs with a pinch, grab, flick or stretch nobody meant): talking with the hand still up for 20 seconds, 46 runs, about 9 in 100, 8 of them with a throw (37 before quick closes counted: that's their price); stretching both arms with open palms towards the wall and then making fists, 2; scratching your head after holding a palm up, none; picking up a cup, 2; someone else joining in 8, crossing closer 3, passing near 13. (The engine's first version, on 200 runs, gave 158 with 225 throws, 176, 16 and 4.) So the real protection is still: **drop your hand when you've finished.** It goes to sleep and the wall puts down whatever was held.

### The sender and the hub

`createSignals()` in `hub/hands-send.js` turns the engine's events into the few things the hub takes, and `createSender()` posts them:

| from the engine | to the hub, with `HANDS` on |
| --- | --- |
| `aim` | a spot: `POST /api/wand/move {seq, x, y}`, at most 30 a second, repeated every 2 seconds while awake |
| `tap` | a spot, then `tap` |
| `pinch-start` | nothing; after 450 ms still held, a spot then `press` |
| `pinch-end` | `release`, if a `press` went |
| `twist` | `twist {turns}` (twists waiting to go are added together) |
| `grab` | a spot, then `grab` |
| `let-go` | a spot, then `let-go {vx, vy}` |
| `flick` | `spin {speed}`, or nothing for a steep one |
| `stretch` | `stretch {zoom, turn, x, y}`, at most 8 a second, newest only |
| `stretch-end` | `stretch-end` |
| `sleep` | `rest` |
| (no event: `listening()` says paused) | `pause` after 0.6 s paused, `resume` after 0.4 s carrying on; nothing after a `sleep` |
| `wake`, `stretch-start`, `palm-start`, `palm-end` | nothing on their own |

With `HANDS` off, a held pinch goes as the wand's own `hold-start` and `hold-end`, and `grab`, `let-go`, `spin`, `stretch`, `stretch-end`, `rest`, `pause` and `resume` aren't sent. If `HANDS` goes off while the page is running, the hub answers the new kinds with a 400, and the page says so and carries on with pointing and tapping. The five endings (`let-go`, `stretch-end`, `rest`, `release`, `resume`) are tried up to four times, a quarter of a second apart, and are never the ones dropped when the queue of 12 is full, so the wall isn't left holding something or dimmed. A request that hasn't come back after 4 seconds (6 for an ending) is given up (`sendTimeoutMs`, `endingTimeoutMs`) and the sender carries on, so one lost answer can't leave it stuck; an ending given up on is tried again like any other that failed.

The hub's side (`api/src/modules/wand/`): the hand page's requests need the hub's login and must come from the hub's own page, and the wall's poll needs the wall's own pairing; every body is checked key by key; spots up to 60 a second and gestures up to 10 a second (stretches and endings each have their own 10 a second); gestures are kept for 10 seconds, at most 20; at most 8 polls are held open at once (more are answered straight away), each for up to 20 seconds. None of the hand kinds opens, sends, buys or switches anything on the server: they're signals for the wall. Its logs hold counts once a minute, never a position.

### The wall

`followWand()` in `hub/wall.js` reads the feed; taps, twists and the wand's own gestures are handled there, and the hand kinds go to the hands layer (`hub/wall-hands.js`, drawn by `hub/wall-hands-show.js`). The layer does nothing unless the wall's picture says `hands` is on.

- The light glides between spots and springs into place. It dims if nothing has come from the hand for a little over half a second (`lostAfterMs`, 550, in `hub/wall-hands-show.js`) and brightens again at the next move.
- While the hand is paused (`pause` until `resume`) the light dims to 0.55, its core becomes a two-bar pause mark and its halo stops breathing, and nothing is marked as about to be grabbed. Any other hand gesture, a `rest`, the hand going quiet or the switch going off clears it.
- A `press` gives the light its tight pinch look; a fist shows as a solid dot with a faint ring, so it looks different from a pinch from across the room. The phone's microphone bubble shows on the wall as always: a held pinch reaches the wall as its own `press` and `release`, so the wall tells it apart from the phone's hold-to-talk.
- A grab lifts what the light is on (an orbit item, or the open page). Pull an item about 120 pixels towards the middle (or a quick 36) and let go, and it opens; otherwise it goes back. Let go of a page with its middle within 140 pixels of an edge, or throw it hard enough to carry it off the wall, and it closes. A grab on nothing (empty wall, off the page, or something it won't open, such as a private page in guest mode) gives a soft grey ring and a small shake.
- A flick spins the orbit, which settles on a slot.
- On the Server page, two hands pulled apart past 1.25 times their starting distance take it apart into its containers in 3D (`hub/wall-server3d.js`); it goes flat again under 1.08. End the stretch and it stays apart for 7 seconds (1.6 seconds after you let go of a container you grabbed to turn it), then drifts back together; a `rest` starts that at once. The 3D scene is built while the Server page opens, not at the first pull, and kept for 5 minutes after the page closes (`keepSceneMs`), then thrown away; its edges aren't smoothed on a slow screen or with `WALL_LOW_POWER=on` ([on the TV box](#on-the-tv-box)).
- Everything is put down on `rest`, when the feed says the hand is no longer active, or after 3.5 seconds of quiet; never on a `let-go` alone.

## How well it does

From the simulator (`node hub/hands-eval.js --count 3000 --seed S` on four seeds, 1, 9001, 555 and 8080, the last two never tuned on; each run is 1,500 made-up sessions of the moves on purpose, 1,500 of quick closes and about 9.8 hours of made-up ordinary life; the simulator's shake is set from the real tracker's, measured on drawn hands). Ranges are across the four seeds. [Read these as a guide](#the-simulator-and-why-its-numbers-are-only-a-guide).

In the sessions of moves on purpose (the quick closes are below), in usual conditions (30 frames a second, a colour camera, straight on, 1 to 2.4 m away, hand well inside the picture) every move but the flick is caught 96 to 100 times in 100; the flick is the weakest, 95 to 100 (each of those numbers rests on about 50 tries, so one miss moves it 2 points). Over all the conditions the simulator tries, a pinch is caught 93.5 to 96 times in 100, a grab 94.5 to 96, a tap 89 to 93 and a flick 77 to 80. The pinch is noticed in about 20 ms, the grab in about 35, a tap and a let-go in about 135 to 140 ms, a flick in about 250 ms and a wake in about 540 (half a second of that is the hold, on purpose).

### Quick closes

People don't always stop first, so the simulator also closes the hand 0 to 300 ms after it arrives on a target, or while it's still coasting onto it. Over all conditions:

| close | pinch caught | grab caught |
| --- | --- | --- |
| 0 to 100 ms after arriving | 67 to 70 | 66.5 to 68.5 |
| 100 to 200 ms after | 80 to 82 | 79 to 83 |
| 200 to 300 ms after | 87 to 90 | 89.5 to 94 |
| while still coasting onto the spot | | 81.5 to 84 |

Before the "kept" rule ([only on purpose](#only-on-purpose)) these were 2 to 34 times in 100. With the quick sessions mixed in, the whole run catches a pinch about 90 to 91 times in 100, a grab about 89.5 and a tap about 83.5 to 84.5 (in usual conditions 94 to 97, 95 to 97 and 90 to 95.5). In usual conditions at 30 frames a second: a close made the instant the hand arrives about 7 times in 10, a sixth of a second later about 9 in 10, a third of a second later 98 to 100.

### Ordinary life

Asleep: 0 to 0.41 unmeant moves an hour over the four seeds, nearly all after an unmeant wake while talking with a raised palm, resting a chin on a hand, yawning, rolling over or someone walking past; about 9 to 10 unmeant wakes an hour (8.7 to 10.2; 12 to 13 before the upright-palm, two-palm and back-of-hand rules), which on their own only bring up the light and move it. That hourly figure is from an equal-time mix of fifteen made-up activities (drinking, typing, talking, yawning, eating, clapping and so on); someone who talks with their hands for an hour will see more. Awake, talking with the hand up moves something in about 9 runs in 100 ([once it's awake](#once-its-awake)). All of these rates are guesses about how people move, not measurements of a person.

### In a room: drawn hands in drawn rooms

A robustness lab ran the page's real tracker, inside the real page under the real policy, on 27 drawn clips of harder pictures (skin tones, dim light, colour casts, busy backgrounds, a mug, lying in bed, 3 m away, blur, a cheap webcam's compression, a near-infrared look), at a fixed 10 frames a second because the machine was overloaded. Each clip was a short script of seven moves, so the counts are small; drawn hands, never a real person.

What coped: warm and blue colour casts, a bookshelf, a skin-coloured sofa, a person behind (no clip produced a single hand that wasn't there), a long sleeve, a hand at the edge of the picture, a webcam's JPEG at quality 50, motion blur, and a colour camera down to an eighth of the light (a picture averaging about 33 of 255: the hand was still found 96 to 98 times in 100). Ten minutes running showed no stall, no growing memory and no slowdown; the page's process uses about 1 GB.

What didn't, and what's been done:

- **Darker skin, or a bright projector picture behind the hand**, read a closed pinch at 0.31 to 0.33, just over the old start line of 0.3, so every tap was missed. With the line at 0.34 about half are now caught over the lab's 16 tries (a third with the deepest skin, two-thirds with the screen behind). A line of 0.36 to 0.38 caught nearly all of them; that's [an open choice](#choices-still-open). Keep the projector's picture out from behind your hand.
- **A mug in front of the hand (0.39) or lying in bed (0.43)** still miss taps: run Practice in that spot, which can move the line up to 0.48 for you.
- **3 m from a 720p webcam (a 49 pixel hand) is too far**: fists read as open, the pointer was lost, and a tap and a let-go came that nobody made. The page now says "You're a bit far" under 56 pixels, about 2.7 m from such a camera; stay within about 2.5 m, and further away needs a camera with a narrower view or one placed closer.
- **An infrared picture** (a lit hand in a black room) used to be called "too dark" whenever the hand was out of view; a black-and-white picture is now too dark only when it's nearly black.
- **A colour webcam's black-and-white night mode** was invisible to the tracker (no hand found) until Help with a grey camera was ticked (85 in 100 found); the page now suggests the tick ([grey or colour](#grey-or-colour)).
- **Slow frames.** On the real tracker, 7.5 frames a second still caught every move; at 5, one tap in four and no flicks, and below that the light dropped to sleep mid-move. The page now says the device is struggling below 7.
- **Fists** were the drawn hands' weak spot in every clip, the base one included: the tracker sometimes painted an open hand over a drawn fist for half a second, so about half the single grabs were missed. That may be the drawing; check it with a real hand before changing anything.

### On the TV box

A lab ran the wall in headless Chrome with its processor slowed six times, a stand-in for a typical Android TV box (a Chromecast with Google TV class), with the graphics drawn in software. After the fixes it led to: with hands on the home screen (aiming, hovering, grabbing, throwing, spinning) about 50 frames a second (was about 37), dropping 2 to 6% of frames once moving; a two-handed stretch of the network page at a 16.7 ms median frame, dropping 20 to 36%; the flat server page about 60 frames a second at the median; the server in 3D about 15 to 20 frames a second on the software graphics, which a real box's graphics chip should beat, though it won't be perfectly smooth.

What changed for it: the wall's hand and 3D styles no longer use `:has()` (which made every move restyle the whole stage, and slowed the server page for the phone's wand too, about six times over); the near glow changes in tenths; the wand's hidden trail isn't rebuilt while hands are on; a spin moves only the orbit's items; the open page is measured once. The 3D scene is built while the Server page opens (about a third of a second on a slow box) instead of at the first pull (a freeze of 0.7 to 1.7 s), and kept for 5 minutes after it closes, so opening it again is instant and closing it costs about 0.1 s (was 0.3 to 0.5).

What to set on the box:

- In Fully Kiosk, use a page the size of 720p (1280 by 720, or 960 by 540 at twice the pixel ratio): at 1920 by 1080 at 1x, everything here roughly halved.
- If the box still struggles, `WALL_LOW_POWER=on`: among the rest of what it does, the 3D's edges aren't smoothed (they aren't on a slow screen anyway).
- The pages drawn by Preact, the 3D among them, made no difference to speed.

Not tried: a real box, its graphics chip, Fully Kiosk's web view or the Xbox's Edge.

## Try it with nothing bought

**On the hand page alone.** Open `https://hub.home/hands.html`, pick "A recording" under "Watch with", choose `hub/hands-sample.txt` from a copy of this repo, and press Start. The page replays it in a loop, marked "A recording, not live", through the same engine, and the moves go to the wall. Nothing else needs to be running, but `HANDS` has to be on: with it off the page does nothing at all. The sample is a drawn hand from the simulator: about ten seconds, a wake, a tap, a grab and a throw.

**With the stand-in sensor.** On the laptop, in a copy of this repo, with Node 22 or newer:

```
node hub/hands-replay.mjs hub/hands-sample.txt
```

It serves the recording as a sensor would, at `ws://127.0.0.1:8787`, in a loop at its recorded timing. Then on the same laptop open the hand page, pick "Sensor on this laptop" and press Start. Or play the built-in session, which also flicks, and pulls two hands apart to about 1.6 times as far and back (enough to take the server page apart in 3D, if it's open on the wall):

```
node hub/hands-replay.mjs --sim
```

- `--fps 10` sends at most ten frames a second, to see how a slow sensor feels.
- `--port 9000` listens elsewhere (the page only ever looks at 8787, so this is for tests).
- `--origin https://some-other-name` lets a hub page at another address connect. It answers pages from `https://hub.home` only unless told.
- `--sim --print > my.txt` writes the built-in session out as a recording file.

**Record your own.** With a camera or a sensor running on the hand page, "Save a recording" starts keeping the hand frames and "Stop and save" hands the file to the browser's own download, as `hands-recording.txt`. It holds points, never a picture, stops by itself after 3,600 frames, and is not sent to the hub. That file works in both of the above.

The script lives in `hub/` beside the files it borrows, so the hub also serves it as a static file. That's harmless: it's the same text as in the public repo.

## Add a sensor in an afternoon

A sensor program runs on the same laptop as the hand page and does three things: gets 21 points a hand out of the sensor, turns them into [hand frames](#the-hand-frame-exactly), and serves them on a WebSocket at `ws://127.0.0.1:8787`, one frame as JSON text in each message. The page does the rest (`hub/hands-door.js` reads them).

1. **Get the points out.** Use whatever the sensor's own kit gives: most hand trackers have the same 21 joints, sometimes under other names or with extras (a palm centre, a forearm). Print one hand's points and check there are 21 in [the order above](#the-21-landmarks); drop any extras.
2. **Map `x` and `y`.** Divide by the picture's width and height so both run 0 to 1, with `y` downwards. Then check which way `x` runs: hold your right hand out to your right. Its `x` should be above 0.5. If it's below, send `1 - x`.
3. **Set `aspect`.** The picture's width divided by its height, in the units you divided by. For a sensor that gives metres rather than a picture, pick a window (say 0.8 m wide by 0.45 m high in front of you), map it to 0 to 1 each way, and send that window's shape, 1.7778.
4. **Set `side`.** Your own hand. Kits disagree about mirrored pictures, so test it: hold up only your right hand and see that the page draws it and wakes. If an obvious open palm never wakes it, the side is the wrong way round (the engine sees the back of the other hand).
5. **Set `z`.** Each point's depth minus the wrist's, in the same units as `x` (so divide a depth in metres by the width in metres of what the picture covers at that distance), negative towards the sensor. If the sensor has no depth, send 0 for all of them: everything still works, but in the simulator a sensor without depth woke by mistake about twice as often. Getting the direction wrong does no harm (from a sensor the engine never relies on it); getting the units wrong costs about one grab in five ([depth](#depth)).
6. **Set `t` and `sure`.** `t` is the time the picture was taken, in milliseconds; use the computer's clock. `sure` is the kit's confidence, or 1 if it has none.
7. **Serve it.** Listen on `127.0.0.1` only, port 8787. Answer WebSocket connections whose `Origin` is `https://hub.home` and turn every other away: any web page open in the browser could otherwise read the hands. Send each frame as it's made, also the ones with no hands in them, so the page knows the hand has gone.
8. **Check it on the page.** Pick "Sensor on this laptop" and press Start. The line under the picture should say something like `30 frames a second · 12 ms late · hand 14% of the picture's height`. The points of light should sit where your hand is and move the way it moves. Hold up an open palm: the state line should say `Awake: pointing` within a second.

A sketch in Python, with the `websockets` package. `read_hands()` stands for the sensor's kit: it waits for the next picture and gives a list of `(side, sure, points)` with points in the kit's own pixels.

```python
import asyncio, json, time
import websockets

WIDTH, HEIGHT = 1280, 720
MIRRORED = True

def to_frame(hands):
    out = []
    for side, sure, points in hands[:2]:
        wrist_z = points[0][2]
        mapped = []
        for x, y, z in points[:21]:
            nx = x / WIDTH
            if MIRRORED:
                nx = 1 - nx
            mapped.append([round(nx, 5), round(y / HEIGHT, 5), round((z - wrist_z) / WIDTH, 5)])
        out.append({"side": side, "sure": round(float(sure), 3), "points": mapped})
    return {"v": 1, "t": time.time() * 1000, "source": "my-sensor", "aspect": WIDTH / HEIGHT, "hands": out}

async def serve(socket):
    while True:
        hands = await asyncio.to_thread(read_hands)
        await socket.send(json.dumps(to_frame(hands)))

async def main():
    async with websockets.serve(serve, "127.0.0.1", 8787, origins=["https://hub.home"]):
        await asyncio.Future()

asyncio.run(main())
```

The same sketch in Node, with the `ws` package. `readHands()` again stands for the kit.

```js
import { WebSocketServer } from "ws";

const WIDTH = 1280;
const HEIGHT = 720;
const MIRRORED = true;

function toFrame(hands) {
  return {
    v: 1,
    t: Date.now(),
    source: "my-sensor",
    aspect: WIDTH / HEIGHT,
    hands: hands.slice(0, 2).map(({ side, sure, points }) => ({
      side,
      sure,
      points: points.slice(0, 21).map(([x, y, z]) => [MIRRORED ? 1 - x / WIDTH : x / WIDTH, y / HEIGHT, (z - points[0][2]) / WIDTH]),
    })),
  };
}

const server = new WebSocketServer({ host: "127.0.0.1", port: 8787, verifyClient: ({ origin }) => origin === "https://hub.home" });
server.on("connection", async (socket) => {
  while (socket.readyState === socket.OPEN) socket.send(JSON.stringify(toFrame(await readHands())));
});
```

Both are sketches: neither has been run against a real sensor. `hub/hands-replay.mjs` is a whole working sensor program with no packages, if you'd rather start from one.

**The common mistakes**, and what each looks like on the page:

| mistake | what you see |
| --- | --- |
| `x` mirrored | the points of light move left when your hand moves right, and the pointer goes the wrong way |
| sides swapped | the hand is drawn but an open palm never wakes it |
| wrong `aspect` | the hand looks squashed; pinches and fists are missed or come too easily, and twists read wrong |
| no `z` when the sensor has it | it works; the engine uses depth as an extra check on a hand's size, fists and pinches, so it wakes by mistake more often |
| `z` the wrong way round | nothing: from a sensor the engine only uses depth where its direction doesn't matter |
| `z` in other units than `x` | fists and pinches flicker as the hand tilts; about one grab in five is missed |
| 20 or 22 points, or `"Right"` | "The sensor is sending something this page can't read", with the reason |
| `t` in seconds | everything is slow to react and flicks never happen |
| `t` not the computer's clock | it works; the page says "lateness unknown" |
| frames only when a hand is seen | the last hand stays drawn for a second after it has gone |
| listening on every address, or answering any `Origin` | nothing looks wrong, which is the trouble: other pages and other computers can read the hands |

The page protects itself whatever the program does: a message over 8 KB is refused unread (a frame is under 3 KB), frames beyond 120 a second are dropped, a refused frame is counted and dropped, and after 30 refused in a row it says so with the first reason. If the program isn't there the page tries again after half a second, then 1, 2, 4 and every 5 seconds, while Start is on. Stop closes the connection.

## What a sensor needs to deliver

### Frames a second

Thirty for everything to work as measured. From the simulator (800 sessions at each rate, usual conditions otherwise, with the shake measured from the real tracker), the share of each move caught:

| frames a second | wake | pinch | tap | grab | let-go | flick | twist | stretch | open palm | a throw goes the way it was thrown |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 60 | 100% | 99% | 99% | 99.5% | 99% | 96% | 98.5% | 99% | 98% | 97% |
| 30 | 100% | 98.5% | 98.5% | 99.5% | 98.5% | 95% | 98.5% | 98.5% | 97% | 93% |
| 15 | 99.9% | 97.5% | 95% | 98% | 97.5% | 85% | 97.5% | 98.5% | 97.5% | 85% |
| 12 | 99.8% | 96.5% | 91.5% | 96.5% | 96% | 82.5% | 93% | 97.5% | 96.5% | 81% |
| 10 | 99.6% | 95% | 89.5% | 96.5% | 95.5% | 75.5% | 92% | 97.5% | 96% | 78% |
| 8 | 99% | 92% | 84% | 91.5% | 90% | 69% | 84.5% | 94% | 94% | 71% |

So: 30 is the target, and 15 is the least for a sensor worth buying (every move but the flick caught 95 times in 100 or more, the flick 85, and a throw going the way it was thrown 85). At 10 to 12 waking, pointing, grabbing and stretching still work, but about one tap in ten and one flick in five are missed, and about one throw in five goes the wrong way or too softly. At 8 about one tap in six and nearly a third of flicks are missed. Waking hardly cares: it is caught 99 times in 100 even at 8 a second. On the real tracker the robustness lab found the same edge: every move caught at 7.5 frames a second, three taps in four and every flick lost at 5 ([in a room](#in-a-room-drawn-hands-in-drawn-rooms)). So taps and flicks need about 7 frames a second or more, 15 is comfortable and 30 is the target; the page says the device is struggling below 7.

The camera page manages 20 to 22 frames a second with one hand on a slow two-core computer with no graphics chip, and about 13 with two (it was 9 to 13 and 5 to 7 before each followed hand had a tracker of its own); at about 21, between the table's 15 and 30 rows, roughly 96 taps and 89 flicks in 100 are caught. On other devices, guesses scaled from the processor time a frame took in the lab, with low confidence: a weak Windows laptop with half the speed a core, about 8 frames a second with one hand (5 to 7 with other apps open), which is on the edge for taps and flicks; a recent laptop 10 to 17; a phone like a Pixel 7 running the tracker on its processor, 6 to 11 with one hand and 3 to 5 with two. A phone or laptop whose graphics chip the page can use could be much faster; that wasn't measured. The page shows its own rate under the picture. A faster computer, the tracker on a graphics chip, or [a lighter model on a slow one](#choices-still-open) is the cure at the low end, not the engine.

### Hand size, and where to put the camera

From the lab's tests of the browser tracker on cut-out and drawn hands (hand size here is wrist to fingertip, about 19 cm): followed in a crop about four hands wide, a hand tracks well from 35 pixels (found 96 to 100 times in 100), is usable at 25 and stops being worth it at 18. Plan for 50 or more to leave room for blur and noise, and 60 or more for pinches and fists: in the robustness lab a 49 pixel hand, 3 m from a 720p webcam, tracked but its fists read as open. In the whole picture, with no crop, it has to be about 15% of the picture's width. `hand pixels = 0.19 x focal length in pixels / distance in metres`: a 1280 by 720 camera with a 78 degree view gives 100 pixels at 1.5 m, 60 at 2.5 m and 38 at 4 m. The page says "You're a bit far" under 56 pixels (about 2.7 m from that camera; it sizes the hand by its knuckles' width too, so a fist doesn't look far): stay within about 2.5 m of a camera like that, and for a 4 m spot use a narrower view (60 pixels at 4 m needs a view of about 74 degrees across on a 1920 by 1080 camera, or about 53 on a 1280 by 720 one) or put the camera closer. Motion blur of a quarter of the hand halves how often it's found. A sensor that sends its own points only needs to meet its own maker's range. On the camera page the line under the picture shows the hand's size in pixels as you stand there.

### Grey or colour

Colour is better for the browser tracker. On synthetic grey and synthetic infrared pictures the lab found hands 48 and 44 times in 100 against 80 in colour; tinting the grey towards skin colour first brought that to 74 and 64. That tint is the tick-box "Help with a grey (night-vision) camera" on the hand page. Left and right were named wrongly about 30 times in 100 in synthetic infrared whatever was done, and on the lab's drawn grey clips almost every time, so with the box ticked the page works the side out from the hand's shape, taking it that the palm faces the camera. The cost: by its outline, the back of the other hand held up then looks the same as a palm. So the engine also looks at depth: for a palm the fingertips are nearer the sensor than the knuckles, for the back of a hand further away. Through the real tracker, on 120 drawn stills, that check refused 48 of 60 backs and kept 59 of 60 palms (drawn hands only; no real person's hand has been tried). In the simulator, whose hands curl much less than real ones, a grey camera still wakes it by mistake about twice as often as a colour one (11.6 to 17.6 times an hour of ordinary life against 7.5 to 8.8) and makes about 0.5 unmeant moves an hour against 0.2, pooled over four seeds.

The robustness lab's drawn clips add three things. A colour webcam that drops to black-and-white in the dark was invisible to the tracker with the box unticked (no hand found) and found 85 times in 100 with it ticked. A near-infrared camera with its own light, with the box ticked, gave the best picture of any (found 97 times in 100, even at a quarter of the light) and doesn't mind a projector shining behind the hand. But on a colour picture the tint can only hurt: a dim, deep-skinned hand went from 81 in 100 found to none, because the tint repaints every grey as light skin. A picture's colour spread tells the two apart cleanly (every grey clip 0 of 255, every colour one 17 or more), so the page suggests ticking the box after 3 seconds of a picture with a spread under 2, and unticking it after 3 seconds over 10, and never changes it itself. All of this is from made-up grey pictures, not a real infrared camera.

### How late is too late

Measured end to end on one two-core computer with no graphics chip: the real API, a really paired wall page, the real Caddy and headless Chrome, all on that one machine ([the steps of one tap](#what-happens-when-you-pinch-to-open-the-server)). From a stand-in sensor's frame to the light on the wall first moving took 16 to 24 ms at the middle (95 in 100 within about 45 ms); the door's own share of that was about 3 ms. From a camera picture to the light moving took 122 ms at the middle (95 in 100 within 191 ms), most of it the tracker working on the picture. That was before each followed hand had a tracker of its own: since then, on the same machine, a camera picture becomes a hand frame in about 65 ms at the middle (95 in 100 within about 105 ms, against 103 and 164 before), and each look of the tracker takes 30 to 35 ms (was 62 to 74). The whole path to the wall hasn't been timed again since. The light then eases into place, which takes it to 90% of the way about 130 ms after a sensor's frame; that was measured before the light was made to glide between spots, which adds about one frame gap. The glide is worth it: at 10 frames a second the light's speed used to swing by 83% as each spot arrived, and now by 13% (at 30 a second, 24% before and 9% now).

So what matters is the sensor's own delay from the hand moving to the frame being sent, which the page's "ms late" shows if `t` is the capture time. As a rule of thumb, not something measured here: under 50 ms the pointer feels attached, and past 100 ms it trails the hand. Not measured: Wi-Fi between the laptop, the server and the TV box, the TV box's slower processor, and the projector's own delay, each of which adds to this.

### Depth

Not needed, but it helps. In the simulator, over four seeds, depth roughly halves false wakes (6.6 to 9 an hour of ordinary life with it, against 8.1 to 16.6 without), cuts unmeant moves (0 to 0.15 an hour against 0 to 1.05; only a handful of moves are behind those, so they're rough) and catches a point or two more of the moves meant.

Which way depth points matters for one thing only: telling the back of a hand from a palm when waking, where a palm's fingertips are nearer the sensor than its knuckles. That's used only for frames whose `source` is the camera page's or the simulator's (`depthSignSources`), whose depth is MediaPipe's and known to be negative towards the camera. Everywhere else the engine uses depth in ways where its direction doesn't matter. So a sensor that sends `z` the wrong way round now works exactly as one that sends it the right way (before this, it lost nearly half of all wakes, pinches and grabs: 56, 53 and 56 in 100 caught, against 98, 93 and 97). The price is that a sensor's frames don't get the back-of-hand check, which in the simulator put a sensor's false wakes at 8.5 an hour against 7.4 for the camera's.

The units still matter: `z` sent in `y`'s units instead of `x`'s (1.78 times too big for a 16:9 picture) caught about 78 grabs in 100 instead of 97, about one in five lost.

## The security side

- **One switch.** `HANDS=on` in the top-level `.env` is handed to both Caddy and the API, so it can't be half on. Off, the hand page does nothing at all: it says hand control is switched off and shows no Start button and no choice of camera, sensor or recording, so no camera comes on, the tracker's files aren't fetched, nothing is recorded and nothing is sent. Behind that, the browser won't let the page compile its tracker or open the sensor's socket, and the hub refuses the new kinds of gesture.
- **Two additions to the policy.** Every hub page is sent a content security policy that allows scripts and connections from the hub itself and nowhere else. With `HANDS=on` there are two additions, and only these two (the `(hands_on)` snippet in `caddy/Caddyfile`). First, `/hands.html` and the tracker's worker file, `/dist/hands-worker.js`, get one more word in the script rule, `'wasm-unsafe-eval'`: it lets the tracker's WebAssembly be compiled, and does not allow `eval` ([more on what it allows](#what-wasm-unsafe-eval-allows-and-what-it-doesnt)). Second, `/hands.html` alone gets one more place it may connect to, `ws://127.0.0.1:8787`: the sensor program on the same computer (record 0282). No other page changes, and with the switch off none does. `host/caddyfile.test.sh` pins both lines.
- **Pictures never leave the device.** The camera's pictures go from the browser's camera to the tracker in the same browser and are thrown away after each look. A sensor program's points go from the program to the page on the same laptop. The page's only requests to the hub are a spot or a gesture's few numbers, and reading which features are on. A recording is saved by the browser to the device and nowhere else.
- **The tracker's usage reports are blocked.** The MediaPipe library the camera uses tries to post usage figures to Google every minute. Two things stop it: the policy's `connect-src` doesn't allow that address, and before the library loads, the worker replaces `fetch` with one that refuses anything but the hub's own address (`guardFetch` in `hub/src/hands-core.ts`). The sensor's socket is opened by the page, never by the worker, so that guard is untouched. In the end-to-end run, the library's one report in 90 seconds was refused by that guard before it reached the network, and the only addresses the page and its worker contacted were the hub's own and, with a sensor, the door's socket. In a later 76-second session with two hands, after the follow trackers came in, the page and its worker made no attempt to reach Google at all, and all 291 requests went to the hub. (The refusals of Google's address seen while this was being built came from test rigs that ran the library without the page's guard.)
- **The hub does nothing with a hand.** The new kinds are signals for the wall; none of them opens, sends or switches anything on the server, and the wall opens things only the way a phone's tap does, so private pages stay shut in guest mode.
- **The sensor program's side.** It should listen on `127.0.0.1` only and answer the hub's page only, as above. The stand-in does both.
- **The browser's own question.** A page on `https://hub.home` connecting to a program on the same computer is something Chrome asks about first: "look for and connect to any device on your local network". Allow it for hub.home.

## What was measured, and what couldn't be

Measured here: the engine against a simulator (the tables above), whose shake is set from the real tracker's own (about 0.7 pixels each way on a still 50 pixel hand in colour, 1.4% of the hand's size, from the page's logs of drawn-hand clips); the browser tracker on drawn and cut-out hands (the lab); the whole path end to end, from a pretend camera playing drawn-hand clips, or the stand-in sensor, through the real API and the real Caddy policy to a really paired wall page, in headless Chrome on two cores with no graphics chip, with the timings above; the policy headers on every path with the switch on and off; the server's cost, which was 0.02 seconds of processor time a minute with the wall idle and 0.56 a minute with hands in use (under 1% of one core, with the stand-in sending about 20 frames a second; expect about half as much again at a full 30), its memory flat at about 115 MB. After each followed hand got a tracker of its own, on the same machine: 20 to 22 frames a second with one hand and about 13 with two; 30 to 35 ms a look of the tracker; about 0.33 seconds more to start and about 140 MB more memory for the two follow trackers, which are made at the start; the same hands found on every drawn clip, with the fingertips as close or closer except in the worst frames of the grey clips and one clip of a shrinking fist. The real tracker in the real page on 27 drawn clips of harder rooms ([in a room](#in-a-room-drawn-hands-in-drawn-rooms)), and the wall with its processor slowed six times ([on the TV box](#on-the-tv-box)). Every reader of outside input (the hand frame, the recording file, the sensor's messages, the page's reading of the hub's answers, and the API's gesture and move readers with `HANDS` on and off) was fed about 4 million hostile values: nothing crashed or let a prototype be polluted, a 1 MB message is refused in under 0.1 ms before it's parsed, and a frame with too many keys is refused before they're sorted. The one bug that turned up, a saved recording that wouldn't load again, is fixed.

Not measured: a real hand, real skin (the lab's skin tones are drawn), a real camera or sensor, a real infrared camera, a real room, the real server, the real TV box (a slowed processor stood in for it), Wi-Fi, the projector; Firefox, Safari or a phone (its frame rate is a guess); a real graphics chip (if the tracker fails on one it falls back to the processor cleanly; chips like Intel UHD or Mali would be used, untimed); the Practice, its coach line and its small wall with a real hand; Chrome's local-network question on the real `https://hub.home` (the test rig serves the hub from `127.0.0.1` over plain http, where that question never comes up).

## Choices still open

These are built one way and could reasonably go another; each is a number or two to change.

- **A lighter hand model, only on a slow device.** Not built. At Start the page would time five looks of the hand finder; if the middle one is over 45 ms, it would use Google's lite landmark model for the whole session, never switching part way. Measured on the lab's drawn clips: on a computer slowed twice over, 8.7 frames a second with one hand became 12.1 (by the table above, taps from about 86 to 91 in 100, flicks from about 71 to 82); slowed four times, like a phone, 6.2 became 8.4, poor either way; two hands on the test machine, 10 became 17. On a machine that already manages 20 a second it gave nothing. The costs: 4.41 MB more in the repo (fetched only when it's chosen), about 0.2 s more to start everywhere and 1 to 2 s more on a slow machine, fingertips slightly less exact, and taps that went both ways with hand size on one drawn hand (more caught small and middling, fewer close up).
- **How long a hand must keep its shape for a quick close (`keptMs`): 450 ms or 300.** 300 caught 4 to 6 more in 100 of the closes made the instant the hand arrives, and moved something in 7 more of the 500 talking runs. 450 was chosen.
- **The pinch's start line (`pinchOn`): 0.34, or 0.36 to 0.38.** Higher catches the rest of the lab's darker-skin and screen-behind taps (at 0.38, all of them); at 0.36 one of the reviewer's pinned talking scenes makes a pinch nobody meant, and the simulator's extra pinch-starts grow two to three times. Practice already moves it per person.
- **The hint for a close it didn't count: at most once every 20 seconds**, or every 60, if it nags.
- **The light's dim when nothing has come for 550 ms (`lostAfterMs`)**: a still, tracked hand gets dimmed wrongly about once every three minutes or more, until its next move. Keep it, raise it to 700 or 800 ms, or drop the dim.

## Where the choices are written up

Three decision records hold the choices that are yours to change: 0280 (the `HANDS` switch, the two policy additions, and a held pinch's own `press` and `release`), 0281 (the tracker package and the model kept in the repo) and 0282 (the sensor door). They are in `docs/decisions/`.
