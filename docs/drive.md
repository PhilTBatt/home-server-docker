# Drive mode

Drive a small robot from the sofa, seeing through a camera on it. Hold a controller to drive, let go to stop. It's all behind one switch, `DRIVE_MODE`, off until you turn it on.

This is the front page: what the hub's end does. Each other piece has a page of its own:

| Piece | Its page in this folder |
|---|---|
| The screen: what it sees, the map and the menu | `drive-screen.md` |
| Cameras: a phone, a tablet or a camera board | `drive-cameras.md` |
| Controllers and the Nunchuk | `drive-controllers.md` |
| The robot: its program and putting it together | `drive-robot.md` |
| The pretend robot and room, with nothing built | `drive-pretend.md` |
| Away from home, and your own controller | `drive-away.md` |
| The 3DS | `drive-3ds.md` |

## Turning it on
`DRIVE_MODE=on` in `api/.env`. The things you hold and the robot join on the phone's Gadgets page, each with a key of its own, so `PICO_GADGETS` has to be on too, and that needs `LOGIN_SESSIONS`. With `DRIVE_MODE` off every address below answers 404.

Then any of these starts a drive:
- Say "drive mode" or "enter drive mode". Jarvis starts it with the real robot if the hub has heard from it in the last minute, and puts it on the wall. If it hasn't, he says so and nothing starts.
- The start button on the drive page, the 3DS or your own controller.

A page on the wall goes away by itself after a while. While drive mode's on and its page is the one that's up, the hub keeps it there.

These end it: "stop drive mode", "turn the camera off", B on the Xbox pad or your controller, Leave drive mode in the drive page's menu, the big Stop on the 3DS, guests arriving, a lockdown, a restart of the hub, driving a robot on the TV from the Robotics studio, and ten minutes with nobody driving. Stop always works, with guests here and in a lockdown too.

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
- **A camera only sends while drive mode is on and somebody has asked for its picture in the last 3 seconds.** A camera board shows the name you gave it on the Gadgets page.
- **One robot at a time.** Changing between the real and the pretend one drops the controls, the menu and what the sensor heard. If one robot drops off and another answers, whoever's holding has to let go before it moves. Stopping drive mode always goes back to the real one.

## The Xbox pad on the server
The pad that's already joined to the server drives the real robot while drive mode's on: right trigger held to drive, left stick to go and lean, right stick to turn, Y for the next view, bumpers slower and faster, Menu for the menu, B to leave. Until it's off, those buttons do nothing else on the wall. While the wall's own menu is up, or Jarvis is asking something, the pad is the wall's and the robot stops. It also stops while another of the pad's buttons waits on the hub for longer than a blink, and when the pad has said nothing at all for three seconds, in case its battery has gone: move a stick and it goes again.

The pad service has to be installed again once (`host/pad.py` changed). Until then B still leaves, and the pad can't drive. A Nunchuk's Pico plugged into the server by USB looks like a game controller too: the service leaves it alone, so its buttons never work the wall.

A drive on the TV from the Robotics studio and drive mode never run at once: starting one ends the other.

## Jarvis and Claude Code
- Jarvis's words are "drive mode", "enter drive mode", "stop drive mode" and "turn the camera off", in the room and from the phone. From the phone, starting asks you first and stopping doesn't. Starting is for you to say, in your own voice if he knows it: his thinking can't do it for you, and nor can a routine that starts itself.
- `get_drive_mode` tells him and Claude Code whether it's on, which robot, who's driving, why it's standing still and how many cameras are ready and sending. It never has a picture, a place or what the sensor heard.
- `stop_drive_mode` lets Claude Code stop it. Nothing gives Claude a way to start it, drive it or see through it.

## What's kept, and what isn't
- **Kept:** the robot's set-up in `/data/drive.json`: two wheels or three, the most speed, and each wheel's trim and which way round it is. A damaged file is moved to `drive.json.bad` and the set-up starts afresh.
- **In memory only:** the newest picture from each camera for five seconds, the last 3 seconds of what the sensor heard, and who's holding a controller. All of it goes when drive mode does.
- **Never:** pictures and sticks aren't written down or logged. One log line when it goes on, and one when it goes off with how long and how many of each, and that's all.

## Who may do what
| Address | Who |
|---|---|
| `GET /drive` | you, Claude Code, Jarvis, the wall, your controller, the 3DS |
| `GET /drive/live` | you, the wall, your controller, the 3DS |
| `POST /drive/start` | you, Jarvis, the hub's token, your controller, the 3DS |
| `POST /drive/stop` | the same, and the robot and the Nunchuk |
| `PUT /drive/setup` | you |
| `POST /drive/view`, `POST /drive/menu` | you, your controller, the 3DS |
| `POST /drive/sticks` | you, the Nunchuk, your controller, the 3DS |
| `POST /drive/robot` | the robot, and you for the pretend one |
| `POST /drive/cameras/:id/ready`, `POST /drive/cameras/:id/frame` | you, a camera board as itself |
| `GET /drive/cameras/:id/frame` | you, the wall, the 3DS |

"You" is a phone or laptop logged in, and only from the hub's own page. The rest have a key each, joined on the Gadgets page and taken away there. What each one could do if somebody else got it is in the decision record "Drive mode".

## When it won't
| What you see | What it means |
|---|---|
| "Drive mode is switched off" (404) | `DRIVE_MODE` isn't `on` in `api/.env` |
| A gadget is refused everywhere (401) | `PICO_GADGETS` is off, or its key was made again |
| "That key may not do that" (403) | The right key on the wrong address: a camera sending sticks, say |
| It won't start, and guests are here (409) | Guest mode. It goes off when they arrive |
| "locked down" (423) | A lockdown. Only stop works |
| A camera's page says its name is taken (410) | Another one opened with the same name since. The newest has it |
| The pad's buttons do nothing in drive mode | The pad service is the old one: install `host/pad.py` again |
