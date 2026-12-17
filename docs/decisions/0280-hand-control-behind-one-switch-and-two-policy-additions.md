# 0280. Hand control sits behind one switch, with two additions to the hub's security policy for its camera page

- Date: 2026-12-16
- Status: proposed

## Context
Phil asked to move things on the wall with his bare hands: point, pinch, grab a thing, drag it, throw it away, spin the orbit, stretch something with two hands. Patches 450 to 456 build it. A page on the hub (`/hands.html`) turns a camera on, finds his hand in each picture with Google's MediaPipe hand tracker, and sends the wall's pointer and his moves through the wand's routes (record 0104).

Three things made this more than another wall setting:

- **It's a camera page on a home server.** Nothing on the hub looked through a camera at a person before; the parts card reads a label, once, when asked.
- **The tracker is WebAssembly.** The hub's policy (record 0084) is `script-src 'self'`, and a browser under that rule refuses to compile WebAssembly at all. The only way to allow it without allowing `eval` is the source `'wasm-unsafe-eval'`. Record 0084 says anything that loosens the policy needs its own decision, and `host/caddyfile.test.sh` refused the word `unsafe-eval` anywhere in the file.
- **The library reports to Google.** `@mediapipe/tasks-vision` 1.4.0 posts usage figures to a Google logging address every 60 seconds and when it closes. Its README says so, the figures hold no pictures, and its API has no way to switch that off.

What was read or run before deciding:

- Caddy's `header` directive has a find-and-replace form. With the real Caddy binary and `curl`, in every state of `HANDS`, `HUB_FRESH` and `HUB_COMPRESS`: every path gets exactly one policy header; with `HANDS=on` only `/hands.html` and `/dist/hands-worker.js` carry `'wasm-unsafe-eval'`, and only `/hands.html` carries `ws://127.0.0.1:8787` (the sensor door, record 0282); `/`, `/index.html`, `/wall.html`, `/hands.js`, `/dist/hands-tracker.js`, the `.wasm` file, the model, `/api/...` and a 404 keep the plain policy. With `HANDS` unset or `off`, `caddy adapt` gives JSON identical to before the patch.
- In headless Chrome, over 73 seconds of tracking and a Stop, all 27 requests the page and its worker made went to the hub's own origin, and no policy violation was logged. In a later end-to-end run (the real API, a really paired wall page and the real Caddy, 90 seconds and a Stop), all 134 requests went to the hub, and the library's one usage report in that time was refused by the worker's own guard before it reached the network.
- The wand's routes already take the hub's login and refuse the wall's token, which only reads.

## Options considered
Where the switch lives:
- **One line, `HANDS=on`, in the top-level `.env`, handed by compose to Caddy and the API both**: chosen. Caddy needs it (the exception) and the API needs it (the new gesture kinds, `hands: true` for the phone and the wall), and one line read by both can't be half on. It's how `LOCATION_LAN` already reaches both. The cost: it isn't in the settings registry, so it isn't on the phone's Switches page and can't be switched off from the phone; switching it off is an edit and `docker compose up -d` at the server. And the API's start-up message for a bad value begins "Settings in api/.env", as it does for every setting; patch 456 makes the `HANDS` part of it say "in the top-level .env".
- **`HANDS` in `api/.env`, in the registry, plus a second line in the top-level `.env` for Caddy**, the way `HUB_HOSTNAME` is in two places: not chosen. It gives the phone an off switch for the API's half, which is worth something. But it can be half on: the exception open with nothing using it, or the API taking grabs from a page whose tracker the browser refuses to compile, which looks like a broken feature and takes reading two files to explain.
- **The exception always there, and only the API gated**: not chosen. It would loosen the policy for a page nobody has switched on, on every install of this public repo.

How far the exception reaches:
- **The camera page and its tracker's worker, two exact addresses**: chosen. The worker is where the WebAssembly runs. The page needs it only for the fallback, when a browser can't start a module worker and the tracker runs on the page itself.
- **The worker only**: tighter, and nearly chosen. It loses the on-page fallback, so a browser without module workers would get no hand control. And the sensor door (record 0282) hangs its one extra source on the page's policy, which would then need a matcher of its own.
- **The whole site**: not chosen. The phone app and the wall show text from outside and hold the login; they have no use for WebAssembly and shouldn't be able to compile it.

How the exception is written:
- **Find-and-replace on the header** (`header @hands Content-Security-Policy "script-src 'self'" "script-src 'self' 'wasm-unsafe-eval'"`, inside a snippet the site imports as `hands_on`): chosen. There's still one policy line in the file, so the exception can't drift from it, and if the site's script rule is ever reworded the replace finds nothing and the page gets the plain policy: it fails shut.
- **A second full policy line for those two addresses**: not chosen. Two policies to keep in step, and the tests that insist on one would have to learn to tell them apart.

The library's reports to Google:
- **Block them twice**: chosen. The hub's `connect-src 'self'` already refuses any address but the hub's own, and the worker (and the on-page fallback) replaces `fetch` with one that refuses anything but the hub's origin before the library is loaded. The second block is there so a later policy change can't quietly let them out, and so the browser's console isn't filled with refusals.
- **Patch the logger out of the library at build time**: not chosen. It's a search for a string in someone else's minified file, which would break without a sound at the next version, and the build has no network to fetch anything better.
- **Leave them, since they hold no pictures**: not chosen. Nothing else on the hub's pages talks to another site.

What's logged:
- **Counts only**: chosen, as for the wand. The wand's minute line counts the new kinds with the rest. No position, no landmark and no picture is ever logged, by the page or the API.

Who may send:
- **The hub's login, as for every wand route**: chosen. The wall's token gets a 401 on a POST and only reads. The new kinds are refused with a 400 while `HANDS` is off, and none of them opens, sends, buys or switches anything in the API: they're signals the wall acts on, through the same paths a tap uses.

How many gestures a second:
- **Three allowances of 10 a second: `stretch` alone, the five endings (`let-go`, `stretch-end`, `rest`, `release`, `resume`) together, and everything else with the wand's own**: chosen, so 30 a second in all, where the wand had 10. A two-handed stretch sends up to 8 a second by itself; in one shared allowance it could crowd out the `let-go` that puts something down. Each is a small body, kept in memory for 10 seconds.
- **One allowance of 10, as before**: not chosen, for that reason.

## Decision
Hand control is off unless the top-level `.env` says `HANDS=on`, which compose hands to Caddy and the API together and which needs `WALL=on` and `WAND=on`. With it off the camera page does nothing at all: it says so and offers no Start. With it on, the hub's policy gets two additions and no more: `/hands.html` and `/dist/hands-worker.js`, and nothing else, are sent it with `'wasm-unsafe-eval'` added to its script rule, and `/hands.html` alone with `ws://127.0.0.1:8787` added to its connect rule (record 0282). The camera's pictures stay on the device, the library's reports to Google are blocked twice, the API takes ten more gesture kinds from the hub's login, and logs hold counts.

## Confidence and the case against
High that the two additions are as narrow as they say and that nothing leaves the device but moves and gestures: both were checked with the real Caddy and a real browser, and tests hold them. Medium on the switch's place: it's the safe choice, and the less convenient one.

The case against, strongest first:

- **A camera page on a home server at all.** The page can only see what the browser's own camera permission lets it, the pictures are never sent, and it does nothing with the switch off. But it's still a page that, once allowed, can turn a camera on in a room, served by a machine that runs a lot of other code. A break-in that could change the hub's files could change this page too. That was already true of the microphone on the talk sheet; a camera is a bigger thing to be wrong about.
- **`'wasm-unsafe-eval'` lets that page compile any WebAssembly it's handed**, not just the tracker. What bounds it: `script-src 'self'` still decides which scripts run, so only the hub's own files can ask for anything to be compiled, and `connect-src 'self'` means the bytes can only come from the hub. It widens what a mistake in that one page could do; it doesn't let another site's code in.
- **The numbers behind "it ignores you living your life" are from a simulator, and only hold while it's asleep.** Asleep: 0 to 0.41 false moves an hour of ordinary life over four seeds (two of them never tuned on), every one after a false wake, and about 9 to 10 false wakes an hour (8.7 to 10.2), both on an equal-time mix of fifteen made-up activities; nearly all come from a few of them (talking with a raised palm, resting a chin on a hand, yawning, rolling over, someone walking through). Awake, it does not ignore ordinary life while the hand is up: in a reviewer's simulated runs, 20 seconds of talking with the hand still up moved something in 46 of 500 runs, about 9 in 100 (8 with a throw; 37 in 500 before a pinch or fist made as the hand comes to a stop was counted, which is that change's price; 87 in 200 with 26 throws before the engine learned to pause while a hand talks and to want a hand settled before it closes), and stretching both arms with open palms then making fists does in 2 of 500 (was 37 of 200). "Drop your hand when you've finished" is the real protection. The simulator's hands and its guesses at how often people hold a palm up are Claude's own; its shake was measured from the real tracker on drawn hands. No real hand, camera or room has been tried, and real rates could be either side.
- **It can't be switched off from the phone.** If it misbehaves at night the quick fix is to close the camera page, which stops everything; the switch itself needs the server.

Not measured: a real camera, a real hand, a phone, Firefox or Safari, or a real graphics chip.

## Consequences
- One line switches all of it on or off, and Caddy and the API can't disagree.
- Record 0084's policy now has two additions while the switch is on: `'wasm-unsafe-eval'` for two addresses, and the sensor door's `ws://127.0.0.1:8787` for `/hands.html` alone (record 0282). Any other path, any other source, or the same additions for another page need their own record. `host/caddyfile.test.sh` allows `'wasm-unsafe-eval'` only inside the `hands_on` snippet and still fails for a plain `'unsafe-eval'` or for the word anywhere else.
- A bad `HANDS` value stops Caddy and the API both, so the README's steps check the line before either is recreated.
- A new sensor needs no new decision here so long as it speaks the same format to the same page (record 0282). A sensor that sent pictures or positions to the hub would.
- New gesture kinds must stay signals: one that opened, sent, bought or switched something in the API would need its own record.
- The package and the model it needs are record 0281.
- A held pinch has its own gesture kinds, `press` and `release` (behind `HANDS`; `release` is an ending), so the wall shows the phone's microphone bubble with the switch on and gives a pinch only the light's pinch look.
- So does the pause: `pause` and `resume` (behind `HANDS`; `resume` is an ending) say the hand has stopped taking grabs, pinches and flicks while it talks, and has carried on, so the wall can dim its light with a pause mark and the camera page can say so. Like every hand kind, they open nothing. That makes ten kinds and five endings.
