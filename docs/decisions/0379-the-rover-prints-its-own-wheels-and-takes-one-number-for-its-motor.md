# 0379. The rover prints its own wheels and takes one number for its motor

- Date: 2026-12-28
- Status: proposed

## Context
Phil wants a small robot on three omni wheels, printed as far as possible, because bought omni wheels cost more than the rest of it. He picked a sci-fi rover about 20 cm across with his spare phone for eyes. The motor wasn't settled, and nobody has a printer or the motors yet.

## Options considered
**The shape**, each drawn from the front, the side and on the floor:
- **A low rover, the phone leaning across its front**: chosen. The wires and the wheels are covered, nothing sits higher than the phone, and it keeps all three wheels down at the hardest stop.
- **The phone up on a mast**: not chosen. It sees further and doesn't tip more easily, but the wheels and the wires show, and a mast is the first thing to snap.
- **A tall one like a lander, the phone set into its side**: not chosen. It would lift its back wheel at the hardest stop the program makes.

**The motor**:
- **FS90R turning servo**: the default. It's the only one the robot's program drives today, needs no driver board, and works at under 40% of what stalls it.
- **Yellow TT, N20 and 28BYJ-48**: each fits by changing `motor`, but none runs without a new program and driver boards. The usual 48 to 1 TT would need a little more than it has.

**The wheel**:
- **Two rows of six rollers on pins of filament**: chosen. Nothing to buy but the screws, and the gap is one number.
- **Printed in one go, rollers already in place**: not chosen. A roller that fuses to its pin spoils the whole wheel, and the rollers couldn't be a different, grippier plastic.
- **Bought wheels**: they'd fit the pattern for card, and not this body without changing it.

## Decision
The low rover, in nine files with no supports, on wheels printed from it, with `motor` picking one of four and starting at the FS90R. This was Claude's pick, not discussed with Phil beyond the look and the size.

## Confidence and the case against
Fairly confident it goes together: every part was moved into place in the model, in the guide's order, and every screw has plastic to bite. Not confident about the wheel, which is the part that can only be known by printing one. The case against: 36 loose rollers and pins are fiddly, PLA rollers are slippery, and a set of bought wheels would be running the same evening. The guide starts with one wheel for that reason, before 14 hours of printing on the rest.

## Consequences
The robot's program and the body share their sizes, so changing the wheels means changing both, and a test says so. Another motor is a new shape in one file. If the printed wheel is no good, the body still suits any wheel 60 mm across and up to 25 mm wide on the same shaft.
