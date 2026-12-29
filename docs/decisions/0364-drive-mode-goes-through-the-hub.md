# 0364. Drive mode goes through the hub, and what each key in it could do

- Date: 2026-12-26
- Status: proposed

## Context
Phil wants to drive a small robot from the sofa and see through a camera on it, with whatever controller is to hand. That puts three new things on the hub. A camera's pictures pass through it, and the camera may be in his bedroom. A robot moves because a gadget said so. And a handheld's key can see the room while it's on. Pages on phones, Picos, a 3DS and the wall all have to agree on what's happening, some of them from outside the house.

## Options considered
**How it gets round**
- Devices talking straight to each other (WebRTC, or the controller calling the robot): fewer steps, but every device would have to be reachable and check who's calling, and a page can't be reached at all. Not chosen.
- Websockets: one more package, and a Pico and a 3DS would each need their own. Not chosen.
- Plain requests through the hub, held open where something has to arrive at once: chosen. It's what the gadgets already do, it goes through Caddy as it is, and the hub is the only one that has to know who's who.

**Who decides to stop**
- The hub alone: not chosen. The Wi-Fi between them is exactly what fails.
- Both: chosen. The hub forgets sticks after 300 ms, and the robot stops itself 400 ms after the last answer it got.

**Pictures**
- Kept for a while, to look back at: not chosen. Nothing in this needs it, and a store of pictures of a bedroom is a thing to lose.
- The newest one from each camera, in memory, five seconds: chosen.

**Whether Jarvis or Claude may start it**
- A tool that starts it: not chosen. Something read in an email or on a page could end up turning a camera on.
- Phil's own words only, matched by code before anything reaches Claude, and in his own voice when Jarvis knows it: chosen. Claude can read whether it's on, and stop it.

## Decision
All of it goes through one module, `api/src/modules/drive/`, behind `DRIVE_MODE`, off unless it's `on`. One table (`mayDrive` in `who.ts`) says which key may use which address. Stop works for everyone who can drive, with guests here and in a lockdown. Guests, a lockdown and a restart each end it. No new way in from the internet: away from home still means Tailscale.

**A camera only sends when all of these are true:** it was opened and left ready by hand, drive mode is on, and a screen has asked for its picture in the last 3 seconds. Nothing starts one from somewhere else that wasn't left ready. A camera board has no screen to tap, so plugging it in is leaving it ready, and after a power cut it's ready again by itself.

**What each lost key could do.** Each works only while `DRIVE_MODE` is on, only on the home network or the tailnet, never with guests here or in a lockdown, and stops the moment it's removed on the Gadgets page.

| Key | What somebody holding it could do | What they couldn't |
|---|---|---|
| A handheld's (the 3DS) | The most: turn drive mode on, drive, and see through any camera that's been left ready | Start a camera nobody left ready, change the set-up, or do more elsewhere on the hub than any gadget can |
| A controller's (his own, with the screen) | Turn it on, drive, and read the look: names, distances and where the robot thinks it is | See a picture |
| The Nunchuk's | Drive while it's on, and turn it off | Turn it on, or see anything but how close something is |
| The robot's | Say what it likes about where it is and what it hears, be told what the sticks say, and turn it off | Turn it on, see a picture, or move anything else |
| A camera board's | Send false pictures as itself, and learn when somebody's looking | Send as another camera, or see any picture |
| The Xbox pad's (on the server) | Drive while it's on, and leave. It's only taken from the server itself | Turn it on, or see a picture |
| The wall's | See everything a screen sees, pictures too, while it's on | Turn it on or off, or drive |
| The hub's or Jarvis's | Turn it on and off, and read the look | See a picture, or drive |
| A login | Everything, as it can everywhere else | |

Added 29 December 2026: a controller's key can also turn the drawing of the robot's wiring on and off on the screens. That moves nothing and shows it nothing new but the battery and the motors' signals.

## Confidence and the case against
High on the shape and on the stopping. The case against is the camera. Before this, no camera's picture could reach a screen in another room; now one can, and a lost 3DS inside the house's network with drive mode's switch on could see through a camera that had been left ready. What holds it is that a camera has to be left ready by hand and says so in big letters while it sends, that everything's in memory for five seconds, and that one switch turns the lot off. If that ever feels like too much, the handheld's right to pictures is one word in one table.

The wall's key is the second weakest: it's in the page on the TV, so anything that can read that page can see what the wall sees. That was true before, but it didn't include a room.

## Consequences
Every piece can be built and tried alone, against the same messages. A new kind of controller is a new kind of gadget and a word in the table. It makes the hub part of the loop between a thumb and a wheel, so a slow server is a slow robot. Measured on two cores with nothing in the way: 2 ms in the middle and under 20 at worst from a push to the robot having it, in three runs of a minute with two cameras going. The robot stops by itself if that ever goes past 400. It rules out driving with the hub off.
