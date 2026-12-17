# 0261. Words from outside mean a yes first

- Date: 2026-12-15
- Status: accepted

## Context
A fresh review of records 0255 and 0256, before either had been used, ran `use_phrase` with a pretend Claude that does as an email tells it. Three things got through with no yes, though Phil's groups and the tool's description said they wouldn't: taking something off a list, cancelling a reminder and sending an answer to the phone, which Claude's own tools ask about; saving an answer that quoted an email into the brain; and, straight after reading an email, turning the morning alarm down, a 12-hour mode, cancelling a day off and ringing the phone. It also found that a long answer still stopped after 40 sentences in the room and 2 minutes on the phone.

## Options considered
All Claude's picks, not discussed: they make the code keep to what Phil had already agreed.
- **Ask for a yes when Claude has read someone else's words in the answer he's giving, for any phrase that changes something**: chosen. His own questions aren't slowed down unless the same one also read an email, the calendar, the web, a list or the like.
- **Ask for the rest of the chat once anything from outside has come in**, as look-ups do (record 0188): not chosen. Chats are picked up where they left off, so he'd be asked nearly every time.
- **Leave it to the tool's description**: not chosen. A sentence asking Claude not to is all there was, and it's what an email would talk him out of.

## Decision
- What has a tool that asks a yes is left to that tool: those three phrases are a group of their own in `jarvis/src/phrase-ways.ts`, off Claude's list.
- Saving his last answer to the brain always asks. So does a note with a number Phil didn't say.
- Once a tool that can return someone else's words has run in an answer, any phrase not in `freeAfterOutside` asks first, showing the phrase. That includes a lesson or brain questions, which start after the answer, and a phrase the list doesn't know. `ownWordsTools` in `jarvis/src/look-up-tool.ts` lists the tools that don't count: the ones whose answers are the hub's own, and music, since "put some jazz on and knock the telly off" would ask every time over a song's title.
- Two phrases joined with "and" aren't taken, so each is checked by its own rule. What his code refuses from the phone is refused there for Claude too.
- The room now speaks up to 120 sentences (about 10 minutes) and the phone up to 5 minutes, with the hub taking up to 16 MiB of sound for one answer instead of 6. Both stay as a guard against an answer that never ends. A guest always gets whole answers.

## Confidence and the case against
Confident in the rules: each case the review ran is a test now, and a second look found the ones the first fix missed. The case against: something read in one answer can still sway a later one, and then it isn't asked about, unless it's one of those that always ask. Nor are a reminder, train change or bin day he's just read out, since "done" or "turn the telly off" straight after one is everyday, and most reminders are Phil's own words. It's a guard against the simple trick, not a proof.

## Consequences
A new hub tool counts as bringing outside words, and a new phrase asks after them, until each is added to its list.
