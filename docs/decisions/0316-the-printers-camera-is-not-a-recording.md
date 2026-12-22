# 0316. The printer's camera is shown, not recorded

- Date: 2026-12-22
- Status: accepted

## Context
The A1 has a camera, and the printer sits in my room, so the camera sees my room. I want to see a print from my phone and on the wall, and to see how a print ended. I don't want a camera in my room that records, that guests can look through, or that anything outside the house can reach. The printer sends its pictures as JPEGs over TLS on port 6000, about one a second, after a login made of `bblp` and the same access code as everything else; it allows only a few connections, and a third one can lock Bambu's own app out.

## Options considered
- Each phone and TV connecting to the printer itself: needs the access code in a browser, and uses up the printer's few connections. Not chosen.
- The hub holding a connection all the time: simplest, but then it's a camera that's always on in my room. Not chosen.
- Keeping the pictures (a rolling buffer, or a file per print): that is a recording. Not chosen here. A timelapse, if I want one, is its own thing with its own store and its own line under Forget.
- Sending the last picture in the ping when a print ends: the hub's pings go through a public service, so a picture of my room would leave the house. Not chosen: the ping opens the app, and the picture is shown behind the login.
- Letting Jarvis's token or the hub's token read the camera: nothing needs it yet, and the hub's token is also Claude Code's. Not chosen: the phone's login and the wall's token only.
- A switch of its own: it only works together with `PRINTER`, and two switches that only work together are one switch. Not chosen.

## Decision
The hub holds ONE connection to the printer's camera, and only while a print is running or someone has asked for a picture in the last 20 seconds (the phone's Printer card on screen, or the wall showing the printer during a print). Otherwise the connection is closed and the picture in memory is thrown away. The newest picture lives in memory only. The one thing kept is the last picture as a print finishes or fails: one small private file per print, listed under Forget. The connection is pinned with the same certificate the hub already trusts for the printer and never trusts one first by itself. Only the phone's login and the wall's token can read a picture; guests can't, and a lockdown closes the connection.

## Confidence and the case against
Sure of the privacy shape. Not sure of the protocol: the 80-byte login and the 16-byte header before each picture are from community projects, not Bambu, and haven't met a real printer; nor has whether port 6000 shows the same certificate as port 8883 (if it doesn't, the camera stays closed and the card says the certificate differs). The strongest case against is that a camera that runs for every whole print, in my room, with me in it, is still a camera running for hours: the answer is that nothing of those hours is kept, and the printer's own Video switch turns it off at the source.

## Consequences
- During a print the camera runs even in guest mode, so the last picture can be kept; guests are never shown it, on the phone or the wall.
- Looking at the Printer card on the phone opens the camera within a second or two and it closes 20 seconds after the card is left.
- The hub takes one of the printer's few camera connections while it's watching, which can keep Bambu Handy's live view out during a print.
- The kept last pictures show my room, so they're private: mode 600, under Forget, at most 500.
- Anything that later wants pictures (a timelapse, a failure check) asks the hub's one connection; nothing else may open a second one.
- If the camera is switched off on the printer, the card says so and the hub tries again only every half minute or slower.
- Since patch 623 more is kept: one picture per layer of each print (every Nth layer of a tall one, at most 240 a print), as a timelapse in its own private store with its own line under Forget, "Print timelapses", trimmed by size with the oldest print's going first. That changes "the one thing kept" above: the last picture is no longer the only one. It is still not a recording in the sense this record cares about: there is no sound (the camera has none to give), no video file on the server, pictures only while a print is running and only as a layer changes, and the camera runs no longer than it already did. The strongest case against it is that a long print with me in the room now leaves a few hundred stills of my room instead of one; the answer is the same three as before: private files only my login and the wall can read, Forget, and the printer's own Video switch.
