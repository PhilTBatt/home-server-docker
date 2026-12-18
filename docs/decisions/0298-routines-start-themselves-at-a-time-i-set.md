# 0298. Routines start themselves at a time I set, and nothing else can

- Date: 2026-12-18
- Status: proposed

## Context
Record 0228 keeps routines to Jarvis's code words and left starting one at a set time for later. Phil picked it on 18 December: "Heading out" at 8:20 on office days, every weekday or every day, saying on the phone and by voice what's due next, with "not today" skipping one, and quiet in guest mode and when he's away. It's the first thing Jarvis does by himself from a list that Claude can write to, so what can and can't happen without Phil has to be fixed here.

## Options considered
- **The hub keeps the time beside the routine and says what's due; Jarvis asks every 15 seconds and runs it**: chosen. The hub already has the routines, the office days with their one-off changes, the mode and the morning, and its file survives a restart of either side. Jarvis runs it through the same code as saying its name.
- **Do it later (record 0223), repeated**: not chosen. That asks Claude to do one thing at a time, so it costs an answer and reaches past the code words.
- **Claude, or Jarvis's token, may set a start after Phil's yes**: not chosen. A spoken yes is enough to save a routine, which does nothing until Phil says its name. For something that then runs with nobody asking, it's the phone or nothing.
- **A switch of its own**: not chosen (record 0260). A routine with no time set never starts itself, so the time is the switch.

## Decision
**What can happen by itself.** A routine Phil has given a time on the phone's Routines card, on the days he picked, starts within ten minutes of that time. Jarvis says "Starting" and its name, then does each step exactly as if Phil had said the name: only his code words, never Claude, a step that isn't one skipped, and one that asks first still asking. With nobody there to answer, that step isn't done.

**What can't.**
- Only a login on the phone, or the hub's own token, sets, changes or clears a start. Jarvis's token is refused, and there's no tool for it, so Claude can't. When a tool saves a routine again with other steps, its start is switched off and Claude is told to say so: steps Phil hasn't put on a clock never run from one.
- Never twice for one time. The hub saves that it has started before Jarvis is told to go, so a crash or restart of either side loses that start rather than repeating it. If it can't be saved, it doesn't start.
- Never late: ten minutes after its time, or at midnight if that's sooner, it's gone. A time set just after it has passed waits for the next day.
- Never while the hub is in guest, away or bedtime mode, in a lockdown, or while the morning is waking him (from the first light to "I'm up"). Gaming and coding mode don't hold it, like do it later. A routine at 23:00 therefore has to come before bedtime mode does. Away means the hub's away mode, not whether his phone is in the house.
- Never across a conversation: while Jarvis is talking or listening, within 20 seconds of the last thing he said, while a question is open (two minutes for one he asked), during the show-off tour, or within 45 seconds of the last piece of Phil thinking out loud on his phone. It waits for what's left of its ten minutes, then goes, with a line in his terminal, in the API's log and on the card.

**Skipping.** Skip on the card, "skip heading out today", or "not today" takes out one start, up to five ahead for each routine, and can be put back while there's time. Jarvis may skip, since that only stops something. Claude may skip one for him too, but only Phil's own words or tap put one back. "Not today" on its own counts only when a routine is due today and Jarvis hasn't just asked or told him something else.

Times are London's, across the clock changes. Office days are the hub's, so a day off or a one-off change counts. "Weekdays" is Monday to Friday, whatever the day: a day off doesn't hold those, and neither do bank holidays.

## Confidence and the case against
Fairly sure. The hub's and Jarvis's halves are tested apart and against each other's shapes, not on the server. The case against is that steps written for Phil in the room now run when he may not be: "I'm up" at 8:20 ends a morning he's still asleep in only if the morning has stopped waking him, but a bedtime routine on a clock could put the house to bed around him. And voice ID, which keeps a stranger from running a routine, has nothing to check here: the login that set it stands in for it.

## Consequences
The routines' file holds a start, what's been skipped and the last one done, beside each routine that has one. An older API reads the file and ignores them, and drops them the next time it saves. Anything new that becomes a code word can now run on a clock, so a new code word that shouldn't has to ask first. Changing a routine by voice means setting its time again.
