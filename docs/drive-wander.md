# The robot drives itself round a room

Open the drive screen's menu and pick **Let it drive itself**. The robot goes forward, turns away from what its distance sensor hears, and keeps going for three minutes. The hub works out each move. No camera is used, nothing goes to Claude and nothing leaves the server. It has no switch of its own: it needs `DRIVE_MODE` on, and a person has to start it each time. Why: record @@RECORD:robot-drives-itself@@.

**Nobody has tried it on a real robot yet.** Try the pretend one first (`drive-pretend.md`).

## Before the first go
1. The sweeping distance sensor has to be fitted and ticked on the Gadgets page (`drive-robot.md`, step 6).
2. **Check left and right.** With the wheels off the table and drive mode on, hold a hand on the robot's left. The small map has to show it on the left. If it shows on the right, the robot would turn towards things, so don't start it: tell Claude.
3. Shut the door to the stairs. Nothing on the robot sees a drop.
4. Pick up socks, cables, cushions and blankets. Soft and thin things often send nothing back.
5. Set the top speed to 20% for the first go, and stay in the room.

## How it decides
```
look, standing still
  |  clear ahead            something within 35 cm
  v                                  |
go forward ----------------------> turn to the side with more room
  ^                                  |
  +------- look again <--- 55 cm clear ahead
```
- With nothing heard ahead it isn't sure, so it only creeps, and only 25 cm, then turns. A pause doesn't start that count again.
- If it's told to go forward half a metre and what's ahead gets no nearer, it's caught on something. It backs off, never further than it has just come forward, because nothing looks behind it.
- It keeps turning the same way until it has really got going again, so it doesn't dither in a corner.

## What stops it
| What | How soon |
|---|---|
| Stop on the drive screen, or on any other screen showing it | at once |
| Any stick, button or the menu | at once, and you have the controls |
| The screen that started it is shut, hidden or loses its Wi-Fi | 2 seconds |
| The robot loses the hub | the robot stops itself in about half a second |
| The distance sensor stops answering | it stands still within a second, and gives up after 2.5 |
| Turned round twice with no way out | then |
| Guest mode, a party, a lockdown, bedtime, drive mode going off, a flat battery, tipped over | at once |
| Three minutes | then |

The robot's own rules still hold under these: it slows from 40 cm and stops 15 cm from anything it hears ahead. That one fails open, though. With the sensor dead the robot's program still drives, so here the hub is what stops it.

## What each message holds
| Address | Who | Holds |
|---|---|---|
| `GET /drive/wander` | you, the wall | `on`, `go`, `doing`, `near` in mm, `seconds` left, and how the last one ended |
| `POST /drive/wander/start` | you | `{}` |
| `POST /drive/wander/keep` | you | `{ "go": "<its id>" }`, every half second from the screen that started it |
| `POST /drive/wander/stop` | anybody who may stop drive mode | `{}` |

A no is a 409 with `error` in plain words and `why`.

## Measured
In the pretend room, with the hub's real drive module: 36 goes of three minutes from six places covered 31% of the floor on average, about 17 metres each. It touched something it could have heard 0.7 times a go, and it does run into the blanket and the cushion, which send nothing back.

A robot wider between its wheels than the 150 mm in the program turns less than it's counted. The look after each turn covers for that, but it hasn't been tried.
