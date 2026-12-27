# 0348. A robot's wiring is a circuit of its own

- Date: 2026-12-25
- Status: proposed

## Context
A robot's wiring was a pin list. The Circuit studio now has a servo, so it can open there as a real circuit, running. Two things had to be settled: whether that circuit is a view of the robot or a thing of its own, and what happens to it when the robot changes after he has changed the circuit by hand. The two studios also disagreed about how far a servo turns for a pulse.

## Options considered
- A view worked out each time and never saved: nothing to keep in step, but he couldn't change it, put it in a project, run it on his real Pico or ask Jarvis about it, which is what that studio is for.
- A new saved circuit on every tap: nothing is ever written over, but the 30 he may keep would soon fill with copies.
- One saved circuit a robot, always written over: simple, and it would throw away work he did at the bench.
- One saved circuit a robot, written over only while he hasn't touched it: chosen.
- Remembering which circuit belongs to which robot in the hub's files, or on the phone: the first needs a field in one of the two saved shapes, the second is lost on another device. A line in the circuit's own code goes wherever the circuit goes.

## Decision
Opening a robot's wiring makes, or brings up to date, one saved circuit called "<robot> wiring". The first line of its code holds the robot's id and a print (a short hash) of the circuit as it was made. While the print still matches, the circuit is brought up to date with the robot. Once it doesn't, it's his: it opens as it is, and if the robot has changed as well he picks between his and a new one beside it. A servo's ends are 0.5 and 2.5 ms in both studios, with the numbers at the top of the program to change.

## Confidence and the case against
High that nothing of his is written over: the tests change one wire and check every byte after. Medium on the pulse widths: one SG90 page says 0.5 to 2.5 ms and another sheet says 1 to 2 ms, and neither has been tried on his servos. If his answer to the narrower ones, the first run would drive them past their ends, which is why the guide has him hold the robot up and says which two numbers to change. The case against the line in the code is that he can delete it: then that circuit is simply his, and the next tap makes a new one.

## Consequences
A robot and its circuit can drift apart once he edits the circuit, on purpose. Renaming the robot or the circuit starts a new one. Anything the Circuit studio can't show has to be named beside the button, and a part it gains later is one more branch in `hub/src/robots/circuit.ts`.

A program saved in Brain before this moves a servo half as far as it asks, because the ends moved from 1 and 2 ms to 0.5 and 2.5, and one that read a distance sensor as a voltage gets 0. Neither is put right for him: Brain says what to change when it sees the old numbers in the text, and a program that did the sums another way isn't spotted. Reading old programs the old way was the other choice, but then the same text would move the robot on screen one way and its circuit another.
