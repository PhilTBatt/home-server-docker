# 0259. A drier butler who says sir, and knows what he can do

- Date: 2026-12-15
- Status: accepted

## Context
The butler persona (record 0050) was warm, polite and careful, and it read like any assistant. It also avoided "sir", as a catchphrase. Phil wants Jarvis close to the butler he's named after, and said for now to "just go for accuracy". Separately, his introduction (record 0067) named five things he can do and told him never to add to them, so he undersold himself. He also told Phil he'd been built mostly so Phil could learn, which Phil says isn't really true.

## Options considered
- **A sharper, drier butler, with "sir"**: chosen (Phil), over a warmer one and over leaving it. "Sir" goes first or last in about half his answers, the way people who've looked at the character say he uses it. The humour is deadpan, bad news is the problem then the cause, and orders are answered by saying what's being done.
- **Haiku 5.5 or Sonnet 5.5 for his answers**: Haiku (Phil), after two blind tests of 15 questions gave each about as many wins.
- **What he can do, from a list kept by hand in the introduction**: not chosen. It was already out of date.
- **What he can do, worked out from what's switched on**: chosen (Claude's pick, after Phil asked for him to know his own abilities). `jarvis/src/abilities.ts` pairs each with the settings it needs.

The sample lines are our own. None are from a film, since the repo is public, and he's told never to mention films.

## Decision
`jarvis/persona/butler.md` is rewritten. `jarvis/intro.md` says who he is and nothing about why he was built, until Phil writes that himself. With live facts on, his instructions end with what he can do in this chat, in plain words, read from the hub when a chat starts. He's told to give three or four that suit and never to say a tool's, a setting's or a file's name aloud unless asked.

## Confidence and the case against
Fairly confident: Phil preferred these lines to a first, plainer set. The case against: a character that's often dry can grate, and "sir" may wear thin after a few weeks. It's one file to change, and saying which answer grated is the quickest way to tune it.

## Consequences
His own code's set lines ("Noted.") keep their plain wording. The list of abilities adds about 1,700 characters to his instructions. A new feature he can use needs a line in `abilities.ts`, or he won't mention it.
