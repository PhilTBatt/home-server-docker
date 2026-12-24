# 0333. The robotics studio's first picks

- Date: 2026-12-24
- Status: proposed

## Context
The brief left four things to pick and write up: wheels or legs first, the neural net's size and how it mutates, whether and how bodies mutate, and the list of challenges. Each had to be built to find out, so these are what was built, with why.

## Options considered
- Wheels first: they work at once and are easy to build for real, but there's little for evolution to find, and the brief's test was whether something walks.
- Legs first: chosen, once a four-legger with two servos a leg walked 1.32 m in six seconds with honest servos (record 0331). Wheels, a crawler and an arm are starters beside it.
- A big net, or one with memory: more it could learn, but hundreds of numbers to breed on a population of 16, and nothing here needed it.
- Bodies that grow and lose parts: the real thing, but a robot that changes shape freely stops being something he could print and wire. Stretching what's there keeps every result buildable.

## Decision
- **Legs first.** The four-legger is the first starter and the default.
- **Brains.** A pattern brain is the default: one sine wave a motor (size, speed, offset, phase), which is what walked first. The net is one hidden layer of 6 (up to 12), fed the sensors plus a clock (sine, cosine and a constant), so it can keep time without memory. Breeding: 3 branches of 16, the best 2 of each kept as they are, the rest bred from the best quarter (half of them crossed from two parents, half copied from one), then each of the brain's numbers nudged with a chance of one in four.
- **Bodies, only if ticked.** One number for each mirrored group of beams or wheels stretches it between 0.6 and 1.6 times, nudged with a chance of 15 in 100, so left and right stay alike and nothing is added or removed.
- **Challenges.** Throw a ball two metres, climb the highest step, cross a gap, hold 5 kg with the least plastic, a metre as fast as it can, stay standing when shoved, and a metre on the least energy.

## Confidence and the case against
Medium: these are first picks that worked, not the best found by trying many. The strongest case against is the pattern brain as default, since it can't react to anything; it's the default because it reliably walks in a few dozen generations, and the net is one tap away. The case against stretching bodies is that it can't invent a tail or a third pair of legs.

## Consequences
A run started by voice breeds whichever brain the robot already has. Everything evolved can be printed and wired as it stands. Changing the population, the mutation or the scoring changes what a seed gives, so kept runs wouldn't replay the same.
