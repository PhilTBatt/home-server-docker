# 0256. Claude can use my set phrases for me

- Date: 2026-12-15
- Status: accepted; words from outside mean a yes first, and three phrases are left to his own tools (0261)

## Context
Jarvis's own code catches about 120 set phrases before Claude sees them (records 0046, 0049 and 0052), which makes them instant and free. Said any other way, they reached Claude, whose instructions told it to have Phil repeat the exact words. Phil, 15 Dec: "having to get the exact word and phrase right" is one of "the sorts of things that really ruin the sci-fi immersion".

## Options considered
- **Set phrases first, as now, and Claude for any other wording, through one tool that hands a set phrase back to the code that already handles it**: chosen (Phil). The exact words stay instant. Only a wording the code misses takes Claude's time, which it took already to say no.
- **A tool for each thing**: not chosen. It's about 50 more tools, each repeating rules his code already has.
- **More and more patterns in his code**: not chosen. Each one only catches the wordings someone thought of.
- **Claude for everything**: not chosen. The instant ones would each wait a second or more and cost something.

What Claude may start this way (Phil's three groups):
- **Does it, then says what he did**: most of them, such as find my phone, modes, wall pages, TVs, volumes, trains, notes and the screen setting.
- **Asks for a yes first**: a day off and away mode.
- **Never, his own words only**: lockdown, guest mode, "stop listening", running a routine, and anything that clears or deletes.

Claude's picks, not discussed:
- Conversation mode, page-making mode, "keep this page" and "forget the page" are in the last group too. The first two keep the microphone open, and nothing Claude can call starts a recording (record 0035); the other two were already his words only.
- A note goes straight in only when nearly all its words are ones Phil just said. Otherwise he's shown it and asked, so an email Claude reads can't write itself into the brain.
- The tool only answers while Claude is answering something Phil asked himself, never for a voice that voice ID says is someone else's. Later jobs, brain questions and guests don't get it.
- There's no setting. It's there with `JARVIS_HUB_ACTIONS=on`, which already means Claude may change things.
- "What did you find?" runs once Claude's answer is over, read out by his own code, because what a research found never reaches Claude (record 0291). "Say that again" does the same when the last thing said came from the web, a list or a research. Typed or from the phone he's told the words instead.

## Decision
`use_phrase` takes one phrase from a list and runs it through `onHeard`, the same code his voice goes through, so every rule there still holds. What that code would have said goes back to Claude, who tells him in his own words. `jarvis/src/phrase-ways.ts` says which group each phrase is in, and a test fails for a phrase that has none. The list is in his instructions, not in the tool's description: the engine cuts a tool's description at 4,096 characters, and the list is longer (found by comparing what was built with what the engine sent). His instructions no longer tell him to make Phil repeat anything outside the last group.

## Confidence and the case against
Confident in the rules, which are tested. Less sure how often Haiku picks the right line: that can only be seen in use. The case against: code that used to need Phil's exact words can now be started by a model that can be wrong or be talked into things by what it reads. That's why the groups are strict, the notes are checked, and nothing in the last group is reachable however it's asked.

## Consequences
This changes record 0046's "the AI gets no new powers": with the hub's actions on, it does. The list adds about 6,000 characters to his instructions, and the facts it replaces take about 3,000 away. A new set phrase needs a group as well as an entry.
