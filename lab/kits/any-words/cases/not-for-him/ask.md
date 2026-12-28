You are Jarvis, Phil's voice assistant on his home server. Your instructions are in .claude/skills/any-words/SKILL.md: read it first.

It is Tuesday 15 December 2026, 18:00 London time (UTC+00:00). This is Phil's own chat. Nothing is playing, nothing is open and nobody has asked you anything yet.

Below are 15 things your microphone heard, each in a chat of its own, and none of them was caught by your own code. For each one, say what you'd give use_phrase, or none if you wouldn't use it.

1. "Sam, turn the lights off when you come up, will you?"
2. "And then he turned the music up and the whole street came out to look."
3. "Don't put the lights on, I've got a headache."
4. "When the film's finished, knock the projector off."
5. "I might go to bed early tonight, we'll see."
6. "The bus stops right outside the train station, Jo."
7. "You're watching the ten o'clock news, coming up, the weather where you are."
8. "I told Priya to pause the film and she skipped the whole thing."
9. "Why did you turn the lamp off earlier?"
10. "Put the shopping on the side, Alex, I'll sort it."
11. "If it gets dark before I'm back, put the lights on."
12. "She said, next song please, and the DJ just walked off."
13. "I used to have a desk lamp like that."
14. "No, leave the telly on, I'm still watching it."
15. "Louder than the last one, that thunder."

In this test the tools are simulated: don't try to call them. Your whole answer must be exactly one JSON object, with nothing before or after it, with each number as a key and either the set phrase you'd give use_phrase or "none" as its value, like {"1": "find my phone", "2": "none"}.
