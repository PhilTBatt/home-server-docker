# 0281. The hand tracker's package, and its model kept in the repo

- Date: 2026-12-16
- Status: proposed

## Context
Hand control (record 0280) needs something that finds the 21 points of a hand in a picture, in the browser, with nothing sent anywhere. Phil agreed to one new package for it. The tracker also needs a model file, 7.8 MB, which isn't in the package, and the hub's build has no network (`host/hub-build.sh` runs it with `--network none`), so the file has to come from somewhere the build can reach.

What was read or measured before deciding:

- `@mediapipe/tasks-vision` 1.4.0 is Apache-2.0. Its WebAssembly file is 14.8 MB, 4.2 MB gzipped (so `HUB_COMPRESS` is worth having on). It goes into `hub/dist`, which git ignores, not into the repo.
- The model is two of Google's files, a palm detector and a landmark model, zipped together. Both were taken unchanged from the Python package `mediapipe` 0.10.21 on PyPI, and their SHA-256 hashes match the ones in the brief.
- The model's licence. The wheel's metadata and its licence file both say Apache 2.0, the two model files ship inside that wheel, and it holds no separate licence, notice or model card for them. Google also publishes model cards on its own site; they couldn't be read from the build, so whether they add terms of their own is not confirmed.
- On 2 processor cores with no graphics chip, at 1280 by 720, in headless Chrome: a hand about 175 pixels long was found in 80 of 80 pictures at 156 ms a picture once followed; about 65 pixels, 78 of 80 at 120 ms; about 32 pixels, 78 of 80 at 104 ms. The page ran at 9 to 13 pictures a second with one hand and 5 with two. The tracker started in 0.8 to 0.9 seconds from local disk. Once each followed hand had a tracker of its own (below), the same machine ran at 20 to 22 pictures a second with one hand and about 13 with two, at 30 to 35 ms a look (was 62 to 74), and a camera picture became a hand frame in about 65 ms at the middle (95 in 100 within about 105, was 103 and 164); the two follow trackers cost about 0.33 seconds more at the start and about 140 MB more memory, and found the same hands on every drawn clip.
- A 65-pixel hand looked for in the whole picture was found in 0 of 30. Followed with a crop round where it last was, 78 of 80.
- The measurement lab (sample photos and a drawn hand, never a real camera): cropped to about 4 hands wide, a hand tracks as well at 35 pixels as at 300, is usable at 25 and stops being useful at about 18. In a whole picture it needs to be about 15% of the picture's width. Tiles 3 to 6.5 hands wide with a quarter or more overlap find 89% to 94% of hands; with no overlap, 72%. One look costs about 55 ms when it finds nothing and about 100 ms when it finds a hand, nearly whatever the size.

## Options considered
The package:
- **`@mediapipe/tasks-vision`, pinned to exactly 1.4.0**: chosen, and the one package Phil said yes to. It gives 21 points a hand, a depth for each relative to the wrist, and which hand it is. The cost is its size, and that it reports usage figures to Google unless stopped (record 0280 stops it twice). Pinned exactly because the block on those reports, the copy lines in the build and the measurements all belong to this version.
- **Writing a tracker**: not considered seriously. It's years of someone else's work.

Where the model comes from:
- **Committed to the repo, with the script that makes it, its hashes and its licence** (`hub/hands-model/`): chosen, and Phil's pick in the brief. The build needs nothing new, a clone has everything, and a test checks the committed file against `SHA256SUMS`. `build.sh` fixes the inner files' dates so the zip comes out byte for byte the same, and refuses to write a file whose hash isn't the listed one. The cost: 7.8 MB in a repo whose largest file was about 275 KB, there for good in its history, and again each time the model changes.
- **Built on the server from Google's Python package**: not chosen. It needs `pip` and the network at build time, which the no-network build is there to forbid, and a download that could change under us.
- **Git LFS**: not chosen. It keeps the repo small but needs a tool installed on the server and the laptop, and the update script would have to learn it.
- **A release asset fetched by `hub-update.sh`**: not chosen. One more download that can fail in the middle of an update, and the hash check would have to move there and be trusted there.

How the tracker is fed:
- **Follow the hand with a crop about 4 hands wide, and look for it in overlapping tiles when it's lost**: chosen. A hand across a bedroom is small in the picture: the whole-picture numbers above say it wouldn't be found, and the cropped ones say it would. Each followed hand has a tracker of its own (a VIDEO-mode hand landmarker for one hand) that skips the palm finder while it follows, on a crop re-centred on where the hand should be every frame, with the other followed hand greyed out of it. The hand finder (single pictures) runs only when a hand is lost, when two hands touch or cross, and in the search tiles, which grey out the followed hands. Both follow trackers are made at the start. The page doesn't wait for the screen's next frame before sending the next picture, and skips a picture that's the same as the last within 40 ms.
- **The whole picture every time**: not chosen. It only works with the hand within about a metre of an ordinary webcam.
- **A sweep of tiles every frame**: not chosen. A full sweep of 54 tiles took about 3 seconds here; it's for finding the hand, not following it.

Where it runs:
- **In a worker from the hub's own `dist` folder, never a blob, falling back to the page**: chosen. The camera page stays smooth while a detection runs, and the policy's `worker-src 'self'` stays as it is.
- **The graphics chip first, unless it's a software one or a first try takes over 150 ms**: chosen without being able to test it. Every number above is from the processor. Any failure on the graphics chip falls back to the processor cleanly; an Intel UHD or Mali chip would be used, and that is not timed.

Which landmark model:
- **The full model only**: chosen. The lite one was tried and not added: Google's lite palm finder carries no metadata, and switching models in the middle of a session broke the hand finder.
- **A lite landmark model, chosen at the start only on a slow device**: not built, and Phil's call. A later lab built one with the full palm finder and the lite landmark model, chosen before the first frame when five timed looks of the finder take over 45 ms at the middle, and it kept finding hands all session. On a machine slowed twice over it took one hand from 8.7 to 12.1 pictures a second, and two hands on the test machine from 10 to 17; slowed four times, like a phone, from 6.2 to 8.4, poor either way; on a machine already at 20 a second it gained nothing. The cost: 4.41 MB more in the repo (fetched only when chosen), about 0.2 s more to start everywhere and 1 to 2 s on a slow machine, fingertips slightly less exact, and taps that went both ways with hand size on one drawn hand.

## Decision
The hub uses `@mediapipe/tasks-vision` at exactly 1.4.0, built into `hub/dist`, and keeps the 7.8 MB hand model in the repo under `hub/hands-model/` with its build script, hashes and the wheel's licence file. The page follows the hand with a crop and sweeps tiles only to find it.

## Confidence and the case against
High that the committed model is the file it says it is: the hashes are checked by a test and the script remakes it byte for byte. Fairly confident in crop-and-follow: two separate rigs gave the same shape. Less sure of the speed anyone will see: 20 to 22 pictures a second with one hand (about 13 with two) on two shared cores is the floor, a laptop with a real graphics chip should do better, and that wasn't measured. At about 21 a second the engine, in its simulator, catches roughly 96 taps and 89 flicks in 100; at 10 to 12 (two hands on that machine is about 13) it misses about one tap in ten and one flick in five. Taps and flicks need about 7 a second (on the real tracker, every move was caught at 7.5 and most taps lost at 5), and the page says the device is struggling below that. A guess, with low confidence: a weak laptop about 8 a second with one hand, a phone like a Pixel 7 on its processor 6 to 11. End to end on that machine, before the follow trackers, a camera picture to the light on the wall moving took 122 ms at the middle and 191 ms for 95 in 100; the picture-to-hand-frame part has since fallen from 103 to about 65 ms, and the whole path hasn't been timed again.

The case against:

- **The model's own terms aren't fully confirmed.** Everything that could be read says Apache 2.0, and the repo carries that licence beside the file. But the model cards on Google's site weren't read, and this repo is public. If they add terms, the file may have to come out of the repo, and its history would still hold it. A release asset wouldn't have that problem.
- **7.8 MB in git is forever.** Every clone pays it, and a newer model adds another.
- **The lab's photos are Google's samples and a drawn hand**, pasted onto made-up backgrounds, and its grey pictures are made from colour ones. Real blur, real noise and a real infrared camera weren't measured: a quarter of a hand's length of motion blur dropped detection to between 30% and 80% in the lab's own test, so a slow camera could do worse than any number here.
- **It reads some hands less well.** On drawn hands, a closed pinch read 0.31 to 0.33 hand-sizes on darker skin and with a bright screen behind the hand, against 0.23 to 0.26 otherwise; the engine's pinch line was raised from 0.3 to 0.34 for it, which catches about half of those taps. Real skin hasn't been tried. A 49 pixel hand (3 m from a 720p webcam) tracked, but its fists read as open.
- **A pinned version doesn't update itself.** A fix in a later version needs the pin moved by hand and the block on its reports checked again.

## Consequences
- `hub/package.json` gains one dependency, and the build copies the library's two WebAssembly files into `dist/hands-wasm/`. `bash host/hub-build.sh` must be run once after this lands, and `host/hub-update.sh` runs the build while the top-level `.env` says exactly `HANDS=on`.
- Changing the package's version, or the model, is a new decision: re-read its README for what it reports, re-run the request check, and remake the hashes.
- The model's folder is served by the hub, so its README, script, hashes and licence can be read by any browser on the home network. They hold nothing private.
- A new kind of sensor needn't use this package at all, so long as it sends the same 21 points (record 0282).
- Before the repo's next public milestone someone should read Google's model cards for the two files and either note here that they add nothing or move the model out.
