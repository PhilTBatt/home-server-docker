# 0358. An LG TV is a kind of TV, with its own pinned connection

- Date: 2026-12-25
- Status: accepted

## Context
The hub switches Android and Google TVs and opens the wall on them (records 0092 and 0177). Phil's TV is an LG C5 on webOS, which speaks something else, so he casts the wall from his phone or types its address on the TV. The wall runs much better in the TV's own browser than cast. Phil said yes to the same words and the same card working for it, as a kind of TV in what's there and not a second system. This is a new connection from the hub to a device at home, and a kept key that controls the TV.

The limits he said yes to: private addresses only, the key never shown or logged, only his own words or his phone may use it, refused in guest mode and lockdown, no new package without asking him, and Home Assistant itself stays ruled out. Everything else below is Claude's pick, made while Phil slept.

## Options considered
How the TV is named:
- **`lg:` in front of the name in `PROJECTOR_TVS`**, as `ceiling:` is in `LIGHTS_BULBS`: chosen. One list, and no line that worked before changes, because a name could never hold a colon.
- A setting of its own for LG TVs: not chosen. Two lists to keep apart, for the same card.

How to talk to it, with no new package:
- **A small WebSocket client over `node:tls`**, written here: chosen. LG's TVs take commands over a WebSocket, encrypted on port 3001, with a certificate nobody vouches for. This way the hub can compare that certificate's fingerprint with the one kept at pairing before it sends a byte, and cap what it reads.
- Node's own `WebSocket`: not chosen. It can be given a certificate rule only through an `Agent` from the `undici` package, which Node doesn't hand out, or by switching certificate checks off for the whole API.
- Port 3000, without encryption: not chosen, not even when 3001 is shut. The key would cross the network in the clear, and anything that could block 3001 could ask for it there.
- A ready-made client (`lgtv2`, `aiowebostv`): read for the protocol. A package needs Phil's yes, and they check no certificate unless told to.

What the hub shows the TV when it asks to be let in:
- **An unsigned request naming six permissions**: chosen. Most clients send a request signed with LG's own leaked test certificate. TVs on newer software turn that away without asking anyone, a C5 among them, and signing as LG isn't ours to do.

How it's switched on:
- **Wake on LAN to the TV's own address**: chosen. A TV that's off can't be told anything over the talk.
- The usual broadcast to the whole network: can't leave the bridge network the API's container is on.
- Host networking for the API: ruled out. It would open the API to everything on the network for one packet.
- A script on the server that broadcasts for the hub: not built. It would work on more networks, at the cost of a new way for the hub to make the server act. It's the next thing to try if the wake-up call doesn't reach the TV.

## Decision
`lg:name@address` in `PROJECTOR_TVS` gives an LG TV the TVs card, the TV routes and Jarvis's TV words. Pairing is OK on the TV's screen, asked for from the phone or `host/tv-check.sh`. The key, the certificate's fingerprint and the TV's network cards are kept in `projector/tv-<name>.json` (mode 600). Everything goes to port 3001 at one private address, to that certificate only. In guest mode and in a lockdown the hub leaves it alone, whoever asks. Jarvis's token may switch it and open the wall, never pair or forget it. There's no tool for the AI. A room scene Phil put the TV in switches it as it does the others, when he sets the scene by a tap, his words or a gadget's button; the AI's scene tool still leaves TVs alone. `PROJECTOR_HOST` may be left out when `PROJECTOR_TVS` has a TV in it, for a house with no projector.

## Confidence and the case against
High that nothing changes for the Android TVs: their code is untouched. Medium that pairing, off and opening the wall work on his C5: they follow what several clients do and what C5 owners report, and were tested only against a stand-in. Low to medium that On works from off: a wake-up call to one address arrives only while the server still knows which card has it, or the sleeping card still answers.

The case against:
- **The pinned certificate proves less than it seems.** One client's author says LG puts the same certificate and key on every TV. So it shows an LG TV answered, not his, and someone on the home network with that key could stand in for it. What they'd gain is the hub's key to one TV.
- **The first pairing trusts whatever answers.** He's looking at the TV and pressing OK on it, which is the check.
- **One more remote control on disk**, in the folder that holds the others.
- **Hand-written protocol code.** It reads bytes from the network in the API's own process, not in a worker as the Android library does. It's short, capped at 256 KB a talk, refuses anything outside the few shapes it knows, and a test sends it each kind of nonsense.

## Consequences
- Easier: a TV of another make is one more kind behind the same card and words.
- Harder: LG changes what its TVs accept, as it did in 2026, and only trying it shows when. `host/tv-check.sh` says where it stops.
- Ruled out: port 3000, LG's test signature, host networking, and a tool that lets the AI switch a TV.
- Not tried on a real LG TV yet.
