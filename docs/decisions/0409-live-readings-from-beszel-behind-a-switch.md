# 0409. Live readings from Beszel, behind a switch

- Date: 2027-01-02
- Status: proposed

## Context
Beszel's hub asks its agent for a sample once a minute, so everything the wall's server page shows about containers is up to a minute old before the hub's API has even read it. Memory, disk, CPU and heat can be read by the API itself, but the list of containers can't: the hub never gets Docker's socket (record 0105). Beszel 0.21.2 also offers live readings: a client that subscribes to `rt_metrics` over `/api/realtime` gets a fresh sample from the agent at once. Subscribing takes one POST, and until now the rule was that the hub only ever GETs from Beszel after the sign-in.

## Options considered
- Leave it at one sample a minute: containers stay on average about 33 seconds old on the wall, 1.4 times better than before at most. Kept as what happens with the switch off.
- Give the API Docker's socket, or a socket proxy: ruled out by record 0105, and a new container.
- Hold the live stream open while the page is up: Beszel then samples every second, which cost Docker about 170 ms of CPU a second on a test rig with 18 containers. Dropped.
- Take one live reading every 15 seconds while the server page is up, then close: chosen. On the same rig Docker's cost went from about 3 to about 14 ms of CPU a second while the page was up, and nothing when it wasn't.

## Decision
With `BESZEL_LIVE=on` (off unless set), and only while the wall's server page is up, the hub subscribes to Beszel's live readings once every 15 seconds, takes the first message and closes the stream. The subscription is the one POST the hub sends Beszel besides the sign-in; it stores and changes nothing there, and the read-only user is enough.

## Confidence and the case against
Fairly sure about the shape, less sure about the cost on the real server, which was only measured on a test rig with Beszel 0.21.2 and 18 small containers. The case against: it bends a plain rule ("GET only") for a few seconds of freshness on one page, it leans on a part of Beszel meant for its own web page that could change in any release, and each reading makes Docker work out every container's numbers again.

## Consequences
With the switch on, a container that stops or starts shows on the wall within about 15 seconds, and a stopped one no longer sits there as "Up" until Beszel's record goes stale. With it off nothing about Beszel changes except that the hub reads just after each one-minute sample lands. A newer Beszel that changes `/api/realtime` only loses the live readings: the one-minute records carry on.
