# 0282. A sensor speaks to the camera page over a socket on the same laptop

- Date: 2026-12-16
- Status: proposed

## Context
Hand control (record 0280) was built before the sensor was chosen. An ordinary webcam works through the camera page, but Phil may end up with something a browser can't open as a camera: an infrared or depth camera with its own driver, or a home-made glove. Another chat is choosing the sensor. Whatever it is needs a way in that doesn't mean rebuilding the engine, the feed or the wall.

What was already fixed:

- Everything after the sensor works from one format, the hand frame (`hub/hands-format.js`): a time, the picture's shape, and up to two hands of exactly 21 points each. `readHandFrame` is strict and refuses anything else with a plain reason.
- The engine that turns frames into moves is pure JavaScript in `hub/` and runs in the page. It's what was tuned and measured.
- The camera page's policy lets it talk only to the hub (`connect-src 'self'`), and patch 455 adds this door.

## Options considered
How a sensor's frames reach the engine:
- **The sensor's program serves a WebSocket at `ws://127.0.0.1:8787` on the same laptop, and the camera page connects to it**: chosen. The page lists it as a source beside the cameras ("Sensor on this laptop"), reads one hand frame as JSON text per message, and feeds the same engine. The frames never leave the laptop; only moves and gestures go to the hub, exactly as from a webcam. No new route, no new token, nothing for the server to do. The costs: the page's policy needs one more source (below), a browser may ask before letting a page reach the laptop itself, the sensor's program has to be running on the machine that has the page open, and that page has to stay open.
- **The sensor's program posts frames to the hub, and the hub runs the engine or passes them on**: not chosen. It has real advantages: no browser prompt, no page that has to stay open, and the sensor could sit on any machine. But the positions of every joint of his hand, 30 times a second, would cross the network and reach the server, which is the thing record 0280 promises doesn't happen. It needs a new route and a token for the sensor's machine, and it puts a steady load on an 8 GB server.
- **The engine in the API**: not chosen. The same costs, and the engine would have to exist in two folders, or the API would have to import from `hub/`, which nothing does. The measured engine is the one in the page.
- **A file the page replays** ("A recording", chosen from disk): kept as well, not instead. It needs nothing running, so it's how the page can be tried with no sensor at all, and how a sensor's output can be looked at afterwards. `hub/hands-replay.mjs` is a stand-in sensor that plays such a file down the socket.

The policy:
- **One more source, on the camera page's policy only: `connect-src 'self' ws://127.0.0.1:8787`**, added in the same `hands_on` snippet, so it's there only with `HANDS=on` and only on `/hands.html`: chosen. One fixed address and port on the machine the page is open on.
- **Any port on the laptop, or `localhost` by name**: not chosen. A wider hole for no gain; a name can be pointed elsewhere, an address can't.
- **A secure socket (`wss://`)**: not chosen. The sensor's program would need a certificate the browser trusts for `127.0.0.1`. Browsers treat the laptop's own address as trustworthy without one.

Which way is left:
- **x runs from his left to his right as he faces the wall, and `side` is his own hand; a sensor that faces him flips x before sending**: chosen, and written into the format. The engine and the wall then never need to know where the sensor sits. The trap is that a camera facing him sees a mirror image, so each sender has to get this right once. For the webcam it was checked on photos: MediaPipe's label on an un-mirrored picture is already the person's own hand, so the camera sender flips x and keeps the label. A new sensor can check itself the same way: an open right palm facing it should wake the engine, and a hand moved to his right should move the light to the right.

## Decision
A sensor that isn't a webcam runs its own program on the laptop, serving a WebSocket at `ws://127.0.0.1:8787` that sends one hand frame per message; the camera page connects to it as another source and feeds the same engine. The page's policy gains that one address while `HANDS` is on. Frames stay on the laptop.

## Confidence and the case against
Fairly confident in the shape: it adds the least, and it keeps the promise that only moves and gestures reach the hub. Less confident it will be smooth on the day, because the parts that matter most couldn't be tried from here.

What couldn't be checked:

- **The browser's prompt.** Recent versions of Chrome ask before a page from another address may reach the laptop itself or the home network, and what they ask for a WebSocket has been changing. Whether Phil sees a prompt, once or every time, or a silent refusal, wasn't seen: the rig was headless Chrome on one machine with a stand-in sensor.
- **An https page opening a plain `ws://` socket.** Chrome and Firefox are understood to allow this for `127.0.0.1` and no other address. Safari may refuse. None was tried on a real laptop.
- **A real sensor.** Only the stand-in has sent frames. A real one's frame rate, lateness and jitter are unknown.

The case against: this ties hand control to a laptop with a browser tab open, which is an odd thing to leave running by a bed. If the chosen sensor ends up on a small board by the projector, posting to the hub is the natural design, and this door would be the wrong one. That would be a new record, with a token for the sensor and an honest change to what record 0280 says leaves the device. The other argument is that anything else on the laptop can open port 8787 first and feed the page made-up hands. What bounds that: the page only reads strict hand frames, the engine only makes pointer moves and gestures, and none of those sends, buys or switches anything.

## Consequences
- A new sensor is a small program that speaks one format to one address. `docs/hands.md` has the format and the stand-in to copy.
- The engine, the feed, the wall and the practice are the same for every sensor, so tuning done with one mostly carries to the next.
- The camera page's policy differs from the rest of the hub's by two things while `HANDS` is on: `'wasm-unsafe-eval'` (record 0280) and this one socket address. Another port, another address, or the same source on another page needs its own record.
- The laptop must be the machine that both runs the sensor's program and has the page open.
- Sending frames to the hub, in any form, is ruled out until a record says otherwise.
- Which way a sensor's depth points can't break it: the engine trusts depth's direction only from the camera page (and its simulator), and uses a sensor's depth only where its sign doesn't matter. In the simulator a sensor that sent `z` the wrong way round used to lose nearly half its wakes, pinches and grabs, and now loses none; the cost is that a sensor's frames don't get the back-of-hand check when waking (8.5 false wakes an hour against 7.4). Depth in the wrong units still costs about one grab in five, so the notes say which units.
- The page saves a recording without any frame whose time doesn't move forwards by at least a millisecond, so a file saved from a sensor that sends two frames in the same millisecond, or one out of order, always loads again.
