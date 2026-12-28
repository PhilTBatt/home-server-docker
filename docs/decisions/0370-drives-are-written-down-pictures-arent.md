# 0370. Drives are written down, pictures aren't

- Date: 2026-12-27
- Status: proposed

## Context
Phil wants to measure and test how the robot does. Until now nothing about a drive was kept but one line in the log, and record 0364 said sticks and places never would be. Without a record there's no way to tell whether a new motor, a new battery or a change to its program made it better.

The robot has nothing on its wheels to count turns. Where it is, and how far and how fast it went, are counted from what the wheels were told to do. Only its distance sensor and the clock measure anything.

## Options considered
**What's kept**
- Totals only: small and says nothing about the house, but there's nothing to replay or look into when a number is odd. Not chosen.
- The route, sticks, delays and what the sensor heard, ten times a second: chosen.
- The camera's pictures of every drive as well: not chosen. They're of the inside of the house, and none of the numbers need them. Phil chose to have them only when he presses a button, which is record 0371.

**Numbers that aren't measured**
- Leave them out: honest, but distance and speed are what he'd ask first.
- Show them with the rest: they'd be believed. Not chosen.
- Keep them in a part of their own, everywhere they're shown or told: chosen. When it drives straight at a wall, the sensor's own distance is compared with the count, which says how far off the count is.

**When**
- A switch of its own, or a record button: one more thing to remember, and the drive worth looking at is the one nobody recorded. Not chosen.
- Every drive while `DRIVE_MODE` is on: chosen.

## Decision
Each drive with at least a second of moving is saved in `/data/drive-logs/`, the newest 100 with the real robot and 100 with the pretend one. Only a login can open or delete one. Jarvis and Claude Code get the numbers, never the route.

## Confidence and the case against
High that it's useful, fair on the numbers. The case against is that a route and its echoes are a rough plan of a room, on disk and so in the backups, where before there was nothing. What holds it: it's behind the login, never shown to guests or in a lockdown, on the privacy list with a way to forget the lot, and no pictures are kept unless he asks.

## Consequences
Two drives can be put side by side, and a claim that it's faster can be checked. Changing what a number means makes old drives hard to compare, so a new meaning needs a new version of the file. It can't show drifting to one side or slipping: that would take something on the wheels.
