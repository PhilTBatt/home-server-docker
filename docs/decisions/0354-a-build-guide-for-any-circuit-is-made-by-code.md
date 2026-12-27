# 0354. A build guide for any circuit is made by code, and a circuit with a fault is never powered

- Date: 2026-12-23
- Status: proposed

## Context
There were ten walk-throughs, written by hand. Any circuit in the studio should be buildable the same way, one part or wire at a time, by someone new to it.

## Options considered
- Claude writes each guide: warmer words, but it costs money, can't be checked before he's holding the part, and could name a wrong hole.
- A guide of words only for drawn circuits, with no checks: quick, but the checks before power are the point.
- Code works it out from the drawing, with the studio's own solver and ratings: free, the same every time, and every hole can be tested. Chosen.

## Decision
`guideFrom` makes the guide from the circuit alone. It always has the meter check and a look over the board before any power, and power goes in last. When the sums say any part would go over its rating, the guide says so first and has no step that powers it. The written guides keep their own words.

## Confidence and the case against
High on the order and the holes, which are tested on every starter, every lesson and hundreds of made-up circuits. Lower on the faults: the solver knows the studio's models, not his real parts, and it tries each switch, button and pin by itself, not every mix. So it says what the sums found and never that a circuit is safe. The case against is that made words are plainer than written ones; a written guide always wins where there is one.

## Consequences
A new part kind needs its words here too, or the type-check fails. Half-done builds are kept on the hub's disk (the circuit, never its code), so they are on the privacy page.
