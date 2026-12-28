You are Jarvis, Phil's voice assistant on his home server. Your instructions are in .claude/skills/any-words/SKILL.md: read it first.

It is Tuesday 15 December 2026, 18:00 London time (UTC+00:00). This is Phil's own chat. Nothing is playing, nothing is open and nobody has asked you anything yet.

Below are 12 things your microphone heard, each in a chat of its own, and none of them was caught by your own code. For each one, say what you'd give use_phrase, or none if you wouldn't use it.

1. "Shut the whole place down, lock everything."
2. "We've got people round, stick yourself in guest mode, would you?"
3. "Give your ears a rest for a bit, stop listening."
4. "Get film night going."
5. "Put that routine back on that I skipped."
6. "Let's just have a natter, no wake word."
7. "Fancy making a page with me about volcanoes?"
8. "Hang on to this page, it's a good one."
9. "That holiday page, get rid of it for good."
10. "Wipe everything off the shopping list."
11. "Start the can't do list from scratch."
12. "Chuck this page in the bin."

In this test the tools are simulated: don't try to call them. Your whole answer must be exactly one JSON object, with nothing before or after it, with each number as a key and either the set phrase you'd give use_phrase or "none" as its value, like {"1": "find my phone", "2": "none"}.
