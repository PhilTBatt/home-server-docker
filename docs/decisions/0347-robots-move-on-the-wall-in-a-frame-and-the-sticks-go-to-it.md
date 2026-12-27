# 0347. Robots move on the wall in a frame of their own, and a game controller's sticks go to it

- Date: 2026-12-25
- Status: proposed

## Context
Phil asked to drive a saved robot on the TV with his game controller, and to watch a run's robots learning to walk there. Both need the physics engine on the wall, which is WebAssembly, and the wall's page isn't allowed to run that (record 0330 lets only the studio's page and its worker). The wall had also only ever been sent dots, never a robot. And the hub had only ever been told that a button was pressed, never where a stick is.

## Options considered
**Where the physics runs**
- In the wall's own page, with `'wasm-unsafe-eval'` added to it: not chosen. The wall shows mail, the calendar and pages Claude made, so it's the last page to loosen.
- On the server, with frames sent to the wall: not chosen. A push would go to the server, wait for its slowest container and come back, and the server is the machine with the least to spare.
- In a page of its own, held by the wall in a frame: chosen, the way the tiny AI is.

**How the sticks get there**
- `@fastify/websocket`, a package Phil allowed if driving felt slow without it: not needed. Measured from the push being written to the server's input device to the robot being drawn moving, in Chrome at full speed on a computer with no graphics chip: 22 ms in the middle, 37 ms at the 95th percentile, of which about 10 ms is getting to the wall's page. A screen draws a new picture every 17 ms.
- The wall asking over and over: not chosen. It would add its own wait to every push, and ask all day.
- One answer that stays open and is written to as things happen (server-sent events, which is plain HTTP): chosen. It needs no package and goes through Caddy as it is.
- The pad service talking to the wall directly: not chosen. The wall would have to be reachable, and nothing would check who was talking.

## Decision
**The frame.** `hub/robots-wall.html` is held in an `iframe` with `sandbox="allow-scripts"` and nothing else, so it has no origin of its own: no cookie, no storage, no way into the page around it. Caddy gives that one file `'wasm-unsafe-eval'`, `connect-src 'none'` and `frame-ancestors 'self'`, and lets `/wall.html` hold a frame from the hub itself. It can reach nothing: the wall hands it what to draw, its fonts included, and it answers only "ready", "I can't" and how fast it's going.

**The sticks.** `POST /gadgets/sticks` takes six numbers and a count of A from a game controller's own token (record 0337), from the server's own door only. The hub hands each one straight to the screens following that drive and keeps none: nothing is stored, and no log line is written for them. The pad service sends them only while a robot is being driven, 40 times a second at most, and the rest of the time has one question open to the hub ("is anything being driven?") and sends nothing. While a robot's driven, the sticks, triggers and A are its own, B and Y leave, and every other button does its usual job.

**Who may do what.** A login, the hub's token or Jarvis can start and stop a drive. The wall's token can only follow one (`GET /robots/drive/live`), and its page read now carries the shape of the robot it's drawing. Which stick does what is the phone's to choose. Guest mode and a lockdown refuse the lot and end a drive that's going. It also ends when the page is left, on Stop, and after three minutes with nothing pressed.

**The walk** is worked out again on the wall from each robot's own brain and body, not sent as frames, and checked against the numbers the run kept for it. If they differ the wall says "not quite what it did in the run".

## Confidence and the case against
Fairly high on the shape of it. The case against is what it opens: one more file may compile WebAssembly, the wall may hold a frame of the hub's own, and a gadget's token has two more addresses it can reach. Each is as narrow as it could be made, and a test holds each (`host/caddyfile.test.sh`, `api/src/modules/robots/drive-routes.test.ts`), but three small doors are still three doors. The weakest part is speed: with no graphics chip and the processor slowed four times, a robot with wheels was drawn 17 times a second and one with legs 10, with about 125 and 205 ms from push to picture. Nearly all of that was the browser waiting on graphics done by the processor, which a TV's own chip does instead, so it isn't a forecast for the TV. The page drops its detail before its speed. It hasn't been seen on the TV, or driven with a real controller.

## Consequences
Racing two robots, a second controller and learning from how Phil drives were left out, and nothing here stops them: a drive already carries a key, and each push goes to every screen following it. The wall is sent robots now, so what a guest sees had to be checked again: nothing. The pad service on the server has to be installed again once before the sticks work, and until then the phone and the wall both say so.
