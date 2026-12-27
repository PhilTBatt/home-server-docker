# 0355. On the bench, he listens after what he says himself

- Date: 2026-12-25
- Status: proposed

## Context
With the bench open, the phone's camera watches a circuit being built and the hub hands Jarvis short lines to say: the next step, "that's it", "it's a hole out". Phil wants to answer without saying "Hey Jarvis" each time. Until now a recording started only from the talk key, the wake word, the talk button, or Jarvis's own code straight after answering a question Phil had spoken (records 0035 and 0043). What Jarvis says unasked, like a train change, never opened one (record 0051), except a reminder's few seconds for snooze or done (record 0070). A build's steps are neither: nobody asked a question, but somebody is standing there waiting for them.

## Options considered
- Leave it at "Hey Jarvis" for every answer: not chosen. Both hands are on a breadboard and there is something to say every few seconds.
- Listen the whole time the bench is open: not chosen. That's a room microphone open for an hour, with everything said in the room going to Whisper.
- Turn conversation mode on with the bench: not chosen. It needs voice ID, and it's a mode Phil starts by asking for it.
- Listen for about 20 seconds after each line that wants an answer, through the follow-up that's already there: chosen.

## Decision
While a person has the bench camera on (`BENCH_CAMERA`, off until Phil turns it on, and then only from his tap on Start in Build with Jarvis), a line the hub marks as wanting an answer is followed by one ordinary follow-up window (`POST /wake/follow`), 20 seconds long, which is the most ears allows. So is anything he answers while it's open. Jarvis's code asks for it, never Claude, and no tool can. It stays inside ears's rules: nothing here unmutes, ears refuses while it's muted, and when ears is muted, off or not there he says the line, asks for nothing, and tells the hub so the phone can say it works by tapping.

Two limits hold it. A window opens only after a line, a line comes only from an open bench, and the bench shuts by itself. And at most 12 follow-ups go by in a row with no new line, against 5 elsewhere, since a build is a longer talk than a question.

When a new line comes while a window is open and nobody has started speaking, the window is given up so the line can be said, and a new one opens after it. Ears decides that, not Jarvis: `POST /recording/cancel?id=N&unheard=1` is refused once anyone has started speaking, so nobody is cut off for a step. Only a danger ("stop, take the power off") takes a recording away while someone is speaking, or cuts off an answer he's giving. A step that's finished cuts off his own reading out of it, and nothing else.

## Confidence and the case against
Medium. The code is tested with stand-ins for ears, the hub and his voice; nobody has built anything while talking to it. The case against: for much of an hour's build the microphone is listening for a start, so the television or someone else in the room can be heard as an answer. Voice ID already holds other voices back in a follow-up when it's on. With it off, the worst they can do is move the build on a step, which "go back" undoes, or spend one Haiku question. An ears built before this one ignores `unheard` and just cancels, so until it's rebuilt a step could cut someone off.

## Consequences
- A bench line is asked-for speech: it's said in every mode but guest and away, bedtime too, because somebody opened the bench. In away mode nobody's in the room to hear it, so he says nothing and listens to nothing. A line said while the phone's camera is off doesn't open the listening. Whoever holds the phone's login (or the hub's token, while `LOGIN_SESSIONS` is off) can open the bench and so keep the windows coming: that's the price of not needing "Hey Jarvis", and muting the ears still ends it. `speaksUnprompted` in `jarvis/src/modes.ts` is still the one place that decides.
- Anything else Jarvis says by himself still opens nothing. A new kind of line that listens needs its own decision.
- With `JARVIS_FOLLOW_UP` off he says the lines and never listens after them.
