# 0331. How a simulated servo is kept no stronger than a real one

- Date: 2026-12-24
- Status: proposed

## Context
The whole point of the robotics studio is that what walks on screen could walk on a desk, so a simulated SG90 must not be stronger or faster than the datasheet's (stall torque 1.8 kgf·cm, 0.1 s per 60 degrees). The first build set Rapier's limit on each joint motor's force and assumed it held. It didn't: with more than one solver pass a step, a robot told to stand still crept half a metre in six seconds, and a "limited" servo held loads well over its limit. Evolution then found gaits that only existed because of that.

## Options considered
- Trust the engine's limit: what failed.
- Drive joints by setting a velocity and capping the torque myself each step: honest about torque, but soft, and a held leg sagged several degrees under the robot's own weight.
- An acceleration-based motor: the robot collapsed.
- One solver pass with many inner passes, a stiff position motor, a target that moves no faster than the servo can, and the servo set below its datasheet torque: chosen, because it's the only one that measured honest.

## Decision
`tuning` in `hub/src/physics/world.ts`: one solver pass a step, 50 inner passes, a position motor of stiffness 1e6 and damping 1e3, 120 steps a second. A servo's target moves at the datasheet speed at most, and its force limit is 70% of the datasheet stall torque (`servoShare`); a continuous servo or geared motor gets 90% (`spinShare`). The derating is there because, even with all that, a held joint was measured taking up to about one and a half times what it was set to.

## Confidence and the case against
Medium to high for standing and walking, which is what was measured: a servo holds 0.9 of its real limit within three degrees and gives way at 1.1, and a robot standing still moves under 3 mm in six seconds (`hub/robots-physics.test.js` holds both). The case against is that 70% is a measured fudge, not a model of a servo: a real one's torque falls with speed, it has backlash and its gears flex, none of which is here. A gait that needs the last 30% of a servo's stall torque won't evolve, and a real robot might have managed it.

## Consequences
Robots on screen are a little weaker than their parts, on purpose, so a gait that works on screen has room to spare on the desk. Fifty inner passes cost time: about 90 ms for six simulated seconds of a four-legger here. Changing any number in `tuning` changes every kept run's replay, so the guard test has to pass again and old runs may not replay the same.
