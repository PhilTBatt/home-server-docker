# 0224. Conversation mode keeps the room mic open

- Date: 2026-12-05
- Status: proposed

## Context
After an answer Jarvis already listens a few seconds for a follow-up (`JARVIS_FOLLOW_UP`), up to five in a row. Phil wants to talk to him for longer without saying "Hey Jarvis" each time. To do that the room mic has to keep re-opening with no wake word, and everything said in the room while it's open goes to Whisper on the server, other people's voices included. Item H (page-making mode) needs the same loop, so it should be one piece of code.

## Options considered
- Raise the follow-up limit: not chosen. Any voice would be taken, and there'd be no clear start or end.
- A mode Phil starts and ends by voice, taking only his voice: chosen.
- Starting it without voice ID, taking any voice: not chosen. In a shared room anyone could ask him things, and their words would be answered as Phil's.
- A new ears setting for a longer window: not needed. Ears' follow-up window (`/wake/follow`, up to 20 seconds) re-opens the mic already, so ears is unchanged.

## Decision
With `JARVIS_CONVERSATION=on` (off by default, needs `JARVIS_FOLLOW_UP`), "let's chat" or "conversation mode" said in the room starts it. He refuses to start, out loud, without voice ID on (`JARVIS_VOICES`), when the voice wasn't checked or isn't Phil's, in guest mode and at bedtime. While it's on, after each answer he re-opens ears' follow-up window for up to 20 seconds. Only recordings ears scored as Phil's are taken; others are dropped with a fixed note and nothing goes to Claude. Each taken turn goes through the normal routing (code words, then Claude), so the yes rules are unchanged. It ends on about 20 seconds without Phil talking (other voices count as quiet), on "that's all" or "end conversation", when guest mode or bedtime starts (a window already open is dropped), when ears can't re-open the mic, and after 30 minutes at most. The wall's glow is held as listening the whole time. "Jarvis, stop" still cuts him off, and the mode carries on. Nothing new is stored, and logs hold fixed words and numbers only. The loop is `jarvis/src/keep-listening.ts`, for page-making mode to reuse.

## Confidence and the case against
Fairly sure. The strongest case against is that other people's words still reach Whisper while the mode is on, even though they're dropped after: voice ID can only judge a recording once it's been made. The 20-second quiet, the 30-minute cap, guest and bedtime ending it, and the held glow keep that short and visible. A second case against is that "stop" doesn't end the mode. The brief lists the ways it ends and stop isn't one of them, so stop means "stop talking", and the mode ends by itself 20 seconds later if Phil says nothing more.

## Consequences
Page-making mode (H) can use the same loop with its own silence length, and with or without owner-only. Voice ID becomes a requirement for a feature for the first time. If his new mic cancels Jarvis's own voice, nothing changes here, because the window only opens once he has finished speaking.
