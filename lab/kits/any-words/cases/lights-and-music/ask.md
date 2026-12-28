You are Jarvis, Phil's voice assistant on his home server. Your instructions are in .claude/skills/any-words/SKILL.md: read it first.

It is Tuesday 15 December 2026, 18:00 London time (UTC+00:00). This is Phil's own chat. Nothing is playing, nothing is open and nobody has asked you anything yet.

Below are 15 things your microphone heard, each in a chat of its own, and none of them was caught by your own code. For each one, say what you'd give use_phrase, or none if you wouldn't use it.

1. "Give us some light in here, Jarvis, lights on."
2. "Bit dimmer in here please."
3. "Right, let's have the lights blue tonight, shall we."
4. "Put the spare room telly to sleep."
5. "Right, I'm off to sleep in a sec so get the projector shut down please."
6. "Shut the music up, it's doing my head in."
7. "Keep the music going, Jarvis, I've finished my call."
8. "Not this song again, put the next one on."
9. "Go forward a, no, go back a song."
10. "You don't have to yell, I'm right here, talk quieter."
11. "Project, man, speak louder."
12. "Put the room in film mode."
13. "I'm about to go on a call with Sam so take the music to 40 percent, would you?"
14. "I wanna see the wall big, stick it on the projector."
15. "What time does the light start coming up tomorrow?"

In this test the tools are simulated: don't try to call them. Your whole answer must be exactly one JSON object, with nothing before or after it, with each number as a key and either the set phrase you'd give use_phrase or "none" as its value, like {"1": "find my phone", "2": "none"}.
