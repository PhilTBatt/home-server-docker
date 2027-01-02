# 0412. Sizes are measured once and kept by the hub

- Date: 2027-01-02
- Status: proposed

## Context
Phil kept measuring the same battery boxes and phones again for every print, case and chat. The sizes had nowhere to live that the designs could read.

## Options considered
- Size fields on each part in `parts.json`: the nearest thing to hand, but a phone or a mug isn't a part to keep count of, and the drawer's file is read strictly, so undoing the patch would leave the older hub unable to read the drawer.
- A page of its own: one more page for a short list. Phil asked for the parts drawer.
- A list in the repo: every chat could read it, but the repo is public and these are things in his house.
- A file of its own beside the drawer's, shown in the drawer: chosen.

## Decision
`api/data/part-sizes.json` holds a name and up to three sizes, or a width across for something round. The parts drawer shows them, Jarvis and the phone save them, and known parts, Claude's designs and the Gadget studio read them. A size is only used when the words name the thing or he taps it, and the answer always says which size was used. There's no switch: it costs nothing and opens nothing.

## Confidence and the case against
Fairly sure. The case against is that two or three bare numbers are sorted longest first, so a thing that stands the other way up is saved lying down, and a box for it is right but turned. Keeping the order he said would be truer to his words, but he says them in a different order each time.

## Consequences
A new known part that holds something needs a line in `for-things.ts`. A design Claude writes is sent the size of anything the request names, so that size leaves the house with the request. A wrong size is wrong everywhere until it's changed, which is why every answer says it.
