# Drive mode

Drive a small robot from the sofa, seeing through a camera on it. Hold a controller to drive, let go to stop. It's all behind one switch, `DRIVE_MODE`, off until you turn it on.

This is the front page: what the hub's end does. Each other piece has a page of its own:

| Piece | Its page in this folder |
|---|---|
| The screen: what it sees, the map and the menu | `drive-screen.md` |
| Cameras: a phone, a tablet or a camera board | `drive-cameras.md` |
| Controllers and the Nunchuk | `drive-controllers.md` |
| The robot: its program and putting it together | `drive-robot.md` |
| A camera that goes back and forth on a thread, from the starter kit | `drive-trolley.md` |
| The pretend robot and room, with nothing built | `drive-pretend.md` |
| Away from home, and your own controller | `drive-away.md` |
| The 3DS | `drive-3ds.md` |
| Jarvis driving it himself, one short move at a time | `drive-himself.md` |
| The robot driving itself round a room, by its distance sensor | `drive-wander.md` |

## Turning it on
`DRIVE_MODE=on` in `api/.env`. The things you hold and the robot join on the phone's Gadgets page, each with a key of its own, so `PICO_GADGETS` has to be on too, and that needs `LOGIN_SESSIONS`. With `DRIVE_MODE` off every address below answers 404.

Then any of these starts a drive:
- Say "drive mode" or "enter drive mode". Jarvis starts it with the real robot if the hub has heard from it in the last minute, and puts it on the wall. If it hasn't, he says so and nothing starts.
- The start button on the drive page, the 3DS or your own controller.

A page on the wall goes away by itself after a while. While drive mode's on and its page is the one that's up, the hub keeps it there.

These end it: "stop drive mode", "turn the camera off", B on the Xbox pad or your controller, Leave drive mode in the drive page's menu, the big Stop on the 3DS, guests arriving, a lockdown, a restart of the hub, driving a robot on the TV from the Robotics studio, and ten minutes with nobody driving. Stop always works, with guests here and in a lockdown too.

When it ends, the wall goes back to what it showed before the drive page. If you'd put another page up meanwhile, that one stays. After a restart or a lockdown it's the wall's own page, and with guests here it's never a private one.

## How it goes round
```
Nunchuk, pad, 3DS, keys, touch --sticks--> hub --order--> robot
        a phone on the robot   --pictures-> hub --pictures-> laptop, TV, 3DS
        the robot's sensor     --report--> hub --look---> laptop, TV, 3DS
```
Everything goes through the hub over plain https, held open where something has to arrive at once. No device talks to another. The hub's half is `api/src/modules/drive/`; the numbers and words every piece shares are `hub/drive-shared.js`, and good and bad messages are in `hub/drive-examples.json`.

## The rules of a drive
- **Holding is how you take the controls.** The first one to hold drives. Once they've let go for half a second anyone can pick up. A controller that's already held doesn't count until it's been let go once: one held when the hub first hears it, and one held while another device was driving. So a controller squashed under a cushion can't set the robot off when you let go of yours, or keep you from driving again.
- **Anything odd, late or lost means stop.** The hub forgets sticks older than 300 ms. The robot stops by itself 400 ms after the last answer it got, whatever it was told.
- **With the menu open nothing moves.** Opened with a controller's own button, it's that one's to work. Opened by a tap, it's worked by the first controller to push or pick after that, so one that was already leaning, put down on a desk say, doesn't get it. When it shuts, the controller has to be let go before anything can.
- **A camera only sends while drive mode is on and somebody has asked for its picture in the last 3 seconds, or Record is on.** A camera board shows the name you gave it on the Gadgets page.
- **One robot at a time.** Changing between the real and the pretend one drops the controls, the menu and what the sensor heard. If one robot drops off and another answers, whoever's holding has to let go before it moves. Stopping drive mode always goes back to the real one.
- **The battery and the motors' signals are only shown while they're fresh.** They go when the hub hasn't heard the robot for 2.5 seconds, when it starts again without them, and when drive mode ends.

## The Xbox pad on the server
The pad that's already joined to the server drives the real robot while drive mode's on: right trigger held to drive, left stick to go and lean, right stick to turn, Y for the next view, bumpers slower and faster, Menu for the menu, B to leave. Until it's off, those buttons do nothing else on the wall. While the wall's own menu is up, or Jarvis is asking something, the pad is the wall's and the robot stops. It also stops while another of the pad's buttons waits on the hub for longer than a blink, and when the pad has said nothing at all for three seconds, in case its battery has gone: move a stick and it goes again.

The pad service has to be installed again once (`host/pad.py` changed). Until then B still leaves, and the pad can't drive. A Nunchuk's Pico plugged into the server by USB looks like a game controller too: the service leaves it alone, so plugged in there it works nothing. Anywhere else the hub works the wall with it (`drive-controllers.md`).

A drive on the TV from the Robotics studio and drive mode never run at once: starting one ends the other.

## Jarvis and Claude Code
- Jarvis's words are "drive mode", "enter drive mode", "stop drive mode" and "turn the camera off", in the room and from the phone. From the phone, starting asks you first and stopping doesn't. Starting is for you to say, in your own voice if he knows it: his thinking can't do it for you, and nor can a routine that starts itself.
- `get_drive_mode` tells him and Claude Code whether it's on, which robot, who's driving, why it's standing still and how many cameras are ready and sending. It never has a picture, a place or what the sensor heard.
- `get_drives` gives them both the numbers of the newest 20 past drives, with what was measured kept apart from what was only counted. It never has a route, a place or a picture.
- `stop_drive_mode` lets Claude Code stop it. Nothing gives Claude a way to start it, drive it or see through it.

**With `JARVIS_DRIVES` on, one part of that changes** (off unless you turn it on; record @@RECORD:jarvis-drives-himself@@). You can ask Jarvis, out loud in the room, to have a look round or find something, and he drives the robot to do it: one picture from its camera goes to Claude, he makes one short move, and he looks again. The hub holds the speed, the time and the number of pictures. Only your own words start it, each time, and never from your phone. Anybody touching a controller or pressing Stop ends it, and so do guests, a party, a lockdown and bedtime. His thinking still can't start it, turn drive mode on or drive in any other way, and nothing gives Claude Code a tool to start it, drive it or see through it. All of it is in `drive-himself.md`.

## Past drives
Every drive is saved by itself, the pretend robot's too. Open **Past drives** on the drive page (`hub/drive-log.html`) before you start: the numbers, the route drawn from above that you can play back, charts of speed and delays, what happened and when, and a second drive beside it to compare. A real drive is only compared with a real one.

A drive starts when you first set off, and its clock stops while the robot stands still for more than 2 seconds. It ends when drive mode does, when another robot takes over, or when the robot restarts. One with less than a second of moving isn't kept.

**Video** is only saved while **Record** is on. The button is on the drive screen, and on the phone when it's only the controller. It turns red and says Recording on every phone and laptop with drive mode open. It's off again every time drive mode starts, or when you change robot. What's saved is the pictures the camera already sends, a few a second and small, from the view you're on, and only while the robot's being driven. While Record is on that camera sends even if no screen is showing it. They play beside the map. If a video reaches 1 GB it stops there, and Record won't start with less than 3 GB free on the server.

**Measured** is timed by the hub or heard by the distance sensor:

| Number | How |
|---|---|
| Time holding, time told to move | the hub's clock |
| Hub to robot and back | how long after an answer left the robot's next message came |
| Messages a second, the longest quiet, signal lost | the hub's clock |
| How old the picture was, time it was late | what the screen you're watching says; over 250 ms counts as late. A page's own controls slow down then, a controller joined to the hub by itself doesn't |
| Order to wheels starting, and stopping | from pushing the stick, or letting go, to the robot saying its wheels are doing it, in steps of 50 ms. It isn't when the robot really moves |
| Nearest thing in front, times something was in the way, pings that came back | its distance sensor, within 20 degrees of straight ahead for the nearest |
| Lowest battery | the lowest the motors' pack read, once its two resistors are fitted. Under 2 volts is left out: the pack is off or a wire has come loose, and that isn't a low battery |

**Worked out** is distance, speed and turning. They're counted from what the wheels were told to do, because nothing on the wheels says what they did. A wheel that slips, a low battery or carpet makes them wrong, and the robot can't tell.

**Checked against a wall** says how wrong. When it drives a metre or more straight at a bare wall, at least twice in one drive, the hub compares how much nearer the sensor says it got with how far it counted. "Really goes 87 cm for each metre it counts" means the distances and speeds are about 15% too high. If the runs don't agree it says nothing. Things in front of the wall make the echoes jump, and then it says nothing. To test a change, drive at the same wall four or five times before and after.

**Jarvis's drives** are saved the same way and say "Jarvis drove", or "Jarvis drove some of it" if you shared it, with how long he was driving. His standing still to think shows as "Stood still for 6 s". A drive ends when drive mode does, so two goes in a row are one drive. He's slower than you by design, so compare his with his. If you ever went back to a version from before this, it would leave his drives off the list until you updated again; it wouldn't delete them.

It can't tell you whether it drifts to one side, or how strong its Wi-Fi is: the robot has nothing that says. How the motors' battery is doing it can only say once its two resistors are fitted (`docs/drive-robot.md`).

## The battery and the motors' signals
The robot's report may have one more part, `live`: the pulse each motor is being sent (`told`, in millionths of a second, 0 for none) and whether that pin was really seen going up and down (`felt`: yes, no, or null for couldn't look), an entry for each wheel. A robot with an older program leaves it out and is read as before. `battery` is null when the wire isn't fitted.

The look every page reads has `live`, null when there's nothing to show, and `wiring`, whether the robot's wiring is drawn on the screens. `POST /drive/wiring` with `{ "on": true }` or `false` changes that and answers the look. It's off each time drive mode starts.

They don't make the hub answer more often. Each report already wakes whoever's waiting, whatever is in it, and a page asks ten times a second at most. Measured on 29 December 2026 with the pretend robot, with and without them: 10 answers a second to a page, moving or still.

The 3DS app refuses a look with a word it doesn't know, so the hub leaves these two out of every look it sends to a 3DS.

## What's kept, and what isn't
- **Kept:** the robot's set-up in `/data/drive.json`: two wheels or three, the most speed, and each wheel's trim and which way round it is. A damaged file is moved to `drive.json.bad` and the set-up starts afresh.
- **Kept:** the newest 100 drives with the real robot, and 100 with the pretend one, in `/data/drive-logs/`, a file each: the route it thinks it took, how far the sticks were pushed, the delays and what the sensor heard. That's a rough plan of the room, so only a login can open one, and never while guests are here. Delete one on its page, or all of them on the privacy page ("Your drives with the robot"). Backups have them too.
- **Kept only if you press Record:** the camera's pictures from that drive, in `/data/drive-films/`. They're pictures of the inside of the house, so only a login can see them, never with guests here, and Jarvis and Claude have no way to. They stay until you delete the video or the drive, and a drive with a video doesn't count towards the 100. The backup leaves them out, so they're on the server only.
- **Kept:** your best lap with each robot, in `/data/drive-race.json`: the way round and when it was where. That's a bit of the room's plan too. Only a login and the wall can read it, never with guests here, and it goes with the drives on the privacy page. A damaged file is moved to `drive-race.json.bad`.
- **In memory only:** the newest picture from each camera for five seconds, the last 3 seconds of what the sensor heard, and who's holding a controller. All of it goes when drive mode does.
- **Never:** a picture is never put in a log, or saved when Record is off. The hub's own log gets one line when drive mode goes on, and one when it goes off with how long and how many of each, and that's all.

## Who may do what
| Address | Who |
|---|---|
| `GET /drive` | you, Claude Code, Jarvis, the wall, your controller, the 3DS |
| `GET /drive/live` | you, the wall, your controller, the 3DS |
| `POST /drive/start` | you, Jarvis, the hub's token, your controller, the 3DS |
| `POST /drive/stop` | the same, and the robot and the Nunchuk |
| `PUT /drive/setup` | you |
| `POST /drive/view`, `POST /drive/menu` | you, your controller, the 3DS |
| `POST /drive/wiring` | you, your controller |
| `POST /drive/sticks` | you, the Nunchuk, your controller, the 3DS |
| `POST /drive/hand` | you, the Nunchuk |
| `GET /drive/hand`, `PUT /drive/hand` | you |
| `POST /drive/robot` | the robot, and you for the pretend one |
| `POST /drive/cameras/:id/ready`, `POST /drive/cameras/:id/frame` | you, a camera board as itself |
| `GET /drive/cameras/:id/frame` | you, the wall, the 3DS |
| `GET /drive/logs` (the numbers) | you, Claude Code, Jarvis |
| `GET /drive/logs/:id`, `DELETE /drive/logs/:id` | you |
| `GET /drive/race` | you, the wall |
| `POST /drive/race` | you |
| `POST /drive/film`, and `/drive/logs/:id/film` to see or delete a video | you |

With `JARVIS_DRIVES` on there are more, under `/drive/himself`: Jarvis's own key can ask for one short move at a time and gets the picture he decides from, and you and the wall can see that picture and what he's doing. The table for those is in `drive-himself.md`.

The robot driving itself has four more, under `/drive/wander`: `drive-wander.md`.

"You" is a phone or laptop logged in, and only from the hub's own page. The rest have a key each, joined on the Gadgets page and taken away there. What each one could do if somebody else got it is in the decision record "Drive mode".

## When it won't
| What you see | What it means |
|---|---|
| "Drive mode is switched off" (404) | `DRIVE_MODE` isn't `on` in `api/.env` |
| A gadget is refused everywhere (401) | `PICO_GADGETS` is off, or its key was made again |
| "That key may not do that" (403) | The right key on the wrong address: a camera sending sticks, say |
| It won't start, and guests are here (409) | Guest mode. It goes off when they arrive |
| "locked down" (423) | A lockdown. Only stop works |
| "Jarvis driving himself is switched off" (404) | `JARVIS_DRIVES` isn't `on` in `api/.env` |
| A camera's page says its name is taken (410) | Another one opened with the same name since. The newest has it |
| The pad's buttons do nothing in drive mode | The pad service is the old one: install `host/pad.py` again |
