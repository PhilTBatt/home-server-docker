# 0310. The door: a powered door near the dogs, and what the hub does and doesn't promise

- Date: 2026-12-22
- Status: proposed

## Context
The room's door is to open and close fully, by voice or from the phone, so the dogs can come and go. It must never close on a dog. The opener isn't bought yet, so this was built against a pretend opener and a pretend doorway sensor. The affordable opener for an interior hinged door is an uncertified residential swing operator whose own obstacle stop works by feeling resistance, which means it touches before it reverses. This is the first thing the hub controls that can hurt something, so the rules are written down here and each one is a test.

## Two lines of safety, and which is which
- The first line is the opener itself, and it has to work with the hub switched off: its own obstacle stop, its closing force and closing speed set as low as will still shut the door, and its own presence sensor or beam wired to the operator's closing-side safety input. That is tested by hand with a soft object before the dogs are ever near it, and again after any change to the force, the speed or the wiring.
- The hub is the second line. It never replaces the first, and nothing here is a reason to skip that test.

## Options considered
- One relay pulsing the operator's push-button input (what the shopping research first described): not built for closing. A pulse starts a cycle the operator finishes by itself, so the hub can't say close, can't hold it open, and a hub that has died changes nothing about the door closing on its own timer. The hub would be watching a close it never asked for and could only pulse again.
- Three relays on separate open, close and stop inputs: the cleanest to reason about, but the recommended operator isn't known to have them, and a close command that latches in the operator carries on when the hub dies.
- One relay holding the operator's open input, where closing is letting go: chosen. Held means open and stay open; let go means the operator closes on its own short hold-open time. Stop and open are the same command, hold, so there is always a safe command to send and it is always the same one.
- Closing on a lease: chosen with it. The hub never just lets go. It asks the relay to let go for two seconds and then take hold again by itself, and renews that every 200 ms only after a fresh clear reading. A hub that crashes, is killed, loses the network or is cut off mid-close stops renewing, and the relay takes hold again within two seconds without being asked. Only when the watch is over does the hub let go for good.
- The doorway sensor posting to the hub as it changes: not chosen. The hub asks the sensor's board itself, so how fresh a reading is comes from the hub's own clock and a silent board is noticed by the hub's own timeout, not by the absence of a message.
- A passive infrared sensor in the doorway: no. It sees movement, and a dog lying still in the doorway is invisible to it. A break beam at dog height is a plain yes or no.
- Calling the door closed after a fixed time: not chosen. The first version did, and the property test's own pretend door showed the hole: an operator whose own obstacle stop sends the door back mid-close comes down again later, after the hub has stopped watching. So the sensor's board also carries a contact on the frame that says shut, and only that ends a close; a close that hasn't read shut by the time limit is opened with a fault.
- Stop where it is, or open again, when a close is interrupted: open again. A door stopped half way can be resting against a dog; moving away from the doorway releases it. The cost is a dog standing in the door's arc on the room side being nudged by the opening door, at the operator's low force and with its own opening-side stop. With this wiring there is no pure stop anyway.
- Retrying a close that was interrupted: never. Whatever stopped it may still be there.
- Closing from away: refused outright. Nobody is there to see the doorway, and no reason was found that outweighs that. Opening from away is allowed with a yes on the phone, because opening is the safe direction for a dog; the yes guards a slip or a borrowed login, not the dogs.
- Automatic closing on a schedule: not built at all. One could be added later behind its own switch, off, and it would need its own record.
- Voice code words for the door: not built. Opening and closing go through Jarvis's tools, which ask for a yes; a set phrase that moved the door without one would be a second way in.

## Decision
One switch, `DOOR`, off to begin with. The opener is a relay with a local HTTP API (Shelly Gen2+ RPC) holding the operator's open input, behind a small `Opener` shape (`open`, `close` on a lease, `stop`, `state`) so another opener can be added; the doorway is a break beam and a shut contact on one board of their own that the hub asks over HTTP, behind a `Doorway` shape. A pure state machine with an injected clock decides everything and is driven five times a second.

What the hub checks:
- It never starts a close unless the sensor answered just now, said clear and not shut, and has gone on saying so on every check for 1.5 seconds. A reading more than a second old, or from the future, counts as no reading.
- While closing it asks the sensor every 200 ms. The instant the answer is not clear the door is told to stop and open, and that is reported; nothing is latched, since a dog walking through is ordinary.
- A sensor that stops answering or answers anything but a plain true or false, an opener that stops answering or went back to open by itself, a close that outlasts its time limit, a hub that restarts or shuts down mid-close, or a state the hub couldn't save: the door is told to open, a fault is latched, the phone is pinged urgently, and nothing closes again until the fault is cleared by a tap on the phone's own page. Jarvis, Claude Code and the wall can't clear it.
- A close is marked on disk before the relay is touched, and never starts if that can't be saved, so a hub that restarts mid-close knows.
- A close ends only when the shut contact says shut, and only then is the relay let go for good. It has a hard time limit, one and a half times `DOOR_TRAVEL_SECONDS`: a door not shut by then is told to open, with a fault.
- After a close, if the shut contact later says not shut while the relay is still let go (a push, or the opener's own button or remote), the hub notices within two seconds, asks the sensor every 200 ms until the door is shut again, and takes hold if the doorway isn't clear. It sends nothing otherwise, and does none of this in lockdown.
- Lockdown: nothing opens or closes, a close being checked is dropped and one under way is stopped. With this wiring stopped means held, so the door goes back to open; that is a door returning to where it was seconds ago, not a door being opened, and it is the safe direction.
- Guest mode: only the phone's login opens or closes. Jarvis's token and the hub's are refused, so no voice does it. Stopping is always allowed.
- Away: the phone counts as home only when Caddy saw it on the same /24 as the opener. Over Tailscale, with no forwarded address, or when the opener sits in Docker's 172.16 to 172.31, it counts as away. Jarvis refuses to close for anything asked through the phone, and both tokens are refused a close while the hub's mode is away.

What the hub relies on the opener for, and can't check:
- That the door actually stops and reverses when it meets something. The hub never feels the door.
- That closing force and speed are low. The hub can't read or set them.
- That the operator's own safety sensor is wired and working.
- That a held contact really means stay open on this operator. That is unverified until the operator is here, and it is the first by-hand test. If it doesn't, this wiring is wrong and `DOOR` stays off.
- Cycles the hub didn't start. The operator's own push buttons and remotes open and close the door without the hub knowing, and so does a relay that lost its power. The hub helps a little when the door was last closed by the hub (above); otherwise only the first line guards those.
- Where the door is between open and shut. Closed means the shut contact said so at the end of a close the hub watched; open means the relay is holding. A shut contact stuck on shut is caught only because a close must first see it say not shut for 1.5 seconds.
- That the relay takes hold again when its lease runs out, and that a later let-go-for-good cancels a running lease. Both are from the relay's documentation and are by-hand tests.
- That the sensor's board reads its pins each time it is asked, and is wired so a cut wire, a dead emitter or a board with no power reads as not clear.

## Confidence and the case against
Confident in the rules and in the state machine: every guard was taken out once to see a test fail, and a property test runs random dogs, dead sensors, a vanishing opener, lockdowns and requests and never finds the relay let go for more than one poll with the doorway not known clear while the opener answers, or more than the lease when it doesn't. Much less sure about the hardware, none of which is here: the hold-open behaviour of the operator and the relay's lease are both read from documents, not seen.

The strongest case against: this puts software and Wi-Fi between a motor and a dog, on an operator with no safety certificate, and the honest alternative is a dog flap or leaving the door ajar. Wi-Fi drops would show up as faults that leave the door open, which is safe but will be annoying, and an annoyed owner turns safety features off. A second, narrower case: holding the relay on for hours keeps a coil energised and makes a power cut to the relay let go of the door, which then closes on the operator's own safety alone; setting the relay to come back on after a power cut limits that to the cut itself. And the beam is one line at one height: a tail or a paw beyond it isn't seen, which is exactly why the operator's own stop is the first line.

## Consequences
- New local connections, both plain HTTP on the home network to fixed private addresses from settings, read strictly and capped: the relay (digest auth when `DOOR_OPENER_PASSWORD` is set) and the sensor's board. Both go through `fetch`, so lab mode's stand-in answers them and lockdown's gate lets them through as home addresses.
- With `DOOR=on` the API handles SIGTERM, to stop a close before it exits. A crash needs no handler: the lease covers it.
- Every open, close, stop, fault and clearing is one owner-only event in the feed (`door.moved`), which is his comings and goings in a small way: private, hidden in guest mode with the rest of the feed, and forgotten with it.
- The sensor's board has no firmware in this repo yet: its contract is one route, `GET /doorway`, answering `{"clear": true, "shut": false}` with both read from their pins at that moment.
- The phone at home reaching the hub over Tailscale is treated as away, so Close is off and Open asks. That is deliberate: the hub won't guess.
