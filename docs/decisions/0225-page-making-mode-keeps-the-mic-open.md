# 0225. Page-making mode keeps the room mic open

- Date: 2026-12-05
- Status: proposed

## Context
Phil wants to build a wall page with Jarvis by voice, change after change, without saying "Hey Jarvis" each time: it "gets annoying quick". Today `make_wall_page` makes a new page every time and Jarvis can't change one he's made. Keeping listening means the room mic stays open between changes, so whatever is said in the room for the length of the mode goes to Whisper, and the page he's changing is Claude Code's own earlier output going back into a run.

## Options considered
- Option A, a mode he keeps listening in, started by "let's make a page" and ended by "done", silence, guest or bedtime: chosen (Phil's default pick, 4 Dec).
- Option B, a shorter wake word, "Jarvis": not chosen. It needs a custom openWakeWord model trained, and would likely wake by accident all day.
- Asking Claude to change the page through a tool in an ordinary chat: not chosen. Each change would still need the wake word, which is the thing Phil wants gone.

## Decision
With `JARVIS_PAGE_MODE=on` (off by default; needs `JARVIS_PAGES` and `JARVIS_EARS=wake`), "let's make a page" (with or without "about ...") starts the mode in his code, never through Claude. Each thing Phil says becomes one change: his code reads the draft back through the hub (`GET /canvas/pages/draft`, his token only), sends it to the page helper marked as data with the change, and the new version replaces the same draft (`POST /canvas/replace`, his token only, only an existing draft of his, same id, the same checks and limits as a new page). The draft is one his code made in this session, under an id it chose; it never replaces any other. He listens in windows of 20 seconds through ears' follow-ups, the wall's glow held on listening, and the mode ends on "done", "that's it", "finished" or "stop" with nothing being made, after three minutes with nothing heard and no version being made, if ears can't listen, or the moment guest or bedtime mode starts or the hub locks down. With voice ID on, only Phil's voice starts or changes it. A session counts as one page against the 10 a day. While a version is being made, stop or cancel stops it and one change can wait. Nothing new is kept: logs hold counts and fixed words.

## Confidence and the case against
Fairly sure of the shape. The case against: without voice ID, anyone in the room can change the page for up to three minutes after the last thing said, and the mic is open far longer than a follow-up's few seconds. Guest mode, where ears lets every voice through, ends the mode before anything else is heard, and the switch is off by default. The hub can't tell Jarvis's sessions apart, so "this session's draft only" is held by his code; the hub holds that only an existing draft of his is replaced, never a kept page or Claude Code's.

## Consequences
Conversation mode (N13) keeps listening the same way; the two can share one keep-listening piece later. A kept page from the mode joins the list like any other.
