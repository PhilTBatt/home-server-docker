# 0217. Code words from the phone are confirmed there first

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Record 0078 left Jarvis's code words out of questions from the phone: they answer out loud in the room, the phone page already had buttons for the main ones, and a code word acts without Claude or a yes. On 2 Dec that left Phil in bed saying "I'm awake, you can stop" into the phone's talk button while Jarvis kept saying "Time to get up", because I'm up from the phone was sent to Claude, which couldn't end the morning. Phil wants every code word to work from the phone, and to see what was heard before it acts: "confirm code words on the phone if we wanna be safe. That way I can see if he misheard me."

## Options considered
- Every code word from the phone, confirmed on the phone first with what was heard and what it will do, answered on the phone: chosen (Phil's option A).
- Only the morning's words from the phone: not chosen; the same problem comes back with reminders, modes and the rest.
- Code words from the phone acting at once, as in the room: not chosen. The phone's speech goes through the same Whisper that heard "jealous" for "Jarvis", and a misheard code word acts without anyone checking.
- Leave it as 0078 has it: not chosen, since that's what failed.

## Decision
With `JARVIS_PHONE_WORDS=on` (off by default), a recording from the phone is checked for a code word in the same order the room's speech is. A match asks on the phone, through the yes prompt Claude's actions already use: `Heard "<what Whisper heard>": <what it will do>?`. Only a Yes runs it, as if it had been said in the room, except that its answer goes back to the phone as text and voice and nothing is said in the room. No, or no answer within a minute, runs nothing. Find my phone, brain questions, lessons, away, guest mode, stop listening and lockdown say why on the phone instead, and look up goes to Claude as before. After the Yes the code word is checked again: if what it would do has changed (a reminder's window ran out while he was deciding), nothing runs. A confirmed code word never falls through to Claude: if it can't run after all, the phone is told so. Everything else still goes to Claude as 0078 says.

## Confidence and the case against
Fairly sure. The case against: the confirm is an extra tap for things that were one tap away already (the I'm up card), and a code word that's harmless (the time) still asks. And the yes is only as good as Phil reading it half asleep: a misheard "five more minutes" read as "I'm up" and tapped Yes ends the morning.

## Consequences
I'm up, five more minutes, stop, a reminder's done and snooze, the modes, pages on the wall and the rest work from the phone, each after a Yes. In the room nothing changes. The hold-to-talk tile planned for Phil's own app gets the same behaviour for free, since it uses the same talk route. 0078 stays accepted for everything else about the phone.
