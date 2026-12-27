---
paths:
  - "api/src/modules/projector/lg*.ts"
  - "api/src/modules/projector/routes.ts"
  - "api/src/modules/projector/setup.ts"
  - "api/src/tv-check.ts"
  - "host/tv-check.sh"
  - "hub/tvs-card.js"
---

# LG TVs

- An LG TV (record 0358) is `lg:` in front of a name in `PROJECTOR_TVS`, which gives `kind: "lg"`. `createLgTv` (`projector/lg.ts`) stands behind the same `Projector` interface, routes, card and Jarvis words as the Android TVs (`house.md`); `projector.ts`, `link.ts` and `worker.ts` stay Android's alone.
- `lg-socket.ts` is a small WebSocket client over `node:tls`, hand-written because Node's own `WebSocket` can't pin a certificate without the `undici` package. `rejectUnauthorized: false` is on that one socket only; the pinned SHA-256 is compared before a byte is written; port 3001 only, never 3000, which is in the clear; `privateIPv4` is checked again at each call; `linkMostBytes` caps a talk.
- `lg-talk.ts` holds the protocol: hello, then `getSystemInfo`, then `register` with an unsigned manifest. Never send LG's leaked test signature: newer TVs turn it away. `lgPermissions` is the least that should do; a new permission or command needs a reason in a record. Never repeat a TV's own text: of an error only its three-digit number is kept.
- `lg-wake.ts` sends Wake on LAN to the TV's own address, since a broadcast can't leave the container's bridge network. Never switch to host networking for it. `turnOff` is only ever sent after `getPowerState` says the TV's on, because on some TVs it switches a sleeping one on.
- Every wait goes through `clock`, so a press ends inside `budgetMs` plus `graceMs`, under Jarvis's `codeWordMs`.
- Each LG TV has a `gate` (`createTvGate`), shut until `buildApp` gives it the lockdown and guest check. It's asked at the route, before each connection and before each command, so a scene can't get round it. `/pair` and `/forget` refuse Jarvis's token. A refusal carries `say`, the sentence `jarvis/src/tv-words.ts` speaks, at most 200 characters.
- `PROJECTOR_HOST` may be empty when `PROJECTOR_TVS` isn't: then there's no `projector`, `tvsOnly` is on the features list, the Projector card is hidden and the projector's own routes are 404s.
- `projector/tv-<id>.json` is `readLgPairing`'s exact shape: the key, the certificate's fingerprint, up to two network cards, when. Never log, print or copy any of it, or the address.
- `lg-stand-in.ts` is the tests' TV: a real TLS server with a made-up certificate that can refuse, sleep, wake, flood and break the rules. `host/tv-check.sh` (`src/tv-check.ts`, `lg-check.ts`) is Phil's own check, and prints no address, key or TV text.
- Not tried on a real LG TV (25 December 2026). When his check has been run, put what the TV really answered here.
