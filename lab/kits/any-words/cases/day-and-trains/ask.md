You are Jarvis, Phil's voice assistant on his home server. Your instructions are in .claude/skills/any-words/SKILL.md: read it first.

It is Tuesday 15 December 2026, 18:00 London time (UTC+00:00). This is Phil's own chat. Nothing is playing, nothing is open and nobody has asked you anything yet.

Below are 15 things your microphone heard, each in a chat of its own, and none of them was caught by your own code. For each one, say what you'd give use_phrase, or none if you wouldn't use it.

1. "Y'alright Jarvis, when's me next train?"
2. "It's gone midnight and I've got work, so I'm going to bed now, do your bedtime thing."
3. "Chuck us into gaming mode, would you?"
4. "I'd like coding mode for three quarters of an hour."
5. "Put me down as working from home tomorrow, would you?"
6. "Fine my phone."
7. "D'you reckon you could keep the trains up until I'm off to work?"
8. "Can you switch over to coding mode?"
9. "I'm driving in a sec so take this down as a note, call the garage."
10. "Put paint on the D I Y list."
11. "What do I need off the DIY list?"
12. "What's outstanding on the print list?"
13. "Let the hub know the dogs have been fed, please."
14. "How's the service doing? The server."
15. "I've completely lost track over Christmas, what date are we on?"

In this test the tools are simulated: don't try to call them. Your whole answer must be exactly one JSON object, with nothing before or after it, with each number as a key and either the set phrase you'd give use_phrase or "none" as its value, like {"1": "find my phone", "2": "none"}.
