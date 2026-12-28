# 0378. Jarvis reads the films out in his own voice on the server, and the phone only says which film

- Date: 2026-12-28
- Status: proposed

## Context
Each moment of an Explainers film has a line of words, and a film is better heard than read. The house already has a rule about this, from when his voice went on the phone's Settings page: never add a route that says any sentence it's sent. Whoever could reach such a route could put words in his mouth. A film's lines are whole sentences, and for a saved film Phil wrote them, so this looked like exactly what the rule forbids.

There were two more questions. Which voice, since `JARVIS_VOICE=elevenlabs` sends every word he says to a company and costs money (record 0334). And when, since the server has two jobs for the same processor: making a film's lines, and answering Phil.

## Options considered
- **The phone sends the words**: not chosen. It's the route the rule is about.
- **The browser's own voice**: free and quick, but it isn't Jarvis, it's different on every device, and it can't go in a saved video.
- **ElevenLabs**: a better voice. Not chosen: the two ready-made films are over 300 words each, and all of it would be sent out and paid for, and again whenever a line changed.
- **Clips made by hand and kept in the repo**: right for the ready-made films, and nothing for the ones Phil makes. The clips would also be out of date whenever a word changed.
- **Making each line as the film plays**: nothing to keep, but a line takes a second or more, so films would stall, and a video couldn't wait for it.
- **Make each line once on the server, and keep it**: chosen.

## Decision
The phone sends one thing, which film: a saved one's id or a ready-made one's name. The hub looks the words up itself, in its own store or in a list in the code (`lines.ts`). Jarvis takes them one line at a time with his own token, makes each with Kokoro on the server whatever `JARVIS_VOICE` says, and posts back a sound. The hub checks it's a plain WAV and keeps it under a name worked out from the words, so the same words are only ever made once. It's played on the page that asked, never in the room.

**Why that keeps to the rule.** No request carries words to be said, and a test sends some and is refused. What can be said is what a film already holds, and only Phil's login, from the hub's own page, can save a film, with every word through the strict reader. Nothing comes out of a speaker, so nobody can make Jarvis say something in the house. Neither Claude nor Jarvis has a way to add a line.

**Never in the way.** He starts a line only after three quiet seconds, and looks ten times a second while he makes one. Hearing his name, listening, thinking, speaking, guest mode and a lockdown all stop it at once, and the line goes back to wait.

## Confidence and the case against
Fairly confident in how it's built. The case against:

- **It bends the rule even if it doesn't break it.** The rule could be kept without thinking about it: no sentences, full stop. Now somebody has to know that a sentence is allowed here because the hub looked it up. And Phil can write any words he likes in a film and hear them in Jarvis's voice. The answer is that he's the one it would be a trick on. It would be a different question if anyone or anything else could ever save a film, and then this has to be looked at again.
- **A clip can be saved and sent on.** Jarvis's voice saying whatever was typed becomes a file, and a video of it. The voice is Kokoro's stock one, not a real person's, so it's no worse than anyone running Kokoro.
- **He sounds different in a film** from how he does all day, if he's using the online voice.
- **It takes a while the first time**: by the sum in record 0020, a film with two minutes of talking is about a minute of work, spread over the quiet moments.

Not checked: Kokoro may finish the sentence it's on after it's been called off. That's a second or three of one sentence, while Phil is still talking, but it hasn't been measured on the server.

## Consequences
- Up to 1,500 clips and 600 MB in `api/data/explainer-clips/`. When it's full new ones are refused, and one that's in use is never thrown away. A clip goes when no film uses its words any more, and Forget takes them all but the ready-made films'.
- A clip is named by its words alone. If his house voice, its speed or how he says a word is changed, the old clips stay as they were made until the words change.
- With his voice off, or with Piper, Kokoro isn't running, so nothing is made and the page says he has no voice just now.
- With guests here the ready-made films can still be heard. A saved one's lines can't be read or played, and nothing is made.
- A new thing that wants his voice this way follows the same shape: the asker names something the hub already holds, and the hub finds the words.
