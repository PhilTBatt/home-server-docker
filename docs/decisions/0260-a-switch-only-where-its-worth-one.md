# 0260. A switch only where it's worth one

- Date: 2026-12-15
- Status: accepted

## Context
The rule was "build new things in place but switched off", so nearly every patch added a switch: Jarvis alone read 117 settings. Most were turned on once and never touched again. Each one still had its own check at the start, its own line in two lists and the wall's page, tests for both ways, and a chance of two needing each other with one left off. Phil asked for the switches to be slimmed down into how Jarvis normally works.

## Options considered
- **A switch only where it earns one**: chosen (Phil). Keep one if it costs money, opens a door (an account, a location, the microphone, letting him change things), needs something that might not be there, or is something Phil would really flip himself. Everything else is how he works, and two that only work together become one.
- **Keep them all and turn them on by default**: not chosen. The lists, the checks and the tests stay, and nothing gets simpler to read.
- **One switch for each group of things**: not chosen. It hides the same number of parts behind fewer names, and one of them off would still turn off the rest.

## Decision
This first patch builds in 30 of Jarvis's, all of which Phil already had on (another, `JARVIS_SHORT_SPOKEN`, went with record 0255). Most are always on. The rest follow the one setting they need: the hub's tools (`JARVIS_HUB_TOOLS`) for more by voice, "that", "what can I say?" and "what am I looking at?"; the phone (`JARVIS_PHONE`) for code words and tapped answers there; and the wake word (`JARVIS_EARS=wake`) for a spoken yes, judging whether he's finished, and "what set you off?". The list is `builtInSettings` in `jarvis/src/config.ts`. Nothing that opens a door by itself was built in. Two come close, and each keeps its switch in `ears/.env`: a spoken yes counts only while voice ID is on there (`EARS_VOICE_ID`), and judging whether he's finished sends what he's said so far to Anthropic only while `EARS_TURN_WORDS` is on.

A line for one left in `jarvis/.env` does nothing, whatever it says, and never stops Jarvis starting. He lists any he finds when he starts, so they can be deleted.

Still switches: anything that costs money, reaches an account or the web, uses the microphone or the cameras, or lets him act; his voice and ears; and the six Phil hasn't tried long enough (`JARVIS_INTERRUPT`, `JARVIS_VOICES`, `JARVIS_CONVERSATION`, `JARVIS_DONE_SOUNDS`, `JARVIS_DAY_SUMMARY`, `JARVIS_MORNING_LISTEN`).

## Confidence and the case against
Confident about these 30: Phil had every one on, so nothing he hears changes. The case against: one that misbehaves can't be turned off any more. It needs a patch, or going back to the patch before. That's why the six above wait.

## Consequences
The can't-do list is always kept, in Phil's own words, on the server only; "clear the can't-do list" empties it. The lab's experiments can't try his intro, clock, live facts or spoken style on and off any more. `chat.ts` still takes each of these as a part it's handed, so a test can build a small chat without them. The rest of Jarvis's switches and the hub's get the same question later, one area at a time.
