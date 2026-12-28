# 0381. His own code understands other wordings

- Date: 2026-12-28
- Status: accepted

## Context
Jarvis's own code only caught set phrases said almost exactly. Said any other way they went to Claude, which takes seconds and costs a message, or did nothing. Phil asked to be understood however he says a thing, without Jarvis ever doing something he didn't ask for. Tried on about 16,700 made-up ways of saying 330 things, his own code did about one in five, and about one in fifty did something else.

## Options considered
- More set phrases: not chosen. The list could never hold every wording, and each new phrase is a new way to be wrong.
- A small model on the server to pick the phrase: not chosen. It would be slower than the phrases it replaces, take memory the server hasn't got to spare, and be wrong in ways nobody could explain.
- Look for the important words and ignore the rest: not chosen. "Don't turn the lights off" and "when the film's over, turn the lights off" both hold the right words.
- Account for every word: chosen. What he said is cleaned (ums, swearing, politeness, slang, common mishearings) and split into clauses. It's taken as a set phrase only if every word left is explained by that one thing, or by a clause that can't change it. Anything else goes to Claude in his own words.

## Decision
`jarvis/src/loose.ts` turns what was heard in the room into one of the set phrases, or leaves it alone, and the set phrase then runs through the code it always did. What deletes, spends, unlocks, restarts, prints, drives or sends is on a list of its own (`strictPhrases`, with `never` in `phrase-ways.ts`) that this never makes. Stop is the one that goes the other way: any bare "stop" also stops a robot being driven and a moving door.

## Confidence and the case against
Fairly sure of the safe side: of about 1,800 lines of room talk and telly written to catch it out, each said on its own and straight after five different things, the only four that did anything all really said stop. On the list his own code now does about seven in ten itself, leaves three in ten to Claude, and does something else for under one in a hundred, mostly the page next door. In about 1,450 lines of everyday speech written by somebody who hadn't seen the list, about one in eighty went wrong; those were fixed, and there will be more like them. Less sure of the reach: the lines are made up, and what Whisper really hears of Phil may be messier. The case against is that the words are a list that has to be kept (`loose-asks.ts`), and that somebody else's plain order in the room is taken, as a set phrase always was.

## Consequences
- A new set phrase, page or tab needs its ways and near misses in `jarvis/any-words/`, or a test fails. `npm run any-words` shows what it misses.
- What he did for a set phrase is still the only thing he can do: nothing new can happen, only more ways to ask for it.
- The phone keeps to the exact phrases, since there a set phrase asks for a yes first.
