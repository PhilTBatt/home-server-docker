# 0294. Think out loud on the phone, in pieces, with only the words kept

- Date: 2026-12-18
- Status: accepted by Claude for Phil to change

## Context
Phil asked for a way to ramble at Jarvis for up to ten minutes on the phone and have it sorted into ideas, decisions and to-dos, with one question about a bit he skipped, the headlines read back, and a note in the brain's inbox after a yes. Talking from the phone stopped at 30 seconds (record 0078). His rules for it: short pieces, so a dropped signal loses one; never hold up the room's "Hey Jarvis"; keep only the words, never the sound; and mark nothing as decided unless he said it was.

## Options considered
Where his words wait while he's still talking:
- **In the hub's memory**: chosen. The phone sends a piece every 15 to 25 seconds (cut where he pauses), Jarvis turns it into words and hands them back, and the hub holds the words for an hour after the last of them. A page that's closed, a second phone and a Jarvis who restarts can all carry on, since none of them holds the only copy.
- **In Jarvis's memory**: not chosen. A restart of Jarvis would lose all of it, and he restarts more often than the hub.
- **In a file**: not chosen. It would survive a restart of the hub, but ten minutes of unsorted thinking on disk is the last thing to leave lying about. A restart of the hub loses it, and the page says so.

How the room stays first:
- **One piece with Whisper at a time, beside the chat**: chosen. The hub hands over the next piece only when the last one's words are back, and Jarvis takes it only when the room is quiet, so "Hey Jarvis" waits for one piece at most. Sorting runs beside the chat too.
- **The whole recording at the end**: not chosen. Ten minutes would hold Whisper for far longer than anyone would wait.

Who sorts it:
- **One question to Claude with no tools, outside his usual chat**: chosen. It uses the model and API key he already uses. With no tools, nothing Phil says while rambling can set anything off, and his usual chat doesn't carry ten minutes of it for the rest of the day.
- **A question in his usual chat**: not chosen, for those two reasons, and because the room would wait while he sorted it.

Who sends it to the brain:
- **The hub, on his tap, word for word what was sorted**: chosen. The tap carries the number of the sorting he saw, so a newer one can't be sent by mistake, and Jarvis's own token is refused.
- **Jarvis, after a yes**: not chosen. It's a second trip for the same note, and a yes for a question on the phone runs out after a minute, which is too short to read the headlines.

## Decision
"Think out loud" is a button on the phone's talk sheet, there whenever Jarvis is running and new enough. It has no switch: it's part of `TALK` and `JARVIS_PHONE`, opens nothing new and costs what one longer question costs. Sending needs `MEMORY_UPLOAD`; without it he still sorts and reads back, and says it can't be sent.

A decision has to rest on Phil's own words. Claude gives the words each one rests on, and Jarvis's own code checks they were really said and that they say something was decided ("let's go with", "I've decided", "I'm going to"), with no "might", "maybe" or "should" among them. Anything else goes under ideas. The note quotes the words beside each decision.

Guest mode and lockdown stop it where it is. No more pieces are taken, handed over, sorted or sent, the words are hidden in guest mode, and what was heard is kept for the rest of its hour.

## Confidence and the case against
High that the sound is dropped as soon as it's words, or after ten minutes if Jarvis never comes, and that nothing reaches the brain without his tap: tests hold both.

Not known: how well Claude sorts a real ramble, and how Whisper does with words cut near a pause. Nothing in this build sent real speech to either.

The case against:
- His unsorted words sit in the hub's memory for up to an hour, and anyone holding his login can read them there. They're listed under "What the hub knows about me", and can be forgotten from it.
- The check on decisions is a list of phrases. "The blue one, then" is a decision it would file as an idea. That's the safe way round, but he may have to move one.
- A page left in the background hears nothing, whatever it says on the screen. It says how long it was away when he comes back.

## Consequences
- The longest anything listens from the phone goes from 30 seconds to ten minutes, always from his tap, with the time on the screen.
- Anything else that wants longer speech from the phone can use the same pieces.
- `jarvis/src/ask-once.ts` is the one way to put a single question to Claude with no tools.
