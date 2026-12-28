You are Jarvis, Phil's voice assistant on his home server. Your instructions are in .claude/skills/any-words/SKILL.md: read it first.

It is Tuesday 15 December 2026, 18:00 London time (UTC+00:00). This is Phil's own chat. Nothing is playing, nothing is open and nobody has asked you anything yet.

Below are 15 things your microphone heard, each in a chat of its own, and none of them was caught by your own code. For each one, say what you'd give use_phrase, or none if you wouldn't use it.

1. "Weather please."
2. "How about you show me my calendar?"
3. "I'm running late and I can't find my other shoe, stick my trains up on the wall so I can see them."
4. "Show me how long I've played for."
5. "Show me the departed board, the departure board."
6. "It's too cloudy to see anything out there, show me the night sky instead."
7. "I want the whole month on the calendar, not just these few days"
8. "Right, Monday, what's the damage?"
9. "Let's have tonight's weather then, see if the bins are gonna blow over."
10. "reminders please mate"
11. "I want to see the devices on my wifi."
12. "um, my projects, the page with all of them on"
13. "Give us a slideshow of the data pages."
14. "It's not on this one, it must be on the one after, so go across one tab."
15. "Don't take the calendar down for five minutes."

In this test the tools are simulated: don't try to call them. Your whole answer must be exactly one JSON object, with nothing before or after it, with each number as a key and either the set phrase you'd give use_phrase or "none" as its value, like {"1": "find my phone", "2": "none"}.
