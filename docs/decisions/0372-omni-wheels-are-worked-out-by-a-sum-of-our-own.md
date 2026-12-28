# 0372. Omni wheels are worked out by a sum of our own

- Date: 2026-12-27
- Status: proposed

## Context
Phil said yes to a simulated robot on three omni wheels that learns to explore rooms. An omni wheel has rollers round its rim, so it grips along the way it turns and slides freely across it. The physics engine (record 0330) has nothing like that: its friction is the same both ways. Learning also needs a lot of tries: a generation of 48 robots, each in four rooms for 45 seconds, is about two and a half hours of driving.

## Options considered
- Every roller as a part of its own: not chosen. Ten or more rollers a wheel, each on its own joint, is slow, and small round things on a flat floor jitter.
- A wheel with no friction and a push worked out by us at the spot where it touches: chosen for the full physics. The push is what the motor can give at that speed, up to what the floor can hold.
- The full physics in the rooms as well: tried first. A try took about 360 ms here, so a generation took most of a minute and the learning went nowhere in an evening.
- A flat sum in the rooms, with no engine, for a robot that stands on omni wheels and nothing else: chosen. The same push, its real weight and turning weight, and its outline against the furniture's. A try takes about 40 ms.

## Decision
`rolling.ts` works out how hard each omni wheel pushes, and both the full physics and the rooms' flat sum use it. The flat sum is used only in rooms and only for a robot with three or more omni wheels level on the floor, its weight between them and no other moving joint. Everything else, and every goal there was before, runs as it did.

## Confidence and the case against
Fairly sure. On an open floor the two agree within 5 cm over a second and a half, and a test holds them to it. The case against: there are now two sums for one robot, and in a room the flat one can't tip, bounce or ride up on anything. The rover is low and slow enough that it wouldn't. Neither knows about rollers that drag, a carpet, or wheels that aren't quite alike, so a real one will drift where this one doesn't.

## Consequences
- A robot can learn to explore in minutes here instead of hours. It hasn't been measured on the server.
- A robot on legs or ordinary wheels can be set to explore too, at the full physics' speed.
- A change to `rolling.ts` may change what a seed gives, as with `tuning`.
