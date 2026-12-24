# 0315. Sensor boards post their readings in, each with its own token

- Date: 2026-12-22
- Status: proposed

## Context
Four Raspberry Pi Pico 2 W boards (the room, the filament box, the room's door and window) are to tell the hub what they sense. Their MicroPython is already in the repo and posts `POST <hub>/api/sensors/readings` with `Authorization: Bearer <that board's token>`. This record is the hub's side: how a board reaches the hub, what a board's token is, and what happens to a reading in guest mode and lockdown. None of the boards are built yet, so nothing here has run on a real Pico.

Two standing rules shape it. Plain `http://hub.home` only redirects to https and never reaches the API (records 0083 and 0089), and `http://api.home` is for the server's own scripts, never another device. And a token from outside the house is taken only over https (the deckbuilder's and the phone's position are).

## Options considered
- An MQTT broker: not done. It is a new container and a second way in for the sake of four boards that each say one small thing a minute. A board that calls in over HTTP needs nothing new on the server.
- The hub asking each board: not done. Each board would need a fixed address and a small server of its own, and a door that opens has to be told at once, not on the next ask.
- Plain http on the home network: the simplest thing a Pico can do, and what the boards' example setting first showed. Not chosen. It needs a new plain door through Caddy to the API, against both rules above, and a board's token would cross the Wi-Fi readable by anyone who has the Wi-Fi password, guests included.
- https to the hub's own name with MicroPython's built-in TLS, as the stock `requests` module does it: encrypted, but it doesn't check the hub's certificate. Chosen. It needs nothing new in Caddy: `https://hub.home/api/...` is the door the phone already uses, and the board's path was written for it.
- https with the certificate checked: the board would carry Caddy's root certificate and make its own TLS context, since `requests` can't be given one, and would need the right time from the network before it could post, since a certificate is checked against the date. That is board code that can't be tried in the circuit studio (it has no radio), so it waits for a real board. It can be added later without changing the hub.
- One shared token for all boards: not done. One lost board would mean changing every board.
- Tokens in `api/.env`: not done. Adding a board would mean editing a file and restarting. The phone adds a board instead, and the hub makes the token.

## Decision
One switch, `SENSORS`, off to begin with. A board posts over https to the hub's own name, and the hub answers a board's token only when Caddy says the request came over https; anything else gets the same 401 as a wrong token. Each board has its own token: 32 random bytes made by the hub when the board is added on the phone, shown once, and kept only as a SHA-256 hash in a file nobody else can read. A token opens exactly one route, `POST /sensors/readings`, and only for readings in that board's own name.

## What a board's token can and can't do
- It can post readings for that one board, at most one every two seconds, in a strict shape with every number range-checked.
- It can't read anything, not even its own last reading. It can't post for another board, add or remove a board, or open any other route: a test sends a board's token to every route the API has.
- So a stolen token lets someone make that one board lie: a warm room, a door that says it opened. With the automations that can switch the room's lights on after dark, wake the wall or send one ping. It can't open, unlock, buy or read anything.
- It is only as private as the Wi-Fi. The board's MicroPython encrypts but checks no certificate, so anyone on the Wi-Fi who can stand between a board and the hub, a guest with the password included, can read that board's token. That is accepted only because of what the token can't do, so it must stay that narrow: no route added for a board without a record, and nothing that moves the door may ever read a sensor board (the door asks its own sensor, on the hub's own clock).
- Record 0308 asks that a token not cross the Wi-Fi in the clear, and suggests signing each reading with the token and a counter instead. This meets it another way, and not fully: the token goes over https, so someone listening on the Wi-Fi can't read it, but the board checks no certificate, so someone who can stand in the middle and pretend to be the hub can. Signing would close that; what the token can do is small enough that it waits. The doorway board, the one the door asks, sends no token at all.
- A silent board is shown as silent: after five minutes its readings are blank everywhere they are read, with when it was last heard.
- To shut a board out: on the phone, More, Gadgets, Sensor boards, then New token (the old one stops at once) or Remove. Only a logged-in phone on the hub's own page can do either; the hub's token, Jarvis's and the MCP server can't, and there is no tool for it.
- A wrong token on this route isn't counted towards the wrong-token tally that suggests a lockdown, because a board that was removed asks again every five minutes for ever. A token is 256 random bits, so guessing isn't a risk the tally was needed for.

## Guest mode and lockdown
- Guest mode: readings keep arriving and are kept. Nothing is shown: the phone's list is emptied, the wall's page is hidden, Jarvis's tool gets an empty list. No board is added or removed.
- Lockdown: readings are still taken and kept, and nothing is shown or acted on. The other choice was to refuse them. Taking them was chosen because a reading comes in from the home network and sends nothing out, and because refusing would leave every board backed off for up to five minutes after the undo, with a door's state wrong until then.

## Confidence and the case against
Fairly sure about posting in over HTTP with a token each, and about the token's narrow reach. Less sure about https from the Pico: the stock firmware does TLS and the Pico 2 W has the memory for it, but it hasn't been tried against Caddy's own certificate on a real board, and each post will take a second or two longer than plain http would, which a door-opens-lights-on automation will feel. The strongest case against the choice: encryption without checking the certificate stops someone listening, not someone who can pretend to be the hub on the home network, who would be handed the token. That attacker gains a token that can only make one sensor lie. If TLS turns out not to work on the board, the fallback is a narrow plain-http door in Caddy for this one route and a new record saying so, not a quiet change.

## Consequences
- A board has to find the hub by name (`hub.home` through AdGuard, or the server's own name through the router), because Caddy has no certificate for a bare address.
- The readings are personal (they say when the room is in use): they are a store on the privacy list with a Forget, private in guest mode, and the last two days are kept in quarter-hour steps.
- Other parts of the hub read the sensors in-process (`latest`, `onReading`), never over HTTP.
- In the lab the boards are pretend ones inside the API that post through the real route with tokens of their own.
