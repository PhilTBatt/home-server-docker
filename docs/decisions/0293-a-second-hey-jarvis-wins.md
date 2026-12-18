# 0293. A second "Hey Jarvis" while the first is being worked out wins

- Date: 2026-12-18
- Status: proposed

## Context
While Whisper turned a recording into words, ears fed openWakeWord nothing, so a second "Hey Jarvis" in those seconds did nothing at all: no sound, no line, and then an answer to the question Phil had already given up on. The 15 Dec review left open what a second one should do (E8). Phil decided on 18 Dec: the new one wins.

That gives anything that sounds like "Hey Jarvis" a new power, to throw away what he has just said. So the question left was what a second one must prove.

## Options considered
What happens to the first:
- **It's called off and its words are dropped, for good**: chosen, Phil's decision. Answering it late, after he has moved on, is what the second one was said to stop.
- Keep it and use it if the second turns out to be nothing: not chosen. It would be answered up to 5 seconds later, after a chime and a silence, and two recordings would be in the air at once.

What a second one must prove:
- **The speech check from `EARS_NOISE_CHECK`, whether or not that's on**: chosen. A cough, a check that fails and Jarvis's own voice all leave the first alone. Where Silero isn't loaded (`EARS_WAKE_END=loudness` with no noise check) there's nothing to check with, so ears hears nothing while Whisper works, as before.
- openWakeWord's word alone, as an ordinary wake has without the noise check: not chosen. An ordinary false wake costs an odd answer; this one would cost his question.
- His voice: not possible in time. "Hey Jarvis" is under the second of speech the voice check needs (record 0243).

Where it stays as it was:
- At night with `EARS_NIGHT_VOICE` set. That rule ignores a voice it can't judge, so an unjudged one can't drop the first either.
- The talk button, and speech over him with `EARS_INTERRUPT=speech`.

## Decision
With Silero loaded, ears listens for "Hey Jarvis" while Whisper works. One with enough speech in it calls off the recording Whisper has, and starts a new one. Jarvis takes the new one at once, shows that the first was dropped, and never asks or answers it. A spoken yes being worked out counts as no answer. No switch.

## Confidence and the case against
Fairly confident: both sides are tested, with each guard taken out on purpose, but with made-up sound and a stand-in for Whisper. The case against is the TV. If it says something close enough to "Hey Jarvis" within those few seconds, it passes the speech check and Phil's question is lost, where before it would have been answered. That needs a false wake in a window of a few seconds after each question. If it happens, the wake report counts it under "not turned into text after all", and the way back is to stop feeding openWakeWord while ears is `working`.

## Consequences
He can correct himself straight away instead of waiting out an answer. A run Whisper is called off from carries on inside it to its end (README, read from its source), so the second one shares the processor with it and may take longer. openWakeWord now listens while Whisper works, so those two share it as well: whether either falls behind on the server wasn't tried, and the wake report's times (how late the wake word came, how often its server stopped taking sound) would show it.
