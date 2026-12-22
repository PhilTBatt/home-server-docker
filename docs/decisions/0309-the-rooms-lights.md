# 0309. The room's lights: local bulbs, more strips, and a guest who can switch them

- Date: 2026-12-22
- Status: proposed

## Context
The room is getting smart bulbs in the ceiling light and the lamps, and more LED strips beside the one WLED strip the hub already colours by mode. They have to work by voice, from the phone and from away over Tailscale, with no cloud. Guests in the room should be able to switch the lights by voice, and the lights should keep working in lockdown. A guest chat has no hub tools at all (record 0069), and lockdown shuts almost everything (record 0148), so both of those are exceptions that need saying out loud. None of the bulbs are bought yet.

## Options considered
- Philips Hue through its bridge: the better made local API (a key and TLS), but a bridge to buy and dearer bulbs. Kept as a possible second adapter, not built.
- WiZ bulbs over their own local UDP protocol: no bridge, cheap in every fitting, and simple enough to speak with Node's own `dgram` and to fake in tests. The protocol has no password, like WLED's. Chosen.
- Finding bulbs by broadcast: not done. Each bulb is named in a setting with its own private address, and the hub's socket sends only to those.
- A hub tool for the guest chat: not done. Record 0069 stands: a guest chat still has no tools. The lights are code words matched in Jarvis's own code instead, which call one route.
- Refusing the lights in lockdown like everything else: not done. A dark room during a lockdown helps nobody, and a light switch holds nothing of mine.

## Decision
One switch, `LIGHTS`, off to begin with. Bulbs are WiZ, named in `LIGHTS_BULBS`, behind a small adapter (read, set, answering or not) that the WLED strips implement too, so the room treats bulbs and strips alike and another brand could be added. `WLED_STRIPS` adds more strips; `WLED_URL` stays the first, and mode colours, flashes and the party look reach every strip. `GET /lights` and `POST /lights/set` answer the phone's login, the hub's token and Jarvis's, in guest mode and in lockdown, and never the wall's token. A setting made by hand on a strip is held until the hub's mode next really changes or a party starts. Jarvis's light words are matched in his code and are the one set of code words a guest chat doesn't refuse.

## Why the guest exception is safe, and what it must never grow into
- It only switches lights: on or off, a brightness, warm or cool, one of eight colours. Nothing else is reachable through that route.
- Nothing of mine is read back to a guest. Jarvis says the lights are on, off or not answering, and counts the ones that didn't answer without naming them.
- The words a guest says never reach Claude with a tool in hand: the match and the call are plain code.
- It must never grow into: reading anything else to a guest, a tool in the guest chat, scenes that switch a TV or start music for a guest, a schedule, or any other device. Each of those needs its own record.

## Confidence and the case against
Fairly sure about WiZ over Hue for the price and the simplicity; less sure the bulbs behave exactly as the protocol notes say, since none are here yet and the hub was built against a pretend bulb. The strongest case against: WiZ's local protocol has no password, so anything on the home network, a guest's phone included, can switch a bulb without the hub; Hue's bridge would ask for a key. For lights that's an accepted risk, the same one WLED already carries. The case against the lockdown exception is that lockdown is meant to be simple to reason about; it stays simple because the two routes carry names and states only, and the wall's token still gets nothing.

## Consequences
- New local connections: UDP to each bulb on port 38899, and with `LIGHTS=on` the hub now reads a WLED strip's state (on, brightness, first colour) as well as sending to it. Both are read strictly and capped.
- UDP isn't covered by lab mode's `fetch` swap or by lockdown's `gatedFetch`. The lab swaps the bulbs for pretend ones in the lab module; in lockdown the bulbs are meant to keep working.
- The wall switch has to stay on. A bulb switched off at the wall just stops answering, and the phone and Jarvis ask whether the wall switch is on.
- First set-up of a WiZ bulb needs the WiZ app once, to join it to the Wi-Fi, with local control left allowed.
