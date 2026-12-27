# 0365. A relay on his own phone or laptop, for a gadget that's away from home

- Date: 2026-12-26
- Status: accepted

## Context
Phil wants to use his Pico controller, a Nunchuk and a 3DS away from home, and drive the robot in his room with them. None of the three can run Tailscale, his connection at home can't open a port to the internet, and nothing about the hub should be on the internet anyway. His phone and his laptop do run Tailscale, and either can make a hotspot. But a hotspot doesn't pass its VPN on: what joins it gets the internet and not the tailnet.

## Options considered
- **A way in from the internet** (a port on the router, Tailscale Funnel, a tunnel service, a small server somewhere): ruled out before this. The hub's front door would be open to everybody, all the time, for something used now and then.
- **A travel router that runs Tailscale**: it would work for anything, with nothing to start. But it's a thing to buy, carry, charge and keep updated, before knowing whether this gets used. Not chosen now.
- **Rooting the phone, or an app that shares its VPN**: rooting costs more safety than it gives, and an app from somebody else would sit in the middle with nothing to say what it does. Not chosen.
- **A program that holds the hub's certificate and passes on what it understands** (a proxy with TLS on the phone): then the phone could read every key and message, and the certificate's private key would be off the server. Not chosen.
- **A relay that passes bytes on and nothing else** (chosen): one port on the hotspot's own address goes to the hub's port 443. The gadget's own check of the hub's certificate (record 0339) runs all the way through, so the relay can neither read nor change anything.

For how a gadget finds it: (a) type the relay's address in: it changes from one hotspot to the next; (b) a name: nothing on a hotspot answers for names of ours; (c) the gateway of the Wi-Fi it has joined, port 8443, after its usual three places (chosen). On a hotspot the gateway is the phone or laptop itself.

## Decision
- On the laptop: Windows' own `netsh interface portproxy` and one firewall rule, put on by `away/relay-on.ps1` and taken off by `away/relay-off.ps1`. On the phone: `socat` in Termux, started by `away/relay.sh` and stopped with it, or by itself when the hotspot goes off. Nothing is added to the server.
- It listens only on the hotspot's own address. If the scripts can't tell which address that is, they open nothing.
- A gadget's set-up may hold a second Wi-Fi, the hotspot's.

## What it opens, and to whom
- **To whom:** whatever has joined his hotspot, while the relay is on. Somebody would need the hotspot's password. Nothing on the Wi-Fi or mobile network the phone or laptop is itself using can reach it: it doesn't listen there, and the firewall rule and `range=` refuse anything not from the hotspot's own addresses.
- **What they reach:** the hub's front door on 443, the same one his phone's browser uses: the login page, and the API's refusal of anything without a key. The admin pages aren't on 443, so they aren't reached. To the hub, everything through the relay looks as if it came from his phone or laptop on the tailnet, so a rule that asks only "is it from the tailnet?" says yes. Only one route asks that (positions), and it wants its own token too.
- **What the relay holds:** no key, no password, no copy of anything.
- **What it can see:** that something is talking to `hub.home`, the hub's public certificate, how much and when. Checked by keeping every byte of a whole drive that went through it: no key, address, message or name but those was in it.
- **Something pretending to be the relay** (another device answering on 8443): it has no certificate from the hub's own root, so the gadget refuses it before sending anything.

## How to shut it
- Laptop: `relay-off.ps1`. `relay-check.ps1` then says OFF. Until then Windows remembers it, through a restart too. Turning the hotspot off leaves it nowhere to listen, but it's back when the hotspot is, if the address is the same.
- Phone: Ctrl and C in Termux, Exit on Termux's notification, or turn the hotspot off.
- A lost gadget: Remove, or New token, on the phone's Gadgets page stops its key at once, wherever it is.

## Confidence and the case against
High that it can't read or change what passes, and that the gadget refuses a false one: both were run here with real certificates, three separate networks and MicroPython's own program. Lower on the two devices themselves. The Windows scripts were checked against Microsoft's pages and run against pretend commands, never on Windows. The phone's script ran on Linux, never in Termux on a real phone, and whether Android sends an app's connections through Tailscale while its hotspot is on is reported by others and not tried by us.

The strongest case against: his hotspot's password becomes one more thing that guards the hub's front door, and it now also sits as plain text on every gadget set up with it, beside the home one. Whoever takes the controller has both. Accepted, because the front door still wants a login or a key, and a hotspot is off nearly all the time. A travel router would be the better answer if this gets used every week.

## Consequences
- Easier: anything that can check the hub's certificate and try a second address works away from home, with nothing of ours in between that needs trusting.
- Harder: he has to turn on two things, the hotspot and the relay, and the laptop's has to be put on again when the hotspot gets a new address.
- Ruled out: a relay that ends the encryption, one that listens on more than the hotspot, and one that puts itself on.
