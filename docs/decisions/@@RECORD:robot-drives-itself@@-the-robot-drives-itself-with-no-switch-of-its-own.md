# @@RECORD:robot-drives-itself@@. The robot drives itself, with no switch of its own

- Date: 2026-12-29
- Status: accepted

## Context
The robot has a distance sensor that sweeps. That's enough to go round a room without a camera, but until now only a held stick, or Jarvis one short move at a time, could move it.

## Options considered
- On the robot's own program: it would carry on with the Wi-Fi gone, which is what a thing that moves here must never do.
- In the hub, behind another switch: it opens nothing new and sends nothing off the server, and `DRIVE_MODE` already turns it all off.
- In the hub, with no switch: one less to keep, and a person still starts every go.

## Decision
The hub makes the moves from the sensor alone, for three minutes at most. The screen that started it has to keep saying it's there, and two seconds of quiet ends it.

## Confidence and the case against
Fairly sure. The case against: an ultrasonic sensor misses soft and thin things and can't see stairs, so it will bump into some of them. It goes at 40% of flat out at most, and a person is meant to be in the room.

## Consequences
Losing the robot, the hub, the sensor or the starting screen each stops it. It can't run with nobody's screen open. Jarvis can't start it, and nor can the hub's own key.
