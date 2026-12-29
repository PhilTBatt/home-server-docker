# @@RECORD:parts-by-heart@@. Jarvis knows some parts by heart, and only the rest can cost anything

- Date: 2026-12-29
- Status: proposed

## Context
Phil wants to say a part out loud and get a model, ready for when his printer comes. Claude could already write one (record 0317), but each cost API credit, it was switched off, and a spacer took as long and cost as much as something nobody had made before.

## Options considered
- Turn `MODEL_DESIGN` on and leave it at that: no new code, but every spacer costs money and a wait, and the same words give a different part each time.
- Claude picks the part and the sizes, and the hub makes it: understands more wordings, but still costs a call each time.
- The Design studio's own engine: it runs only in the phone's browser (record 0327), so the wall and Jarvis's voice couldn't make a part.
- Parts written once as OpenSCAD with named sizes, and the hub's own code reading the words: chosen.

## Decision
The hub holds 16 parts, reads the part and its sizes from plain words with its own code, and makes them in the locked-down container of record 0317. There's no switch, since nothing leaves the house and nothing is spent. `MODEL_DESIGN` now covers only asking Claude. Phil chose that Jarvis asks for each missing size that matters before making anything, and asks before a part he doesn't know goes to Claude. A change he can't work out asks the same way.

## Confidence and the case against
Fairly sure of the shapes: each was made at its usual, smallest and biggest sizes by OpenSCAD 2021.01 and measured for gaps, sitting flat and overhangs. Not sure of the fit: none has been printed, and the room left round shafts, lids and phones is a guess. The case against is that a list is always too short and the words have to be kept by hand, where Claude would understand anything.

## Consequences
- The parts he'll want most often are free and take about a second.
- Ordinary talk that names one ("I need a hook for this song") has to be kept from being taken, so a new part's names need care.
- Nothing works out what a hook or a bracket will hold, and Jarvis mustn't say.
