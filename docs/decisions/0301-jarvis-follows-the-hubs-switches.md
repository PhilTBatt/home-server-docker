# 0301. Jarvis follows the hub's switches, so 18 settings are set once

- Date: 2026-12-18
- Status: accepted by Claude for Phil to change

## Context
Record 0260 says two switches that only work together are one switch. Twenty-one of Jarvis's settings were the other half of one of the hub's: `TALK` and `JARVIS_PHONE`, `LISTS` and `JARVIS_LISTS`, and so on. Each had to be on in two files, and several were on at the hub and forgotten on his side, so the hub kept lists he couldn't hear about.

## Options considered
- **Keep the hub's switch and have Jarvis ask which are on**: chosen. He already asked the hub's `GET /system/features` every minute, and the hub refuses a part that's off whatever he thinks.
- **Keep his and have the hub follow**: not chosen. The hub has to work with Jarvis stopped.
- **Read `api/.env` as he starts**: not chosen. It holds every key the hub has, and he only needs to know which parts are on.
- **Change a chat's words and tools the moment a switch changes**: not chosen. Claude's instructions are written once, as a chat starts, so his words and what Claude had been told would disagree until the next one.

## Decision
He follows 18: the morning, train changes, doing things later, the phone, Claude Code sessions, lockdown, lists, next and previous page, keeping a page up, achievements, the deckbuilder, his timings, his logs in what the hub knows, what he spends, the commute heads-up, the Sunday recap, patterns and the dog log. The old lines in `jarvis/.env` do nothing, and he lists any he finds when he starts. Four of the 18 still need something of his own as well: his hub actions for doing things later and patterns, ears for the phone, his answer log for his timings and spend.

- **What he says by himself** starts and stops with the hub's switch, within his next ask. A part that's off is silent.
- **His words, his tools and what Claude is told** are settled as each chat starts. If a switch changes during one, the hub refuses what's off at once, Claude is told, and what came on is there from the next new chat.
- **The hub down as he starts**: he goes by its last answer, kept on the server as names and on or off. With none kept, all 18 are off, except lockdown: his look-ups, his pages and research wait until the hub says it isn't locked.
- **The hub's answer is data.** He looks for 23 names on a list of his own, takes only exactly on, and ignores anything else in it.
- **His copy of the hub's tools** leaves out any whose part is off, as Claude Code's can.

Three pairs keep both switches, because joining them would let a change at the hub turn on something that costs money or works a thing in the room: `JARVIS_EXPLAIN` sends the server's states and counts to Claude on the plan, `JARVIS_TEACH` uses Claude, and `JARVIS_PROJECTOR` switches the projector by voice. All three were off on both sides. `JARVIS_CANVAS`, `JARVIS_MUSIC_BARS` and `JARVIS_HOUSE_SOUNDS` keep theirs too, since his half of each does more than the hub's.

Research used to refuse to start him without `JARVIS_LOCKDOWN=on`. He can't know that as he starts now, so he starts, and refuses each research while lockdown is off at the hub, saying so.

## Confidence and the case against
Fairly confident. The case against: some things come on for him that Phil hadn't switched on in `jarvis/.env`, because they were on at the hub. None costs money by itself or lets him do anything without the yes it needed before. But he'll say two things unasked that he didn't: that a Claude Code session is waiting (in coding mode), and a new achievement. And Claude can read your deckbuilder's runs when you ask about them, as it already can your reminders or lists. And the two halves can't be split any more: to stop him saying achievements, the hub's have to go off too.

## Consequences
The hub's phone switches matter more. Only `MORNING` and `TRAIN_ALERTS` can be switched on from a phone, and he had both on already; the rest can only be switched off there, and a test keeps it that way. `host/fit.mjs` calls a new `JARVIS_` setting that repeats a hub one wrong, so a pair can't creep back.
