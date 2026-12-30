# The pretend robot

A made-up robot in a made-up room, so all of drive mode can be tried with nothing built. It runs in a browser and talks to the hub over the same routes the real robot and a phone camera use, so what you see is the whole way round: your controller, the hub, the robot, its cameras and back. Drive mode itself is in `docs/drive.md`.

## Try it
1. On a laptop, tablet or phone that's logged in to the hub, open `https://hub.home/drive-pretend.html` (there's a link to it in Drive mode, before you press Start there) and tap **Start**. That turns drive mode on with the pretend robot. `DRIVE_MODE` has to be on in `api/.env` first.
2. Open the drive screen, there or on any other device, and drive.
3. Keep the pretend robot's page open. The robot and its room are running on that device, so closing it takes them away.

The drive screen can also run one itself, on the device you're driving from. That's the same code. Running it on another device is the better test of your Wi-Fi, since the pictures then really cross it.

Only one runs at a time. Starting a second takes over, and the first says so and stops.

## What it's like
- **Two wheels or three**, whichever the drive menu says. Flat out it does about 35 cm a second, which is what an FS90R motor turning a 60 mm wheel works out at. It starts slowly on the rug and quicker on the boards, ramps up and down like the real program, and stops within about a quarter of a second of letting go.
- **It wanders.** Its wheels aren't quite even and they slip a little, so where it thinks it is drifts away from where it really is. Once round the room, about 7 metres, puts it 10 to 25 cm out. The map on the drive screen is drawn from what it thinks, so the map drifts too, as the real one will.
- **Its sensor is a cone, not a line.** It hears a chair leg that's off to one side as if it were ahead. The blanket and the cushion give nothing back, so it will drive into those. A wall at a slant can sound further away than it is, or not be heard at all.
- **It slows from 40 cm and stops 15 cm short** of anything it hears ahead, going forwards only. You can always back out or turn.
- **Its battery dips** from 5.6 volts for a moment as each wheel starts, and it says what each motor's being sent, so the wiring picture and the wire check can be tried on it. How far it dips is made up.
- **Nudge** and **Turn it round** in the drive menu (`trim` and `flip` in the contract) change how its wheels turn. A real motor with too much trim creeps when it should be still, and this one never does. The two robots share those settings, so a wheel turned round to suit the real robot makes this one drive oddly.

## Make something go wrong
Each switch on its page does one thing until you switch it off.

| Switch | What it does | What the drive screen should say |
|---|---|---|
| Slow signal | Every message takes 0.12 to 0.26 seconds longer there and back | Slow signal |
| Lost signal | Nothing gets through. The robot stops itself 0.4 seconds after the last answer it had | Can't hear the robot |
| Flat battery | It stops, and says 4.1 volts instead of 5.6 | Its battery is low |
| Tipped over | It stops on its side, and its camera lies down with it | It's tipped over |
| Dead camera | The robot's view stops coming and the room's carries on | The picture is old |

## How fast it is
Its two cameras are only drawn while somebody's looking at them. Each is 640 by 480, about 33 KB a picture, 12 a second at most, which is what the hub asks for.

Measured in Chrome with no graphics chip at all, everything drawn by the processor, on 26 December 2026:

| | Robot | Room |
|---|---|---|
| Two processor cores, one camera | 12 a second | 12 a second |
| Two cores, both cameras | 12 | 10 to 12 |
| Cut to a quarter of that, one camera | 9 to 12 | 8 to 9 |
| Cut to a quarter, both cameras | 8 to 9 | 1.7, and it says so |

A device with a graphics chip has far less to do. When one can't keep up with both, the robot's view comes first, the room's drops to about two a second, and both the page and the room's picture say so.

The first picture takes 1 to 6 seconds, while the room's light is worked out.

## How it's made
| File | What's in it |
|---|---|
| `hub/drive-pretend.html`, `drive-pretend-page.js`, `drive-pretend.css` | The page: Start, Stop, the switches |
| `hub/drive-pretend.js` | `startPretend({ onStop })` for the drive screen. It starts the worker |
| `hub/drive-pretend-room.js` | The map: every wall and thing, in millimetres |
| `hub/drive-pretend-body.js` | Wheels, floor, drift and bumping into things |
| `hub/drive-pretend-ears.js` | The distance sensor |
| `hub/drive-pretend-robot.js` | What the robot's own program decides: stopping, slowing down, its report |
| `hub/drive-pretend-link.js` | The three conversations with the hub, the bad signal, and noticing it's too slow |
| `hub/src/drive-pretend-worker.tsx`, `hub/src/drive-pretend/` | Runs all of it away from the page, and draws the room and the robot with three.js |

It runs in a worker, so drawing never makes the drive screen stutter. The light is worked out once, as the room is made, and painted onto it, so each picture after that is cheap.

It needs a browser that can draw in a worker: Chrome, Edge, or Safari 17 and later. Without that the robot still drives, with no pictures, and the page says so.

## What it can't tell you
How a real FS90R behaves on your carpet, how far a real sensor hears, or how a real phone's camera copes in the evening. The numbers come from data sheets and reasoning, not from a robot anybody has built.
